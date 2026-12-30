// The assistant prepares a local draft. Only the last button writes diary rows.
globalThis.Plan13=(()=>{
  const D=DiaryDates, key=D.key, add=D.add, esc=Paper.escape;
  const date=s=>new Date(s+"T00:00:00Z");
  const stamp=d=>Paper.name(d)+" "+d.getUTCDate();
  const hourOptions=[17,18,19,20,21];
  function load(s,v){
    const hour=v.weekPlan13?.hour;
    s.weekPlan13={hour:hourOptions.includes(hour)?hour:0};
    globalThis.Schedule15?.load(s,v);
  }
  const read=(name,def)=>{try{return JSON.parse(localStorage.getItem("pmw13."+name))||def;}catch{return def;}};
  function write(name,value){
    try{localStorage.setItem("pmw13."+name,JSON.stringify(value));return true;}catch{return false;}
  }
  function applyReading(){
    const options=read("reading",{});
    const el=document.documentElement;
    el.classList.toggle("contrast13",!!options.contrast);
    el.classList.toggle("reduced13",!!options.motion);
    el.classList.toggle("large13",!!options.large);
  }
  // Noon nearest the device's local clock. Only forecast points become marks
  // on the spread. There is never placeholder weather on a distant date.
  const cities=[["Calgary",51.05,-114.07],["Edmonton",53.55,-113.49],["Halifax",44.65,-63.57],
    ["Montréal",45.5,-73.57],["Ottawa",45.42,-75.7],["Québec City",46.81,-71.21],["Regina",50.45,-104.62],
    ["St. John’s",47.56,-52.71],["Toronto",43.65,-79.38],["Vancouver",49.28,-123.12],
    ["Victoria",48.43,-123.37],["Winnipeg",49.89,-97.14],["Chicago",41.88,-87.63],
    ["Los Angeles",34.05,-118.24],["Miami",25.76,-80.19],["New York",40.71,-74.01],["Seattle",47.61,-122.33]];
  const condition=s=>/thunder/.test(s)?"Storms":/snow|sleet/.test(s)?"Snow":/rain/.test(s)?"Rain":
    /clearsky|fair/.test(s)?"Fair":/cloud|fog/.test(s)?"Cloudy":"Forecast";
  const symbols={
    Fair:'<circle cx="10" cy="10" r="4"/><path d="M10 1v2m0 14v2M1 10h2m14 0h2M4 4l1 1m10 10 1 1M4 16l1-1M15 5l1-1"/>',
    Cloudy:'<path d="M5 15a4 4 0 1 1 .6-8A5 5 0 0 1 15 8a3.5 3.5 0 1 1 0 7Z"/>',
    Rain:'<path d="M5 12a3 3 0 1 1 0-6 5 5 0 0 1 10 0 3 3 0 0 1 0 6ZM7 15l-1 3m5-3-1 3m5-3-1 3"/>',
    Snow:'<path d="M10 1v18M2 6l16 8M2 14l16-8M7 3l3 3 3-3M7 17l3-3 3 3"/>',
    Storms:'<path d="M12 1 4 12h6l-2 7 8-11h-6Z"/>',
    Forecast:'<path d="M8 12V4a2 2 0 0 1 4 0v8a4 4 0 1 1-4 0Z"/>'
  };
  let config={},cache={},daily=new Map(),fetching=false,retry=0;
  const locationKey=()=>config.lat+","+config.lon;
  function summarise(){
    daily.clear();
    if(!config.enabled||cache.city!==locationKey()||Date.now()-cache.at>36*3600000)return;
    for(const p of cache.points||[]){
      const dt=new Date(p.time),id=key(D.date(dt.getFullYear(),dt.getMonth(),dt.getDate()));
      const distance=Math.abs(dt.getHours()-12);
      if(!Number.isFinite(p.temp)||distance>6||distance>=(daily.get(id)?.distance??99))continue;
      const temp=Math.round(config.f?p.temp*1.8+32:p.temp);
      daily.set(id,{distance,temp,kind:condition(p.symbol||"")});
    }
  }
  function weather(st,d,x,top,w){
    const p=daily.get(key(d));
    if(st.pdf||!st.settings||!p||!config.enabled||Date.now()-cache.at>36*3600000)return "";
    const label=p.kind+" · "+p.temp+"°"+(config.f?"F":"C")+" · MET Norway";
    return '<g class="w13-weather blue" aria-label="'+label+'" transform="translate('+(x+6)+' '+(top+56)+')"><title>'+label+'</title>'+
      '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7">'+symbols[p.kind]+'</g>'+
      '<text x="24" y="16" font-size="17">'+p.temp+'°</text></g>';
  }
  function attach(api){
    const {ui,state,sheet,request,openSheet,closeSheet,draw,showError,first,last}=api;
    const {settings:s,btn,primary,rows,persist,entryRow}=ui;
    const $=q=>sheet.querySelector(q);
    const select=(items,value)=>items.map(([id,title])=>'<option value="'+esc(String(id))+'"'+
      (String(value)===String(id)?" selected":"")+'>'+esc(title)+'</option>').join("");
    const check=(id,title,on)=>'<label class="w13-toggle"><input id="w13-'+id+'" type="checkbox" '+(on?'checked':'')+'>'+title+'</label>';
    function panel(title,body,back=ui.menu){
      openSheet(title,'<div class="q-inner w13">'+body+'</div>',back,"panel");
      const h=$("#sheet-title");
      h.tabIndex=-1;h.focus({preventScroll:true});
    }
    function reading(){
      const opt=read("reading",{});
      panel("Reading & motion",'<p>Choose how menus, editors and the diary appear on this device.</p>'+
        check("large","Larger menu and editor text",opt.large)+check("contrast","Stronger contrast and page rules",opt.contrast)+
        check("motion","Reduce motion",opt.motion)+primary("w13/saveRead","Apply to this device")+
        entryRow("reading7","search","Magnify the week","Zoom into the diary paper"));
    }
    function saveRead(){
      if(!write("reading",Object.fromEntries(["large","contrast","motion"].map(k=>[k,$("#w13-"+k).checked]))))
        return showError("Unable to save display options on this device.");
      applyReading();ui.menu();
    }
    function report(){
      const el=$("#w13-status");
      if(el)el.textContent=!config.enabled?"Weather is off.":fetching?"Updating forecast…":
        (retry>Date.now()?"Offline or unavailable. ":"")+(daily.size?"Last updated "+new Date(cache.at).toLocaleString()+".":"No forecast to show yet.");
    }
    async function refresh(){
      if(!config.enabled||document.hidden||fetching||navigator.onLine===false||
        retry>Date.now()||cache.city===locationKey()&&cache.expires>Date.now())return scheduleForecast();
      const city=locationKey();
      fetching=true;report();
      try{
        const v=await window.DiaryNative.request({op:"weather13",enabled:true,lat:config.lat,lon:config.lon,
          modified:cache.city===city?cache.modified:null});
        if(!config.enabled||city!==locationKey())return;
        if(!v?.ok||(!v.unchanged&&!Array.isArray(v.points)))throw Error();
        cache={...(v.unchanged?cache:v),city,at:Date.now(),expires:v.expires};
        retry=0;write("forecast",cache);summarise();draw();
      }catch{retry=Date.now()+30*60000;}
      finally{fetching=false;report();scheduleForecast();if(config.enabled&&city!==locationKey())refresh();}
    }
    function weatherPanel(){
      panel("Weather strip",'<p>Show the forecast near noon in each day heading, using this device’s clock. Dates outside the forecast stay clear.</p>'+
        '<label>Location<select id="w13-city">'+select([["off","Off"],...cities.map(c=>[c[0],c[0]]),["custom","Other coordinates"]],config.enabled?config.name:"off")+'</select></label>'+
        '<div id="w13-position"><label>Latitude<input type="number" id="w13-lat" step="0.01" min="-90" max="90"></label>'+
        '<label>Longitude<input type="number" id="w13-lon" step="0.01" min="-180" max="180"></label></div>'+
        '<label>Temperature<select id="w13-unit">'+select([["c","Celsius · °C"],["f","Fahrenheit · °F"]],config.f?"f":"c")+'</select></label>'+
        '<small>Turning this on sends your approximate coordinates and IP address to MET Norway. No GPS or diary entries are used. The location and forecast stay out of sync and backups.</small>'+
        primary("w13/saveWeather","Save on this device")+'<small role="status" id="w13-status"></small>'+
        '<small>Daily summaries adapted from MET Norway Locationforecast · api.met.no · CC BY 4.0<br>creativecommons.org/licenses/by/4.0/</small>');
      const picker=$("#w13-city");
      picker.onchange=()=>{$("#w13-position").hidden=picker.value!=="custom";};
      if(config.name==="custom"){ $("#w13-lat").value=config.lat;$("#w13-lon").value=config.lon; }
      picker.onchange();report();
    }
    function saveWeather(){
      const name=$("#w13-city").value;
      const [,lat,lon]=cities.find(c=>c[0]===name)||[null,$("#w13-lat").valueAsNumber,$("#w13-lon").valueAsNumber];
      if(name!=="off"&&!(Math.abs(lat)<=90&&Math.abs(lon)<=180))return showError("Enter a latitude from −90 to 90 and longitude from −180 to 180.");
      const next=name==="off"?{}:{enabled:true,name,lat:+lat.toFixed(2),lon:+lon.toFixed(2),f:$("#w13-unit").value==="f"};
      if(!write("weather",next))return showError("Unable to store this setting on your device.");
      config=next;
      if(!config.enabled||cache.city!==locationKey()){cache={};write("forecast",{});retry=0;}
      summarise();draw();closeSheet();refresh();
    }

    let draft;
    const privateRow=r=>r.locked||r.detail?.private;
    function start(day,previous=null){
      const source=day?D.monday(date(day)):state.start;
      if(!(source>=first&&source<last))return panel("Plan next week","<p>Choose a week with another Monday in your diary.</p>");
      const next=add(source,7),tasks=[],done=[];
      for(let i=0;i<7;i++){
        const d=add(source,i);
        const categories=[["priority",Paper.name(d)+" · Focus"]];
        if(!i)categories.push(...DiaryDecor.sectionChoices().map(([slot,title])=>[slot,globalThis.Organise14?.name(state,+slot[4])||title]));
        for(const [slot,title] of categories)for(const r of rows(key(d)+"/"+slot)){
          if(r.eventKind||r.carried||privateRow(r))continue;
          if(r.done){done.push(r);continue;}
          const already=rows(key(add(d,7))+r.key.slice(10)).some(q=>!privateRow(q)&&
            Planning6.itemIdentity(q)===Planning6.itemIdentity(r)&&q.id!==r.id&&q.seriesId!==r.id);
          tasks.push({r,title,action:"leave",already});
        }
      }
      if(previous){
        const choices=new Map(previous.tasks.map(t=>[t.r.key+"/"+(t.r.id||t.r.seriesId),t.action]));
        for(const t of tasks){
          const choice=choices.get(t.r.key+"/"+(t.r.id||t.r.seriesId));
          if(choice&&!(t.already&&choice==="carry"))t.action=choice;
        }
      }
      draft={source,next,tasks,done,focus:previous?.focus||Array(7).fill("")};
      step(0);
    }
    const clock=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
    function lookAhead(next){
      const bills=Diary9.occurrences(s.money9?.rows||[],key(next),key(add(next,6))).filter(x=>x.r.kind!=="pay"&&!x.paid);
      return Array.from({length:7},(_,i)=>{
        const day=add(next,i),id=key(day);
        const {away,off,free:windows}=Schedule15.availability(day,rows,s);
        const agenda=[],free=[];
        for(const r of rows(id+"/priority")){
          if(!privateRow(r)&&!r.done&&!r.carried)agenda.push([r.eventKind||"Focus",r.text]);
        }
        for(const [from,to] of windows)if(to-from>=30)free.push(clock(from)+"–"+clock(to));
        for(const {row:r} of Schedule9.dayLayout(id,rows).lanes.values())
          agenda.push([r.key.slice(11),privateRow(r)?"Busy":r.text]);
        for(const bill of bills.filter(b=>b.d===id))agenda.push(["Payment",bill.r.name]);
        return {day,id,agenda,away,off,free};
      });
    }
    const line=(title,text)=>'<div class="w13-line"><b>'+esc(title)+'</b><span>'+esc(text)+'</span></div>';
    function agendaRow({day,agenda,away,off,free},i){
      return '<section class="w13-page"><h3>'+stamp(day)+(away?" · Vacation":off?" · Day off":"")+'</h3>'+
        agenda.map(([title,text])=>line(title,text)).join("")+
        (!away&&!off?'<small>'+(free.length?"Free "+free.join(" · "):"No open half hour during work hours")+'</small>':"")+
        '<input data-focus13="'+i+'" type="text" aria-label="New Focus for '+stamp(day)+'" maxlength="80" placeholder="Add a Focus…" value="'+esc(draft.focus[i])+'"></section>';
    }
    function changes(){
      const {tasks,focus,next}=draft;
      const chosen=tasks.filter(t=>t.action!=="leave");
      const additions=focus.map((text,i)=>({key:key(add(next,i))+"/priority",text:text.trim()})).filter(f=>f.text);
      return {chosen,additions};
    }
    function step(i){
      const {source,next,tasks,done}=draft,{chosen,additions}=changes();
      const title=["Review this week","Shape next week","Check your plan"][i];
      const week=i?next:source;
      let content='<header class="w13-head"><small>STEP '+(i+1)+' OF 3 &nbsp; / &nbsp; WEEK '+D.week(week)+'</small>'+
        '<strong>'+ui.range(week)+' '+add(week,3).getUTCFullYear()+'</strong>'+
        '<div aria-hidden="true">'+[0,1,2].map(n=>'<i class="'+(n<=i?"active":"")+'"></i>').join("")+'</div></header>';
      if(i===0){
        const frequent=tasks.filter(t=>t.r.detail?.trail?.length>=2).length;
        content+='<div class="w13-summary"><strong>'+done.length+' completed</strong><span> · '+tasks.length+' open</span></div>'+
          (api.schedule15?entryRow("w13/schedule","clock","Plan my time",frequent?
            frequent+" carried repeatedly · Schedule now or defer with Carry":"Find a time for unfinished items next week"):"")+
          (api.reviewInbox14?entryRow("w13/inbox","pen","Review inbox",(s.organise9?.inbox?.length||0)+" to sort · File for next week"):"")+
          (done.length?'<details><summary>What you finished</summary>'+done.map(r=>'<p>'+esc(r.text)+'</p>').join("")+'</details>':"")+
          '<p>Carry an item to the same day next week or mark it done. Leave keeps it here. Private entries stay out of this review.</p>'+
          '<div>'+tasks.map(({r,title,action,already},index)=>'<label class="w13-task"><span><small>'+esc(title)+'</small>'+
            esc(r.text)+(already?'<small>Already on next week’s page</small>':'')+
            (r.detail?.trail?.length>=2?'<small class="s15-carry">Carried '+r.detail.trail.length+' times · Consider scheduling</small>':'')+'</span><select aria-label="Plan for '+esc(r.text)+'" data-choice13="'+index+'">'+
            select([["leave","Leave"],...already?[]:[["carry","Carry"]],["done","Done"]],action)+'</select></label>').join("")+'</div>'+
          primary("w13/next","Look ahead")+
          entryRow("w13/remind","week","Sunday planning reminder",s.weekPlan13?.hour?(s.weekPlan13.hour-12)+" pm · local time":"Off");
      }else if(i===1){
        content+='<p>Open blocks show at least 30 minutes during working hours. Add a Focus on any day.</p>'+
          lookAhead(next).map(agendaRow).join("")+primary("w13/check","Review my plan");
      }else{
        const carry=chosen.filter(t=>t.action==="carry"),finished=chosen.filter(t=>t.action==="done");
        content+=(chosen.length+additions.length?
          '<p>Save these changes together. Carried items keep their original history.</p>'+
          (finished.length?'<section class="w13-page"><h3>Mark done · '+ui.range(source)+'</h3>'+finished.map(t=>line(t.title,t.r.text)).join("")+'</section>':"")+
          (carry.length?'<section class="w13-page"><h3>Carry to '+ui.range(next)+'</h3>'+carry.map(t=>line(t.title,t.r.text)).join("")+'</section>':"")+
          (additions.length?'<section class="w13-page"><h3>New Focus</h3>'+additions.map(f=>line(stamp(date(f.key.slice(0,10))),f.text)).join("")+'</section>':"")+
          primary("w13/apply","Save plan & open Monday"):
          '<p>No changes selected. You can open next week without changing any entries.</p>'+primary("w13/apply","Open Monday"));
        content+=btn("w13/next","Adjust my plan","q-secondary");
      }
      panel(title,content+btn("w13/cancel","Cancel","w13-cancel"),i?()=>step(i-1):ui.menu);
      sheet.querySelectorAll("[data-choice13]").forEach(el=>el.onchange=()=>{draft.tasks[el.dataset.choice13].action=el.value;});
      sheet.querySelectorAll("[data-focus13]").forEach(el=>el.oninput=()=>{draft.focus[el.dataset.focus13]=el.value;});
    }
    function remind(){
      panel("Sunday reminder",'<label>Plan next week<select id="w13-hour">'+
        select([[0,"Off"],...hourOptions.map(h=>[h,"Sunday at "+(h-12)+" pm"])],s.weekPlan13?.hour||0)+'</select></label>'+
        '<p>This optional prompt opens your weekly review. It never changes an entry. Allow notifications on this device.</p>'+
        (s.reviewTime?.startsWith("sun")?'<small>A separate weekly review is also on. Choose a different time to avoid two prompts at once.</small>':"")+
        primary("w13/saveTime","Save reminder"),()=>step(0));
    }
    async function saveTime(){
      const hour=+$("#w13-hour").value;
      if(hour&&s.reviewTime==="sun"+hour)return showError("The weekly review already uses this time. Pick another hour or switch that reminder off.");
      s.weekPlan13={hour};
      if(await persist(null,true))step(0);
    }
    async function apply(){
      const {source,next}=draft,{chosen,additions}=changes();
      const selection=chosen.map(({r,action})=>({key:r.key,id:r.id,seriesId:r.seriesId,expected:r.text,action}));
      if(selection.length+additions.length&&!await request({op:"weekPlan13",start:key(source),dest:key(next),selection,items:additions,confirmed:true}))return;
      draft=null;ui.navigate(next);
    }
    function handle(action){
      const [,cmd,day]=action.split("/");
      if(cmd==="schedule"&&draft&&api.schedule15){
        if(changes().chosen.length||changes().additions.length){
          showError("Finish your current review first or clear its selections before scheduling.");return true;
        }
        api.schedule15.start(draft.source,draft.next,()=>step(0));
        return true;
      }
      if(cmd==="inbox"&&draft&&api.reviewInbox14){
        api.reviewInbox14(key(draft.next),()=>draft?start(key(draft.source),draft):ui.menu());
        return true;
      }
      const f={start:()=>start(day),next:()=>step(1),check:()=>step(2),apply,remind,saveTime,
        cancel:()=>{draft=null;closeSheet();},weather:weatherPanel,saveWeather,read:reading,saveRead}[cmd];
      if(!f)return false;
      f();return true;
    }
    let wake;
    function scheduleForecast(){
      clearTimeout(wake);
      if(!config.enabled||document.hidden||navigator.onLine===false)return;
      const until=Math.max(retry,cache.expires||0)-Date.now();
      wake=setTimeout(refresh,Math.max(60000,Math.min(until,2147483647)));
    }
    function onOpen(){
      applyReading();config=read("weather",{});cache=read("forecast",{});summarise();
      if(daily.size)draw();
      refresh();
    }
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();else clearTimeout(wake);});
    window.addEventListener("online",()=>{retry=0;refresh();});
    return {handle,onOpen};
  }
  return {attach,load,weather};
})();
