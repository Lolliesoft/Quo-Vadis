// Filing is explicit. Tags and follow-up contacts travel with their diary
// entry. Categorised checklists are ordinary notebook pages so they work
// with the existing home screen widget, history and recovery controls.
globalThis.Organise9=(()=>{
  const D=DiaryDates, key=D.key, esc=Paper.escape, N=Notebook7;
  const date=x=>new Date(x+"T00:00:00Z");
  const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const array=a=>Array.isArray(a)?a:[];
  const norm=s=>s.trim().replace(/\s+/g," ").toLowerCase();
  const readable=r=>!!r&&!r.locked&&(!r.detail?.private||!!window.DiaryPrivateOpen);
  const tags=r=>readable(r)?array(r.detail?.tags).filter(t=>typeof t==="string"&&t.trim()):[];
  const unique=a=>{
    const names=new Map();
    for(const value of a)if(!names.has(norm(value)))names.set(norm(value),value);
    return [...names.values()];
  };
  const splitTags=t=>unique(t.split(",").map(x=>x.trim().replace(/^#+/,"").trim().replace(/\s+/g," ")).filter(Boolean));
  const labels={shopping:"Shopping",packing:"Packing"};
  const starter={
    shopping:[
      ["Weekly groceries","Produce · Apples\nProduce · Spinach\nBakery · Bread\nDairy · Milk\nDairy · Eggs\nPantry · Coffee"],
      ["Home essentials","Cleaning · Dish soap\nCleaning · Laundry detergent\nPaper · Tissues\nPaper · Kitchen roll\nBathroom · Toothpaste"]
    ],
    packing:[
      ["Holiday","Travel · Passport\nTravel · Tickets\nTravel · Travel insurance\nClothes · Shirts\nClothes · Sleepwear\nClothes · Swimwear\nToiletries · Toothbrush\nToiletries · Sunscreen\nElectronics · Charger"],
      ["Business trip","Travel · Identification\nTravel · Hotel reservation\nOffice · Laptop\nOffice · Charger\nOffice · Presentation notes\nOffice · Business cards\nClothes · Work clothes\nClothes · Office shoes\nToiletries · Toothbrush"]
    ]
  };
  function load(s,v){
    s.organise9={inbox:array(v?.organise9?.inbox).filter(x=>x&&typeof x.id==="string"&&
      typeof x.text==="string"&&x.text.trim()).map(x=>({
        id:x.id,text:x.text,added:Number.isSafeInteger(x.added)?x.added:0
      }))};
  }
  function attach(api){
    const {items,state,ui,sheet,request,openSheet,editor,render,showError,first,last}=api;
    const {settings:s,menu,entryRow,recordTitle,persist}=ui;
    const today=()=>key(D.localDate()), min=key(first), max=key(D.add(last,6));
    const archived=d=>DiaryRefill.isArchived(s,d);
    const initialDate=()=>[min,today(),max].sort()[1];
    const projects=()=>Plan8.projects(s);
    const inboxItems=()=>(s.organise9??={inbox:[]}).inbox;
    const entries=()=>[...items.values()].flat().filter(readable);
    const $=q=>sheet.querySelector(q),all=q=>Array.from(sheet.querySelectorAll(q));
    const page=(title,body,back=menu)=>openSheet(esc(title),`<div class="q-inner q5 p8 o9">${body}</div>`,back,"panel");
    const group=body=>`<div class="q5-group">${body}</div>`;
    const tip=t=>`<small>${esc(t)}</small>`;
    const button=(id,t,c="q-secondary")=>`<button id="o9-${id}" class="${c}" type="button">${t}</button>`;
    const opt=(v,label)=>`<option value="${esc(v)}">${esc(label)}</option>`;
    const projectOptions=archived=>projects().filter(p=>archived||!p.archived).map(p=>opt(p.id,p.title+(p.archived?" · archived":""))).join("");
    const row=(id,title,sub)=>`<button class="p8-row" type="button" data-o9="${id}"><span>${esc(title)}${tip(sub)}</span>${ui.icon("next")}</button>`;
    const bind=fn=>all("[data-o9]").forEach(el=>el.onclick=()=>fn(+el.dataset.o9));
    const summary=(title,text)=>`<div class="p8-lead"><h3>${esc(title)}</h3>${tip(text)}</div>`;
    const label=d=>Paper.label(date(d))+" "+d.slice(0,4);

    // The normal editor owns change tracking, drafts, privacy and undo.
    function fields(r,k){
      $("#o9-editor")?.remove();
      if(k.endsWith("/month")||r?.locked)return;
      const selected=tags(r);
      const suggested=["Work","Home","Family","Financial"];
      $("#q6-dates")?.insertAdjacentHTML("afterbegin",`<label class="o9-input">Person or company<input type="text" id="o9-person"
        maxlength="80" placeholder="Optional" value="${esc(r?.detail?.waitingFor||"")}"></label>`);
      $("form .actions").insertAdjacentHTML("beforebegin",`<div class="q6-edit" id="o9-editor">
        <details><summary>Tags${selected.length?" · "+selected.length:""}</summary><div class="q6-options">
        <label class="o9-input">Separate tags with commas<input type="text" id="o9-tags" placeholder="Work, Client A"
          value="${esc(selected.join(", "))}"></label><div class="o9-chips">${suggested.map(t=>`<button type="button">${esc(t)}</button>`).join("")}</div>
        </div></details></div>`);
      const input=$("#o9-tags"),chips=all(".o9-chips button");
      // Scan for existing tag names only if the user opens this control.
      const details=$("#o9-editor details");
      details.ontoggle=()=>{
        if(!details.open||!details.isConnected)return;
        details.ontoggle=null;
        const known=new Set(suggested.map(norm));
        outer:for(const rows of items.values())for(const row of rows){
          if(row.detail?.private)continue;
          for(const tag of tags(row)){
            if(known.has(norm(tag)))continue;
            known.add(norm(tag));suggested.push(tag);
            const el=document.createElement("button");
            el.textContent=tag;el.type="button";chips.push(el);
            details.querySelector(".o9-chips").append(el);
            if(suggested.length===12)break outer;
          }
        }
        bindChips();refresh();
      };
      function refresh(){
        const set=splitTags(input.value).map(norm);
        chips.forEach((c,i)=>c.setAttribute("aria-pressed",String(set.includes(norm(suggested[i])))));
        $("#o9-editor summary").textContent="Tags"+(set.length?" · "+set.length:"");
      }
      const bindChips=()=>chips.forEach((c,i)=>c.onclick=()=>{
        const terms=splitTags(input.value),tag=suggested[i];
        input.value=(terms.some(t=>norm(t)===norm(tag))?terms.filter(t=>norm(t)!==norm(tag)):[...terms,tag]).join(", ");
        input.dispatchEvent(new Event("input",{bubbles:true}));
      });
      input.oninput=input.onchange=refresh;
      bindChips();refresh();
    }
    function update(cmd){
      if(!$("#o9-tags"))return true;
      const values=splitTags($("#o9-tags").value);
      if(values.length>10||values.some(t=>t.length>32)){
        $("#o9-editor details").open=true;
        showError("Use up to 10 tags, each up to 32 characters.");
        return false;
      }
      const d=cmd.detail??={};
      d.tags=values;
      if(d.waiting&&!cmd.dest?.includes(":"))d.waitingFor=$("#o9-person")?.value.trim()||"";
      return true;
    }
    function byTag(){
      const actual=entries().filter(r=>!r.key.endsWith("/month"));
      const available=unique(actual.flatMap(tags)).sort((a,b)=>a.localeCompare(b));
      page("Tags & projects",`<form id="o9-filter">
        <input type="search" aria-label="Find entries" placeholder="Search entries or tags" id="o9-search">
        <div class="p8-controls">
          <label>Tag<select id="o9-tag">${opt("","All tags")}${available.map(t=>opt(norm(t),t)).join("")}</select></label>
          <label>Project<select id="o9-project">${opt("","All projects")}${projectOptions(true)}</select></label>
        </div>
        <label>Dates<select id="o9-scope">${opt("all","All years")}${opt("week","Week of "+key(state.start))}</select></label>
        </form><div id="o9-result"></div>`+tip("Add tags to appointments, Focus items and weekly lists. All years shows each repeating series once. Choose a week for individual occurrences."));
      function refresh(){
        const tag=$("#o9-tag").value, project=$("#o9-project").value;
        const week=$("#o9-scope").value==="week",query=norm($("#o9-search").value);
        let rows=actual;
        if(week){
          const from=key(state.start),until=key(D.add(state.start,6));
          rows=actual.filter(r=>r.key.slice(0,10)>=from&&r.key.slice(0,10)<=until);
          const repeatSlots=new Set(actual.filter(r=>r.repeat).map(r=>r.key.split("/")[1]));
          for(const slot of repeatSlots)for(let i=0;i<(slot.startsWith("note")?1:7);i++){
            rows.push(...ui.rows(key(D.add(state.start,i))+"/"+slot).filter(r=>r.seriesId&&readable(r)));
          }
        }
        const found=rows.filter(r=>readable(r)&&(!tag||tags(r).some(t=>norm(t)===tag))&&
          (!project||r.detail?.project===project)&&(!query||norm([r.text,r.key,...tags(r)].join(" ")).includes(query)))
          .sort((a,b)=>a.key.localeCompare(b.key));
        const names=new Map(projects().map(p=>[p.id,p.title]));
        const cards=(r,i)=>row(i,r.text,[recordTitle(r.key),names.get(r.detail?.project),...tags(r).map(t=>"#"+t),
          r.done?"Done":"",r.carried?"Carried":"",archived(r.key)?"Archived":""].filter(Boolean).join(" · "));
        let shown=0;
        $("#o9-result").innerHTML=`<h3 role="status">${found.length} ${found.length===1?"entry":"entries"}</h3>`+
          group('<div id="o9-entries"></div>')+button("more","Show more");
        function more(){
          const next=found.slice(shown,shown+60);
          $("#o9-entries").insertAdjacentHTML("beforeend",next.map((r,i)=>cards(r,shown+i)).join(""));
          shown+=next.length;
          $("#o9-more").hidden=shown>=found.length;
          bind(i=>{
            const r=found[i];
            if(!readable(r))return;
            const [d,slot]=r.key.split("/");
            ui.navigate(date(d));editor(d,slot,r);
          });
        }
        $("#o9-more").onclick=more;more();
        if(!found.length)$("#o9-entries").innerHTML="<p>No entries match these filters.</p>";
      }
      $("#o9-filter").onsubmit=e=>e.preventDefault();
      $("#o9-search").oninput=$("#o9-filter").onchange=refresh;
      refresh();
    }

    // The alert route and menu share Planning6's existing row identifiers.
    api.waiting9=results=>{
      const now=today(),next=key(D.add(date(now),1));
      const open=results.map((r,i)=>({r,i})).filter(({r})=>readable(r)&&!archived(r.key));
      const late=r=>r.detail.follow&&r.detail.follow<now;
      const overdue=open.filter(({r})=>late(r)).length;
      page("Waiting for",`<div class="q6-panel o9-wait">
        ${summary(open.length+" open · "+overdue+" overdue","Set a follow-up on a Focus item or weekly list item. Morning alerts use your Focus reminder settings.")}
        <input type="search" id="o9-who" aria-label="Filter follow-ups" placeholder="Person, company or task">
        <select id="o9-due" aria-label="Follow-up date">
          ${opt("all","All follow-ups")}${opt("late","Overdue")}${opt("today","Today")}${opt("later","Upcoming")}${opt("none","No date")}
        </select>
        <div id="o9-waiting"></div>${ui.primary("plan6/newWait","Add a follow-up")}
      </div>`);
      function refresh(){
        const term=norm($("#o9-who").value),filter=$("#o9-due").value;
        $("#o9-waiting").innerHTML=open.filter(({r})=>{
          const d=r.detail.follow;
          return readable(r)&&norm([r.detail.waitingFor,r.text].join(" ")).includes(term)&&
            (filter==="all"||filter===(!d?"none":late(r)?"late":d===now?"today":"later"));
        }).map(({r,i})=>{
          const d=r.detail,days=Math.max(0,Math.round((date(now)-date(d.waiting))/86400000));
          const msg=[d.waitingFor,days?days+(days===1?" day":" days")+" waiting":"Waiting today",
            d.follow&&(late(r)?"Overdue · ":d.follow===now?"Today · ":"Follow up · ")+label(d.follow)].filter(Boolean).join(" · ");
          const remind=next<=max&&d.waiting<=next&&(!d.follow||d.follow<=now);
          return group(entryRow("plan6/go/"+i,"clock",r.text,msg)+(remind?
            `<button type="button" class="q-secondary" data-follow9="${i}">Follow up tomorrow</button>`:""));
        }).join("")||"<p>No open items match.</p>";
        for(const b of all("[data-follow9]"))b.onclick=async()=>{
          const r=results[+b.dataset.follow9];
          if(!readable(r)||archived(r.key))return;
          if(await request({op:"save",key:r.key,id:r.id,text:r.text,detail:{...r.detail,follow:next}})){
            render();ui.planning.handle("waiting");
          }
        };
      }
      $("#o9-who").oninput=$("#o9-due").onchange=refresh;
      refresh();
    };

    // Filing remains an individual, confirmed save, including when entered
    // from the planning assistant. Carry choices stay in the assistant draft.
    let reviewInbox=null;
    api.reviewInbox14=(day,done)=>{reviewInbox={day,done};inbox();};
    function inbox(message=""){
      const saved=inboxItems();
      page(reviewInbox?"Review inbox":"Quick capture",`${reviewInbox?`<p>File items for the week of ${esc(reviewInbox.day)}. Filing saves each item immediately, separately from your plan.</p>
        ${button("resume","Back to planning")}`:""}<form id="o9-capture">
        <label>Inbox<textarea rows="3" id="o9-idea" maxlength="240" required placeholder="Save a thought now. Sort it later."></textarea></label>
        <button class="q-primary">Save to inbox</button></form>
        ${message?`<div class="p8-lead" role="status">${esc(message)}</div>`:""}
        <h3>To sort · ${saved.length}</h3>${group(saved.map((x,i)=>row(i,x.text,
          x.added?new Date(x.added).toLocaleDateString():"File this item")).join("")||"<p>Nothing to sort.</p>")}
        ${tip("The inbox is visible whenever the diary is open. Use a private entry for sensitive information.")}`,reviewInbox?.done||menu);
      if(reviewInbox)$("#o9-resume").onclick=reviewInbox.done;
      $("#o9-capture").onsubmit=async e=>{
        e.preventDefault();
        const text=$("#o9-idea").value.trim();
        if(!text)return showError("Write something to capture.");
        inboxItems().unshift({id:uid(),text,added:Date.now()});
        if(await persist(null))inbox();
      };
      bind(i=>file(saved[i]));
    }
    function file(item){
      const without=()=>inboxItems().filter(x=>x.id!==item.id);
      const custom=globalThis.Organise14?.custom(state)||[];
      page("Sort capture",`<form id="o9-file"><label>Entry<textarea rows="3" id="o9-text" maxlength="240" required>${esc(item.text)}</textarea></label>
        <label>File in<select id="o9-kind">
          ${DiaryDecor.sectionChoices().map(([k,title])=>opt(k,globalThis.Organise14?.name(state,+k[4])||title)).join("")}
          ${custom.map(r=>opt("custom-"+r.id,r.name)).join("")}${opt("priority","Focus")}${opt("time","Appointment")}${opt("someday","Someday")}
        </select></label>
        <label id="o9-target">Date<input type="date" id="o9-date" min="${min}" max="${max}" value="${reviewInbox?.day||initialDate()}" required></label>
        <label id="o9-hour">Start time<input type="time" id="o9-time" min="05:00" max="23:59"></label>
        <label>Project<select id="o9-project">${opt("","None")}${projectOptions(false)}</select></label>
        <small id="o9-preview" role="status"></small>
        <button class="q-primary">File entry</button>${button("keep","Save changes to inbox")}${button("discard","Discard capture","q-textact")}</form>`,()=>inbox());
      const kind=$("#o9-kind"),day=$("#o9-date"),at=$("#o9-time");
      at.value="09:00";
      const weekly=()=>kind.value.startsWith("note")||kind.value.startsWith("custom-");
      const target=()=>weekly()?key(D.monday(date(day.value))):day.value;
      function preview(){
        $("#o9-target").hidden=day.disabled=kind.value==="someday";
        $("#o9-hour").hidden=at.disabled=kind.value!=="time";
        at.required=!at.disabled;
        $("#o9-preview").textContent=day.disabled?"Undated idea":!day.value?"Pick a date":
          weekly()?"Week of "+label(target()):label(day.value)+(kind.value==="time"?" · "+at.value:"")+" · Up to 80 characters";
      }
      $("#o9-file").onchange=preview;preview();
      $("#o9-keep").onclick=async()=>{
        const text=$("#o9-text").value.trim();
        if(!text)return showError("Write something to keep.");
        const existing=inboxItems().find(x=>x.id===item.id);
        if(!existing)return showError("Reopen your inbox to see the latest entries.");
        existing.text=text;
        if(await persist(null))inbox();
      };
      $("#o9-discard").onclick=async e=>{
        const b=e.currentTarget;
        if(!b.dataset.confirm){b.dataset.confirm="yes";b.textContent="Move to Recently deleted for 30 days? Tap again";return;}
        if(await Recovery15.discard(api,"inbox",item))inbox("Moved to Recently deleted");
      };
      $("#o9-file").onsubmit=async e=>{
        e.preventDefault();
        const project=$("#o9-project").value,text=$("#o9-text").value.trim();
        if(!text)return showError("Add some text first.");
        if(kind.value==="someday"){
          s.planning8??={};
          (s.planning8.someday??=[]).push({id:uid(),text,done:false,project,scheduled:""});
          s.organise9.inbox=without();
          if(await persist(null))inbox("Filed in Someday");
          return;
        }
        const slot=kind.value==="time"?at.value:kind.value,k=target()+"/"+slot;
        if(archived(k)||archived(day.value))return showError("Choose a date outside the archive.");
        const list=custom.find(r=>"custom-"+r.id===slot);
        if(list){
          const row={id:uid(),week:target(),section:list.id,text,done:false,pinned:false,project};
          const organise14={...s.organise14,customItems:[...s.organise14.customItems,row]};
          const organise9={...s.organise9,inbox:without()};
          const prefs=JSON.stringify({...s,organise9,organise14});
          if(!await request({op:"prefs",key:row.week+"/note2",prefs}))return;
          Object.assign(s,{organise9,organise14});ui.confirmSettings(prefs);
          render();return inbox("Filed · "+list.name);
        }
        if(!slot.startsWith("note")&&text.length>80)return showError("Use up to 80 characters for this entry, or choose Notes.");
        if(ui.rows(k).some(r=>readable(r)&&norm(r.text)===norm(text)))return showError("This item is already on that page.");
        const cmd={op:"save",key:k,text,createOnly:true,priority:slot==="priority"};
        if(project)cmd.detail={project};
        if(kind.value==="time"){
          cmd.duration=Planning6.defaultLength(slot);
          cmd.dest=k;
          if(!await ui.planning.check(cmd,null))return;
        }
        // Saving the entry and filing the capture share a single transaction.
        const organised={...s.organise9,inbox:without()};
        cmd.prefs=JSON.stringify({...s,organise9:organised});
        if(!await request(cmd))return;
        s.organise9=organised;ui.confirmSettings(cmd.prefs);
        render();inbox("Filed · "+recordTitle(k));
      };
    }

    // The category lives in the plain text so edits in Notebook and the
    // Android widget address the same line. Never reorder the stored lines.
    const usable=p=>p&&typeof p.body==="string"&&!p.deleted&&!p.private&&!N.locked(p)&&!archived(p.day||p.week);
    const pagesFor=kind=>s.pages.filter(p=>usable(p)&&(p.kind==="list"||p.kind==="template")&&
      (p.purpose9||(p.folder==="Packing"?"packing":"shopping"))===kind).sort((a,b)=>b.updated-a.updated);
    function parts(p){
      return p.body.split("\n").map((line,index)=>{
        const separator=line.indexOf(" · ");
        const hasCategory=separator>0&&separator<=40&&line.slice(separator+3).trim();
        return {index,line,category:hasCategory?line.slice(0,separator):"Other",
          name:hasCategory?line.slice(separator+3):line,done:!!p.checks?.[index]};
      }).filter(x=>x.name.trim());
    }
    function tally(rows){
      return rows.filter(t=>t.done).length+" of "+rows.length+" checked";
    }
    async function storePage(updated,prior=null,project=""){
      if(prior&&(!usable(prior)||s.pages.find(x=>x.id===prior.id)!==prior)){
        showError("This checklist changed. Reopen it first.");
        return false;
      }
      const result=N.savedPage(updated,prior,true);
      s.pages=prior?s.pages.map(p=>p===prior?result:p):[...s.pages,result];
      if(project){
        const chosen=projects().find(p=>p.id===project&&!p.archived);
        if(chosen)chosen.pages.push(result.id);
      }
      return persist(null);
    }
    function lists(kind){
      const pages=pagesFor(kind),name=labels[kind];
      const renderList=isTemplate=>pages.map((p,i)=>(p.kind==="template")===isTemplate?
        row(i,p.title||"Untitled",isTemplate?parts(p).length+" items":tally(parts(p))):"").join("");
      const saved=renderList(true);
      page(name+" lists",button("new","New "+name.toLowerCase()+" list","q-primary")+
        "<h3>My lists</h3>"+group(renderList(false)||"<p>Start a blank list or use a template below.</p>")+
        "<h3>Templates</h3>"+group(starter[kind].map(([title,body],i)=>row(-i-1,title,body.split("\n").length+" items")).join("")+saved)+
        tip("These checklists also appear in Notebook. Private and archived lists stay there."));
      $("#o9-new").onclick=()=>create(kind);
      bind(i=>{
        if(i<0)return create(kind,...starter[kind][-i-1]);
        const p=pages[i];
        if(p.kind==="template")return create(kind,p.title,p.body);
        checklist(kind,p.id);
      });
    }
    function create(kind,title="",body="",asTemplate=false,back=()=>lists(kind)){
      const fields=parts({body});
      const active=projectOptions(false);
      const example=starter[kind][0][1].split("\n")[0];
      page(asTemplate?"Save as template":"New "+labels[kind].toLowerCase()+" list",`<form id="o9-newlist">
        <label>Name<input id="o9-title" maxlength="140" required value="${esc(title)}" placeholder="${kind==="packing"?"Trip to Halifax":"Saturday groceries"}"></label>
        ${active&&!asTemplate?`<label>Link to project<select id="o9-project">${opt("","None")}${active}</select></label>`:""}
        <label>One item per line<textarea rows="${Math.max(4,Math.min(fields.length+1,9))}" id="o9-body" placeholder="${esc(example)}">${esc(body)}</textarea></label>
        ${tip("Use the format “"+example+"” or add items by category after saving. New lists start unchecked.")}
        <button class="q-primary">${asTemplate?"Save template":"Create list"}</button></form>`,back);
      $("#o9-newlist").onsubmit=async e=>{
        e.preventDefault();
        const name=$("#o9-title").value.trim(),lines=$("#o9-body").value.trim();
        if(!name)return showError("Name your list.");
        if(asTemplate&&!lines)return showError("Add at least one item.");
        const p={id:uid(),kind:asTemplate?"template":"list",title:name,purpose9:kind,body:lines,
          checks:[],folder:labels[kind],paper:"Ruled",strokes:[],fav:false,link:null,week:null,day:null};
        if(await storePage(p,null,$("#o9-project")?.value)){
          if(asTemplate)lists(kind);else checklist(kind,p.id);
        }
      };
    }
    function checklist(kind,id){
      const saved=pagesFor(kind),p=saved.find(x=>x.id===id);
      if(!p)return lists(kind);
      const rows=parts(p),categories=new Map();
      for(const r of rows){
        if(!categories.has(r.category))categories.set(r.category,[]);
        categories.get(r.category).push(r);
      }
      const names=unique([...categories.keys(),...starter[kind].flatMap(([,body])=>parts({body}).map(v=>v.category))]);
      const recent=[],seen=new Set(rows.map(r=>norm(r.line)));
      for(const prior of saved){
        if(prior===p)continue;
        for(const x of parts(prior)){
          if(seen.has(norm(x.line))||x.line.length>180)continue;
          recent.push(x);seen.add(norm(x.line));
          if(recent.length>=24)break;
        }
        if(recent.length>=24)break;
      }
      const done=rows.filter(r=>r.done).length;
      page(p.title||labels[kind]+" list",`<div class="p8-lead" role="status">
        <b>${tally(rows)}</b><span class="p8-track"><i style="width:${rows.length?100*done/rows.length:0}%"></i></span>
      </div>
      <form id="o9-additem">
        <label>Category<input type="text" id="o9-category" maxlength="40" list="o9-categories" placeholder="Other"></label>
        <datalist id="o9-categories">${names.map(t=>opt(t,t)).join("")}</datalist>
        <div class="o9-add"><input type="text" aria-label="Item" placeholder="Add an item" id="o9-item" required maxlength="180">
        <button class="q-primary">Add</button></div>
      </form>
      ${recent.length?`<details><summary>Reuse previous items</summary><div class="o9-chips">${recent.map((x,i)=>
        `<button type="button" data-reuse9="${i}">+ ${esc(x.line)}</button>`).join("")}</div></details>`:""}
      ${Array.from(categories,([name,items])=>`<h3>${esc(name)}</h3>`+group(items.map(x=>
        `<label class="q5-choice"><input type="checkbox" data-item9="${x.index}" ${x.done?"checked":""}><span>${esc(x.name)}</span></label>`).join(""))).join("")}
      ${button("reuse","Start a fresh copy")}
      ${rows.length?button("template","Save as template"):""}
      ${button("notebook","Edit in Notebook")}${tip("Rename the list, edit individual lines or delete the page in Notebook.")}`,()=>lists(kind));
      const reopen=()=>checklist(kind,id);
      async function change(update,adding=false){
        const category=$("#o9-category").value,draft=$("#o9-item").value,pos=sheet.scrollTop;
        if(!await storePage({...p,...update},p))return;
        reopen();
        $("#o9-category").value=category;
        if(!adding)$("#o9-item").value=draft;
        if(adding)$("#o9-item").focus();
        sheet.scrollTop=pos;
      }
      function add(line,typing=false){
        if(!line)return showError("Enter an item first.");
        if(rows.some(r=>norm(r.line)===norm(line)))return showError("This item is already on your list.");
        const body=p.body+(p.body&&!p.body.endsWith("\n")?"\n":"")+line;
        const checks=[...array(p.checks)];
        checks[body.split("\n").length-1]=false;
        return change({body,checks},typing);
      }
      $("#o9-additem").onsubmit=e=>{
        e.preventDefault();
        const term=$("#o9-item").value.trim(),category=$("#o9-category").value.trim();
        if(category.includes(" · "))return showError("Use one category at a time.");
        add(term&&category?category+" · "+term:term,true);
      };
      for(const b of all("[data-reuse9]"))b.onclick=()=>add(recent[+b.dataset.reuse9].line);
      for(const el of all("[data-item9]"))el.onchange=async()=>{
        const checks=[...array(p.checks)];
        checks[+el.dataset.item9]=el.checked;
        await change({checks});
        if(el.isConnected)el.checked=!el.checked;
      };
      $("#o9-reuse").onclick=()=>create(kind,p.title,p.body,false,reopen);
      if(rows.length)$("#o9-template").onclick=()=>create(kind,p.title,p.body,true,reopen);
      $("#o9-notebook").onclick=()=>api.books.openPage(id);
    }
    function handle(action){
      switch(action){
        case "o9/tags":byTag();break;
        case "o9/inbox":reviewInbox=null;inbox();break;
        case "o9/shopping":lists("shopping");break;
        case "o9/packing":lists("packing");break;
        default:return false;
      }
      return true;
    }
    return {fields,update,handle};
  }
  return {attach,load,tags};
})();
