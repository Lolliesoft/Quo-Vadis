// Iteration 7 extends the existing diary, appointments and calendar import.
// Each operation is explicit. Previewing a date or a calendar never writes it.
globalThis.Plan7=(()=>{
  const D=DiaryDates, key=D.key;
  const date=s=>new Date(s+"T00:00:00Z");
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  const time=m=>Planning6.clock(m);
  const calendarLength=r=>r.duration??Planning6.defaultLength(r.key.slice(11));
  function calendarFits(item,rows,cache,old) {
    const [day,slot]=item.key.split("/");
    const from=minutes(slot),until=from+calendarLength(item);
    if(!cache.has(day))cache.set(day,Planning6.appointments(day,rows));
    return until<=1440 && !cache.get(day).some(r=>{
      if(old && r.id===old.id)return false;
      const start=minutes(r.key.slice(11));
      return start<until && from<start+calendarLength(r);
    });
  }
  const valid=s=>typeof s==="string"&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(+date(s))&&key(date(s))===s;
  const colour=s=>typeof s==="string"&&/^#[\da-f]{6}$/i.test(s);
  const layerTypes=[
    ["vacation","Vacations","#018876"],["holiday","Public holidays","#119990"],
    ["birthday","Birthdays","#b5437f"],["important","Important appointments","#cc6912"],
    ["medical","Health appointments","#045caf"],["milestone","Anniversaries and milestones","#8951bd"],
    ["custom","Personal dates","#397c58"]
  ];
  function clean(input){
    const goals={}, layers={}, custom=[];
    for(const [k,v] of Object.entries(input?.goals||{})){
      if(valid(k)&&Array.isArray(v)) goals[k]=v.slice(0,3).filter(g=>typeof g==="string").map(g=>g.slice(0,120));
    }
    for(const [k] of layerTypes) if(input?.layers?.[k]===false) layers[k]=false;
    if(Array.isArray(input?.custom)) for(const x of input.custom) {
      if(valid(x?.day)&&typeof x.name==="string"&&colour(x.colour)) custom.push({day:x.day,name:x.name.slice(0,80),colour:x.colour});
    }
    return {goals,layers,custom};
  }
  const visible=(st,k)=>st.settings?.plan7?.layers?.[k]!==false;
  const age=r=>{
    if(!["Birthday","Anniversary"].includes(r.eventKind)||!r.detail?.originYear)return "";
    const n=Number(r.key.slice(0,4))-r.detail.originYear;
    return n<0?"":" · "+(r.eventKind==="Birthday"?"Age "+n:n+(n===1?" year":" years"));
  };
  const markers=(st,id,x,y,w,h)=>st.markDates7?.(id,x,y,w,h)||"";

  // The date and numeric choices are always displayed before the user saves.
  // An ambiguous 12-hour clock never silently picks morning or evening.
  function parse(text,anchor){
    let rest=text.trim(), duration=30, lead=null, at="", day="", issue="";
    const words={one:1,a:1,an:1,two:2,three:3,four:4,half:.5,five:5,ten:10,fifteen:15,twenty:20,thirty:30,forty:40};
    const amount=(n,unit)=>(words[n.toLowerCase()]??Number(n))*({m:1,h:60,d:1440,w:10080})[unit[0].toLowerCase()];
    function take(regex) {
      const m=rest.match(regex);
      if(m)rest=rest.slice(0,m.index)+" "+rest.slice(m.index+m[0].length);
      return m;
    }
    const alert=take(/\b(?:remind me|alert me|reminder)\s+(?:the\s+)?(?:(\d+|\w+)\s+)?(minutes?|mins?|hours?|days?|weeks?)\s+(?:before|earlier|prior)\b/i);
    if(alert) {
      lead=amount(alert[1]||"1",alert[2]);
      if(!Number.isInteger(lead)||lead<0||lead>10080) {issue="Choose the reminder manually.";lead=null;}
    }else if(take(/\bremind me (?:at the start|on time)\b/i))lead=0;
    else if(/\b(?:remind me|alert me)\b/i.test(rest))issue="Check the reminder manually.";
    const length=take(/\bfor\s+(\d+(?:\.\d+)?|\w+)\s*(?:an\s+)?(hours?|hrs?|minutes?|mins?)\b/i);
    if(length){
      duration=amount(length[1],length[2]);
      if(!Number.isInteger(duration)||duration<1||duration>1140) {issue="Choose a duration in whole minutes.";duration=0;}
    }
    const when=take(/\b(?:on\s+)?(today|tomorrow|20\d\d-\d\d-\d\d|(?:this |next )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))\b/i);
    if(when){
      const d=when[1].toLowerCase();
      if(d==="today"||d==="tomorrow") day=key(D.add(anchor,d==="tomorrow"?1:0));
      else if(/^\d/.test(d))day=valid(d)?d:"";
      else{
        const wd=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"].indexOf(d.split(" ").pop());
        const n=(wd-anchor.getUTCDay()+7)%7;
        day=key(D.add(anchor,n===0&&d.startsWith("next ")?7:n));
      }
    }
    const clock=take(/\b(?:at\s+)?(\d{1,2})(?::(\d\d))?\s*(a\.?m|p\.?m)\.?(?=\s|[.,!]|$)|\b(?:at\s+)?(\d{1,2}):(\d\d)\b|\bat\s+(\d{1,2}|noon)\b/i);
    if(clock){
      const half=clock[3]?.[0].toLowerCase();
      const h=Number(clock[1]||clock[4]||clock[6]), m=Number(clock[2]||clock[5]||0);
      if(clock[6]?.toLowerCase()==="noon")at="12:00";
      else if(!half&&h>=1&&h<=12&&!clock[4]?.startsWith("0"))issue="Choose a morning or evening time.";
      else if(h>23||(half&&(h>12||h<1))||m>=60)issue="Check the hour and minute.";
      else{
        const t=(half?h%12+(half==="p"?12:0):h)*60+m;
        if(t<300||t>=1440)issue="Choose a time between 5 am and midnight.";
        else at=time(t);
      }
    }
    const title=rest.replace(/\s+/g," ").replace(/^[\s.,!]+|[\s.,!]+$/g,"");
    if(!day || !at || !title) issue=issue||"Complete the appointment title, date and time.";
    return {day,at,title,duration,lead,issue};
  }

  function attach(api,reviewItems) {
    const {items,ui,state,request,openSheet,closeSheet,sheet,editor,revealTime,first,last,showError}=api;
    const {settings,rows,navigate,entryRow,btn,icon}=ui;
    const P=Paper,esc=P.escape;
    const $=s=>sheet.querySelector(s);
    const all=s=>[...sheet.querySelectorAll(s)];
    const data=()=>settings.plan7??={};
    const min=key(first),max=key(D.add(last,6));
    const inside=id=>valid(id)&&id>=min&&id<=max;
    const archived=k=>DiaryRefill.isArchived(settings,k);
    const panel=(title,body,back=ui.menu)=>openSheet(title,'<div class="q-inner q5 p7">'+body+'</div>',back,"panel");
    const group=html=>'<div class="q5-group">'+html+'</div>';
    const dayInput=(id,value)=>`<input required type="date" id="${id}" value="${value}" min="${min}" max="${max}">`;
    const pretty=id=>P.label(date(id))+" · "+id.slice(0,4);
    const button=(id,label,cls="q-secondary")=>`<button type="button" class="${cls}" id="${id}">${label}</button>`;
    const mday=d=>key(D.monday(date(d)));
    const weekIds=start=>Array.from({length:7},(_,i)=>key(D.add(start,i)));
    const durationLabel=n=>n===0?"None":(n>=60?Math.floor(n/60)+" h ":"")+(n%60?n%60+" min":"");
    const options=(ns,n,fmt)=>ns.map(v=>`<option value="${v}" ${n===v?"selected":""}>${fmt(v)}</option>`).join("");
    const grid=Planning6.times();
    const appointments=id=>Planning6.appointments(id,rows);
    const free=(list,from,until)=>!list.some(r=>{
      const start=minutes(r.key.slice(11));
      return from<start+(r.duration||30)&&start<until;
    });
    function view(r) {
      const [id,slot]=r.key.split("/");
      navigate(date(id));
      editor(id,slot,r);
    }
    function glance(){
      const ids=weekIds(state.start), start=ids[0], tasks=reviewItems(state.start);
      const journal=window.DiaryJournalLocked===true?[]:(settings.pages||[]).filter(p=>p?.kind==="journal"&&!p.deleted&&!p.deletedAt&&ids.includes(p.day));
      const birthdays=[];
      for(let i=0;i<30;i++){
        const id=key(D.add(state.start,i));
        if(id<=max)birthdays.push(...rows(id+"/priority").filter(r=>r.eventKind==="Birthday"));
      }
      const list=c=>tasks.filter(x=>x.c===c).map(x=>x.row);
      const groups=[
        ["Appointments",ids.flatMap(appointments)],
        ["Focus items",list(0),true],["To do",list(3),true],
        ["Carried forward",tasks.filter(x=>x.row.carried).map(x=>x.row)],
        ...(window.DiaryJournalLocked===true?[]:[["Days journalled",[...new Map(journal.map(p=>[p.day,p])).values()]]]),
        ["Birthdays · 30 days",birthdays]
      ];
      const goals=data().goals?.[start]||[];
      panel("My Week at a Glance",`<h3>Week ${D.week(state.start)} · ${ui.range(state.start)}</h3>
        <div class="p7-grid">${groups.map(([label,items,done],i)=>
          `<button data-g7="${i}" type="button"><b>${done?items.filter(r=>r.done).length+" / ":""}${items.length}</b><span>${label}</span></button>`).join("")}</div>
        <h3>Weekly goals</h3>
        <form id="p7-goals">${[0,1,2].map((n)=>`<label><span>${n+1}</span><input type="text" aria-label="Goal ${n+1}" maxlength="120" value="${esc(goals[n]||"")}" ${archived(start)?"readonly":""}></label>`).join("")}
        ${archived(start)?"":'<button class="q-secondary">Save goals</button>'}<small role="status"></small></form>
        ${entryRow("weeklyReview","done","Weekly review","Complete or carry tasks")}
        ${entryRow("free7","clock","Find free time","Include preparation and travel")}`);
      $("#p7-goals").onsubmit=async e=>{
        e.preventDefault();
        if(archived(start))return;
        const values=all("#p7-goals input").map(el=>el.value.trim());
        const goals=data().goals??={};
        if(values.some(Boolean))goals[start]=values;else delete goals[start];
        if(await ui.persist(null)) $("#p7-goals [role=status]").textContent="Goals saved";
      };
      for(const el of all("[data-g7]"))el.onclick=()=>{
        const [label,list]=groups[+el.dataset.g7];
        panel(label,group(list.map((r,i)=>r.kind==="journal"?
          entryRow("journal/"+r.day,"pen",pretty(r.day),"Daily journal"):
          entryRow("v7/"+i,r.done?"done":"week",r.text,pretty(r.key.slice(0,10))+
            (r.key.includes(":")?" · "+r.key.slice(11):"")+age(r)+(r.carried?" · Carried":""))
          ).join("")||"<p>No entries in this group.</p>"),glance);
        for(const b of all('[data-action^="v7/"]')){
          const row=list[+b.dataset.action.split("/")[1]];
          b.removeAttribute("data-action");b.onclick=()=>view(row);
        }
      };
    }
    function finder(text="",chosenDay=""){
      const today=key(D.localDate()), days=weekIds(state.start);
      const day=chosenDay||((days.includes(today)&&today)||days[0]);
      const num=(name,id,limit,val,initial=0)=>`<label>${name}<select id="p7-${id}">${options(
        Array.from({length:limit-initial+1},(_,i)=>(i+initial)*15),val,durationLabel)}</select></label>`;
      panel("Find free time",`<form id="p7-search">
        <label>Appointment<input id="p7-title" required maxlength="80" value="${esc(text)}" placeholder="Title"></label>
        <label>Day${dayInput("p7-start",day)}</label>
        <div class="p7-fields">${num("Duration","length",76,30,1)}
        <label>Start no earlier than<select id="p7-from">${options(grid,"08:00",x=>x)}</select></label>
        ${num("Prepare before","prep",16,0)}${num("Travel after","travel",16,0)}</div>
        <button class="q-primary">Find available times</button></form>
        <div id="p7-open"></div>`);
      const results=$("#p7-open");
      $("#p7-search").oninput=()=>results.replaceChildren();
      $("#p7-search").onsubmit=e=>{
        e.preventDefault();
        const id=$("#p7-start").value, earliest=minutes($("#p7-from").value), duration=+$("#p7-length").value;
        const prepMinutes=+$("#p7-prep").value,travelMinutes=+$("#p7-travel").value;
        if(archived(id))return showError("Choose a date outside the archive.");
        const current=appointments(id), slots=grid.filter(t=>{
          const at=minutes(t), start=at-prepMinutes, end=at+duration+travelMinutes;
          return at>=earliest&&start>=300&&end<=1440&&free(current,start,end);
        });
        results.innerHTML=slots.length?`<h3>${pretty(id)}</h3><p>Choose an appointment start time.</p>
          <div class="p7-times">${slots.map(t=>`<button type="button">${t}</button>`).join("")}</div><div id="p7-book"></div>`:
          "<p>No time fits. Try an earlier start, another day or a shorter duration.</p>";
        for(const b of all(".p7-times button"))b.onclick=()=>{
          const at=minutes(b.textContent), title=$("#p7-title").value.trim();
          const lines=[[at-prepMinutes,at,"Prepare"],[at,at+duration,title],[at+duration,at+duration+travelMinutes,"Travel"]];
          $("#p7-book").innerHTML=group(lines.filter(([a,z])=>a!==z).map(([a,z,name])=>`<p><b>${time(a)} – ${time(z)}</b> · ${esc(name)}</p>`).join(""))+button("p7-confirm","Book these times","q-primary");
          $("#p7-confirm").scrollIntoView({block:"nearest"});
          $("#p7-confirm").onclick=async()=>{
            if(await request({op:"freeBooking",key:id+"/"+time(at),text:title,duration,prepMinutes,travelMinutes})){
              navigate(date(id)); revealTime(time(at-prepMinutes));api.draw();
            }
          };
        };
        results.scrollIntoView({block:"start"});
      };
    }

    function addEditor(row,k,box){
      const day=k.slice(0,10),weekly=k.includes("/note");
      if($("#q5-kind")){
        const item=$("#q5-kind");
        $("#q5-eventopts").insertAdjacentHTML("afterbegin",`<label id="p7-year-row">Original year · optional<input type="number" min="1" max="${day.slice(0,4)}" inputmode="numeric" id="p7-year" value="${row?.detail?.originYear||""}" placeholder="If known"></label>`);
        const update=()=>{
          const hidden=!["Birthday","Anniversary"].includes(item.value);
          $("#p7-year-row").hidden=hidden;
          $("#p7-year").disabled=hidden;
        };
        item.addEventListener("change",update);update();
      }
      if(!row)return;
      const ext=document.createElement("div");
      ext.className="q6-edit p7-editor";
      ext.innerHTML=`<details><summary>Copy to several dates</summary>
        <div class="q6-options"><small>Copies the saved entry, without its repeat rule.${weekly?" Each date selects its week.":""}</small>
        <label>${weekly?"Week containing":"Date"}<input type="date" id="p7-date" min="${min}" max="${max}" value="${key(D.add(date(day),7))}"></label>
        ${button("p7-pick","Include date")}<div id="p7-list"></div>${button("p7-copy","Copy selected dates","q-primary")}</div></details>`+
        (weekly?button("p7-selection","Schedule selected text"):"");
      box.append(ext);
      if(weekly){
        const note=$("textarea");
        $("#p7-selection").onclick=()=>{
          if(note.value!==row.text)return showError("Save your note first to keep your edits.");
          const selected=note.value.substring(note.selectionStart,note.selectionEnd).trim();
          if(!selected)return showError("Highlight the words to use for the appointment first.");
          finder(selected.slice(0,80),day);
        };
      }
      const arr=new Map();
      function update(){
        $("#p7-list").innerHTML=[...arr].map(([id,reason])=>
          `<button type="button" data-drop7="${id}">${esc(pretty(id))} ${reason?"· "+reason:""} ×</button>`).join("");
        const n=[...arr.values()].filter(v=>!v).length;
        $("#p7-copy").hidden=!n;
        $("#p7-copy").textContent="Copy to "+n+(n===1?" date":" dates");
        for(const b of all("[data-drop7]"))b.onclick=()=>{arr.delete(b.dataset.drop7);update();};
      }
      $("#p7-pick").onclick=()=>{
        let id=$("#p7-date").value;
        if(!inside(id))return showError("Choose a valid date.");
        if(weekly)id=mday(id);
        if(arr.size>=90)return showError("Choose up to 90 dates per copy.");
        const target=id+k.slice(10),start=minutes(k.slice(11)),duration=row.duration||30;
        const reason=archived(id)?"Archived":row.detail?.originYear>Number(id.slice(0,4))?"Before original year":
          k.includes(":")?!free(appointments(id),start,start+duration)?"Booked":"":
          rows(target).some(r=>Planning6.itemIdentity(r)===Planning6.itemIdentity(row))?"Already present":"";
        arr.set(id,reason);update();
      };
      $("#p7-copy").onclick=async()=>{
        if($("form [aria-label=Entry], form [aria-label=Note]")?.value!==row.text ||
            ($(".contact-field13 input")?.value.trim()||"")!==Planning6.contactValue(row))
          return showError("Save your new wording first, then copy the saved entry.");
        const tasks=[...arr].filter(([,r])=>!r).map(([id])=>id);
        if(tasks.length&&await request({op:"copyDates",key:k,id:row.id,seriesId:row.seriesId,tasks})){
          navigate(date(tasks[0]));
          if(k.includes(":"))revealTime(k.slice(11));
        }
      };
      update();
    }

    // Rebuild once per rendered year. Read virtual occurrences through the
    // same resolver as the weekly spread to honour repeat limits and exceptions.
    let indexedDays,index;
    state.markDates7=(id,x,y,w,h)=>{
      if(indexedDays!==state.days){
        indexedDays=state.days;
        index=new Map();
        const add=(id,type,name,colour)=>{
          if(!visible(state,type))return;
          if(!index.has(id))index.set(id,new Map());
          const c=colour||layerTypes.find(group=>group[0]===type)[2];
          index.get(id).set(c,name);
        };
        for(const custom of data().custom||[]) add(custom.day,"custom",custom.name,custom.colour);
        const slots=new Set();
        for(const list of items.values())for(const r of list)if(r.priority||r.eventKind||r.detail?.category==="Health"){
          const term=r.key.slice(11);
          if(term==="priority"||term.includes(":"))slots.add(term);
        }
        for(const d of state.days){
          if(d.slice(0,4)!==String(state.year)||d.length!==10)continue;
          for(const t of slots)for(const r of rows(d+"/"+t)){
            if(r.eventKind)add(d,r.eventKind==="Birthday"?"birthday":"milestone",r.text);
            if(t.includes(":")&&r.priority)add(d,"important",r.text);
            if(r.detail?.category==="Health")add(d,"medical",r.text);
          }
        }
      }
      const marks=index.get(id);
      if(!marks)return "";
      const width=Math.max(9,w-92),n=Math.min(marks.size,4);
      return `<g class="p7-marks" pointer-events="none"><title>${esc([...marks.values()].join(", "))}</title>`+
        [...marks.keys()].slice(0,n).map((fill,i)=>
          `<rect x="${x+49+width*i/n}" y="${y+h*.16}" width="${Math.max(width/n-.3,1.8)}" height="${h*.68}" fill="${fill}" rx=".8"/>`).join("")+"</g>";
    };
    function layers(){
      const custom=data().custom||[];
      panel("Year in View layers",`<p>Choose marks for Year in View. Tap a date on the year to open its week.</p>${globalThis.Journal8?.annual(ui.settings,state.year)||""}
        ${group(layerTypes.map(([k,name,c])=>`<label class="q5-choice"><i style="background:${c}"></i><span>${name}</span><input type="checkbox" data-layer7="${k}" ${visible(state,k)?"checked":""}></label>`).join(""))}
        <h3>Personal dates</h3>
        <form id="p7-custom"><label>Label<input maxlength="80" placeholder="New milestone" required id="p7-name"></label>
        <div class="p7-fields"><label>Date${dayInput("p7-day",state.annual&&state.start.getUTCFullYear()!==state.year?
          state.year+(state.half?"-07-01":"-01-01"):key(state.start))}</label>
        <label>Colour<input id="p7-colour" type="color" value="#397c58" required></label></div>
        <button class="q-secondary">Add date</button></form>
        ${group(custom.map((c,i)=>`<div class="q5-choice"><i style="background:${c.colour}"></i><span>${esc(c.name)}<small>${pretty(c.day)}</small></span>
        ${archived(c.day)?"":`<button data-del7="${i}" type="button">Remove</button>`}</div>`).join("")||"<p>Add a coloured date to the year without booking a time.</p>")}
        ${button("p7-year-open","View Year in View","q-primary")}`,state.annual?closeSheet:ui.menu);
      for(const el of all("[data-layer7]"))el.onchange=async()=>{
        (data().layers??={})[el.dataset.layer7]=el.checked;
        if(!await ui.persist(null))el.checked=visible(state,el.dataset.layer7);
      };
      $("#p7-custom").onsubmit=async e=>{
        e.preventDefault();
        const day=$("#p7-day").value,name=$("#p7-name").value.trim();
        if(!name||!inside(day)||day<"2027-01-01"||day>"2099-12-31")return showError("Choose a name and a date from 2027 to 2099.");
        if(archived(day))return showError("This year is archived.");
        if(custom.some(c=>c.name===name&&c.day===day))return showError("That date is already marked.");
        data().custom=[...custom,{day,name,colour:$("#p7-colour").value}].sort((a,b)=>a.day.localeCompare(b.day));
        (data().layers??={}).custom=true;
        if(await ui.persist(null))layers();
      };
      for(const b of all("[data-del7]"))b.onclick=async()=>{
        if(b.textContent==="Remove"){b.textContent="Confirm";return;}
        data().custom=custom.filter((_,i)=>i!==+b.dataset.del7);
        if(await ui.persist(null))layers();
      };
      $("#p7-year-open").onclick=()=>{
        if(!state.annual){state.annual=true;state.half=Number(state.start.getUTCMonth()>=6);}
        state.year=Math.min(2099,Math.max(2027,state.year));closeSheet();api.render();
      };
    }

    function calendar(){
      panel("Check phone calendar",`<p>Read changes from your phone without editing its calendars. Choose calendars and review each change before applying it to your diary.</p>
        <form id="p7-range"><label>From${dayInput("p7-calstart",key(state.start))}</label>
        <label>Through${dayInput("p7-calend",key(D.add(state.start,6)))}</label>
        <button class="q-primary">Read calendars</button></form>`);
      $("#p7-range").onsubmit=async e=>{
        e.preventDefault();
        const start=$("#p7-calstart").value,end=$("#p7-calend").value;
        if(end<start||date(end)-date(start)>365*86400000)return showError("Choose a range up to 12 months.");
        const answer=await request({op:"calendar",source:"phone",start,end},false);
        if(answer)chooseSources(answer,start,end);
      };
    }
    function chooseSources(answer,start,end){
      const sources=answer.calendars||[];
      panel("Choose calendars",group(sources.map(c=>`<label class="q5-choice"><span>${esc(c.name)}</span>
        <input type="checkbox" value="${esc(c.id)}" class="p7-source"></label>`).join("")||
          "<p>No visible calendars found. Check the phone’s calendar settings.</p>")+
          `<p>${start} – ${end}</p>`+(sources.length?button("p7-compare","Compare with diary","q-primary"):""),calendar);
      if($("#p7-compare"))$("#p7-compare").onclick=()=>{
        const ids=new Set(all(".p7-source:checked").map(e=>e.value));
        if(!ids.size)return showError("Choose a calendar.");
        compare(answer,start,end,ids);
      };
    }
    function compare(answer,start,end,ids){
      const changes=[];
      const entries=Array.from(items.values()).flat().filter(r=>r.calendarUid?.startsWith("android:"));
      const relevant=entries.filter(r=>{
        const id=(r.detail?.calendarKey||r.key).slice(0,10);
        return id>=start&&id<=end&&ids.has(r.detail?.calendarId);
      });
      const source=(answer.events||[]).filter(e=>ids.has(e.calendarId));
      const remote=new Map(source.map(e=>[e.uid,e]));
      const imported=new Map(entries.map(r=>[r.calendarUid,r])),seen=new Set();
      const moveId=uid=>uid.split(":")[1];
        const taken=new Set(),booked=new Map();
        const sourceKeys=new Set(["calendarId","calendarKey","calendarText","calendarDuration","calendarLocation","location"]);
      const cleanRow=r=>r.text===r.detail?.calendarText&&r.key===r.detail?.calendarKey&&
          !r.done&&!r.carried&&!r.pinned&&!r.repeat&&!r.ink&&!r.highlight&&!r.eventKind&&
          calendarLength(r)===(r.detail.calendarDuration??Planning6.defaultLength(r.key.slice(11)))&&
          (r.detail.location||"")===(r.detail.calendarLocation||"")&&
          !!r.priority===r.key.endsWith("/priority")&&Object.keys(r.detail).every(k=>sourceKeys.has(k));
      for(const e of source){
        let old=imported.get(e.uid),action="add",reason="";
        if(!old&&!e.series){
          const candidates=relevant.filter(r=>r.detail.calendarId===e.calendarId&&moveId(r.calendarUid)===moveId(e.uid)&&!remote.has(r.calendarUid)&&!seen.has(r.id));
          if(candidates.length===1)old=candidates[0];
        }
        if(old){
          seen.add(old.id);
          action=old.detail?.calendarId?"update":"link";
          if(old.detail?.calendarId&&old.detail.calendarId!==e.calendarId)reason="Different calendar";
            else if(old.key===e.key&&old.text===e.text&&old.calendarUid===e.uid&&
              (e.duration==null||calendarLength(old)===e.duration)&&(e.location==null||(old.detail?.location||"")===e.location)){
            if(action==="update")continue;
          }else if(action==="link"||!cleanRow(old))reason="Keep local changes";
        }
        const [day,slot]=e.key.split("/");
        if(!inside(day)||day<start||day>end||e.text.length>80||(!Planning6.validTime(slot)&&slot!=="priority"))reason="Outside diary limits";
        else if(archived(day)||(old&&archived(old.key)))reason="Archived";
        else if(!reason){
          const claim=slot==="priority"?e.key+":"+e.text.toLowerCase():e.key;
          if(taken.has(claim)||rows(e.key).some(r=>(!old||r.id!==old.id)&&r.text.toLowerCase()===e.text.toLowerCase()))reason="Duplicate";
            if(slot!=="priority"&&action!=="link"&&!calendarFits({...e,duration:e.duration??old?.duration},rows,booked,old))
              reason="Time occupied";
            if(!reason){
              taken.add(claim);
              if(slot!=="priority"&&action!=="link")booked.get(day).push({...e,duration:e.duration??old?.duration});
            }
        }
          changes.push({old,reason,item:{action,key:e.key,text:e.text,calendarId:e.calendarId,calendarUid:e.uid,
            duration:e.duration??old?.detail?.calendarDuration,location:e.location??old?.detail?.calendarLocation,
            existingId:old?.id,previousUid:old?.calendarUid}});
      }
      for(const r of relevant)if(!seen.has(r.id)){
        const reason=answer.skipped?"Incomplete source":archived(r.key)?"Archived":cleanRow(r)?"":"Keep local changes";
        changes.push({old:r,reason,item:{action:"remove",key:r.key,text:r.text,calendarId:r.detail.calendarId,
          calendarUid:r.calendarUid,existingId:r.id,previousUid:r.calendarUid}});
      }
      const words={add:"Add",update:"Update",link:"Track matching event",remove:"Remove local copy"};
        const desc=r=>esc([r.text,r.key.replace("/priority"," · All day").replace("/"," "),
          r.key.includes(":")&&calendarLength(r)+" min",r.location??r.detail?.location].filter(Boolean).join(" · "));
      panel("Review changes",`<p>${start} – ${end} · ${changes.length} to review</p>
        <p>Only checked changes apply. A missing event may have moved outside this range. Removed copies are kept in Recently deleted for 30 days.</p>
        ${answer.skipped?"<p>Android omitted some events. Removals are disabled for this check.</p>":""}
        ${group(changes.map(({item,reason,old},i)=>`<label class="q5-choice"><span><b>${reason?"Conflict · "+reason:words[item.action]}</b>
          <small>${old&&item.action==="update"?desc(old)+" → ":""}${desc(item)}</small></span>
          <input type="checkbox" data-change7="${i}" ${reason?"disabled":""}></label>`).join("")||"<p>No changes found.</p>")}
        ${changes.length?button("p7-apply","Apply selected changes","q-primary"):""}`,()=>chooseSources(answer,start,end));
      if($("#p7-apply"))$("#p7-apply").onclick=async()=>{
        const chosen=all("[data-change7]:checked").map(el=>changes[+el.dataset.change7].item);
        if(!chosen.length)return showError("Select the changes to make in your diary.");
        if(await request({op:"calendarChanges",items:chosen})){closeSheet();api.render();}
      };
    }
    function handle(kind){
      if(kind==="glance7")glance();
      else if(kind==="free7")finder();
      else if(kind==="yearLayers7")layers();
      else if(kind==="calendar7")calendar();
      else return false;
      return true;
    }
    return {handle,addEditor};
  }
  return {attach,clean,visible,age,markers,parse,calendarFits};
})();
