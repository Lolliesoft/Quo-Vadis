// Uses the diary's local calendar and the same save/overlap rules as the editor.
globalThis.Day12=(()=>{
  const D=DiaryDates, {key,monday,add}=D;
  const date=id=>new Date(id+"T00:00:00Z");
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const dayName=d=>d.toLocaleDateString("en",{timeZone:"UTC",weekday:"long",month:"long",day:"numeric"});
  const pad=n=>String(n).padStart(2,"0");
  const clock=n=>pad(Math.floor(n/60))+":"+pad(n%60);
  const minute=s=>Number(s.slice(-5,-3))*60+Number(s.slice(-2));
  const today=()=>D.localDate();
  const visible=r=>!r.locked&&!r.detail?.private&&!r.carried;
  const open=r=>visible(r)&&!r.done;
  const active=(h,id)=>h.starts<=id&&(!h.through||h.through>=id)&&h.days.includes(date(id).getUTCDay()||7);
  function parse(text,base=today()){
    const line=text.trim().replace(/[.!]$/,"");
    const found=line.match(/^(.+?)\s+(today|tomorrow|(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d{4}-\d{2}-\d{2})\s+(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?(?:\s+for\s+(one|two|three|a|\d+)\s*(hours?|hrs?|minutes?|mins?))?(?:,?\s+remind me (the day|\d+\s+(?:minutes?|hours?|days?)) before)?$/i);
    if(!found)return null;
    const [,label,day,h,m,period,length,unit,alarm]=found;
    if(!label.trim()||label.trim().length>80)return null;
    const word=day.toLowerCase();
    let d=base;
    if(word==="tomorrow")d=add(d,1);
    else if(/^\d/.test(word)){
      d=date(word);
      if(isNaN(+d)||key(d)!==word)return null;
    }else if(word!=="today"){
      const index=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"].indexOf(word.split(/\s+/).pop());
      d=add(d,(index-base.getUTCDay()+7)%7||7);
    }
    if(+h<1||period&&+h>12||+h>23)return null;
    const hour=period?+h%12+(period.toLowerCase()==="pm"?12:0):+h+(+h<5?12:0);
    const start=hour*60+(+m||0);
    const amount=length?({one:1,two:2,three:3,a:1}[length.toLowerCase()]??Number(length)):30;
    const duration=amount*(unit&&/^h/i.test(unit)?60:1);
    const lead=!alarm?null:/^the/i.test(alarm)?1440:parseInt(alarm)*(/day/i.test(alarm)?1440:/hour/i.test(alarm)?60:1);
    if(start<300||start+duration>1440||duration<1||lead>10080||key(d)<"2026-12-21"||key(d)>"2100-01-03")return null;
    return {op:"save",key:key(d)+"/"+clock(start),text:label.trim(),duration,createOnly:true,
      ...(lead==null?{}:{priority:true,detail:{alerts:[lead]}})};
  }

  function attach(api){
    const {ui,items,sheet,request,openSheet,showError,act,state,overlay,closeSheet,render}=api;
    const {settings:s,rows,entryRow,primary,btn,menu}=ui;
    const q=sel=>sheet.querySelector(sel);
    const panel=(title,body,back=menu)=>openSheet(title,'<div class="q-inner s10 day12">'+body+'</div>',back,"panel");
    const group=(name,html,empty="Nothing scheduled")=>'<h3>'+esc(name)+'</h3><div class="q-list">'+(html||'<p class="day12-muted">'+esc(empty)+'</p>')+'</div>';
    const stat=(label,value)=>'<div class="day12-row"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
    const action=(id,title,info,icon="today")=>entryRow("day12/"+id,icon,title,info);
    const line=(name,detail)=>'<div class="s10-log"><b>'+esc(name)+'</b><small>'+esc(detail)+'</small></div>';
    const slots=()=>Array.from(new Set([...items.keys()].map(k=>k.slice(11)).filter(t=>/^\d\d:\d\d$/.test(t)))).sort();
    const appointments=(id,times=slots())=>times.flatMap(t=>rows(id+"/"+t)).filter(visible);
    const visits=arr=>arr.map(r=>line(r.key.slice(11)+" · "+r.text,(r.duration||30)+" min"+(r.detail?.location?" · "+r.detail.location:""))).join("");
    const focus=id=>rows(id+"/priority").filter(r=>visible(r)&&!r.eventKind);
    // Linked entries are already in the original appointment/list reports
    // and carry operations. Include them only in the displayed Focus view.
    const displayFocus=id=>[...focus(id),...(globalThis.Focus16?.additions(rows,id)||[]).filter(visible)];
    const tasks=d=>rows(key(monday(d))+"/note2").filter(visible);
    const payments=(lo,hi)=>Diary9.occurrences(s.money9?.rows||[],lo,hi).filter(x=>!x.paid&&!["income","payday","pay"].includes(x.r.kind));
    const summary=()=>{
      const d=today(),id=key(d),tomorrow=key(add(d,1)),appts=appointments(id);
      const now=new Date(),next=appts.find(r=>minute(r.key)>=now.getHours()*60+now.getMinutes()&&!r.done);
      return '<section class="s10-head"><div>'+esc(dayName(d))+'</div>'+
        stat("Appointments",appts.length)+stat("Unfinished Focus",displayFocus(id).filter(open).length)+
        stat("Weekly tasks left",tasks(d).filter(open).length)+stat("Payments tomorrow",payments(tomorrow,tomorrow).length)+
        (next?'<p>Next at '+next.key.slice(11)+' · '+esc(next.text)+'</p>':"")+'</section>';
    };
    function dashboard(){
      const d=today(),id=key(d),birthdays=[];
      for(let i=0;i<31;i++){
        const day=key(add(d,i));
        for(const r of rows(day+"/priority").filter(r=>visible(r)&&r.eventKind==="Birthday"))birthdays.push(line(r.text,dayName(date(day))));
      }
      const habits=(s.journal8?.habits||[]).filter(h=>active(h,id));
      const list=arr=>arr.map(r=>line((r.done?"✓ ":"")+r.text,r.detail?.deadline?"Due "+r.detail.deadline:"")).join("");
      panel("My Day",summary()+(api.diary15?.overview()||"")+entryRow("d15/people","people","People & follow-ups")+entryRow("s15/start","clock","Plan my time")+primary("today","Open today in the diary")+
        (api.focus16&&new Date().getHours()>=17&&displayFocus(id).some(open)?entryRow("focus16/review","today","Unfinished Focus","Finish today’s review"):"")+
        group("Appointments",visits(appointments(id)))+group("Focus",list(displayFocus(id)))+group("Weekly To do",list(tasks(d)))+
        group("Birthdays · next 31 days",birthdays.join(""))+
        group("Payments · next 7 days",payments(id,key(add(d,6))).map(x=>line(x.r.name,x.d)).join(""))+
        group("Habits",habits.map(h=>stat(h.label,h.checks.includes(id)?"Done":"Open")).join("")+entryRow("j8/habits/"+id,"done","Update habits"))+
        entryRow("journal/"+id,"pen","Write in today’s journal")+action("evening","Evening wrap-up","Review what’s left","clock"));
    }
    function morning(auto=false){
      const a=s.alerts9;
      panel(auto?"Good morning":"Morning briefing",summary()+(api.diary15?.overview()||"")+primary("day12/today","Open My Day")+
        (auto?btn("dismiss","Back to diary","q-secondary"):group("Morning options",
         '<label class="s10-option"><input id="briefOpen" type="checkbox" '+(a.briefOpen?"checked":"")+'>Show once on opening before noon</label>'+
         '<label class="s10-option"><input id="briefPush" type="checkbox" '+(a.briefing?"checked":"")+'>Send a notification</label>'+
         '<label>Notification time<input type="time" max="11:59" id="briefTime" value="'+clock(a.briefAt)+'"></label>')+
         '<p>Turn on Focus reminders and allow notifications on this device. Private entries are excluded.</p>'+
         primary("day12/preferences","Save morning options")+entryRow("reminders","bell","Reminder delivery")),auto?closeSheet:menu);
    }
    async function preferences(){
      const time=q("#briefTime");
      if(!time.value||!time.checkValidity())return showError("Choose a morning time before noon.");
      Object.assign(s.alerts9,{briefOpen:q("#briefOpen").checked,briefing:q("#briefPush").checked,briefAt:minute(time.value)});
      if(await ui.persist(null,true))menu();
    }
    function evening(){
      const d=today(),id=key(d),tomorrow=key(add(d,1)),all=[...focus(id),...tasks(d)];
      const complete=[...all,...appointments(id)].filter(r=>r.done);
      const pending=all.filter(r=>open(r)&&!r.eventKind&&r.detail?.deadline!==tomorrow);
      panel("Evening wrap-up",'<p>'+esc(dayName(d))+'</p>'+
        (api.focus16?entryRow("focus16/review","today","Unfinished Focus · "+displayFocus(id).filter(open).length,"Review today’s entries, appointments and links"):"")+
        group("Completed today or this week",complete.map(r=>line("✓ "+r.text,r.key.slice(11)==="note2"?"Weekly task":"Today")).join(""),"No completed items marked")+
        group("Plan for tomorrow",pending.map((r,i)=>'<label class="s10-option"><input type="checkbox" data-move12="'+i+'"><span>'+esc(r.text)+'<small>'+
        (r.key.endsWith("note2")?"To do · due tomorrow":"Carry Focus")+'</small></span></label>').join(""),"All caught up")+
        (pending.length?'<p>Selected Focus items move forward. To dos get tomorrow’s deadline and move to the new list on Sunday.</p>'+primary("day12/move","Confirm selected"):"")+
        group("Tomorrow’s appointments",visits(appointments(tomorrow)))+entryRow("journal/"+id,"pen","Add a journal reflection","What went well today?"));
      const move=q('[data-action="day12/move"]');
      sheet.querySelectorAll("[data-move12]").forEach(el=>el.onchange=()=>q("[role=alert]")?.remove());
      if(move)move.onclick=async event=>{
        event.stopPropagation();
        const selection=Array.from(sheet.querySelectorAll("[data-move12]:checked"),el=>{
          const {id,key,seriesId}=pending[+el.dataset.move12];return {key,id,seriesId};
        });
        if(!selection.length)return showError("Choose items first. Nothing moves automatically.");
        if(await request({op:"tomorrow8",start:id,dest:tomorrow,selection})){render();evening();}
      };
    }
    function capture(){
      panel("Add in plain English",'<p>Try “Dentist next Tuesday at 2:30 for one hour, remind me the day before.”</p>'+
        '<label>Appointment<textarea id="sentence12" maxlength="210" rows="3" placeholder="Lunch tomorrow at 1 pm for 45 minutes"></textarea></label>'+
        '<p>Use today, tomorrow, a weekday or YYYY-MM-DD. Times from 1 to 4 default to pm. “Next Tuesday” means the next occurrence.</p>'+
        primary("day12/parse","Preview appointment")+'<div id="parsed12" role="status"></div>');
      q("#sentence12").oninput=()=>q("#parsed12").replaceChildren();
    }
    function preview(){
      const c=parse(q("#sentence12").value),p=q("#parsed12");
      if(!c){p.textContent="Try a date and time like Friday at 9 am for 30 minutes. Use a time from 5 am to midnight.";return;}
      p.innerHTML=group("Confirm appointment",line(c.text,dayName(date(c.key.slice(0,10)))+" · "+c.key.slice(-5)+" – "+clock(minute(c.key)+c.duration))+
        stat("Reminder",!c.detail?"None":c.detail.alerts[0]===1440?"Day before":c.detail.alerts[0]+" min before"))+
        '<button type="button" class="q-primary" id="confirm12">Save appointment</button>';
      q("#confirm12").onclick=async()=>{if(await request(c))ui.navigate(date(c.key.slice(0,10)));};
    }
    function cancelled(r){
      if(!r||r.repeat||r.seriesId||!visible(r)||!r.key.includes(":"))return;
      const length=r.duration||30,start=minute(r.key),d=date(r.key.slice(0,10));
      const list=tasks(d).filter(t=>open(t)&&!t.repeat&&!t.seriesId&&t.text.length<=80&&(t.duration||30)<=length).slice(0,5);
      if(!list.length||appointments(key(d)).some(t=>minute(t.key)<start+length&&minute(t.key)+(t.duration||30)>start))return;
      panel("Time opened up","<p>"+esc(dayName(d))+" · "+clock(start)+" – "+clock(start+length)+
        ". Schedule a copy of a task here? Your To do stays on the list.</p>"+
        group("Tasks that fit",list.map((t,i)=>'<button type="button" class="q-row" data-fit12="'+i+'">'+esc(t.text)+' · '+(t.duration||30)+' min</button>').join(""))+
        '<div id="fit12"></div>'+btn("dismiss","Leave the time free","q-secondary"),closeSheet);
      sheet.querySelectorAll("[data-fit12]").forEach(b=>b.onclick=()=>{
        const t=list[+b.dataset.fit12];
        q("#fit12").innerHTML='<button type="button" class="q-primary">Schedule “'+esc(t.text)+'” at '+clock(start)+'</button>';
        q("#fit12 button").onclick=async()=>{
          if(await request({op:"save",key:r.key,text:t.text,duration:t.duration||30,createOnly:true,
            detail:{project:t.detail?.project||null}})){closeSheet();render();}
        };
      });
    }
    function report(period="week",year){
      const pivot=year?D.date(year,0,1):state.annual?D.date(state.year,0,1):state.start;
      const y=pivot.getUTCFullYear(),m=pivot.getUTCMonth();
      const from=period==="week"?monday(pivot):D.date(y,period==="month"?m:0,1);
      const until=period==="week"?add(from,6):period==="month"?D.date(y,m+1,0):D.date(y+1,0,0);
      const daily=[],all=[],times=slots(),projects=new Map(),days=new Set();
      let attended=0,done=0,carried=0,planned=0,checked=0;
      const habits=s.journal8?.habits||[],end=key(today());
      for(let d=from;d<=until;d=add(d,1)){
        const id=key(d);
        const visitsToday=appointments(id,times);
        const assigned=[...focus(id),...(d.getUTCDay()===1?tasks(d):[])];
        const count=assigned.filter(r=>r.done).length;
        if(count)daily.push({id,count});
        done+=count;
        all.push(...assigned);
        for(const r of visitsToday){
          if(r.done)attended++;
          if(r.detail?.project)projects.set(r.detail.project,(projects.get(r.detail.project)||0)+(r.duration||30));
        }
        if(id<=end)for(const h of habits)if(active(h,id)){planned++;if(h.checks.includes(id))checked++;}
      }
      for(const r of all)if(r.detail?.trail?.length>=2)carried++;
      if(!window.DiaryJournalLocked)for(const p of s.pages||[]){
        if(p.kind==="journal"&&!p.deleted&&!p.private&&p.day>=key(from)&&p.day<=key(until)&&p.body?.trim())days.add(p.day);
      }
      const best=daily.sort((a,b)=>b.count-a.count)[0];
      panel("Insights",'<div class="day12-period">'+["week","month","year"].map(p=>btn("day12/report/"+p,p,"","",p===period)).join("")+'</div>'+
        '<p>'+key(from)+' – '+key(until)+'</p>'+
        group("Progress",stat("Completed Focus and To dos",done)+stat("Appointments marked done",attended)+
          stat("Busiest completed date",best?best.id+" · "+best.count:"—")+stat("Moved at least twice",carried)+
          stat("Journal days",window.DiaryJournalLocked?"Locked":days.size)+stat("Habit check-ins",checked+" / "+planned))+
        group("Scheduled project time",[...projects].map(([id,n])=>stat(s.planning8?.projects?.find(p=>p.id===id)?.title||"Other",Math.floor(n/60)+" h "+n%60+" min")).join(""),"No project time scheduled")+
        '<p>Counts use planned dates, with weekly tasks grouped under Monday. Attendance uses your completion marks. Locked and private entries are excluded.</p>');
    }
    function history(r,field){
      q("#history12")?.remove();
      if(!r?.id||!visible(r)||r.seriesId)return;
      const area=document.createElement("details");
      area.id="history12";
      area.innerHTML="<summary>Previous versions</summary><div></div>";
      q("form .actions")?.before(area);
      area.ontoggle=async()=>{
        if(!area.open||area.dataset.ready)return;
        const info=await request({op:"history12",id:r.id,key:r.key},false);
        if(!info||!area.isConnected)return;
        area.dataset.ready="1";
        const target=area.querySelector("div");
        target.innerHTML=(info.versions||[]).map((v,i)=>'<article><small>'+esc(new Date(v.when).toLocaleString())+' · '+esc(v.key)+'</small><p>'+
          esc(v.text)+'</p><small>'+esc([v.location,v.notes].filter(Boolean).join(" · "))+'</small><button type="button" data-restore12="'+i+'">Use this text</button></article>').join("")||
          "<p>Up to ten previous edits will appear here.</p>";
        target.querySelectorAll("button").forEach(b=>b.onclick=()=>{
          field.value=info.versions[+b.dataset.restore12].text;
          field.dispatchEvent(new Event("input",{bubbles:true}));
          area.open=false; field.focus();
        });
      };
    }
    function onOpen(){
      const d=key(today());
      if(!s.alerts9?.briefOpen||new Date().getHours()>=12||d<"2026-12-21")return;
      try{
        if(localStorage.getItem("brief12")!==d&&overlay.hidden){
          localStorage.setItem("brief12",d);
          morning(true);
        }
      }catch{}
    }
    function handle(cmd,arg,year){
      const actions={today:dashboard,morning,preferences,evening,capture,parse:preview,report:()=>report(arg,+year>=2026&&+year<=2099?+year:null)};
      if(Object.hasOwn(actions,cmd))return actions[cmd]();
    }
    return {handle,onOpen,cancelled,history};
  }
  return {parse,attach};
})();
