// Week filters are view preferences. Never rewrite the canonical order or
// hide items in the editor, reminders, search, review or printouts.
globalThis.Organise14=(()=>{
  const D=DiaryDates, P=Paper, esc=P.escape;
  const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const token=x=>typeof x==="string"&&/^[\w-]{1,80}$/.test(x);
  const items=a=>Array.isArray(a)?a:[];
  const today=()=>D.key(D.localDate());
  const date=d=>new Date(d+"T00:00:00Z");
  const readable=r=>r&&!r.locked&&(!r.detail?.private||window.DiaryPrivateOpen);
  const order={manual:"My order",due:"Due date or follow-up",abc:"Alphabetical"};
  const filters={all:"Everything",waiting:"Waiting for a response",pinned:"Pinned only",due:"Due or overdue"};
  const defaults={order:"manual",filter:"all",complete:"show",pins:true};
  function load(s,value){
    const data=value.organise14||{};
    s.organise14={
      sections:items(data.sections).filter(r=>token(r?.id)&&typeof r.name==="string"&&r.name.trim()),
      customItems:items(data.customItems).filter(r=>token(r?.id)&&token(r.section)&&
        /^\d{4}-\d\d-\d\d$/.test(r.week)&&typeof r.text==="string"&&r.text.trim()),
      order:Object.hasOwn(order,data.order)?data.order:"manual",
      filter:Object.hasOwn(filters,data.filter)?data.filter:"all",
      complete:["hide","last"].includes(data.complete)?data.complete:"show",
      pins:data.pins!==false
    };
  }
  const name=(st,i)=>st.settings?.organise14?.sections?.find(r=>r.id==="base-"+i)?.name||P.categories[i];
  const finished=r=>!!(r.done||r.carried);
  const due=r=>[r.detail?.deadline,r.detail?.follow].filter(Boolean).sort()[0]||"";
  function rows(st,i,entries){
    const opt=st.settings?.organise14;
    if(!opt||st.pdf||!entries.length)return entries;
    const visible=entries.filter(r=>{
      if(opt.complete==="hide"&&finished(r))return false;
      if(opt.filter==="pinned")return !!r.pinned;
      if(opt.filter==="waiting")return readable(r)&&!finished(r)&&!!r.detail?.waiting;
      if(opt.filter==="due")return readable(r)&&!finished(r)&&due(r)&&due(r)<=today();
      return true;
    });
    const byDate=r=>readable(r)&&due(r)||"z";
    return visible.sort((a,b)=>
      (opt.complete==="last"&&Number(finished(a))-Number(finished(b)))||
      (opt.pins&&Number(!!b.pinned)-Number(!!a.pinned))||
      (opt.order==="abc"?a.text.localeCompare(b.text):opt.order==="due"?byDate(a).localeCompare(byDate(b)):0));
  }
  const userLists=s=>items(s?.organise14?.sections).filter(r=>!r.id.startsWith("base-"));
  function custom(st){
    if(!st.settings||st.pdf||!st.start)return [];
    const week=D.key(st.start);
    return userLists(st.settings).filter(section=>!section.hidden).map(section=>{
      const all=items(st.settings.organise14.customItems).filter(r=>r.section===section.id&&r.week===week);
      const visible=rows(st,section.id,all);
      const collapsed=st.collapsedSections?.has(section.id)||!visible.length;
      return {...section,items:visible,all,collapsed,open:!collapsed};
    });
  }
  function details(r){
    if(!readable(r))return "";
    const lines=[],steps=items(r.detail?.steps);
    if(r.pinned)lines.push("Pinned");
    if(steps.length){
      const n=steps.filter(x=>x.done).length;
      lines.push(n+"/"+steps.length+" · "+Math.round(100*n/steps.length)+"%");
    }
    const stamp=(label,d)=>label+" "+(d===today()?"today":date(d).getUTCDate()+" "+P.month(date(d)).slice(0,3));
    if(!finished(r)&&r.detail?.deadline)lines.push(stamp(r.detail.deadline<today()?"Overdue":"Due",r.detail.deadline));
    if(!finished(r)&&r.detail?.waiting)lines.push(r.detail.follow?stamp("Follow up",r.detail.follow):"Waiting");
    return lines.join(" · ");
  }
  function attach(api){
    const {state,ui,sheet,openSheet,closeSheet,request,draw,render,paper,showError}=api;
    const {settings:s,menu,entryRow,btn,primary}=ui;
    const prefs=()=>s.organise14??={...defaults,sections:[],customItems:[]};
    const week=()=>D.key(state.start);
    const archived=d=>DiaryRefill.isArchived(s,d);
    const q=selector=>sheet.querySelector(selector);
    const panel=(title,body,back=menu)=>openSheet(esc(title),'<div class="q-inner q5 p8 o14">'+body+'</div>',back,"panel");
    const options=(names,selected)=>Object.entries(names).map(([id,label])=>
      `<option value="${esc(id)}" ${selected===id?"selected":""}>${esc(label)}</option>`).join("");
    const group=body=>'<div class="q-group">'+body+'</div>';
    const section=id=>userLists(s).find(x=>x.id===id);
    const saved=id=>prefs().customItems.find(x=>x.id===id);
    // Save the proposed changes through the shared diary bridge. Send a
    // protected list key so the preview has the same rules as built-in lists.
    async function save(next,protectedWeek){
      const encoded=JSON.stringify({...s,organise14:next});
      const cmd={op:"prefs",prefs:encoded};
      if(protectedWeek)cmd.key=protectedWeek+"/note2";
      if(!await request(cmd))return false;
      s.organise14=next;
      ui.confirmSettings(encoded);render();
      return true;
    }
    function start(){
      const opt=prefs();
      const count=s.organise9?.inbox?.length||0,projects=Plan8.projects(s).filter(p=>!p.archived);
      panel("Lists & projects",
        group(entryRow("o9/inbox","pen","Inbox",count?count+" to sort":"Capture a thought for later")+
          entryRow("p8/projects","book","Projects",projects.length+" active · Entries, files and finances")+
          entryRow("p8/tasks","check","Tasks & subtasks","Check off steps or open a task")+
          entryRow("waiting","clock","Waiting for","Replies and follow-ups"))+
        '<h3>Weekly lists</h3>'+
        '<form id="o14-options"><label>Sort by<select name="order">'+options(order,opt.order)+'</select></label>'+
        '<label>Show<select name="filter">'+options(filters,opt.filter)+'</select></label>'+
        '<label>Completed and carried items<select name="complete">'+options({show:"Keep in place",last:"Move to the bottom",hide:"Hide"},opt.complete)+'</select></label>'+
        '<label class="o14-check"><input name="pins" type="checkbox" '+(opt.pins?"checked":"")+'>Pinned items first</label>'+
        '<small>These settings apply to this device’s weekly pages. Select a list count to see all its entries.</small>'+
        '<div class="p8-controls"><button type="button" class="q-secondary" id="o14-reset">Reset</button>'+
        '<button class="q-primary">Apply</button></div></form>'+
        group(entryRow("o14/lists","sections","Names & custom lists","Rename sections or add new lists")));
      const form=q("#o14-options");
      form.onsubmit=async e=>{
        e.preventDefault();
        const f=form.elements;
        if(await save({...prefs(),order:f.order.value,filter:f.filter.value,complete:f.complete.value,pins:f.pins.checked}))closeSheet();
      };
      q("#o14-reset").onclick=()=>{
        for(const field of ["order","complete","filter"])form.elements[field].value=defaults[field];
        form.elements.pins.checked=true;
      };
    }
    function lists(){
      const defined=userLists(s);
      const input=(i,label,value)=>`<label>${esc(label)}<input type="text" maxlength="24" name="${esc(i)}" required value="${esc(value)}"></label>`;
      const extra=defined.map(r=>`<div class="o14-name">${input("custom-"+r.id,"Custom list",r.name)}
        <label class="o14-check"><input type="checkbox" name="show-${r.id}" ${r.hidden?"":"checked"}>Show</label></div>`).join("");
      panel("Names & custom lists",
        '<p>Names apply across all weeks. Renaming a list keeps its entries, icon and actions.</p>'+
        '<form id="o14-lists"><div class="p8-controls">'+
        DiaryDecor.sectionOrder.map(i=>input("base-"+i,P.categories[i],name(state,i))).join("")+'</div>'+
        '<h3>My weekly checklists</h3>'+extra+
        '<label>New list<input id="o14-new" maxlength="24" placeholder="Shopping, errands or ideas"></label>'+
        '<small>Each week starts with a fresh checklist. Hiding one keeps its saved items. Custom lists are visible whenever the diary is open.</small>'+
        '<button class="q-primary">Save lists</button></form>'+
        (defined.length?'<h3>All my lists this week</h3>'+group(defined.map(r=>entryRow("o14/all/"+r.id,"check",r.name,
          prefs().customItems.filter(x=>x.section===r.id&&x.week===week()).length+" saved"+(r.hidden?" · Hidden":""))).join("")):""),start);
      q("#o14-lists").onsubmit=async e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget);
        const sections=DiaryDecor.sectionOrder.map(i=>({id:"base-"+i,name:data.get("base-"+i).trim()}));
        for(const r of defined)sections.push({...r,name:data.get("custom-"+r.id).trim(),hidden:!data.has("show-"+r.id)});
        const extra=q("#o14-new").value.trim();
        if(extra)sections.push({id:id(),name:extra,hidden:false});
        const names=sections.map(x=>x.name.toLowerCase());
        if(names.includes("")||new Set(names).size!==names.length)return showError("Choose a different name for each list.");
        if(!await save({...prefs(),sections},week()))return;
        if(extra){
          state.listsCollapsed=false;
          draw();
          paper.querySelector(".weekly-stack .o14-list:last-child")?.scrollIntoView({block:"nearest"});
        }
        closeSheet();
      };
    }
    function allItems(sectionId){
      const list=section(sectionId);
      if(!list)return;
      const listRows=prefs().customItems.filter(r=>r.section===sectionId&&r.week===week());
      panel(list.name,'<p>'+esc(ui.range(state.start))+' · '+listRows.filter(finished).length+' of '+listRows.length+' complete</p>'+
        group(listRows.map(r=>entryRow("o14/edit/"+r.id,r.done?"check":"pen",r.text,[r.done?"Done":"Open",r.pinned?"Pinned":"",Plan8.projects(s).find(p=>p.id===r.project)?.title].filter(Boolean).join(" · "))).join("")||
          '<p>No items yet.</p>')+(!archived(week())?primary("o14/add/"+list.id,"Add item"):"<p>Archived diary</p>")+
          btn("o14/start","Sort & filter","q-secondary"),closeSheet);
    }
    async function replace(row){
      if(archived(row.week))return showError("Reopen the archived year to edit this list.");
      const previous=saved(row.id);
      const updated=previous?prefs().customItems.map(x=>x.id!==row.id?x:row):[...prefs().customItems,row];
      return save({...prefs(),customItems:updated},row.week);
    }
    function edit(sectionId,r=null){
      const list=section(sectionId);
      if(!list)return;
      const monday=r?.week||week();
      const readOnly=archived(monday);
      const projects=Plan8.projects(s).filter(p=>!p.archived||p.id===r?.project);
      const back=()=>allItems(list.id);
      panel(list.name,
        '<p>Week of '+esc(P.label(date(monday)))+' '+monday.slice(0,4)+'</p>'+
        '<form id="o14-item"><label>Item<textarea name="item" rows="3" maxlength="240" required '+(readOnly?"readonly":"")+'>'+esc(r?.text||"")+'</textarea></label>'+
        (readOnly?"<p>Archived diary</p>":
          '<label class="o14-check"><input type="checkbox" name="done" '+(r?.done?"checked":"")+'>Completed</label>'+
          '<label class="o14-check"><input type="checkbox" name="pinned" '+(r?.pinned?"checked":"")+'>Pin this item</label>'+
          (projects.length?'<label>Project<select name="project">'+options({"":"None",...Object.fromEntries(projects.map(p=>[p.id,p.title]))},r?.project)+'</select></label>':"")+
          '<button class="q-primary">Save item</button>'+
          (r?'<button class="q-textact" type="button" id="o14-remove">Delete item</button>':""))+'</form>',back);
      if(readOnly)return;
      api.appointments14?.noteVoice(q("#o14-item textarea"),"Dictate item");
      q("#o14-item").onsubmit=async e=>{
        e.preventDefault();
        const f=e.currentTarget.elements,text=f.namedItem("item").value.trim();
        if(!text)return showError("Write an item first.");
        const row={...r,id:r?.id||id(),week:monday,section:list.id,text,done:f.done.checked,pinned:f.pinned.checked};
        if(f.project)row.project=f.project.value;
        if(await replace(row)){
          state.collapsedSections.delete(list.id);draw();closeSheet();
          paper.querySelector('[data-action="o14/edit/'+row.id+'"]')?.scrollIntoView({block:"nearest"});
        }
      };
      if(r)q("#o14-remove").onclick=async e=>{
        const b=e.currentTarget;
        if(!b.dataset.confirm){b.dataset.confirm="1";b.textContent="Move to Recently deleted for 30 days? Tap again";return;}
        if(await Recovery15.discard(api,"list",r))closeSheet();
      };
    }
    function customSection(list){
      const label=esc(list.name),n=list.items.length,total=list.all.length;
      const title=DiaryDecor.glyph(2,0)+label;
      const button=n?
        `<button data-action="o14/toggle/${list.id}" data-week-icon="${list.id}" aria-expanded="${list.open}" aria-controls="o14-${list.id}">
          <svg class="q-icon list-chevron" aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>${title}</button>`:
        `<span data-week-icon="${list.id}">${title}</span>`;
      const content=list.items.map(r=>
        `<div class="list-row${r.done?" completed":""}">
         <button class="list-check" role="checkbox" aria-checked="${!!r.done}" aria-label="${r.done?"Reopen":"Complete"} ${esc(r.text)}" data-action="o14/check/${r.id}" ${archived(r.week)?"disabled":""}><span></span></button>
         <button class="list-text" data-action="o14/edit/${r.id}"><span>${esc(r.text)}</span>${r.pinned?'<small class="o14-meta">Pinned</small>':""}</button></div>`).join("");
      return `<section class="week-list o14-list${list.open?"":" folded-list"}" data-list="custom-${list.id}" aria-label="Weekly ${label}">
        <div class="list-heading">${button}
        <button class="list-count" data-action="o14/all/${list.id}" aria-label="Open all ${label} items"><small>${n===total?n:n+"/"+total}</small></button>
        <button class="list-add" data-action="o14/add/${list.id}" aria-label="Add to ${label}" ${archived(week())?"disabled":""}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M12 4v16"/></svg></button></div>
        <div id="o14-${list.id}" class="list-scroll" role="group" aria-label="${label} entries" data-key="${week()}/custom-${list.id}"${list.open?"":" hidden"}>${content}</div>
      </section>`;
    }
    function enhanceList(host,entries,k,refresh){
      if(!/\/note[0-3]$/.test(k))return;
      host.insertAdjacentHTML("beforebegin",btn("o14/start","Sort & filter weekly lists","q-secondary o14-sort"));
      const cells=host.querySelectorAll(".note-item");
      entries.forEach((r,i)=>{
        const cell=cells[i];
        if(!cell||!readable(r))return;
        const caption=details(r);
        if(caption){
          const label=document.createElement("small");
          label.className="q5-caption";label.textContent=caption;
          cell.querySelector(".edit-item").append(label);
        }
        if(r.seriesId||!r.id||archived(k))return;
        const pin=document.createElement("button");
        pin.type="button";pin.className="o14-pin";
        pin.setAttribute("aria-label",(r.pinned?"Unpin ":"Pin ")+r.text);
        pin.setAttribute("aria-pressed",String(!!r.pinned));
        pin.innerHTML=ui.icon("bookmark");
        pin.onclick=async()=>{
          if(await request({op:"pin",key:k,id:r.id,pinned:!r.pinned})){draw();refresh();}
        };
        cell.append(pin);
      });
    }
    function drawExtras(){
      const stack=paper.querySelector(".weekly-stack");
      if(!stack)return;
      for(const el of stack.querySelectorAll(".week-list[data-total]")){
        const count=el.querySelector(".list-count small");
        const i=Number(el.dataset.list),list=state.layout14?.lists[i].shown??rows(state,i,state.noteItems(week()+"/note"+i));
        if(count&&list.length!==Number(el.dataset.total)){
          count.textContent=list.length+"/"+el.dataset.total;
          count.parentElement.setAttribute("aria-label",name(state,i)+" · "+list.length+" shown · Open all "+el.dataset.total);
        }
        const labels=el.querySelectorAll(".list-row .list-text");
        labels.forEach((label,index)=>{
          const r=list[index],text=details(r);
          if(!text)return;
          const sub=document.createElement("small");
          sub.className="o14-meta";sub.textContent=text;
          if(!finished(r)&&due(r)&&due(r)<today())sub.classList.add("o14-late");
          label.append(sub);
        });
      }
      stack.insertAdjacentHTML("beforeend",(state.layout14?.extra??custom(state)).map(customSection).join(""));
    }
    function handle(action){
      const [,what,id]=action.split("/");
      switch(what){
        case "start":return start();
        case "lists":return lists();
        case "all":return allItems(id);
        case "add":return edit(id);
        case "edit":{
          const row=saved(id);
          if(row)return edit(row.section,row);
          break;
        }
        case "check":{
          const r=saved(id);
          if(r)return replace({...r,done:!r.done});
          break;
        }
        case "toggle":{
          const closed=state.collapsedSections;
          if(closed.has(id))closed.delete(id);else closed.add(id);
          draw();
          const heading=paper.querySelector('[data-action="o14/toggle/'+id+'"]');
          heading?.focus({preventScroll:true});
          heading?.closest(".week-list")?.scrollIntoView({block:"nearest"});
          break;
        }
      }
    }
    return api.organise14={handle,draw:drawExtras,enhanceList};
  }
  return {attach,load,name,custom,rows};
})();
