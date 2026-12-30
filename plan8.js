// Planning pages use the current diary records. Projects reference entries
// and notebook pages by ID, so changes always appear in both places.
globalThis.Plan8=(()=>{
  const D=DiaryDates, P=Paper, esc=P.escape,key=D.key;
  const date=x=>new Date(x+"T00:00:00Z");
  const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const valid=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(+date(x))&&key(date(x))===x;
  const token=x=>typeof x==="string"&&/^[\w-]{1,80}$/.test(x);
  const text=(s,n)=>typeof s==="string"?s.slice(0,n):"";
  const list=a=>Array.isArray(a)?a:[];
  const colour=x=>typeof x==="string"&&/^#[0-9a-f]{6}$/i.test(x)?x:"#16647c";
  const steps=a=>list(a).filter(x=>x&&typeof x.text==="string").map(x=>({text:text(x.text,180),done:x.done===true}));
  function clean(v) {
    return {
      projects:list(v?.projects).filter(p=>token(p?.id)&&p.title).map(p=>({
        id:p.id,title:text(p.title,80),goal:text(p.goal,240),notes:text(p.notes,4000),
        colour:colour(p.colour),pages:list(p.pages).filter(token),archived:p.archived===true,
        packing:steps(p.packing),completed:valid(p.completed)?p.completed:"",due:valid(p.due)?p.due:""
      })),
      someday:list(v?.someday).filter(x=>token(x?.id)&&x.text).map(x=>({
        id:x.id,text:text(x.text,240),done:x.done===true,project:token(x.project)?x.project:"",
        scheduled:valid(x.scheduled)?x.scheduled:""
      }))
    };
  }
  const projects=s=>list(s?.planning8?.projects);
  const links=(s,pageId)=>projects(s).filter(p=>p.pages.includes(pageId));
  const day=r=>r.key.slice(0,10);
  const slot=r=>r.key.slice(11);
  const appointment=r=>r.key.includes(":");
  const minutes=t=>+t.slice(0,2)*60+Number(t.slice(3));
  const clock=m=>Planning6.clock(m);
  const length=n=>n%60?(n>=60?Math.floor(n/60)+" h ":"")+n%60+" min":n/60+" h";
  const start=r=>minutes(slot(r)),end=r=>Math.min(1440,start(r)+(r.duration||30));
  const readable=r=>!!r&&!r.locked&&(!r.detail?.private||!!window.DiaryPrivateOpen);
  function occurrence(row,target){
    const extra={};
    if(row.detail?.steps)extra.steps=row.detail.steps.map(t=>({...t,done:false}));
    if(valid(row.detail?.deadline)){
      const due=key(new Date(+date(row.detail.deadline)+(+date(target)-date(day(row)))));
      extra.deadline=due<="2100-01-03"?due:null;
    }
    return extra;
  }
  const identity=r=>({key:r.key,id:r.id,seriesId:r.seriesId});
  const when=d=>P.label(date(d))+" "+d.slice(0,4);
  const norm=s=>s.trim().toLowerCase().replace(/\s+/g," ");
  function attach(api){
    const {items,state,ui,sheet,request,openSheet,closeSheet,editor,render,showError,first,last}=api;
    const {settings:s,rows,entryRow,menu}=ui;
    const data=()=>s.planning8??={};
    const projs=()=>data().projects??=[];
    const ideas=()=>data().someday??=[];
    const today=()=>key(D.localDate());
    const min=key(first),max=key(D.add(last,6));
    const monday=d=>key(D.monday(date(d)));
    const archived=d=>DiaryRefill.isArchived(s,d);
    const grid=Planning6.times();
    const allRows=()=>[...items.values()].flat().filter(readable);
    const visits=d=>Planning6.appointments(d,rows);
    const free=(list,m,n)=>m>=300&&m+n<=1440&&!list.some(r=>m<end(r)&&start(r)<m+n);
    // Count exact occupied minutes once, even when appointments overlap.
    function gaps(list){
      const open=[];
      let cursor=300;
      for(const r of list){
        if(cursor<start(r))open.push([cursor,start(r)]);
        cursor=Math.max(cursor,end(r));
      }
      if(cursor<1440)open.push([cursor,1440]);
      return open;
    }
    const blocked=list=>1140-gaps(list).reduce((sum,[a,b])=>sum+b-a,0);
    const $=q=>sheet.querySelector(q),all=q=>[...sheet.querySelectorAll(q)];
    const group=x=>`<div class="q5-group">${x}</div>`;
    const page=(title,body,back=menu)=>openSheet(esc(title),'<div class="q-inner q5 p8">'+body+'</div>',back,"panel");
    const button=(name,label,cls="q-secondary")=>`<button type="button" class="${cls}" id="p8-${name}">${label}</button>`;
    const section=(title,body,empty="Nothing planned.")=>`<h3>${title}</h3>${group(body||`<p>${empty}</p>`)}`;
    const heading=(title,sub)=>`<div class="p8-lead"><h3>${esc(title)}</h3><small>${esc(sub)}</small></div>`;
    const inputDate=(name,value,required=false)=>`<input type="date" id="p8-${name}" min="${min}" max="${max}" value="${value||""}" ${required?"required":""}>`;
    const select=(values,current,format=x=>x)=>values.map(x=>`<option value="${esc(x)}" ${x===current?"selected":""}>${esc(format(x))}</option>`).join("");
    const chosenProject=r=>projs().find(p=>p.id===r.detail?.project);
    const projectSelect=(name,value)=>`<label>Project<select id="p8-${name}"><option value="">None</option>
      ${value&&!projs().some(p=>p.id===value)?`<option selected value="${esc(value)}">Linked project</option>`:""}
      ${projs().filter(p=>!p.archived||p.id===value).map(p=>`<option value="${p.id}" ${p.id===value?"selected":""}>${esc(p.title)}</option>`).join("")}</select></label>`;
    const dot=c=>`<i class="p8-dot" style="background:${colour(c)}"></i>`;
    const detail=r=>[when(day(r)),appointment(r)?slot(r):slot(r).startsWith("note")?globalThis.Organise14?.name(state,+slot(r)[4])||P.categories[+slot(r)[4]]:r.eventKind||"Focus",
      r.detail?.deadline&&"Due "+r.detail.deadline, r.done?"Done":r.carried?"Carried":"",chosenProject(r)?.title].filter(Boolean).join(" · ");
    function edit(r){
      if(!readable(r))return;
      const [id,k]=r.key.split("/");
      editor(id,k,r);
    }
    const card=(r,i,attr="open")=>`<button type="button" class="p8-row" data-${attr}8="${i}">
      ${dot(chosenProject(r)?.colour||Planning6.palette[r.detail?.category])}<span>${esc(r.text)}<small>${esc(detail(r))}</small></span><b>›</b></button>`;
    const actions=(tag,callback)=>all("[data-"+tag+"8]").forEach(el=>el.onclick=()=>callback(+el.dataset[tag+"8"],el));
    function bindRows(arr){ actions("open",i=>edit(arr[i])); }
    const showSteps=a=>a.map(t=>`<div class="p8-check">
      <input type="checkbox" aria-label="Completed" ${t.done?"checked":""}>
      <input type="text" aria-label="Item" maxlength="180" placeholder="Write an item" value="${esc(t.text)}">
      <button type="button" aria-label="Remove item" class="p8-remove">×</button></div>`).join("");
    function checkEdit(el,btn){
      el.onclick=e=>{if(e.target.classList.contains("p8-remove"))e.target.closest(".p8-check").remove();};
      btn.onclick=()=>{
        if(el.children.length>=100)return showError("Keep up to 100 items on this list.");
        el.insertAdjacentHTML("beforeend",showSteps([{text:""}]));
        el.lastElementChild.querySelector("input[type=text]").focus();
      };
    }
    const readSteps=el=>[...el.querySelectorAll(".p8-check")].map(box=>({text:box.querySelector("input[type=text]").value.trim(),done:box.querySelector("input[type=checkbox]").checked})).filter(x=>x.text);
    function fields(row,k){
      $("#p8-editor")?.remove();
      if(k.endsWith("/month")||row?.locked)return;
      const d=row?.detail||{},timed=k.includes(":"),times=row&&timed;
      const projectsAvailable=projs().length||d.project;
      const title=timed?"Preparation checklist":"Deadline & subtasks · Time estimate";
      const count=d.steps?.length||0, completed=d.steps?.filter(t=>t.done).length||0;
      const html=`<div id="p8-editor" class="q6-edit">
        ${times?`<details><summary>Appointment history</summary><div id="p8-inline"></div></details>`:""}
        <details ${d.project||d.deadline||d.estimateMinutes||count?"open":""}><summary>${title}${projectsAvailable?" · Project":""}</summary>
        <div class="q6-options">${projectsAvailable?projectSelect("tag",d.project):""}
        ${!timed?`<label>Time estimate · minutes<input id="p8-estimate" type="number" inputmode="numeric" min="5" max="720" step="1" placeholder="30" value="${Number(d.estimateMinutes)||""}"></label>
         <label>Due date${inputDate("deadline",d.deadline)}</label>
         <label class="q6-check"><input type="checkbox" id="p8-remind" ${d.dueReminder?"checked":""}>Remind me on the due date</label>
         <small>Uses your morning time. Enable Focus reminders on this device.</small>`:""}
        <div class="o14-progress" aria-live="polite" ${count?"":"hidden"}><progress max="${count||1}" value="${completed}"></progress><small></small></div>
        <div id="p8-steps">${showSteps(steps(d.steps))}</div>
        ${button("add-step",timed?"+ Add preparation step":"+ Add subtask")}</div></details></div>`;
      $("form .actions").insertAdjacentHTML("beforebegin",html);
      if(count)$("#p8-steps").dataset.existing="true";
      checkEdit($("#p8-steps"),$("#p8-add-step"));
      const progress=()=>{
        const entries=readSteps($("#p8-steps")),done=entries.filter(x=>x.done).length;
        const bar=$("#p8-editor .o14-progress");
        bar.hidden=!entries.length;
        if(!entries.length)return;
        const total=entries.length;
        const meter=bar.querySelector("progress");
        meter.max=total;meter.value=done;
        bar.querySelector("small").textContent=done+" of "+total+" · "+Math.round(100*done/total)+"% complete";
      };
      $("#p8-steps").addEventListener("input",progress);
      $("#p8-steps").addEventListener("click",progress);
      progress();
      if(!timed){
        const due=$("#p8-deadline"),toggle=$("#p8-remind");
        const updateDue=()=>{toggle.disabled=!due.value;if(!due.value)toggle.checked=false;};
        due.addEventListener("input",updateDue);due.addEventListener("change",updateDue);updateDue();
      }
      if(times)$("#p8-inline").parentElement.ontoggle=()=>{ if($("#p8-inline"))$("#p8-inline").innerHTML=timeline(row); };
    }
    function update(command){
      const d=command.detail||{};
      if($("#p8-tag"))d.project=$("#p8-tag").value;
      const estimate=$("#p8-estimate");
      if(estimate&&!estimate.validity.valid){
        showError("Choose a time estimate between 5 and 720 minutes.");return false;
      }
      if(estimate&&(estimate.value||estimate.defaultValue))d.estimateMinutes=+estimate.value;
      const due=$("#p8-deadline"),toggle=$("#p8-remind");
      if(due&&(due.value||due.defaultValue))d.deadline=due.value;
      if(toggle&&(toggle.checked||toggle.defaultChecked))d.dueReminder=!!due.value&&toggle.checked;
      if($("#p8-steps")){
        const entries=readSteps($("#p8-steps"));
        if(entries.length||$("#p8-steps").dataset.existing)d.steps=entries;
      }
      if(Object.keys(d).length)command.detail=d;
      return true;
    }

    function compare(anchor=state.start,chosen=null){
      const days=Array.from({length:14},(_,i)=>key(D.add(anchor,i)));
      const lists=days.map(d=>d<=max?visits(d):[]);
      const amounts=lists.map(blocked);
      const headingCol=i=>`<div><strong>${i?"Next week":"Week "+D.week(anchor)}</strong><small>${ui.range(D.add(anchor,i*7))}</small><b>${length(amounts.slice(i*7,i*7+7).reduce((a,b)=>a+b,0))} booked</b></div>`;
      const cell=i=>{
        const d=days[i],n=amounts[i];
        return d>max?"<div></div>":`<button type="button" data-day8="${i}" aria-pressed="${chosen===i}"><b>${P.name(date(d)).slice(0,3)} ${date(d).getUTCDate()}</b>
        <span class="p8-track"><i style="width:${n/11.4}%"></i></span><small>${length(n)} booked<br>${length(1140-n)} free</small></button>`;
      };
      const selected=chosen===null?[]:lists[chosen].filter(readable);
      page("Compare two weeks",`<div class="p8-control">${button("prev","‹ Earlier")}${button("block","+ Time block","q-primary")}${button("next","Later ›")}</div>
        <div class="p8-weeks">${headingCol(0)}${headingCol(1)}
        ${Array.from({length:7},(_,i)=>cell(i)+cell(i+7)).join("")}</div>
        <small>5 am to midnight. Overlapping appointments count once. Tap a date for open times and moves.</small>
        <div id="p8-day"></div>`);
      $("#p8-prev").disabled=+anchor<=+first;$("#p8-next").disabled=+anchor>=+last;
      $("#p8-prev").onclick=()=>compare(D.add(anchor,-7));
      $("#p8-next").onclick=()=>compare(D.add(anchor,7));
      const back=()=>compare(anchor,chosen);
      $("#p8-block").onclick=()=>block(days[chosen??0],back);
      actions("day",i=>compare(anchor,i));
      if(chosen===null)return;
      const begin=days[chosen],windows=gaps(lists[chosen]).map(([a,b])=>clock(a)+"–"+clock(b));
      $("#p8-day").innerHTML=heading(when(begin),windows.length?"Free · "+windows.join(", "):"No open times")+
        (archived(begin)?"<p>Archived week</p>":button("reserve","Reserve a time","q-primary"))+
        group(selected.map((r,i)=>card(r,i)+(!archived(begin)&&!r.repeat?
          `<button type="button" data-move8="${i}" class="q-secondary">Move to the other week</button>`:
          r.repeat?"<small>Open the first appointment to edit this series.</small>":"")).join("")||"<p>No visible appointments.</p>");
      $("#p8-day").scrollIntoView({block:"start"});
      if($("#p8-reserve"))$("#p8-reserve").onclick=()=>block(begin,back);
      bindRows(selected);
      actions("move",i=>{
        const dests=days.slice(chosen<7?7:0,chosen<7?14:7).filter(d=>d<=max&&!archived(d));
        if(!dests.length)return showError("The other week is unavailable.");
        const r=selected[i],d=dests.find(d=>date(d).getUTCDay()===date(begin).getUTCDay())||dests[0];
        block(d,back,r,dests);
      });
    }
    function block(d,back,r=null,dests=null){
      const duration=r?.duration||30;
      page(r?"Move appointment":"Reserve time",heading(r?r.text:"Time block",r?detail(r):"Only unoccupied start times are shown.")+
        `<form id="p8-book">
        ${r?"":`<label>Block title<input id="p8-name" maxlength="80" placeholder="e.g. Family dinner" required></label>
        <label>Category<select id="p8-category">${select(["Work","Fitness","Family","Personal","Creative","School","Travel","Health","Other"],"Work",x=>x==="Fitness"?"Exercise":x)}</select></label>
        ${projs().length?projectSelect("blocktag",""):""}`}
        <label>Date${dests?`<select id="p8-date">${select(dests,d,when)}</select>`:inputDate("date",d,true)}</label>
        <div class="p8-controls"><label>Duration<select id="p8-duration" ${r?"disabled":""}>${select(Array.from({length:76},(_,i)=>15*(i+1)),duration,length)}</select></label>
        <label>Available starts<select id="p8-time" required></select></label></div>
        <div class="p8-lead" role="status"></div><button class="q-primary">${r?"Confirm move":"Reserve time"}</button></form>`,back);
      const form=$("#p8-book"),where=$("#p8-date"),size=$("#p8-duration"),at=$("#p8-time");
      if(r)Planning6.chooseValue(size,duration,length(duration));
      function refresh(){
        const old=at.value||(r?slot(r):"09:00"),id=where.value,booked=valid(id)?visits(id):[];
        const options=new Set([...grid,...gaps(booked).map(([a])=>clock(a)),old]);
        if(r)options.add(slot(r));
        const times=valid(id)&&!archived(id)?[...options].sort().filter(t=>free(booked,minutes(t),+size.value)):[];
        at.innerHTML=select(times,times.includes(old)?old:times.find(t=>t>=old)||times[0]);
        form.querySelector("[role=status]").textContent=times.length?
          when(id)+" · "+at.value+" – "+clock(minutes(at.value)+Number(size.value)):"No available slots. Choose another date or duration.";
        form.querySelector("button").disabled=!times.length;
      }
      form.onchange=refresh;refresh();
      form.onsubmit=async e=>{
        e.preventDefault();
        if(!at.value)return;
        const target=where.value+"/"+at.value;
        const cmd=r?{op:"organise8",...identity(r),dest:target}:{op:"save",key:target,createOnly:true,
          text:$("#p8-name").value.trim(),duration:+size.value,detail:{category:$("#p8-category").value,project:$("#p8-blocktag")?.value||null}};
        if(await request(cmd)){render();back();}
      };
    }

    // Keep one row for each open task. Repeating tasks use virtual rows only
    // for the selected week, so a daily template need not populate 73 years.
    function tasks(){
      const firstDay=key(state.start),weekEnd=key(D.add(state.start,6));
      const selected=allRows().filter(r=>!r.done&&!r.carried&&!r.eventKind&&
        (r.key.endsWith("/note2")||r.key.endsWith("/priority"))&&
        ((day(r)>=firstDay&&day(r)<=weekEnd)||r.detail?.deadline));
      for(let i=0;i<=6;i++) for(const tag of (i?["priority"]:["priority","note2"]))
        selected.push(...rows(key(D.add(state.start,i))+"/"+tag).filter(r=>readable(r)&&r.seriesId&&!r.eventKind&&!r.done&&!r.carried));
      selected.sort((a,b)=>(a.detail?.deadline||"z").localeCompare(b.detail?.deadline||"z")||a.key.localeCompare(b.key));
      page("Tasks & deadlines",heading(ui.range(state.start),"Open tasks this week and all unfinished items with a deadline.")+
        (selected.length?selected.map((r,i)=>{
          const small=steps(r.detail?.steps),due=r.detail?.deadline,canEdit=!archived(r.key);
          return group(card(r,i)+(due&&due<today()?'<small class="p8-late">Overdue</small>':"")+
          (small.length?`<div class="p8-sub"><small>${small.filter(t=>t.done).length} of ${small.length} subtasks</small>
          ${small.map((t,j)=>`<label><input type="checkbox" data-step8="${i}" data-idx="${j}" ${t.done?"checked":""} ${canEdit?"":"disabled"}><span>${esc(t.text)}</span></label>`).join("")}</div>`:""));
        }).join(""):group("<p>Nothing outstanding. Add a deadline or subtask while editing any To do or Focus item.</p>"))+
        entryRow("p8/someday","pen","Someday","Plan an undated idea"));
      bindRows(selected);
      for(const box of all("[data-step8]"))box.onchange=async()=>{
        const r=selected[+box.dataset.step8],changed=steps(r.detail.steps);
        changed[+box.dataset.idx].done=box.checked;
        const scroll=sheet.scrollTop;
        if(await request({op:"organise8",...identity(r),detail:{steps:changed}})){
          render();tasks();sheet.scrollTop=scroll;
        }else box.checked=!box.checked;
      };
    }
    function someday(){
      const active=ideas().filter(x=>!x.done&&!x.scheduled),old=ideas().filter(x=>x.done||x.scheduled);
      const line=x=>`<div class="p8-someday">
        <input type="checkbox" aria-label="Done" data-idea8="${x.id}" ${x.done||x.scheduled?"checked":""} ${x.scheduled?"disabled":""}>
        <button type="button" data-edit8="${x.id}"><span>${esc(x.text)}<small>${esc(x.scheduled?"Scheduled · "+x.scheduled:projs().find(p=>p.id===x.project)?.title||"No date")}</small></span></button></div>`;
      page("Someday",heading("Ideas for later","Save a thought without choosing a date. Tap it to add it to your weekly list.")+
        button("new-idea","+ Add an idea","q-primary")+group(active.map(line).join("")||"<p>No open ideas.</p>")+
        (old.length?`<details><summary>Done and scheduled · ${old.length}</summary>${group(old.map(line).join(""))}</details>`:""));
      $("#p8-new-idea").onclick=()=>idea();
      for(const b of all("[data-edit8]"))b.onclick=()=>idea(ideas().find(x=>x.id===b.dataset.edit8));
      for(const b of all("[data-idea8]"))b.onchange=async()=>{
        ideas().find(x=>x.id===b.dataset.idea8).done=b.checked;
        if(await ui.persist(null))someday();else b.checked=!b.checked;
      };
    }
    function idea(old){
      page(old?"Someday idea":"New idea",`<form id="p8-idea">
        <label>Idea or task<textarea rows="4" required maxlength="240" id="p8-text">${esc(old?.text||"")}</textarea></label>
        ${projs().length?projectSelect("idea-project",old?.project):""}
        <button class="q-primary">Save idea</button>
        ${old?.scheduled?`<p>Already added to To do for ${old.scheduled}.</p>`:`<h3>Ready to plan?</h3>
          <label>To do deadline${inputDate("when",key(state.start))}</label>
          <button id="p8-schedule" class="q-secondary">Schedule as To do</button>`}
        ${old?button("remove-idea","Remove from Someday","q-textact"):""}</form>`,someday);
      if(old)$("#p8-remove-idea").onclick=async e=>{
        if(e.target.textContent!=="Confirm removal"){ e.target.textContent="Confirm removal";return; }
        data().someday=ideas().filter(x=>x!==old);
        if(await ui.persist(null))someday();
      };
      $("#p8-idea").onsubmit=async e=>{
        e.preventDefault();
        const value=$("#p8-text").value.trim(),project=$("#p8-idea-project")?.value||"";
        if(!value)return showError("Write your idea first.");
        const record={...old,id:old?.id||id(),text:value,project};
        if(e.submitter?.id==="p8-schedule"){
          const deadline=$("#p8-when").value;
          if(!valid(deadline))return showError("Choose a deadline for this task.");
          const taskKey=monday(deadline)+"/note2";
          if(archived(taskKey))return showError("Choose a week outside the archive.");
          if(rows(taskKey).some(r=>readable(r)&&norm(r.text)===norm(value)))return showError("A matching task is already in this week.");
          if(!await request({op:"save",key:taskKey,text:value,createOnly:true,detail:{deadline,project:project||null}}))return;
          record.scheduled=deadline;
        }
        data().someday=old?ideas().map(x=>x===old?record:x):[record,...ideas()];
        if(await ui.persist(null))someday();
      };
    }

    function tomorrow(){
      const current=today(),next=key(D.add(date(current),1));
      if(current<min||next>max)return page("Tomorrow’s page",group("<p>Tomorrow falls outside the diary dates.</p>"));
      const appts=visits(next).filter(readable);
      const daily=rows(next+"/priority").filter(readable);
      const todos=rows(monday(next)+"/note2").filter(r=>readable(r)&&!r.done&&!r.carried);
      const prep=appts.filter(r=>r.text==="Preparation"||r.text==="Travel");
      const pending=[...rows(current+"/priority"),...rows(monday(current)+"/note2")]
        .filter(r=>readable(r)&&!r.done&&!r.carried&&!r.eventKind&&!archived(r.key)&&
          (r.key.endsWith("/priority")||r.detail?.deadline!==next));
      const links=[];
      const show=(label,arr)=>arr.length?section(label,arr.map(r=>card(r,links.push(r)-1)).join("")):"";
      page("Tomorrow’s page",heading(when(next),length(blocked(visits(next)))+" booked · "+todos.length+" open To dos")+
        show("Prepare before you go",prep)+show("Appointments",appts.filter(r=>!prep.includes(r)))+
        show("Focus items",daily.filter(r=>!r.eventKind))+show("Birthdays & dates",daily.filter(r=>r.eventKind))+
        show("Outstanding this week",todos)+(!links.length?group("<p>No visible plans yet.</p>"):"")+
        (pending.length&&!archived(next)?button("plan","Plan tomorrow","q-primary"):"")+
        button("go","Open tomorrow in the diary"));
      bindRows(links);
      $("#p8-go").onclick=()=>ui.navigate(date(next));
      if($("#p8-plan"))$("#p8-plan").onclick=()=>{
        const sunday=monday(current)!==monday(next);
        page("Plan tomorrow",heading(when(next),"Choose what to carry. Unselected items stay where they are.")+
          group(pending.map((r,i)=>{
            const weekly=r.key.endsWith("/note2"),carry=!weekly||sunday;
            const exists=carry&&rows(next+r.key.slice(10)).some(x=>readable(x)&&norm(r.text)===norm(x.text));
            const label=exists?"Already there":!weekly?"Carry Focus item":sunday?"Carry to next week and set deadline":"Keep in this week and set deadline";
            return `<label class="q5-choice"><span>${esc(r.text)}<small>${label}${weekly&&r.detail?.deadline?" · Currently due "+r.detail.deadline:""}</small></span>
              <input type="checkbox" data-next8="${i}" ${exists?"disabled":""}></label>`;
          }).join(""))+button("confirm","Confirm selected","q-primary"),tomorrow);
        $("#p8-confirm").onclick=async()=>{
          const selection=all("[data-next8]:checked").map(el=>identity(pending[+el.dataset.next8]));
          if(!selection.length)return showError("Select the items to plan for tomorrow.");
          if(await request({op:"tomorrow8",start:current,dest:next,selection})){
            ui.navigate(date(next));
          }
        };
      };
    }

    function timeline(selected,interactive=false){
      // Match saved titles, plus actual occurrences of recurring appointments.
      // Respect skips, changed dates, hidden entries and the series end date.
      const title=norm(selected.text),target=selected.key;
      const visits=allRows().filter(r=>appointment(r)&&norm(r.text)===title);
      const keys=new Set(visits.map(r=>r.key));
      const anchor=date(day(selected));
      for(const series of visits.filter(r=>r.repeat)){
        for(const direction of [-1,1]){
          const startDate=direction>0?Math.max(+date(day(series)),+anchor):Math.min(+date(series.detail?.until||max),+anchor);
          let count=0;
          for(let i=0;i<3660&&count<(direction>0?1:10);i++){
            const d=D.add(new Date(startDate),i*direction),when=key(d);
            if(when<day(series)||when>max||when>(series.detail?.until||max))break;
            const k=when+series.key.slice(10);
            if(keys.has(k)||!Planning6.occurs(series,when,d))continue;
            const row=rows(k).find(r=>readable(r)&&r.seriesId===series.id);
            if(row){visits.push(row);keys.add(k);count++;}
          }
        }
      }
      visits.sort((a,b)=>a.key.localeCompare(b.key));
      const before=visits.filter(r=>r.key<target).reverse();
      const after=visits.find(r=>interactive?r.key>=target:r.key>target);
      const shown=[];
      function visit(r){
        return `<${interactive?"button type='button'":"div"} class="p8-row" data-visit8="${shown.push(r)-1}"><span><b>${esc(detail(r))}</b>
          ${r.detail?.location?`<small>${esc(r.detail.location)}</small>`:""}
          ${r.detail?.notes?`<small class="p8-notes">${esc(r.detail.notes)}</small>`:""}</span></${interactive?"button":"div"}>`;
      }
      const html=`<p>Visits with the same title</p>${section("Next scheduled visit",after?visit(after):"","No later booking.")}
        ${section("Previous visits",before.slice(0,20).map(visit).join(""),"No earlier bookings.")}`;
      if(interactive)return {html,shown};
      return html;
    }
    function history(){
      const current=new Date(),now=today()+"/"+clock(current.getHours()*60+current.getMinutes());
      const list=allRows().filter(appointment).sort((a,b)=>b.key.localeCompare(a.key));
      const titles=[...new Map(list.map(x=>[norm(x.text),x])).values()];
      page("Appointment history",`<label>Search visits<input type="search" id="p8-search" placeholder="Title, notes or place"></label>
        <div id="p8-visits"></div>`);
      const refresh=()=>{
        const q=norm($("#p8-search").value);
        const candidates=new Set(list.filter(a=>norm([a.text,a.detail?.notes,a.detail?.location].join(" ")).includes(q))
          .map(a=>norm(a.text)));
        const matches=titles.filter(r=>!q||candidates.has(norm(r.text)));
        $("#p8-visits").innerHTML=group(matches.map((r,i)=>`<button type="button" data-history8="${i}" class="p8-row"><span>${esc(r.text)}<small>${esc(r.detail?.location||"View visits")}</small></span><b>›</b></button>`).join("")||"<p>No matching visits.</p>");
        actions("history",i=>{
          const {html,shown}=timeline({text:matches[i].text,key:now},true);
          page("Visit history",heading(matches[i].text,"Tap a visit to open its page.")+html,history);
          actions("visit",j=>edit(shown[j]));
        });
      };
      $("#p8-search").oninput=refresh;refresh();
    }

    function associated(p){
      return allRows().filter(r=>r.detail?.project===p.id&&!r.carried).sort((a,b)=>a.key.localeCompare(b.key));
    }
    function progress(p,rows){
      const todos=rows.filter(r=>r.key.endsWith("/note2")||(!r.eventKind&&r.key.endsWith("/priority")));
      const items=[...todos,...p.packing],done=items.filter(x=>x.done).length;
      const ratio=p.completed?100:items.length?Math.round(100*done/items.length):0;
      return `<div class="p8-progress"><span class="p8-track"><i style="background:${p.colour};width:${ratio}%"></i></span>
        <small>${p.completed?"Finished · "+p.completed:items.length?done+" of "+items.length+" tasks and packing items":"No open checklist"}</small></div>`;
    }
    function countdown(p){
      if(p.completed)return "Completed "+p.completed;
      if(!p.due)return "Open";
      const days=Math.round((date(p.due)-date(today()))/86400000);
      return "Due "+p.due+" · "+(days===0?"Today":Math.abs(days)+(Math.abs(days)===1?" day":" days")+(days>0?" left":" overdue"));
    }
    function projectList(){
      const projects=projs();
      const show=archived=>projects.filter(p=>p.archived===archived).map(p=>`<button type="button" data-action="p8/project/${p.id}" class="p8-row">
        ${dot(p.colour)}<span><b>${esc(p.title)}</b><small>${countdown(p)}</small>${progress(p,associated(p))}</span><b>›</b></button>`).join("");
      const archive=show(true);
      page("Projects",heading("Plans that span weeks","Group entries, attachments, payments and notebook pages. Each item stays on its original page.")+
        button("create","New project","q-primary")+section("My projects",show(false),"Try creating a travel plan with a budget, a checklist and a departure date.")+
        (archive?`<details><summary>Archived projects</summary>${group(archive)}</details>`:""));
      $("#p8-create").onclick=()=>projectEdit();
    }
    const linkable=()=>list(s.pages).filter(p=>p&&!p.deleted&&!p.deletedAt&&!Notebook7.locked(p)&&token(p.id));
    function projectEdit(p=null){
      page(p?"Edit project":"New project",`<form id="p8-project">
        <label>Name<input required id="p8-title" maxlength="80" placeholder="Project name" value="${esc(p?.title||"")}"></label>
        <div class="p8-controls"><label>Target date${inputDate("due",p?.due)}</label>
        <label>Tag colour<input type="color" id="p8-colour" value="${colour(p?.colour)}"></label></div>
        <label>Goal<input id="p8-goal" maxlength="240" value="${esc(p?.goal||"")}"></label>
        <label>Budget notes<textarea rows="3" id="p8-budget" maxlength="4000" placeholder="Costs, deposits and balances">${esc(p?.notes||"")}</textarea></label>
        <h3>Packing checklist</h3><div id="p8-pack">${showSteps(p?.packing||[])}</div>
        ${button("add-pack","+ Add an item")}
        <button class="q-primary">Save project</button></form>`,p?()=>project(p.id):projectList);
      checkEdit($("#p8-pack"),$("#p8-add-pack"));
      $("#p8-project").onsubmit=async e=>{
        e.preventDefault();
        const title=$("#p8-title").value.trim();
        if(!title)return showError("Name the project first.");
        const updated={id:p?.id||id(),title,colour:$("#p8-colour").value,goal:$("#p8-goal").value.trim(),
          notes:$("#p8-budget").value.trim(),pages:p?.pages||[],packing:readSteps($("#p8-pack")),due:$("#p8-due").value,
          completed:p?.completed||"",archived:false};
        data().projects=p?projs().map(x=>x===p?updated:x):[...projs(),updated];
        if(await ui.persist(null))project(updated.id);
      };
    }
    const payments=()=>list(s.money9?.rows).filter(r=>!r.private&&!r.locked);
    const amount=r=>r.date+" · $"+(r.cents/100).toFixed(2);
    function project(pid){
      const p=projs().find(x=>x.id===pid);
      if(!p)return projectList();
      const entries=associated(p),pages=linkable().filter(x=>p.pages.includes(x.id));
      const dates=entries.filter(x=>x.eventKind),appts=entries.filter(appointment);
      const other=entries.filter(r=>!r.eventKind&&!appointment(r));
      const bills=payments().filter(r=>r.project===pid);
      const custom=s.organise14?.customItems?.filter(r=>r.project===pid)||[];
      const files=entries.filter(r=>r.detail?.clip&&s.paper8?.clips?.[r.detail.clip]);
      const list=(title,arr)=>arr.length?section(title,arr.map(r=>card(r,entries.indexOf(r))).join("")):"";
      page("Project",`<div class="p8-lead" style="border-left:6px solid ${p.colour}">
        <h3>${esc(p.title)}</h3><small>${p.archived?"Archived · ":""}${countdown(p)}</small>
        ${p.goal?`<p>${esc(p.goal)}</p>`:""}${progress(p,entries)}</div>
        ${!p.archived?`<div class="p8-controls">${button("edit-project","Edit project") }${button("links","Link items","q-primary")}</div>`:""}
        ${list("Important dates",dates)}${list("Appointments",appts)}
        ${DiaryDecor.sectionOrder.map(i=>list(esc(globalThis.Organise14?.name(state,i)||P.categories[i]),other.filter(r=>r.key.endsWith("/note"+i)))).join("")}
        ${list("Focus",other.filter(r=>!r.key.includes("/note")))}
        ${custom.length?section("Custom lists",custom.map(r=>`<button type="button" class="p8-row" data-action="o14/edit/${r.id}"><span>${esc(r.text)}<small>Week of ${esc(r.week)}${r.done?" · Complete":""}</small></span><b>›</b></button>`).join("")):""}
        ${bills.length?section("Finances",bills.map(r=>`<button type="button" class="p8-row" data-action="d9/payment13/${r.id}"><span>${esc(r.name)}<small>${esc(amount(r))}</small></span><b>›</b></button>`).join("")):""}
        ${files.length?section("Attachments",files.map(r=>`<button type="button" data-open8="${entries.indexOf(r)}" class="p8-row"><span>${esc(s.paper8.clips[r.detail.clip].name||"Attachment")}<small>${esc(r.text)}</small></span><b>›</b></button>`).join("")):""}
        ${p.notes?section("Budget notes",`<p class="p8-notes">${esc(p.notes)}</p>`):""}
        ${p.packing.length?section("Packing",p.packing.map((x,i)=>`<label class="q5-choice"><span>${esc(x.text)}</span>
         <input type="checkbox" data-pack8="${i}" ${x.done?"checked":""} ${p.archived?"disabled":""}></label>`).join("")):""}
        ${pages.length?section("Notebook & photos",pages.map((x,i)=>`<button type="button" class="p8-row" data-page8="${i}"><span>${esc(x.title||"Untitled page")}
          <span class="p8-photos">${Notebook7.gallery(x)}</span></span><b>›</b></button>`).join("")):""}
        ${!entries.length&&!pages.length&&!bills.length&&!custom.length?"<p>Choose Link items to bring together entries, payments and notebook pages. Photos and files stay with their original entries.</p>":""}
        ${p.archived?"":button("done",p.completed?"Reopen project":"Mark complete")}
        ${button("archive",p.archived?"Restore project":"Archive project","q-textact")}`,projectList);
      bindRows(entries);
      actions("page",i=>api.books.openPage(pages[i].id));
      const save=async()=>{
        const pos=sheet.scrollTop;
        if(await ui.persist(null)){project(p.id);sheet.scrollTop=pos;}
      };
      for(const check of all("[data-pack8]"))check.onchange=()=>{
        p.packing[+check.dataset.pack8].done=check.checked;void save();
      };
      $("#p8-archive").onclick=async()=>{p.archived=!p.archived;if(await ui.persist(null))projectList();};
      if(!p.archived){
        $("#p8-edit-project").onclick=()=>projectEdit(p);
        $("#p8-done").onclick=()=>{p.completed=p.completed?"":today();void save();};
        $("#p8-links").onclick=()=>chooseLinks(p);
      }
    }
    function chooseLinks(p){
      const rows=allRows().filter(r=>r.key.length>13&&!r.carried&&!archived(r.key)&&(!r.detail?.project||r.detail.project===p.id))
        .sort((a,b)=>Math.abs(date(day(a))-state.start)-Math.abs(date(day(b))-state.start));
      const pages=linkable();
      page("Link items",heading(p.title,"Tap an item to link or unlink it. Entries stay at their original dates.")+
        `<input type="search" id="p8-filter" aria-label="Find items" placeholder="Search by title or date">
        <div id="p8-linklist"></div>${button("return","Done","q-primary")}`,()=>project(p.id));
      const filter=$("#p8-filter");
      const line=(k,i,title,sub,linked)=>`<button type="button" class="p8-row" data-${k}8="${i}" aria-pressed="${linked}"><span>${esc(title)}<small>${esc(sub)}</small></span><b>${linked?"✓":"+"}</b></button>`;
      function refresh(){
        const q=norm(filter.value);
        const keep=item=>norm(item).includes(q);
        const visible=rows.filter(r=>keep(r.text+" "+day(r))).slice(0,100);
        const notes=pages.filter(x=>keep(x.title||"Untitled")).slice(0,100);
        const bills=payments().filter(r=>!archived(r.date)&&(!r.project||r.project===p.id)&&keep(r.name+" "+r.date)).slice(0,100);
        $("#p8-linklist").innerHTML=section("Notebook pages",notes.map((x,i)=>line("page",i,x.title||"Untitled",x.kind||"Page",p.pages.includes(x.id))).join(""),"No available pages.")+
          section("Diary entries",visible.map((r,i)=>line("tag",i,r.text,detail(r),r.detail?.project===p.id)).join(""),"No available entries.")+
          (bills.length?section("Finances",bills.map((r,i)=>line("payment",i,r.name,amount(r),r.project===p.id)).join("")):"")+
          "<small>Up to 100 matching items per group. Archived entries and items linked to other projects are excluded.</small>";
        actions("tag",async i=>{
          const r=visible[i],next=r.detail?.project===p.id?"":p.id;
          if(await request({op:"organise8",...identity(r),detail:{project:next}})){
            const updated=ui.rows(r.key).find(x=>x.id===r.id);
            if(updated)rows[rows.indexOf(r)]=updated;
            render();refresh();
          }
        });
        actions("page",async i=>{
          const id=notes[i].id;
          p.pages=p.pages.includes(id)?p.pages.filter(x=>x!==id):[...p.pages,id];
          if(await ui.persist(null))refresh();
        });
        actions("payment",async i=>{
          const bill=bills[i];
          if(bill.project===p.id)delete bill.project;
          else bill.project=p.id;
          if(await ui.persist(null))refresh();
        });
      }
      $("#p8-return").onclick=()=>project(p.id);
      filter.oninput=refresh;refresh();
    }
    function handle(action){
      const [prefix,name,arg]=action.split("/");
      if(prefix!=="p8")return false;
      const routes={compare:()=>compare(),tasks,tomorrow,someday,projects:projectList,project:()=>project(arg),history};
      if(!Object.hasOwn(routes,name))return false;
      routes[name]();return true;
    }
    return {fields,update,handle};
  }
  return {clean,projects,links,attach,occurrence};
})();
