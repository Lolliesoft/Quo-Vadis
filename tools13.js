// Flexible routines compile to existing, bounded series. The task preview
// checks the same dates again natively, including conflicts and archived years.
globalThis.Tools13=(()=>{
  const D=DiaryDates,A=DiaryDecor,P=Paper,esc=P.escape;
  const date=id=>new Date(id+"T00:00:00Z"), day=86400000;
  const valid=id=>typeof id==="string" && /^\d{4}-\d\d-\d\d$/.test(id) && id>="2026-12-21" &&
    id<="2099-12-31" && Number.isFinite(+date(id)) && D.key(date(id))===id;
  const stamp=id=>date(id).toLocaleDateString("en",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric",year:"numeric"});
  const weekdays=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  const labels={fortnight:"Every two weeks",second:"Second weekday of the month",business:"Last business day of the month",
    quarter:"First Monday of each quarter",months:"Every three months",weekdays:"Weekdays only"};
  const title=r=>r.rule==="fortnight"?"Every other "+weekdays[r.weekday]:r.rule==="second"?
    "Second "+weekdays[r.weekday]+" of each month":labels[r.rule];
  const destination=r=>r.slot==="note2"?"To do":"Focus";
  const keyOK=id=>/^[a-zA-Z0-9_-]{1,100}$/.test(id)&&!Object.hasOwn(Object.prototype,id);
  function load(s,v){
    const raw=v.tools13||{},routines={},pins={};
    for(const [id,r] of Object.entries(raw.routines||{})) {
      if(!keyOK(id)||!r||typeof r.text!=="string"||!r.text.trim()||!["priority","note2"].includes(r.slot)||
        !Object.hasOwn(labels,r.rule)||!Number.isInteger(r.weekday)||!weekdays[r.weekday]||
        !valid(r.start)||!valid(r.until)||r.start>r.until)continue;
      routines[id]={...r,holidays:r.holidays===true,vacations:r.vacations===true};
    }
    for(const [id,on] of Object.entries(raw.pins||{}))if(on===true&&keyOK(id))pins[id]=true;
    s.tools13={routines,pins};
  }

  // UTC day arithmetic keeps weekdays stable over daylight-saving changes.
  // A calendar quarter begins in January, April, July or October. A three-
  // month anniversary keeps the original day, clamping only short months.
  function schedule(r,settings={}) {
    if(!r||!valid(r.start)||!valid(r.until)||!Object.hasOwn(labels,r.rule))return [];
    const start=date(r.start),end=date(r.until),out=[];
    const weekday=d=>d.getUTCDay()>0&&d.getUTCDay()<6;
    const business=d=>weekday(d)&&!A.isPublic(d);
    const first=(r.weekday-start.getUTCDay()+7)%7;
    for(let d=start;d<=end;d=D.add(d,1)){
      const m=d.getUTCMonth(),dom=d.getUTCDate(),y=d.getUTCFullYear(),next=(y-start.getUTCFullYear())*12+m-start.getUTCMonth();
      switch(r.rule){
        case "fortnight":if(((d-start)/day-first)%14!==0)continue;break;
        case "second":if(d.getUTCDay()!==r.weekday||dom<8||dom>14)continue;break;
        case "business":{
          if(!business(d))continue;
          let check=D.add(d,1);
          while(check.getUTCMonth()===m&&!business(check))check=D.add(check,1);
          if(check.getUTCMonth()===m)continue;
          break;
        }
        case "quarter":if(m%3||d.getUTCDay()!==1||dom>7)continue;break;
        case "months":if(next%3||dom!==Math.min(start.getUTCDate(),D.date(y,m+1,0).getUTCDate()))continue;break;
        case "weekdays":if(!weekday(d))continue;break;
      }
      if((r.holidays&&A.isPublic(d))||(r.vacations&&A.isVacation(d,settings)))continue;
      out.push(D.key(d));
    }
    return out;
  }
  function compile(r,dates){
    const weekly=r.slot==="note2";
    const list=weekly?[...new Set(dates.map(d=>D.key(D.monday(date(d)))))]:dates;
    if(!list.length)return;
    const keys=list.map(id=>id+"/"+r.slot);
    const plan={key:keys[0],tasks:[r.text],repeat:"Never"};
    if(list.length>1){
      plan.repeat=weekly||list.every(d=>date(d).getUTCDay()===date(list[0]).getUTCDay())?"Weekly":"Daily";
      plan.detail={until:list.at(-1)};
      plan.selection=keys.map(key=>({key,action:"schedule13"}));
    }
    return {plan,list};
  }

  // SQLite IDs can differ across devices. Match public writing by slot, its
  // shared timestamp and a short text discriminator for same-batch items.
  // Neither entry text nor journal contents go into the pin preferences.
  function pinKey(r){
    if(r.vacation)return "vac-"+r.key.slice(0,10);
    let n=0;
    for(const c of r.text||"")n=(Math.imul(n,31)+c.codePointAt(0))>>>0;
    return r.key.replace(/[/:]/g,"-")+"-"+(r.since||0)+"-"+n;
  }
  const count=(today,id)=>Math.round((date(id)-today)/day);
  const remaining=n=>n<0?"Underway":n===0?"Today":n===1?"1 day":n+" days";
  function badge(st,r){
    if(!st?.settings?.tools13||st.pdf||!r?.key||r.locked||r.detail?.private||r.done||r.carried||
      !(r.vacation||(r.detail?.countdown??r.eventKind))||!st.settings.tools13.pins[pinKey(r)])return null;
    const n=count(st.today||D.localDate(),r.key.slice(0,10));
    return n<0?null:{n,label:remaining(n)};
  }

  function attach(api){
    const {ui,state,sheet,request,openSheet,closeSheet,showError}=api;
    const {settings:s,entryRow,primary,btn,menu,persist}=ui;
    const q=sel=>sheet.querySelector(sel);
    const panel=(title,html,back=menu)=>openSheet(title,'<div class="q-inner t13">'+html+'</div>',back,"panel");
    const tick=(id,label,checked)=>'<label class="t13-check"><input type="checkbox" id="'+id+'" '+(checked?"checked":"")+'>'+esc(label)+'</label>';
    const aux=(name,label)=>btn("t13/"+name,label,"q-secondary");
    const today=()=>D.key(D.localDate());
    const defaults=()=>{
      const start=today()>=D.key(state.start)&&today()<=D.key(D.add(state.start,6))?D.localDate():state.start;
      const last=D.add(D.date(start.getUTCFullYear()+1,start.getUTCMonth(),start.getUTCDate()),-1);
      return {slot:"priority",text:"",start:D.key(start),until:last.getUTCFullYear()>2099?"2099-12-31":D.key(last),
        rule:"fortnight",weekday:5,holidays:true,vacations:true};
    };
    let current=null,formValues,proposed,choices;
    function routines(){
      const items=Object.entries(s.tools13.routines);
      panel("Flexible routines",'<p>Schedule a Focus item on each matching day, or add one To do to each matching week.</p>'+
        primary("t13/new","New routine")+
        (items.length?'<h3>Saved routines</h3><div class="q-list">'+items.map(([id,r])=>
          entryRow("t13/edit/"+id,r.slot==="priority"?"today":"todo",r.text,title(r)+" · "+destination(r))).join("")+"</div>":"")+
        '<small>Reuse a saved routine for a new date range. Previously scheduled entries stay where you put them.</small>'+
        entryRow("taskTemplates","todo","Task templates","Create several tasks at once"));
    }
    function edit(id,values){
      current=id;proposed=null;
      const r=values||s.tools13.routines[id]||defaults();
      const opts=(items,value)=>Object.entries(items).map(([k,t])=>'<option value="'+k+'" '+(String(value)===k?"selected":"")+'>'+esc(t)+'</option>').join("");
      const input=(name,caption)=>'<label>'+caption+'<input id="t13-'+name+'" type="date" min="2026-12-21" max="2099-12-31" required value="'+r[name]+'"></label>';
      panel(id?"Reuse routine":"New routine",'<label>Task<input id="t13-text" autocomplete="off" maxlength="240" value="'+esc(r.text)+'" placeholder="e.g. Review invoices"></label>'+
        '<label>Add to<select id="t13-slot">'+opts({priority:"Focus",note2:"Weekly To do"},r.slot)+'</select></label>'+
        '<label>Repeat<select id="t13-rule">'+opts(labels,r.rule)+'</select></label>'+
        '<label id="t13-which">Day<select id="t13-weekday">'+opts(weekdays,r.weekday)+'</select></label>'+
        '<div class="t13-dates">'+input("start","Start")+input("until","Last day")+'</div><small id="t13-summary" role="status"></small>'+
        tick("t13-holidays","Skip public holidays",r.holidays)+tick("t13-vacations","Skip vacations",r.vacations)+
        '<small>Dates use today’s holiday and vacation settings. Later changes won’t move scheduled tasks. The last business day excludes weekends and public holidays.</small>'+
        primary("t13/preview","Preview dates")+aux("save",id?"Update saved routine":"Save for reuse")+
        (id?aux("forget","Remove saved routine"):""),routines);
      let holidayChoice=r.holidays;
      const holiday=q("#t13-holidays");
      const update=()=>{
        const rule=q("#t13-rule").value;
        q("#t13-which").hidden=!["fortnight","second"].includes(rule);
        if(!holiday.disabled)holidayChoice=holiday.checked;
        holiday.disabled=rule==="business";
        holiday.checked=holiday.disabled||holidayChoice;
        q("#t13-until").min=q("#t13-start").value||"2026-12-21";
        q("#t13-summary").textContent=title({rule,weekday:+q("#t13-weekday").value})+
          (q("#t13-slot").value==="note2"?" · Once per Monday-based list":" · Each selected day");
      };
      q(".t13").onchange=update;update();
    }
    function values(){
      const value=k=>q("#t13-"+k).value;
      const r={text:value("text").trim(),slot:value("slot"),rule:value("rule"),weekday:+value("weekday"),
        start:value("start"),until:value("until"),holidays:q("#t13-holidays").checked,vacations:q("#t13-vacations").checked};
      const limit=r.slot==="priority"?80:240;
      if(!r.text||r.text.length>limit){showError("Write a task of 1 to "+limit+" characters.");return;}
      if(!valid(r.start)||!valid(r.until)||r.until<r.start){showError("Choose a valid start and last day in your diary.");return;}
      return r;
    }
    async function preview(){
      const r=values();
      if(!r)return;
      formValues=r;
      const dates=schedule(r,s),compiled=compile(r,dates);
      if(!compiled)return showError("No dates match. Change the range or check the days you chose to skip.");
      const {plan,list}=compiled;
      const response=await request({op:"previewTasks",...plan},false);
      if(!response)return;
      if(!response.taskPreview?.length)return showError("Preview unavailable. Reopen the diary to try again.");
      const conflict=response.taskPreview[0].conflict;
      proposed=conflict?null:plan;
      const weekly=r.slot==="note2";
      panel("Preview routine",'<h3>'+esc(r.text)+'</h3><p>'+esc(title(r))+" · "+destination(r)+'</p>'+
        '<strong>'+list.length+(weekly?" weekly list":" date")+(list.length===1?"":"s")+'</strong>'+
        (list.length>1?'<small>Saved as one repeating task. Dates outside this preview stay clear.</small>':"")+
        (weekly?'<small>The first eligible day in each week puts the task on that week’s Monday list.</small>':"")+
        '<div class="t13-preview" tabindex="0" aria-label="Scheduled dates"></div>'+
        (conflict?'<p role="status">Already scheduled on '+stamp(conflict)+'. Change your dates to avoid duplicating this task.</p>':
          primary("t13/apply","Add to diary"))+aux("back","Change dates"),()=>edit(current,r));
      let i=0;
      const container=q(".t13-preview");
      function more(){
        container.querySelector("button")?.remove();
        const end=Math.min(i+60,list.length);
        while(i<end){
          const line=document.createElement("div");
          line.textContent=(weekly?"Week of ":"")+stamp(list[i++]);
          container.append(line);
        }
        if(i<list.length){
          const b=document.createElement("button");b.type="button";b.textContent="More dates";b.onclick=more;container.append(b);
        }
      }
      more();
    }
    async function apply(){
      if(!proposed)return;
      const p=proposed;
      if(!await request({op:"applyTasks",...p}))return;
      proposed=null;
      const start=p.key.slice(0,10);
      if(p.key.endsWith("/note2")){state.reviewWeek=start;state.listsCollapsed=false;}
      ui.navigate(date(start),p.key.endsWith("/note2")?state.side:undefined);
      ui.recovery.showBar();
    }
    function countdowns(){
      const now=D.localDate();
      choices=ui.planning.upcoming(D.key(now)).filter(r=>!r.locked&&!r.detail?.private);
      panel("Weekly countdowns",'<p>Choose a date to show days remaining beside its entry on the weekly spread.</p>'+
        (choices.length?'<div class="q-list">'+choices.map((r,i)=>{
          const id=r.key.slice(0,10);
          return '<label class="t13-check"><input type="checkbox" data-count13="'+i+'" '+(s.tools13.pins[pinKey(r)]?"checked":"")+'><span>'+
            esc(r.text)+'<small>'+stamp(id)+(r.key.includes(":")?" · "+r.key.slice(11):"")+" · "+remaining(count(now,id))+'</small></span></label>';
        }).join("")+"</div>"+primary("t13/show","Save countdowns"):"")+
        '<small>Turn on Show in Countdowns in an appointment or Focus item to add it here. Special dates and vacations appear automatically. Private writing stays off this list.</small>'+
        entryRow("events","today","Special dates","Add a birthday or anniversary")+
        entryRow("holiday","vacation","Holidays & vacation","Mark time away"));
    }
    async function handle(path){
      const [,part,id]=path.split("/");
      if(!s.tools13)load(s,{});
      switch(part){
        case "routines":return routines();
        case "new":return edit(null);
        case "edit":if(Object.hasOwn(s.tools13.routines,id))return edit(id);return;
        case "preview":return preview();
        case "back":return edit(current,formValues);
        case "apply":return apply();
        case "save":{
          const r=values();if(!r)return;
          const name=current||"r"+Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,"0")).join("");
          s.tools13.routines[name]=r;
          if(await persist(null))routines();
          return;
        }
        case "forget":return panel("Remove saved routine?","<p>Entries already scheduled stay in your diary.</p>"+
          primary("t13/remove","Remove routine")+aux("backToEdit","Cancel"),()=>edit(current));
        case "backToEdit":return edit(current);
        case "remove":delete s.tools13.routines[current];if(await persist(null))routines();return;
        case "countdowns":return countdowns();
        case "show":{
          for(const input of sheet.querySelectorAll("[data-count13]")){
            const k=pinKey(choices[+input.dataset.count13]);
            if(input.checked)s.tools13.pins[k]=true;
            else delete s.tools13.pins[k];
          }
          if(await persist(null))closeSheet();
        }
      }
    }
    return {handle};
  }
  return {attach,schedule,compile,load,badge,pinKey};
})();
