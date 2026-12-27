// Optional planning pages. Keep dates at civil midnight using the diary's UTC helpers.
globalThis.Journal8=(()=>{
  const D=DiaryDates, P=Paper, key=D.key, esc=P.escape;
  const date=v=>new Date(v+"T00:00:00Z");
  const min="2026-12-21", max="2099-12-31";
  const valid=v=>typeof v==="string"&&/^\d{4}-\d\d-\d\d$/.test(v)&&v>=min&&v<=max&&Number.isFinite(+date(v))&&key(date(v))===v;
  const today=()=>key(D.localDate());
  const yearOf=d=>+d.slice(0,4);
  const showDate=d=>valid(d)?P.label(date(d))+" "+yearOf(d):"";
  const safeId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
  const newId=()=>crypto.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const dates=day=>Array.from({length:7},(_,n)=>key(D.add(day,n)));
  const weekdays=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  const months=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const moods=["Low","Uneasy","Steady","Good","Great"];
  const text=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
  const entries=a=>Array.isArray(a)?a:[];
  const daysFor=h=>[1,2,3,4,5,6,7].filter(n=>entries(h.days).includes(n));
  function load(s,raw){
    const v=raw?.journal8||{};
    const records=items=>entries(items).filter(x=>safeId(x?.id)&&text(x.label,120));
    const data={habits:[],goals:[],milestones:[],reflections:{},reference:[],review:v.review!==false};
    for(const h of records(v.habits)){
      const days=daysFor(h);
      if(!days.length||!valid(h.starts))continue;
      data.habits.push({id:h.id,label:text(h.label,80),starts:h.starts,through:valid(h.through)?h.through:"",
        days,pause:h.pause!==false,target:Number.isInteger(h.target)&&h.target>0?Math.min(days.length,h.target):days.length,
        reminder:Number.isInteger(h.reminder)&&h.reminder>=0&&h.reminder<1440?h.reminder:null,
        checks:[...new Set(entries(h.checks).filter(valid))].sort()});
    }
    for(const g of records(v.goals))data.goals.push({id:g.id,label:text(g.label,120),note:text(g.note,1200),
      due:valid(g.due)?g.due:"",completed:valid(g.completed)?g.completed:""});
    for(const m of records(v.milestones))if(valid(m.day))data.milestones.push({id:m.id,label:text(m.label,120),
      day:m.day,goal:safeId(m.goal)?m.goal:"",note:text(m.note,1200)});
    for(const [day,r] of Object.entries(v.reflections||{}))if(valid(day)&&r){
      data.reflections[day]={mood:moods.includes(r.mood)?r.mood:"",text:text(r.text,3000),favourite:!!r.favourite};
    }
    for(const r of records(v.reference))data.reference.push({id:r.id,label:text(r.label,120),
      note:text(r.note,4000),page:safeId(r.page)?r.page:""});
    s.journal8=data;
  }
  const archived=(s,d)=>DiaryRefill.isArchived(s,d);
  const active=(h,d)=>h.starts<=d&&(!h.through||d<=h.through)&&h.days.includes(date(d).getUTCDay()||7);
  const paused=(s,h,d)=>h.pause&&DiaryDecor.isVacation(d,s);
  const projects=s=>globalThis.Plan8?.projects?.(s)||s.planning8?.projects||[];
  const unlocked=p=>p&&!p.locked&&(!(p.private||p.detail?.private)||!!window.DiaryPrivateOpen);
  const pages=s=>(s.pages||[]).filter(p=>unlocked(p)&&!p.deleted&&!p.deletedAt&&(p.kind!=="journal"||!window.DiaryJournalLocked));
  const link=(cmd,label,cls="q-secondary",extra="")=>`<button type="button" data-action="j8/${esc(cmd)}" class="${cls}" ${extra}>${esc(label)}</button>`;
  const toggle=(cmd,label,yes)=>link(cmd,label,"j8-tag",`aria-pressed="${yes}"`);
  const group=html=>'<section class="j8-card">'+html+'</section>';
  const note=v=>'<p class="j8-muted">'+esc(v)+'</p>';
  const pair=html=>'<div class="j8-pair">'+html+'</div>';
  const yearInput=y=>`<label>Diary year<select id="j8-year">${Array.from({length:74},(_,i)=>2026+i).map(v=>`<option ${v===y?"selected":""}>${v}</option>`).join("")}</select></label>`;
  const check=(id,label,on,extra="")=>`<label class="j8-check"><input type="checkbox" id="j8-${id}" ${on?"checked":""} ${extra}><span>${esc(label)}</span></label>`;
  const field=(id,label,value,maxLength=120)=>`<label>${esc(label)}<input id="j8-${id}" type="text" maxlength="${maxLength}" value="${esc(value||"")}"></label>`;
  const area=(id,label,value,n)=>`<label>${esc(label)}<textarea id="j8-${id}" rows="4" maxlength="${n}">${esc(value||"")}</textarea></label>`;
  const when=(id,label,value,required=false,until=max)=>`<label>${esc(label)}<input id="j8-${id}" type="date" value="${esc(value||"")}" min="${min}" max="${until}" ${required?"required":""}></label>`;
  const select=(id,label,options,current)=>`<label>${esc(label)}<select id="j8-${id}">${options.map(([v,t])=>`<option value="${esc(v)}" ${v===current?"selected":""}>${esc(t)}</option>`).join("")}</select></label>`;
  const form=(id,body,label,disabled=false)=>`<form id="j8-${id}"><fieldset ${disabled?"disabled":""}>${body}</fieldset>
    ${disabled?note("This belongs to an archived diary."):`<button type="submit" class="q-primary">${esc(label)}</button>`}</form>`;
  function grid(s,start,edit){
    const ids=dates(start), now=today(), first=ids[0], last=ids[6];
    return s.journal8.habits.map(h=>{
      const ticks=ids.map(d=>h.checks.includes(d)), plan=ids.map((d,i)=>ticks[i]||active(h,d));
      if(!plan.some(Boolean))return "";
      const scheduled=ids.map((d,i)=>ticks[i]||plan[i]&&!paused(s,h,d));
      const count=ticks.filter(Boolean).length,target=Math.min(h.target,scheduled.filter(Boolean).length);
      const buttons=ids.map((d,i)=>{
        const lock=archived(s,d), pause=plan[i]&&!scheduled[i], checked=ticks[i];
        const title=h.label+" · "+showDate(d)+(pause?" · Vacation":!plan[i]?" · Off":checked?" · Completed":"");
        return `<button type="button" aria-label="${esc(title)}" aria-pressed="${checked}" data-action="j8/tick/${h.id}/${d}"
          ${!scheduled[i]||d>now||lock?"disabled":""} class="${d===now?"j8-today":""}">
          <small>${weekdays[i]}</small><span>${checked?"✓":pause?"Ⅱ":!plan[i]?"–":Number(d.slice(8))}</span></button>`;
      }).join("");
      return group(`<div class="j8-heading"><b>${esc(h.label)}</b><small>${target?count+" / "+target:"Paused"}</small>
        ${edit?link("habit/"+h.id,"Edit","j8-text"):""}</div>
        <div class="j8-week">${buttons}</div>`);
    }).join("");
  }
  function weekly(s,start){
    if(!s.journal8?.review||!s.journal8?.habits?.length)return "";
    const first=D.monday(typeof start==="string"?date(start):start);
    const html=grid(s,first,false);
    return html?`<section class="j8 j8-inline" data-week="${key(first)}"><h3>Habits</h3>${html}
      ${link("habits/"+key(first),"Open habit tracker","j8-text")}</section>`:"";
  }
  function annual(s,year){
    return `<div class="j8">${link("annual/"+Number(year),"Habits & milestones · "+year)}</div>`;
  }
  function annualData(s,y){
    const inYear=day=>valid(day)&&yearOf(day)===y;
    const first=y===2026?min:y+"-01-01", last=y+"-12-31";
    const habits=s.journal8.habits.map(h=>{
      const done=h.checks.filter(inYear), counts=months.map((_,i)=>done.filter(d=>Number(d.slice(5,7))===i+1).length);
      return {h,counts,total:done.length};
    }).filter(({h,total})=>total||h.starts<=last&&(!h.through||h.through>=first));
    const milestones=[
      ...s.journal8.milestones.filter(m=>inYear(m.day)).map(m=>({day:m.day,title:m.label,type:"Milestone",cmd:"j8/milestone/"+m.id})),
      ...s.journal8.goals.filter(g=>inYear(g.completed)).map(g=>({day:g.completed,title:g.label,type:"Goal achieved",cmd:"j8/goal/"+g.id})),
      ...projects(s).filter(p=>unlocked(p)&&inYear(p.completed)).map(p=>({day:p.completed,title:p.title,type:"Project completed",cmd:"p8/project/"+p.id}))
    ].sort((a,b)=>a.day.localeCompare(b.day));
    return {habits,milestones};
  }

  function attach(api){
    const {sheet,ui,state,request,openSheet,showError,items}=api;
    const {menu,settings:s,entryRow,icon,persist}=ui;
    const $=sel=>sheet.querySelector(sel);
    const all=sel=>[...sheet.querySelectorAll(sel)];
    const val=id=>$("#j8-"+id).value.trim();
    const checked=id=>$("#j8-"+id).checked;
    const data=()=>s.journal8;
    const chosen=()=>dates(state.start).includes(state.selectedDate)?state.selectedDate:
      dates(state.start).includes(today())?today():key(D.add(state.start,state.portrait&&state.side===1?4:0));
    const warn=msg=>showError(msg);
    const panel=(title,inner,back=menu)=>openSheet(esc(title),'<div class="q-inner j8">'+inner+'</div>',back,"panel");
    const submit=(id,listener)=>$("#j8-"+id).onsubmit=e=>{
      e.preventDefault();Promise.resolve(listener()).catch(()=>warn("The change could not be saved. Please try again."));
    };
    const year=id=>Number.isInteger(+id)&&+id>=2026&&+id<=2099?+id:Math.max(2026,state.year);
    const row=(cmd,name,t,sub)=>entryRow("j8/"+cmd,name,t,sub);
    const record=(type,id)=>data()[type].find(t=>t.id===id);
    async function write(values,next){
      const previous=data();
      s.journal8={...previous,...values};
      if(!await persist(null)){s.journal8=previous;return;}
      if(next)next();
    }
    function upsert(type,value,next){
      const list=data()[type].filter(v=>v.id!==value.id);
      return write({[type]:[...list,value]},next);
    }
    let week=state.start;
    function habits(d,restore=0){
      week=D.monday(valid(d)?date(d):state.start);
      const prev=key(D.add(week,-7)), next=key(D.add(week,7)), html=grid(s,week,true);
      const move=(id,label,symbol)=>link("habits/"+id,symbol,"j8-text",`aria-label="${label}" ${valid(id)?"":"disabled"}`);
      panel("Habit tracker",`<div class="j8-nav">${move(prev,"Previous week","‹")}<div>Week ${D.week(week)}<b>${ui.range(week)} · ${key(week).slice(0,4)}</b></div>${move(next,"Next week","›")}</div>`+
        (html||note("Choose a habit and the days that suit you. Each week starts fresh."))+
        link("habit","Add a habit","q-primary")+
        (data().habits.length?group(check("review","Show habits in Weekly review",data().review)+
          note("Tap a date to mark it. A pause symbol means a vacation day.")+
          '<details><summary>All habits</summary>'+data().habits.map(h=>row("habit/"+h.id,"done",h.label,
            showDate(h.starts)+(h.through?" – "+showDate(h.through):""))).join("")+'</details>'):"")+
        row("annual/"+yearOf(key(D.add(week,3))),"year","Habits & milestones","Review progress across the year")+
        row("goals","bookmark","Personal goals","Goals and milestones")+
        row("reflection/"+(dates(week).includes(today())?today():key(week)),"pen","Daily reflection","Record a mood or a thought"));
      const box=$("#j8-review");
      if(box)box.onchange=async()=>{
        await write({review:box.checked});
        box.checked=data().review;
      };
      sheet.scrollTop=restore;
    }
    function habit(id){
      const old=record("habits",id);
      const h=old||{label:"",starts:dates(week).includes(today())?today():key(week),days:[1,2,3,4,5,6,7],pause:true,checks:[],target:7};
      const choices=weekdays.map((n,i)=>`<label><input type="checkbox" value="${i+1}" ${h.days.includes(i+1)?"checked":""}><span>${n}</span></label>`).join("");
      const reminder=Number.isInteger(h.reminder)?[Math.floor(h.reminder/60),h.reminder%60].map(n=>String(n).padStart(2,"0")).join(":"):"";
      const back=()=>habits(key(week)),readonly=!!old&&!!h.through&&archived(s,h.through);
      panel(old?"Edit habit":"New habit",form("habit",group(field("label","Habit",h.label,80)+
        `<div>Repeat on</div><div class="j8-days">${choices}</div>`+
        `<label>Weekly target<select id="j8-target"></select></label>`+
        pair(when("starts","Start",h.starts,true)+when("through","End (optional)",h.through))+
        check("pause","Pause during vacations",h.pause)+
        `<label>Reminder (optional)<input type="time" id="j8-reminder" value="${reminder}"></label>`+
        note("Clear the time to switch off reminders. Use an end date to keep completed days in the annual view.")),
        "Save habit",readonly),back);
      const enabled=()=>all(".j8-days input:checked").map(el=>+el.value);
      function targets(n){
        const count=enabled().length;
        $("#j8-target").innerHTML=Array.from({length:count},(_,i)=>`<option value="${i+1}">${i+1===count?"Every selected day":(i+1)+" of "+count+" days"}</option>`).join("");
        $("#j8-target").value=String(Math.min(n,count));
      }
      targets(h.target);
      for(const el of all(".j8-days input"))el.onchange=()=>targets($("#j8-target").selectedIndex===$("#j8-target").length-1?7:+val("target"));
      submit("habit",()=>{
        if(readonly)return;
        const label=val("label"), starts=val("starts"), through=val("through"),days=enabled();
        const [hour,minute]=val("reminder").split(":").map(Number);
        if(!label||!days.length)return warn("Name the habit and choose at least one day.");
        if(!valid(starts)||through&&(!valid(through)||through<starts))return warn("Check the start and end dates.");
        if(archived(s,starts)&&starts!==old?.starts||through&&archived(s,through))return warn("Choose dates in an open diary.");
        return upsert("habits",{...h,id:h.id||newId(),label,days,starts,through,pause:checked("pause"),target:+val("target"),
          reminder:val("reminder")?hour*60+minute:null},back);
      });
    }
    async function tick(id,day){
      const h=record("habits",id);
      if(!h||!valid(day)||day>today()||archived(s,day))return;
      const marked=h.checks.includes(day);
      if(!marked&&(!active(h,day)||paused(s,h,day)))return;
      const checks=marked?h.checks.filter(d=>d!==day):[...h.checks,day].sort();
      const inline=$(".j8-inline"),scroll=sheet.scrollTop;
      await upsert("habits",{...h,checks},()=>{
        if(inline){
          inline.outerHTML=weekly(s,inline.dataset.week);
          sheet.scrollTop=scroll;
        }else habits(key(week),scroll);
      });
    }

    function yearView(id){
      const y=year(id),{habits:tracked,milestones}=annualData(s,y);
      const progress=tracked.map(({h,counts,total})=>{
        const peak=Math.max(...counts,1);
        return group(`<div class="j8-heading"><b>${esc(h.label)}</b><small>${total} ${total===1?"day":"days"}</small></div>
          <div class="j8-trend">${counts.map((n,i)=>`<button type="button" aria-label="${months[i]} · ${n} recorded" data-action="j8/habits/${y===2026?min:key(D.date(y,i,1))}" ${y===2026&&i!==11?"disabled":""}>
            <b>${n||"·"}</b><i style="height:${Math.round(n/peak*40)+2}px"></i><span>${months[i]}</span></button>`).join("")}</div>`);
      }).join("");
      let month="",timeline="";
      for(const m of milestones){
        const next=months[+m.day.slice(5,7)-1];
        if(next!==month){month=next;timeline+=`<h4>${month}</h4>`;}
        timeline+=entryRow(m.cmd,"done",m.title,m.type+" · "+m.day);
      }
      panel("Habits & milestones",yearInput(y)+
        (progress||note("No habits scheduled for "+y+"."))+
        (timeline?group("<h3>Achievements</h3>"+timeline):note("Completed projects, goals and milestones will appear here."))+
        pair(link("goals","Personal goals")+link("habits","Habits"))+link("keepsake/"+y,"Year in Review","q-primary"));
      $("#j8-year").onchange=()=>yearView(val("year"));
    }
    function goals(){
      const gs=data().goals.slice().sort((a,b)=>Number(!!a.completed)-Number(!!b.completed)||(a.due||"z").localeCompare(b.due||"z"));
      const ms=data().milestones.slice().sort((a,b)=>b.day.localeCompare(a.day));
      panel("Goals & milestones",
        group("<h3>Personal goals</h3>"+gs.map(g=>row("goal/"+g.id,g.completed?"done":"bookmark",g.label,
          g.completed?"Achieved · "+showDate(g.completed):g.due?"Aim for "+showDate(g.due):"In progress")).join("")+
          link("goal","Add a goal","q-primary"))+
        group("<h3>Milestones</h3>"+ms.map(m=>row("milestone/"+m.id,"year",m.label,[showDate(m.day),record("goals",m.goal)?.label].filter(Boolean).join(" · "))).join("")+
          link("milestone","Record a milestone"))+
        link("annual","See the year"));
    }
    function objective(isGoal,id,linked=""){
      const type=isGoal?"goals":"milestones", label=isGoal?"goal":"milestone";
      const old=record(type,id), back=()=>linked?objective(true,linked):goals();
      const readonly=!!old&&archived(s,isGoal?old.completed:old.day);
      const journey=isGoal&&old?data().milestones.filter(m=>m.goal===id):[];
      const dates=isGoal?
        when("due","Target date (optional)",old?.due)+when("completed","Achieved on (optional)",old?.completed,false,today()):
        when("day","Milestone date",old?.day||today(),true,today())+
        select("goal","Related goal",[["","Independent milestone"],...data().goals.map(g=>[g.id,g.label])],old?.goal||linked);
      panel((old?"Edit ":"New ")+label,form("entry",group(field("label",isGoal?"Goal":"Milestone",old?.label)+
        dates+area("note","Notes",old?.note,1200)),"Save "+label,readonly)+
        (isGoal&&old?group(journey.map(m=>row("milestone/"+m.id,"year",m.label,showDate(m.day))).join("")+
          link("step/"+id,"Add a milestone")):"")+
        (old&&!readonly?link("remove/"+type+"/"+id,"Remove "+label,"j8-text"):""),back);
      submit("entry",()=>{
        if(readonly)return;
        const label=val("label"),note=val("note");
        if(!label)return warn("Enter a name.");
        const dates=isGoal?{due:val("due"),completed:val("completed")}:{day:val("day"),goal:val("goal")};
        const stamp=dates.completed||dates.day;
        if(stamp&&(!valid(stamp)||stamp>today()||archived(s,stamp)))return warn("Choose a date in an open diary through today.");
        return upsert(type,{id:old?.id||newId(),label,note,...dates},back);
      });
    }
    function remove(type,id){
      if(!["milestones","goals","reference"].includes(type))return;
      const old=record(type,id);
      if(!old||archived(s,old.day||old.completed))return;
      const back=()=>type==="reference"?index():goals();
      panel("Remove item?",group("<b>"+esc(old.label)+"</b>"+note("The item will be removed permanently. Linked pages and milestones will stay in your diary."))+
        '<button type="button" id="j8-remove" class="q-primary">Remove item</button>',back);
      $("#j8-remove").onclick=()=>write({[type]:data()[type].filter(r=>r.id!==id)},back);
    }
    async function reflection(day){
      if(window.DiaryJournalLocked&&(!await window.unlockJournal7?.()||window.DiaryJournalLocked))return;
      const d=valid(day)?day:chosen(), saved=data().reflections[d], locked=archived(s,d);
      const recent=Object.keys(data().reflections).filter(t=>t!==d).sort().reverse();
      const mood=moods.map((m,i)=>`<label><input type="radio" name="j8-mood" value="${m}" ${saved?.mood===m?"checked":""}>
        <span><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14"/><path d="M11 12h.3m9 0h.3M10 21Q16 ${13+i*4} 22 21"/></svg>${m}</span></label>`).join("");
      panel("Daily reflection",when("day","Diary date",d,true)+
        form("reflection",group('<div class="j8-moods">'+mood+'</div>'+
          '<label class="j8-check"><input type="radio" name="j8-mood" value="" '+(!saved?.mood?"checked":"")+'>Skip mood</label>'+
          area("reflectionText","What would you like to remember?",saved?.text,3000)+check("favourite","Favourite memory",saved?.favourite)),
        "Save reflection",locked)+
        entryRow("journal/"+d,"pen","Open daily journal",showDate(d))+
        (recent.length?group("<h3>Other reflections</h3>"+recent.map(t=>row("reflection/"+t,"today",showDate(t),data().reflections[t].mood)).join("")):""));
      $("#j8-day").onchange=()=>{
        if(!valid(val("day")))return;
        const updated=val("day");
        if($("#j8-reflection").dataset.dirty){
          $("#j8-day").value=d;
          return warn("Save this reflection before changing the date.");
        }
        reflection(updated);
      };
      $("#j8-reflection").oninput=e=>{e.currentTarget.dataset.dirty="yes";};
      submit("reflection",()=>{
        if(window.DiaryJournalLocked||locked)return;
        const mood=$("[name=j8-mood]:checked")?.value||"", text=val("reflectionText"), favourite=checked("favourite");
        if(!mood&&!text)return warn("Choose a mood or write a reflection.");
        return write({reflections:{...data().reflections,[d]:{mood,text,favourite}}},()=>{
          reflection(d);
          $("#j8-reflection").insertAdjacentHTML("beforeend",'<small role="status">Saved</small>');
        });
      });
    }

    // Never put a protected notebook title in the public index. Links store
    // only IDs and are resolved against accessible, live pages at display time.
    const linkable=()=>pages(s).filter(p=>p.kind==="notebook"&&!p.private&&safeId(p.id));
    const firstLetter=r=>r.label.normalize("NFD").replace(/\p{M}/gu,"").toUpperCase().match(/^[A-Z]/)?.[0]||"#";
    let letter="",search="";
    function index(){
      const list=data().reference.slice().sort((a,b)=>a.label.localeCompare(b.label,"en",{sensitivity:"base"}));
      const letters=new Set(list.map(firstLetter));
      if(letter&&!letters.has(letter))letter="";
      const tabs=[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ#"].map(c=>link("letter/"+c,c,"",`aria-pressed="${letter===c}" ${letters.has(c)?"":"disabled"}`)).join("");
      panel("A–Z reference index",`<input type="search" id="j8-search" aria-label="Search references" placeholder="Find a reference" value="${esc(search)}">
        <div class="j8-alpha">${tabs}${toggle("letter","All",!letter)}</div>`+
        link("reference","Add a reference","q-primary")+'<div id="j8-items"></div>');
      const render=()=>{
        let prev="",html="";
        for(const r of list){
          const c=firstLetter(r);
          if(letter&&c!==letter||![r.label,r.note].join(" ").toLowerCase().includes(search.toLowerCase()))continue;
          if(c!==prev){prev=c;html+=`<h3>${c}</h3>`;}
          html+=row("reference/"+r.id,"week",r.label,r.note.slice(0,85));
        }
        $("#j8-items").innerHTML=html||note(list.length?"No matching references.":"Keep restaurant names, gift ideas, household information or travel tips here.");
      };
      render();
      $("#j8-search").oninput=()=>{search=val("search");render();};
    }
    function reference(id){
      const r=record("reference",id), available=linkable();
      const page=available.find(p=>p.id===r?.page);
      const choices=[["","No linked page"],...available.map(p=>[p.id,p.title||"Untitled"])];
      if(r?.page&&!page)choices.push([r.page,"Page unavailable"]);
      panel(r?"Edit reference":"New reference",form("entry",group(field("label","Heading",r?.label)+
        area("note","Details",r?.note,4000)+select("page","Link a notebook page",choices,r?.page)),"Save reference")+
        (page?entryRow("openPage/"+page.id,"week","Open linked page",page.title):"")+
        (r?link("remove/reference/"+id,"Remove reference","j8-text"):""),index);
      submit("entry",()=>{
        const label=val("label"), note=val("note"), page=val("page");
        if(!label||(!note&&!page))return warn("Enter a heading and some details or a linked page.");
        return upsert("reference",{id:r?.id||newId(),label,note,page},()=>{letter=search="";index();});
      });
    }

    function report(y){
      const inYear=d=>valid(d)&&yearOf(d)===y;
      const lower=y===2026?min:y+"-01-01", upper=y+"-12-31";
      const all=Array.from(items.values()).flat().filter(r=>unlocked(r)&&r.done&&!r.carried&&inYear(r.key.slice(0,10)))
        .sort((a,b)=>a.key.localeCompare(b.key));
      const appointments=all.filter(r=>/\/\d\d:\d\d$/.test(r.key));
      const tasks=all.filter(r=>!r.eventKind&&/\/(priority|note2)$/.test(r.key));
      const {habits:progress,milestones}=annualData(s,y);
      const goals=data().goals.filter(g=>inYear(g.completed));
      const events=milestones.filter(m=>m.type!=="Goal achieved");
      const holidays=DiaryDecor.holidayKeys(y).filter(d=>inYear(d)&&DiaryDecor.isPublic(d));
      const vacations=(s.breaks||[]).filter(([a,b])=>b>=lower&&a<=upper).map(([a,b])=>[a<lower?lower:a,b>upper?upper:b]);
      const written=pages(s).filter(p=>inYear(p.day||p.week)||
        !p.day&&!p.week&&p.updated&&new Date(p.updated).getFullYear()===y);
      const journal=written.filter(p=>p.kind==="journal").sort((a,b)=>a.day.localeCompare(b.day));
      const reflections=window.DiaryJournalLocked?[]:Object.entries(data().reflections).filter(([d])=>inYear(d)).sort(([a],[b])=>a.localeCompare(b));
      const favourites=written.filter(p=>p.fav), moments=reflections.filter(([,r])=>r.favourite);
      const photos=written.flatMap(p=>Notebook7.photos(p).map(k=>({p,k})));
      return {appointments,tasks,goals,events,progress,holidays,vacations,journal,reflections,favourites,moments,photos};
    }
    function keepsake(id,previous){
      const y=year(id), r=report(y), name=s.diaryCovers?.[y]?.six?.name||s.six?.name||"";
      const selections=[
        ["appointments","Appointments attended",r.appointments.length],["tasks","Tasks completed",r.tasks.length],
        ["goals","Goals achieved",r.goals.length],["events","Milestones and completed projects",r.events.length],
        ["progress","Habit progress",r.progress.length],["holidays","Public holidays",r.holidays.length],["vacations","Vacations",r.vacations.length],
        ["journal","Journal entries",r.journal.length],["reflections","Reflections and moods",r.reflections.length],
        ["favourites","Favourite memories",r.favourites.length+r.moments.length]
      ];
      const config=previous||{name,message:"",parts:selections.slice(0,7).map(([k])=>k),picks:[]};
      const photoKey=({p,k})=>JSON.stringify([p.id,k]);
      const options=selections.filter(([k])=>!window.DiaryJournalLocked||!["journal","reflections"].includes(k))
        .map(([k,label,n])=>check(k,label+" · "+n,n>0&&config.parts.includes(k),n?"":"disabled")).join("");
      const gallery=r.photos.map(({p,k},i)=>`<label><input type="checkbox" value="${i}" ${config.picks.includes(photoKey({p,k}))?"checked":""}>
        <img alt="Photo ${i+1}" src="${p.photos[k]}"><span>${esc(p.title)}</span></label>`).join("");
      panel("Year in Review",yearInput(y)+group(field("owner","Name on the cover",config.name,48)+area("message","Dedication (optional)",config.message,280))+
        group("<h3>Choose what to include</h3>"+note("Only appointments marked attended and tasks marked done count. Locked writing stays out of the preview.")+
          options+(window.DiaryJournalLocked?'<button type="button" class="q-secondary" id="j8-unlock">Unlock journal for more choices</button>':""))+
        (gallery?group('<h3>Choose photos</h3><div class="j8-gallery">'+gallery+'</div>'):"")+
        '<button type="button" class="q-primary" id="j8-preview">Preview keepsake</button>');
      $("#j8-year").onchange=()=>keepsake(val("year"));
      const read=()=>({
        name:val("owner"),message:val("message"),
        parts:selections.map(([k])=>k).filter(k=>$("#j8-"+k)?.checked),
        picks:all(".j8-gallery input:checked").map(el=>photoKey(r.photos[+el.value]))
      });
      if($("#j8-unlock"))$("#j8-unlock").onclick=async()=>{
        const choices=read();
        if(await window.unlockJournal7?.())keepsake(y,choices);
      };
      $("#j8-preview").onclick=()=>preview(y,read());
    }
    function preview(y,config){
      const r=report(y), selected=k=>config.parts.includes(k);
      const shots=r.photos.filter(({p,k})=>config.picks.includes(JSON.stringify([p.id,k])));
      const journalAccess=!window.DiaryJournalLocked, privateAccess=!!window.DiaryPrivateOpen;
      const pagesDrawn=[];
      const chapter=(heading,content)=>content?'<section><h2>'+heading+'</h2>'+content+'</section>':"";
      const entry=(day,label,info="")=>`<li><time>${esc(day)}</time><div>${esc(label)}${info?"<small>"+esc(info)+"</small>":""}</div></li>`;
      const list=(k,heading,arr,make)=>selected(k)&&arr.length?chapter(heading,"<ul>"+arr.map(make).join("")+"</ul>"):"";
      const journalPage=p=>{
        pagesDrawn.push(p);
        // The full stored page contains photo keys. Only explicitly checked
        // pictures are emitted in the separate gallery at the end.
        return '<div class="j8-memory">'+(p.day||p.week?"<time>"+esc(showDate(p.day||p.week))+"</time>":"")+
          Notebook7.preview({...p,photoIds:[]})+'</div>';
      };
      const reflectionRow=([day,v])=>entry(day,v.text||v.mood,v.text?v.mood:"");
      const content=[
        list("goals","Goals achieved",r.goals,g=>entry(g.completed,g.label,g.note)),
        list("events","Milestones & completed projects",r.events,m=>entry(m.day,m.title,m.type)),
        list("progress","Habits",r.progress,({h,total})=>entry(total+(total===1?" day":" days"),h.label)),
        list("appointments","Appointments attended",r.appointments,a=>entry(a.key.replace("/"," · "),a.text)),
        list("tasks","Tasks completed",r.tasks,t=>entry(t.key.slice(0,10),t.text)),
        list("vacations","Vacations",r.vacations,([a,b])=>entry(showDate(a),a===b?"One day":"Through "+showDate(b))),
        list("holidays","Public holidays",r.holidays,d=>entry(d,DiaryDecor.holidayLabel(d))),
        selected("journal")?chapter("My journal",r.journal.map(journalPage).join("")):"",
        list("reflections","Daily reflections",r.reflections,reflectionRow),
        selected("favourites")?chapter("Favourite memories",r.favourites.filter(p=>!selected("journal")||p.kind!=="journal").map(journalPage).join("")+
          (r.moments.length&&!selected("reflections")?"<ul>"+r.moments.map(reflectionRow).join("")+"</ul>":"")):"",
        chapter("Photographs",shots.map(({p,k})=>`<figure><img alt="Selected photograph" src="${p.photos[k]}"><figcaption>${esc(p.title)}</figcaption></figure>`).join(""))
      ].join("");
      if(!content)return warn("Choose at least one section with entries or a photograph.");
      const html=`<article class="j8-paper"><div class="j8-cover">
        <span>PlanMyWeek</span><strong>${y}</strong><b>Year in Review</b>
        ${config.name?"<em>"+esc(config.name)+"</em>":""}<p>${esc(config.message)}</p></div>${content}</article>`;
      const back=()=>keepsake(y,config);
      panel("Keepsake preview",'<button id="j8-print" type="button" class="q-primary">Print or save PDF</button>'+
        note("Review your selected writing and photos before creating a readable file. Use Save as PDF on the Android print screen.")+
        html,back);
      const draw=holder=>Array.from(holder.querySelectorAll(".j8-memory")).forEach((el,i)=>Notebook7.drawPreview(el,pagesDrawn[i]));
      draw(sheet);
      const allowed=()=>!(journalAccess&&window.DiaryJournalLocked)&&!(privateAccess&&!window.DiaryPrivateOpen);
      $("#j8-print").onclick=async()=>{
        if(!allowed())return back();
        if(document.getElementById("print-pages"))return;
        const host=document.createElement("section"),format=document.createElement("style");
        host.id="print-pages";host.className="j8-print";host.innerHTML=html;
        format.textContent="@media print{@page{size:A4 portrait;margin:15mm}}";
        document.head.append(format);document.body.append(host);
        const current=$("#j8-print");
        try{
          current.disabled=true;draw(host);
          await Promise.all([document.fonts.ready,...Array.from(host.querySelectorAll("img"),el=>el.decode())]);
          if(current.isConnected&&allowed())await request({op:"print",size:"A4",portrait:true},false);
        }catch{warn("A photo could not be prepared. Review the selected photos and try again.");}
        finally{current.disabled=false;host.remove();format.remove();}
      };
    }
    const actions={
      habits,habit,tick,annual:yearView,goals,goal:id=>objective(true,id),milestone:id=>objective(false,id),
      step:goal=>objective(false,undefined,goal),remove,reflection,reference,index:()=>{letter=search="";index();},
      letter:v=>{letter=v||"";index();},keepsake
    };
    function handle(action){
      const [prefix,k,a,b]=action.split("/");
      if(prefix!=="j8"||!Object.hasOwn(actions,k))return false;
      Promise.resolve().then(()=>actions[k](a,b)).catch(()=>warn("Couldn’t open this diary page. Try again."));
      return true;
    }
    return {handle};
  }
  return {attach,load,weekly,annual,annualData};
})();
