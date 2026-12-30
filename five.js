// Planning controls use the same records, SQLite commands and undo journal as the spread.
globalThis.DiaryFive = function DiaryFive(api) {
  const {state, items, request, openSheet, closeSheet, render, sheet, showError, first, last,
    ui, editor, revealTime, draw, paper, overlay} = api;
  const {settings, btn, icon, entryRow, primary, rows, navigate, persist} = ui;
  const D = DiaryDates, P = Paper, esc = P.escape, key = D.key;
  const date = s => new Date(s+"T00:00:00Z");
  const $ = s => sheet.querySelector(s);
  const canVisit = d => Number.isFinite(+d) && d >= first && d <= D.add(last,6);
  const group = contents => '<div class="q5-group">'+contents+'</div>';
  const panel = (title,html,back = ui.menu) => openSheet(title,'<div class="q-inner q5">'+html+'</div>',back,"panel");
  const options = (pairs,selected) => pairs.map(pair=>{
    const [value,label] = Array.isArray(pair) ? pair : [pair,pair];
    return `<option value="${value}"${String(selected)===String(value)?" selected":""}>${esc(label)}</option>`;
  }).join("");
  const identity = r => ({key:r.key,id:r.id,seriesId:r.seriesId});
  const current = () => {
    const d = D.localDate();
    if (key(D.monday(d)) === key(state.start) && (!state.portrait || state.side===Number([0,5,6].includes(d.getUTCDay())))) return d;
    return D.add(state.start, state.side && state.portrait ? 4 : 0);
  };
  const typeLabel = type => type==="Event" ? "All-day event" : type;
  const categories = ["Focus", ...P.categories];
  const reviewGroups = [0, ...DiaryDecor.sectionOrder.map(i=>i+1)];
  const reviewIcon = c => c ? DiaryDecor.glyph(c-1, settings.glyphs[c-1]) : icon("done");
  let selection, reviewWeek, eventRows, dayRows, currentDay;
  let destination;
  const plan7=Plan7.attach(api,reviewItems);
  function reviewItems(week) {
    const tasks = [], until = key(D.add(week,7));
    for (const c of reviewGroups) {
      for (let i=0; i<(c===0?7:1); i++) {
        const id=key(D.add(week,i))+(c===0?"/priority":"/note"+(c-1));
        for (const row of rows(id)) {
          // A move within this week is counted only at its destination. Each
          // separate occurrence of a repeating task counts on its own date.
          if (row.eventKind || (row.carried && row.carriedTo && row.carriedTo<until)) continue;
          tasks.push({row,c});
        }
      }
    }
    return tasks;
  }
  function review(week, keep=false) {
    reviewWeek = week;
    const tasks=reviewItems(week);
    let done=0, carried=0, archived=0;
    for(const {row} of tasks) {
      if (row.carried) carried++;
      else if (row.done) done++;
      else if (DiaryRefill.isArchived(settings,row.key)) archived++;
    }
    const open=tasks.length-done-carried;
    if (!keep) {
      destination=D.add(week,7);
      selection = [];
      for (const {row,c} of tasks) {
        if (row.locked || row.done || row.carried || DiaryRefill.isArchived(settings,row.key)) continue;
        const allowCarry = week<last && !DiaryRefill.isArchived(settings,key(D.add(date(row.key.slice(0,10)),7)));
        const carry = settings.forward && settings.forwardGroups[c] && allowCarry;
        selection.push({row,c,allowCarry,action:carry?"carry":"leave"});
      }
    }
    const counts = () => ["carry","done","leave"].map(a=>selection.filter(r=>r.action===a).length);
    const summary = () => {
      const [carry,done,leave]=counts();
      $("#q5-totals").textContent = carry+" to carry · "+done+" to complete · "+leave+" to leave";
      $("[data-action='q5/confirm']").disabled = !carry && !done;
    };
    const n=destination;
    panel("Weekly review",`<div class="q5-lead"><div class="q5-date"><b>${P.month(week).slice(0,3)}</b>${week.getUTCDate()}</div>
      <div><h3>Week ${D.week(week)} · ${ui.range(week)}</h3><small>${reviewGroups.map(c=>categories[c]).join(" · ")}</small></div></div>
      <div class="q66-counts" role="group" aria-label="Weekly completion">
        <span><b>${done}</b>Completed</span><span><b>${open}</b>Open</span><span><b>${carried}</b>Carried forward</span>
      </div>
      ${globalThis.Journal8?.weekly(settings,week)||""}
      ${archived ? '<small>Archived items are read-only. Reopen the year in Year-end refill to make changes.</small>' : ''}
      ${selection.length ? '<h3>Review open items</h3>' : ''}
      ${group(selection.map(({row,c,action,allowCarry},i)=>`<label class="q5-choice">${reviewIcon(c)}<span><b>${esc(row.text)}</b><small>${categories[c]}${c===0?" · "+P.name(date(row.key.slice(0,10))):""}${row.repeat||row.seriesId?" · Repeats":""}</small></span>
      <select data-review="${i}" aria-label="Action for ${esc(row.text)}">${options([...(allowCarry?[["carry","Carry"]]:[]),["done","Done"],["leave","Leave"]],action)}</select></label>`).join("") || '<p>No open items to review for this week.</p>')}
      <label class="q5-choice">${icon("bell")}<span>Review reminder</span>
      <select id="q5-reminder">${options([["off","Off"],["sun18","Sunday at 6 pm"],["sun20","Sunday at 8 pm"],["mon07","Monday at 7 am"]],settings.reviewTime)}</select></label>
      ${selection.length && week<last ? `<label class="q5-choice">Carry to week of<input type="date" id="p7-later" value="${key(n)}" min="${key(D.add(week,7))}" max="${key(last)}"></label>
      <small id="p7-later-label">Keep originals here and carry to ${ui.range(n)}. Existing matches are skipped.</small>` : ''}
      <div id="q5-totals" role="status"></div>${primary("q5/confirm","Review changes","q-end")}
      ${entryRow("glance7","week","My Week at a Glance","Goals, appointments and upcoming birthdays")}
      ${entryRow("taskTemplates/review","todo","Task templates","Preview daily and weekly routines")}`);
    $("#q5-totals").hidden=$("[data-action='q5/confirm']").hidden=!selection.length;
    summary();
    if($("#p7-later"))$("#p7-later").onchange=e=>{
      const chosen=D.monday(date(e.target.value));
      if(!(chosen>week&&chosen<=last)) {
        e.target.value=key(destination);
        return showError("Choose a later week.");
      }
      destination=chosen;
      e.target.value=key(chosen);
      $("#p7-later-label").textContent="Carry to "+ui.range(chosen)+". Existing matches are skipped.";
    };
    for(const el of sheet.querySelectorAll("[data-review]")) el.onchange=()=>{
      selection[+el.dataset.review].action=el.value;
      summary();
    };
    $("#q5-reminder").onchange=async e=>{
      settings.reviewTime=e.target.value;
      await persist(null);
      if ($("#q5-reminder")) $("#q5-reminder").value=settings.reviewTime;
    };
  }
  function confirmReview() {
    const changes = selection.filter(x=>x.action!=="leave");
    if (!changes.length) return;
    const target=row=>D.add(destination,(date(row.key.slice(0,10))-reviewWeek)/86400000);
    const describe=row=>{
      const to=target(row),k=key(to)+row.key.slice(10);
      if(DiaryRefill.isArchived(settings,k))return "Archived · choose a different week";
      const match=rows(k).find(r=>Planning6.itemIdentity(r)===Planning6.itemIdentity(row));
      if(match&&match.seriesId!==(row.seriesId||row.id))return "Skip duplicate · "+P.label(to);
      return "Carry to "+P.label(to)+" · "+to.getUTCFullYear();
    };
    panel("Review changes",group(changes.map(({row,action})=>`<div class="q5-choice">${icon(action==="carry"?"carry":"done")}<span>${esc(row.text)}
      <small>${action==="carry"?describe(row):"Mark done"}</small></span></div>`).join(""))+
      primary("q5/apply","Apply "+changes.length+(changes.length===1?" change":" changes"),"q-end"),()=>review(reviewWeek,true));
  }
  async function apply() {
    const chosen = selection.filter(x=>x.action!=="leave");
    if(!chosen.length) return;
    const result=await request({op:"review",start:key(reviewWeek),
      ...(chosen.some(x=>x.action==="carry")&&+destination!==+D.add(reviewWeek,7)?{dest:key(destination)}:{}),
      selection:chosen.map(({row,action})=>({...identity(row),action}))});
    if (result) navigate(chosen.some(x=>x.action==="carry") ? destination : reviewWeek,0);
  }

  // Template definitions are portable diary preferences. Applying one writes
  // normal entries in a single undoable transaction after an explicit preview.
  const listNames = {priority:"Focus", ...Object.fromEntries(DiaryDecor.sectionChoices())};
  const countTasks = n => n+" "+(n===1?"task":"tasks");
  const interval = r => r==="Never"?"Once":r;
  const taskDate = id => P.label(date(id))+" "+id.slice(0,4);
  const repeatOptions = slot => [
    ["Never","Once"], ...(slot==="priority"?[["Daily","Daily"]]:[]), ["Weekly","Weekly"]
  ];
  const listSymbol = slot => ({priority:"today",note2:"todo",note3:"pen",note0:"system",note1:"send"})[slot];
  let templateBack, templateIndex, schedule, plannedTasks;
  function templates() {
    const saved=settings.taskTemplates;
    const list=saved.map((t,i)=>entryRow("tpl/open/"+i,listSymbol(t.slot),t.name,
      interval(t.repeat)+" · "+listNames[t.slot]+" · "+countTasks(t.tasks.length))).join("");
    panel("Task templates",
      `<h3>My routines</h3>
      ${list ? group(list) : '<p>Save tasks you use together, such as a morning checklist or a weekly shopping list.</p>'}
      ${primary("tpl/new",icon("plus")+"New template")}
      ${entryRow("t13/routines","clock","Flexible routines","Weekdays, alternating weeks or a monthly pattern")}
      <small>Choose dates and preview each routine before adding anything to your diary.</small>
      ${entryRow("routine","archive","Copy weekly routine","Copy existing entries to another week")}`, templateBack);
  }
  function editTemplate(index) {
    templateIndex=index;
    const original=settings.taskTemplates[index];
    const t=original || {name:"",slot:"note2",repeat:"Weekly",tasks:[]};
    panel(original?"Edit template":"New template",`
      <label class="q66-field">Template name<input id="tpl-name" type="text" maxlength="70" autocomplete="off"
        placeholder="Weekly errands" value="${esc(t.name)}"></label>
      ${group(`<label class="q5-choice">Add to<select id="tpl-slot">${options(Object.entries(listNames),t.slot)}</select></label>
      <label class="q5-choice">Repeat<select id="tpl-repeat">${options(repeatOptions(t.slot),t.repeat)}</select></label>`)}
      <small id="tpl-hint"></small>
      <label class="q66-field">Tasks · one per line<textarea id="tpl-lines" rows="6"
        placeholder="Return library books&#10;Pick up groceries">${esc(t.tasks.join("\n"))}</textarea></label>
      <small id="tpl-count" role="status"></small>
      ${primary("tpl/save","Save template")}${original ? btn("tpl/delete","Delete template","q-textact") : ""}`,
      original ? () => chooseTemplate(index) : templates);
    const list=$("#tpl-slot"),lines=$("#tpl-lines"),repeat=$("#tpl-repeat");
    const recount=()=>{
      const all=readTasks(lines.value);
      $("#tpl-count").textContent=countTasks(all.length)+" · Up to 100 tasks · "+(list.value==="priority"?80:240)+" characters each";
      $("#tpl-hint").textContent=list.value==="priority"?"Choose a date for daily or weekly tasks.":"Weekly lists start on Monday. For daily tasks, choose Focus.";
    };
    list.onchange=()=>{
      const previous=repeat.value;
      repeat.innerHTML=options(repeatOptions(list.value),previous==="Daily"?"Weekly":previous);
      recount();
    };
    lines.oninput=recount;
    recount();
  }
  function readTasks(text) {
    const seen=new Set();
    return text.split(/\r?\n/).map(v=>v.trim()).filter(line=>{
      const id=line.replace(/\s+/g," ").toLowerCase();
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
  async function saveTemplate() {
    const name=$("#tpl-name").value.trim(),slot=$("#tpl-slot").value,repeat=$("#tpl-repeat").value;
    const tasks=readTasks($("#tpl-lines").value);
    const index=templateIndex<0?settings.taskTemplates.length:templateIndex;
    if (!name) return showError("Name the template first.");
    if (settings.taskTemplates.some((t,i)=>i!==index && t.name.toLowerCase()===name.toLowerCase()))
      return showError("A template already has this name.");
    const limit=slot==="priority"?80:240;
    if (!tasks.length || tasks.length>100 || tasks.some(line=>line.length>limit))
      return showError("Enter 1 to 100 tasks, each up to "+limit+" characters.");
    settings.taskTemplates[index]={name,slot,repeat,tasks};
    if (await persist(null)) chooseTemplate(index);
  }
  function removeTemplate() {
    const t=settings.taskTemplates[templateIndex];
    panel("Delete template",`<h3>${esc(t.name)}</h3><p>Tasks already added to your diary and their repeats will stay in place.</p>
      ${primary("tpl/remove","Delete template")}${btn("tpl/edit","Cancel","q-textact")}`,()=>editTemplate(templateIndex));
  }
  async function confirmRemoval() {
    settings.taskTemplates.splice(templateIndex,1);
    if (await persist(null)) templates();
  }
  function chooseTemplate(index, keep=false) {
    templateIndex=index;
    const t=settings.taskTemplates[index];
    const weekly=t.slot!=="priority";
    if (!keep) schedule={start:key(weekly?state.start:current()),repeat:t.repeat,until:""};
    const dates=`min="${key(first)}" max="${key(D.add(last,6))}"`;
    panel("Schedule tasks",`
      <div class="q-line"><h3>${esc(t.name)}</h3>${btn("tpl/edit","Edit","q-textact")}</div>
      <small>${listNames[t.slot]} · ${countTasks(t.tasks.length)}</small>
      ${group(`<label class="q5-choice">${weekly?"Week of":"First day"}<input id="tpl-start" type="date" ${dates} value="${schedule.start}"></label>
        <label class="q5-choice">Repeat<select id="tpl-repeat">${options(repeatOptions(t.slot),schedule.repeat)}</select></label>
        <label class="q5-choice" id="tpl-end">Last day<input id="tpl-until" type="date" ${dates} value="${schedule.until}"></label>`)}
      <small id="tpl-when" aria-live="polite"></small>
      ${group(t.tasks.map(text=>`<div class="q5-choice">${icon(listSymbol(t.slot))}<span>${esc(text)}</span></div>`).join(""))}
      ${primary("tpl/preview","Preview tasks")}`,templates);
    const start=$("#tpl-start"),repeat=$("#tpl-repeat"),until=$("#tpl-until");
    function updateDates(){
      if (weekly && start.value && start.validity.valid) start.value=key(D.monday(date(start.value)));
      const once=repeat.value==="Never";
      $("#tpl-end").hidden=once;
      until.min=start.value || key(first);
      $("#tpl-when").textContent=(weekly?"Each list belongs to the week starting Monday. ":"")+
        (once?"Each task will be added once.":"Leave the last day blank to keep repeating.");
    }
    start.onchange=repeat.onchange=updateDates;
    updateDates();
  }
  async function previewTasks(){
    const t=settings.taskTemplates[templateIndex];
    const start=$("#tpl-start"),until=$("#tpl-until"),repeat=$("#tpl-repeat").value;
    if (!start.value || !start.validity.valid) return showError("Choose a date in your diary.");
    if(repeat!=="Never" && !until.validity.valid) return showError("Choose a valid last day on or after the first task.");
    schedule={start:start.value,repeat,until:repeat==="Never"?"":until.value};
    const plan={key:schedule.start+"/"+t.slot,repeat,tasks:t.tasks,detail:schedule.until?{until:schedule.until}:undefined};
    const result=await request({op:"previewTasks",...plan},false);
    if(!result) return;
    if(!Array.isArray(result.taskPreview))return showError("Couldn’t preview these tasks. Please reopen the diary.");
    const candidates=result.taskPreview.filter(t=>!t.conflict), skipped=result.taskPreview.length-candidates.length;
    const entries=result.taskPreview.map(task=> task.conflict?
      `<div class="q5-choice">${icon("info")}<span>${esc(task.text)}<small>Skipped · Already on ${taskDate(task.conflict)}</small></span></div>`:
      `<label class="q5-choice"><input type="checkbox" data-planned-task checked><span>${esc(task.text)}</span></label>`).join("");
    const when=interval(repeat)+" · "+taskDate(schedule.start)+(schedule.until?" – "+taskDate(schedule.until):"");
    panel("Preview tasks",`<h3>${esc(t.name)}</h3>
      <small>${listNames[t.slot]} · ${when}</small>
      ${group(entries)}
      ${skipped?'<small>'+countTasks(skipped)+' skipped. A matching task on any date prevents a duplicate series.</small>':""}
      ${candidates.length ? primary("tpl/apply","Add "+countTasks(candidates.length)) : "<p>All these tasks are already scheduled.</p>"}
      ${btn("tpl/dates","Change dates","q-textact")}`,()=>chooseTemplate(templateIndex,true));
    plannedTasks=null;
    if(!candidates.length) return;
    const checks=[...sheet.querySelectorAll("[data-planned-task]")];
    const apply=$('[data-action="tpl/apply"]');
    function selectTasks(){
      const tasks=candidates.filter((_,i)=>checks[i].checked).map(t=>t.text);
      plannedTasks={...plan,tasks};
      apply.disabled=!tasks.length;
      apply.textContent=tasks.length?"Add "+countTasks(tasks.length):"Choose tasks to add";
    }
    for(const check of checks) check.onchange=selectTasks;
    selectTasks();
  }
  async function applyTasks() {
    if(!plannedTasks?.tasks.length) return;
    const result=await request({op:"applyTasks",...plannedTasks});
    if(!result) return;
    plannedTasks=null;
    const slot=settings.taskTemplates[templateIndex].slot;
    if (slot!=="priority") {
      state.reviewWeek=schedule.start;
      state.listsCollapsed=false;
      state.collapsedSections.delete(Number(slot[4]));
      navigate(date(schedule.start),state.side);
    } else navigate(date(schedule.start));
  }
  function templateAction(action,index){
    switch(action){
      case "new": return editTemplate(-1);
      case "open": return chooseTemplate(+index);
      case "edit": return editTemplate(templateIndex);
      case "save": return saveTemplate();
      case "delete": return removeTemplate();
      case "remove": return confirmRemoval();
      case "preview": return previewTasks();
      case "dates": return chooseTemplate(templateIndex,true);
      case "apply": return applyTasks();
    }
  }

  // Build an event index per rendered week. Long events starting on earlier
  // pages only have one editable record. Additional dates link to that record.
  let spans = new Map();
  let indexedWeek, indexedVersion;
  rows.clearEvents=()=>{spans.clear();indexedWeek=null;};
  function indexEvents(weekStart=state.start) {
    if(indexedVersion===rows.generation&&indexedWeek===+weekStart)return;
    indexedVersion=rows.generation;
    indexedWeek=+weekStart;
    spans = new Map();
    const longest=rows.eventSpan;
    if(!longest)return;
    for(let i=1-longest;i<7;i++){
      const d=D.add(weekStart,i);
      for(const row of rows(key(d)+"/priority")) {
        if(!row.eventKind) continue;
        for(let j=Math.max(0,-i);j<(row.span||1)&&i+j<7;j++){
          const k=key(D.add(d,j));
          if(!spans.has(k)) spans.set(k,[]);
          spans.get(k).push(row);
        }
      }
    }
  }
  state.indexEvents=indexEvents;
  state.eventsFor=id=>spans.get(id)||[];
  const eventInfo = row => {
    const start=date(row.key.slice(0,10)), end=D.add(start,(row.span||1)-1);
    return typeLabel(row.eventKind)+Plan7.age(row)+" · "+P.label(start)+((row.span||1)>1?" – "+P.label(end):"");
  };
  function events() {
    eventRows=[...new Set([...spans.values()].flat())];
    const display=eventRows.map((row,i)=>entryRow("q5/event/"+i, "year",row.text,eventInfo(row))).join("");
    panel("Dates & events",`<h3>Week ${D.week(state.start)} · ${ui.range(state.start)}</h3>
      ${group(display || "<p>No special dates this week.</p>")}
      <h3>Add to the diary</h3>
      <label class="q5-choice">Starts<input type="date" id="q5-start" min="${key(first)}" max="2099-12-31" value="${key(current())}"></label>
      ${group(["Birthday","Anniversary","Event"].map(type=>entryRow("q5/new/"+type,"plus",typeLabel(type),type==="Event"?"One day or several days":"Repeats every year")).join(""))}
      <label class="q5-choice"><span>Warn about overlaps<small>Start times must still be different.</small></span><input type="checkbox" id="q6-warn" ${settings.overlapWarning?"checked":""}></label>
      <label class="q5-choice"><span>Show current time</span><input type="checkbox" id="q5-now" ${settings.showNow?"checked":""}></label>`);
    $("#q6-warn").onchange=async e=>{
      settings.overlapWarning=e.target.checked;
      await persist(null);
      if ($("#q6-warn")) $("#q6-warn").checked=settings.overlapWarning;
    };
    $("#q5-now").onchange=async e=>{
      settings.showNow=e.target.checked;
      await persist(null);
      if ($("#q5-now")) $("#q5-now").checked=settings.showNow;
    };
  }
  function eventEdit(row) {
    if (!row) return;
    const id=row.key.slice(0,10);
    navigate(date(id));
    editor(id,row.key.slice(11),row);
  }
  function addEvent(type){
    const id=$("#q5-start").value;
    if (!canVisit(date(id))) return showError("Choose a date on the diary pages.");
    navigate(date(id));
    editor(id,"priority",null);
    $("#q5-kind").value=type;
    $("#q5-kind").dispatchEvent(new Event("change",{bubbles:true}));
  }
  function bookmark(){
    const [id,side]=settings.bookmark.split("/");
    const label=(d,s)=>ui.range(d)+" "+D.add(d,3).getUTCFullYear()+" · "+(+s?"Fri–Sun":"Mon–Thu");
    panel("Bookmark ribbon",group(
      (id ? entryRow("q5/jump","week","Open bookmarked week",label(date(id),side)):"")+
      entryRow("q5/mark","plus",id?"Move ribbon here":"Mark this page",label(state.start,state.side))+
      (id ? entryRow("q5/remove","close","Remove ribbon"):"")));
  }
  async function mark(remove){
    settings.bookmark=remove?"":key(state.start)+"/"+state.side;
    if(await persist(null)) closeSheet();
  }
  // Add fields inside the existing editor. An occurrence is independent of the template.
  function fields(row,k) {
    const form=$("form"), slot=k.split("/")[1];
    form.querySelector(".q5-fields")?.remove();
    if (slot==="month"){
      if(row){
        const box=document.createElement("div");
        box.className="q5-fields";
        box.innerHTML='<div class="q6-edit"><button type="button" id="q6-duplicate">Duplicate this item</button></div>';
        form.querySelector(".actions").before(box);
        const copy=$("#q6-duplicate");
        copy.onclick=()=>{
          copy.type="submit";
          try { form.requestSubmit(copy); } finally { copy.type="button"; }
        };
      }
      return;
    }
    const box=document.createElement("div");
    box.className="q5-fields";
    const timed=slot.includes(":"), daily=slot==="priority";
    if(timed) {
      const mins=Array.from({length:76},(_,i)=>(i+1)*15);
      if(row?.duration&&!mins.includes(row.duration))mins.push(row.duration);
      box.innerHTML=`<label>Duration<select id="q5-duration">${options(mins.map(m=>[m,m<60?m+" minutes":Math.floor(m/60)+" h"+(m%60?" "+m%60+" min":"")]),row?.duration||30)}</select></label>`+
      (row?`<label class="q5-check"><input type="checkbox" id="q5-complete" ${row.done?"checked":""}>Completed</label>
       <button type="button" id="q5-copy">Copy to selected date and time</button>`:"");
    } else {
      const rules=daily?["Never","Daily","Weekly","Fortnightly","Monthly","Yearly",...Planning6.ordinals]:["Never","Weekly","Fortnightly"];
      const type=row?.eventKind||"";
      const start=date(k.slice(0,10));
      box.innerHTML=(daily?`<label>Entry type<select id="q5-kind">${options([["","Focus"],"Birthday","Anniversary",["Event","All-day event"]],type)}</select></label>
        <div id="q5-eventopts" ${type?"":"hidden"}><label>Through<input type="date" id="q5-end" min="${key(start)}" max="${key(D.add(start,365))}" value="${key(D.add(start,(row?.span||1)-1))}"></label>
        <label>Remind me<select id="q5-alert">${options([[0,"On the day"],[1,"1 day before"],[7,"1 week before"],[-1,"Never"]],row?.alertDays??0)}</select></label></div>`:"")+
        (row?.seriesId ? '<small>Changes apply to this occurrence only.</small>':
        `<label>Repeat<select id="q5-repeat">${options(rules,row?.repeat||"Never")}</select></label>`);
    }
    form.querySelector(".actions").before(box);
    if (row?.skip?.length && $("#q5-repeat")) {
      const selected=$("#q5-repeat").selectedOptions[0];
      if (selected) selected.textContent+=" with exceptions";
    }
    const copy=$("#q5-copy");
    if (copy) copy.onclick=()=>{
      // Keep the keyboard's default form action as Save, even when Copy is visible.
      copy.type="submit";
      try { form.requestSubmit(copy); } finally { copy.type="button"; }
    };
    if (daily) $("#q5-kind").onchange=()=>{
      const value=$("#q5-kind").value;
      $("#q5-eventopts").hidden=!value;
      if ($("#q5-repeat")) $("#q5-repeat").value=["Birthday","Anniversary"].includes(value)?"Yearly":"Never";
      if (value) $("#q5-alert").value=value==="Event"?"0":"1";
    };
    ui.planning.fields(row,k,box);
    plan7.addEditor(row,k,box);
  }
  function values(cmd,row,submitter) {
    if ($("#q5-repeat")) cmd.repeat=$("#q5-repeat").value;
    if ($("#q5-kind")) {
      cmd.eventKind=$("#q5-kind").value;
      if (cmd.eventKind) {
        const days=1+(date($("#q5-end").value)-date(cmd.key.slice(0,10)))/86400000;
        if (!(days>=1 && days<=366)) return showError("Choose an end date within a year of the start.");
        cmd.span=days;
        cmd.alertDays=+$("#q5-alert").value;
      }
    }
    if ($("#q5-duration")) {
      cmd.duration=+$("#q5-duration").value;
      cmd.createOnly=!row;
      cmd.done=!!$("#q5-complete")?.checked;
      if (submitter?.id==="q5-copy") {
        if (!cmd.dest || cmd.dest===cmd.key) return showError("Choose a different date or time for the copy.");
        cmd.op="copy";
      }
    }
    return ui.planning.values(cmd,row,submitter);
  }

  const clock = m => String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
  const minutes = () => { const now=new Date(); return now.getHours()*60+now.getMinutes(); };
  function dayView(day, position) {
    if (!canVisit(day)) return;
    currentDay = day;
    state.selectedDate = key(day);
    const id=key(day), today=key(D.localDate())===id;
    const labels=DiaryDecor.holidayLines(day).map(x=>typeof x==="string"?x:x.label).filter(Boolean);
    const top=`<div class="q5-lead"><div class="q5-date ${today?"is-today":""}">${day.getUTCDate()}</div>
      <div><h3>${P.name(day)}</h3><small>${P.month(day)} ${day.getUTCFullYear()} · Week ${D.week(day)}</small></div>
      ${btn("q5/dayPrev",icon("prev"),"q5-arrow","Previous day")}${btn("q5/dayNext",icon("next"),"q5-arrow","Next day")}</div>`;
    const list=state.priorityItems(id+"/priority");
    dayRows=[...list,...state.eventsFor(id).filter(r=>!list.includes(r))];
    const entries=dayRows.map((r,i)=>`<button type="button" data-action="q5/item/${i}" class="q5-dom ${r.done?"completed":""}">
      ${icon(r.done?"done":r.eventKind?"year":"todo")}<span ${DiaryWriting.attr(r,settings)}>${esc((globalThis.Focus16?.title(r)??r.text)+Plan7.age(r))}</span>${r.repeat||r.seriesId?icon("redo"):""}</button>`).join("");
    const dom=`<div class="q5-dominant">${btn("addNote/"+id+"/priority","Focus"+icon("plus"),"q5-head","Add Focus item")}${entries}
      <small>${esc(labels.join(" · "))}</small></div>`;
    const starts=new Set([...Planning6.times(),...Planning6.appointments(id,rows).map(r=>r.key.slice(11))]);
    const slots=[...starts].sort().map(slot=>{
      const k=id+"/"+slot, row=rows(k)[0];
      const minute=+slot.slice(0,2)*60+Number(slot.slice(3));
      const when=`<time>${slot}</time>`;
      if(!row) return `<button type="button" data-action="edit/${k}" class="q5-slot" data-slot="${k}">${when}<i></i></button>`;
      const category=row.detail?.category, colour=Planning6.palette[category];
      return `<div class="q5-slot" data-slot="${k}" ${colour?'style="--pm-category:'+colour+'"':""}>${when}
       <button type="button" data-action="edit/${k}" class="q5-planned ${colour?"pm-tagged":""} ${row.done?"completed":""}" ${DiaryWriting.attr(row,settings)}>
        ${colour?`<span class="pm-cat"><small>${esc(category)}</small><b>${esc(row.text)}</b></span>`:`<span>${esc(row.text)}</span>`}
        <small>– ${clock(minute+(row.duration||30))}</small></button>
       <button type="button" data-grip="${k}" aria-label="Move ${esc(row.text)}" data-action="edit/${k}" class="q5-grip">⠿</button></div>`;
    }).join("");
    panel("Day view",top+ui.planning.daySummary(day)+dom+`<div class="q5-hours" data-today="${today}">${slots}<div class="q5-midnight">Midnight · 12 am</div>
      <div class="q5-hourline" hidden></div></div><small>Drag the dotted handle to move. Tap an appointment to edit or copy.</small>`+
      `<div class="s6-day">${btn("journal/"+id,icon("pen")+"Journal","q-secondary")}${primary("q5/week","Show in week")}</div>`,closeSheet);
    const hours=$(".q5-hours");
    const initial=today&&settings.followClock!==false ? minutes() : (settings.startHour??5)*60;
    hours.scrollTop=position??dayPosition(hours,initial,false);
    for (const el of sheet.querySelectorAll("[data-grip]")) bindGrip(el);
    refresh();
  }
  // Rows may be taller when writing wraps and a custom start can lie
  // between two quarter-hour lines. Follow the actual rendered time labels.
  function dayPosition(hours,minute,interpolate){
    const slots=[...hours.querySelectorAll("[data-slot]")];
    const at=el=>+el.dataset.slot.slice(11,13)*60+Number(el.dataset.slot.slice(14));
    const i=Math.max(0,slots.findLastIndex(el=>at(el)<=minute));
    const row=slots[i],next=slots[i+1];
    if(!interpolate)return row.offsetTop;
    const center=el=>el.offsetTop+el.offsetHeight/2;
    const to=next?center(next):center(hours.querySelector(".q5-midnight"));
    return center(row)+(to-center(row))*(minute-at(row))/((next?at(next):1440)-at(row));
  }
  function refresh(){
    const mins=minutes(), marker=$(".q5-hourline");
    if(marker){
      marker.hidden=!settings.showNow||key(currentDay)!==key(D.localDate())||mins<300;
      if(!marker.hidden)marker.style.top=dayPosition(marker.parentElement,mins,true)+"px";
    }
    for(const mark of paper.querySelectorAll(".q5-now")) {
      const fraction=(mins/30-Number(mark.dataset.start));
      mark.style.display=(fraction>=0 && fraction<+mark.dataset.count)?"":"none";
      mark.setAttribute("transform","translate(0 "+(+mark.dataset.top+fraction*Number(mark.dataset.step))+")");
    }
  }
  function afterDraw(){
    if (state.annual) return;
    refresh();
    if (settings.bookmark && key(state.start)===settings.bookmark.slice(0,10) &&
        (!state.portrait||state.side===Number(settings.bookmark.at(-1)))) {
      paper.insertAdjacentHTML("beforeend",btn("bookmark",icon("week"),"q5-ribbon","Bookmark ribbon"));
    }
  }
  setInterval(()=>{ if(!document.hidden) refresh(); },30000);

  // Capture the grip immediately in day view. On paper, leave ordinary swipes
  // untouched unless the user holds a booked line still for a moment.
  let move;
  function cancel(){
    if(!move) return;
    clearTimeout(move.timer);
    clearTimeout(move.turnTimer);
    move.ghost?.remove();
    move.target?.classList.remove("q5-target");
    move=null;
  }
  function startMove(el,e,k,ready,selected,menuOnly=false){
    cancel();
    const row=selected||rows(k)[0];
    if(!row) return;
      if(api.schedule9&&!api.schedule9.movable(row)){
        if(el.dataset.grip)return;
        menuOnly=true;
      }
      move={el,row,x:e.clientX,y:e.clientY,id:e.pointerId};
    function start(){
      if(!move || !el.isConnected) return cancel();
      ready();
      if(menuOnly){move.menuOnly=true;return;}
      const ghost=document.createElement("div");
      ghost.className="q5-float";
      ghost.textContent=row.text;
      ghost.style.left=move.x+"px";
      ghost.style.top=move.y+"px";
      document.body.append(ghost);
      move.ghost=ghost;
      // Capture on the permanent paper so replacing a spread during a drag
      // does not lose the user's finger when the old SVG is disconnected.
      try { (el.dataset.grip?el:paper).setPointerCapture(e.pointerId); } catch {cancel();}
    }
    if (el.dataset.grip) start();
    else move.timer=setTimeout(start,370);
  }
  function hold(e,ready) {
    const handle=e.target.closest(".q6-grip,[data-task]");
    if(handle && e.isPrimary){
      const k=handle.dataset.listKey||key(state.start)+"/note2";
      const row=rows(k).find(r=>String(r.id??"s"+r.seriesId)===handle.dataset.task);
      if(row && !row.done && !row.carried)startMove(handle,e,k,ready,row);
      return;
    }
    const el=e.target.closest(".hour-slot");
    if(el && e.isPrimary) startMove(el,e,el.dataset.action.slice(5),ready);
    else if(e.isPrimary){
      const hit=e.target.closest(".list-text,.hit[data-action^='edit/']");
      const row=hit && api.pressRow(hit);
      if(row) startMove(hit,e,row.key,ready,row,true);
    }
  }
  function hoverPage(at,x){
    const bounds=paper.getBoundingClientRect();
    const nav=at?.closest("[data-action]")?.dataset.action;
    const mode=["prevWeek","nextWeek","tab/0","tab/1","earlierHours","laterHours"].includes(nav)?nav:
      x<bounds.left+13?"prev":x>bounds.right-13?"next":"";
    if(mode===move.hover)return;
    clearTimeout(move.turnTimer);
    move.hover=mode;
    if(!mode)return;
    move.turnTimer=setTimeout(()=>{
      if(!move || move.hover!==mode)return;
      if(mode.endsWith("Hours")){
        DiaryDecor.scrollHours(state,mode==="earlierHours"?-3:3);
      }else if(mode.startsWith("tab/")){
        state.side=Number(mode.at(-1));
      }else{
        const direction=mode.startsWith("prev")?-1:1;
        const half=state.portrait && !mode.endsWith("Week");
        if(half && state.side+direction>=0 && state.side+direction<=1)state.side+=direction;
        else {
          const monday=D.add(state.start,7*direction);
          if(monday<first || monday>last)return;
          state.start=monday;
          if(half)state.side=1-state.side;
        }
      }
      move.dest=null;
      move.target=null;
      render();
    },650);
  }
  function drag(e){
    if(!move||e.pointerId!==move.id) return false;
    if(move.menuOnly)return true;
    if(!move.ghost){
      if(Math.hypot(e.clientX-move.x,e.clientY-move.y)>8) cancel();
      return false;
    }
    const inDay=!!move.el.dataset.grip;
    const at=document.elementFromPoint(e.clientX,e.clientY);
    if(!inDay) hoverPage(at,e.clientX);
    const list=!inDay && /\/note[0-3]$/.test(move.row.key) && at?.closest('.week-list[data-total]');
    const focus=!inDay&&api.focus16&&/\/note[0-3]$/.test(move.row.key)&&at?.closest('.hit[data-action^="edit/"][data-action$="/priority"]');
    const target=list || focus || at?.closest(inDay?"[data-slot]":".hour-slot");
    move.target?.classList.remove("q5-target");
    move.target=target;
    target?.classList.add("q5-target");
    move.dest=target && (list?key(state.start)+"/note"+list.dataset.list:inDay?target.dataset.slot:target.dataset.action.slice(5));
    const ghost=move.ghost;
    ghost.style.left=Math.max(65,Math.min(innerWidth-65,e.clientX))+"px";
    ghost.style.top=Math.max(65,e.clientY)+"px";
    const targetName=focus?"Focus · "+P.label(date(move.dest.slice(0,10))):list && (globalThis.Organise14?.name(state,+list.dataset.list)||P.categories[+list.dataset.list]);
    ghost.textContent=(targetName?targetName+" · ":move.dest?P.label(date(move.dest.slice(0,10)))+" · "+move.dest.slice(11)+" · ":move.hover?"Hold to turn · ":"")+move.row.text;
    return true;
  }
  function drop(e){
    if(!move || e.pointerId!==move.id) return false;
    if(move.menuOnly || (move.ghost && !move.el.dataset.grip && !move.hover &&
        Math.hypot(e.clientX-move.x,e.clientY-move.y)<9)){
      const {el,row}=move;
      cancel();
      if (el.isConnected) api.pressMenu(el,row);
      return true;
    }
    if(!move.ghost){cancel();return false;}
    drag(e);
    const {row,dest,el}=move, day=!!el.dataset.grip;
    cancel();
    if(dest && dest!==row.key) {
      const pos=$(".q5-hours")?.scrollTop;
      const run=async()=>{
        const task=/\/note[0-3]$/.test(row.key);
        if(task&&dest.endsWith("/priority"))return api.focus16.drop(row,dest);
        const toList=/\/note[0-3]$/.test(dest);
        const cmd={op:task?"convert":"save",...identity(row),dest,text:row.text};
        if(task && !toList && (row.text.length>80||row.detail?.waiting||row.detail?.follow)){
          const d=row.detail||{};
          cmd.detail={...d,notes:[row.text.length>80?row.text:"",d.notes,d.waiting&&"Waiting for "+(d.waitingFor||"a reply"),d.follow&&"Follow up "+d.follow].filter(Boolean).join("\n")};
          cmd.text=Planning6.shortTitle(row.text);
        }
        if(!toList && !await ui.planning.check(cmd,row)) return;
        const response=await request(cmd);
        if (!response) return;
        if(toList)state.collapsedSections.delete(+dest.at(-1));
        draw();
        if(day){dayView(currentDay,pos);ui.recovery.inlineBar();}
        else ui.recovery.showBar();
      };
      run();
    }
    return true;
  }
  function bindGrip(el){
    el.onpointerdown=e=>startMove(el,e,el.dataset.grip,()=>{});
    el.onpointermove=e=>{if(drag(e))e.stopPropagation();};
    el.onpointerup=e=>{
      const changed=move?.dest && move.dest!==move.row.key;
      if(drop(e) && changed){
        e.stopPropagation();
        el.addEventListener("click",evt=>{evt.preventDefault();evt.stopPropagation();},{once:true});
      }
    };
  }
  function notification(k) {
    if(ui.planning.notification(k))return true;
    const match=/^(\d{4}-\d\d-\d\d)\/(weeklyReview|event\d+)$/.exec(k);
    if (!match) return false;
    const d=date(match[1]);
    if(canVisit(d)){
      navigate(d);
      if(match[2]==="weeklyReview") review(D.monday(d));
      else dayView(d);
    }
    return true;
  }
  function handle(kind,arg,n) {
    if(plan7.handle(kind))return true;
    if(ui.planning.handle(kind,arg,n))return true;
    if(kind==="taskTemplates") {
      templateBack=arg==="review"?()=>review(reviewWeek,true):ui.menu;
      templates();
    }
    else if(kind==="tpl") templateAction(arg,n);
    else if(kind==="weeklyReview") review(state.start);
    else if(kind==="dayView") dayView(arg ? date(arg) : current());
    else if(kind==="events") events();
    else if(kind==="bookmark") bookmark();
    else if(kind==="q5") {
      if(arg==="mark"||arg==="remove") mark(arg==="remove");
      if(arg==="jump") navigate(date(settings.bookmark.slice(0,10)),Number(settings.bookmark.at(-1)));
      if(arg==="confirm") confirmReview();
      if(arg==="apply") apply();
      if(arg==="new") addEvent(n);
      if(arg==="event") eventEdit(eventRows[n]);
      if(arg==="item") eventEdit(dayRows[n]);
      if(arg==="dayNext"||arg==="dayPrev"){
        const d=D.add(currentDay,arg==="dayNext"?1:-1);
        if(canVisit(d)) { navigate(d); dayView(d); }
      }
      if(arg==="week") navigate(currentDay);
    } else return false;
    return true;
  }
  return {afterDraw,fields,values,handle,notification,hold,drag,drop,cancel,refresh};
};

// Reject malformed records before using restored templates in controls.
globalThis.DiaryFive.templates = value => !Array.isArray(value) ? [] : value.filter(t =>
  t && typeof t.name==="string" && t.name.trim() && t.name.length<=70 &&
  ["priority","note2","note3","note0","note1"].includes(t.slot) &&
  (["Never","Weekly"].includes(t.repeat) || (t.slot==="priority" && t.repeat==="Daily")) &&
  Array.isArray(t.tasks) && t.tasks.length>0 && t.tasks.length<=100 &&
  t.tasks.every(s=>typeof s==="string" && s.trim() && !/[\r\n\0]/.test(s) && s.length<=(t.slot==="priority"?80:240))
);
