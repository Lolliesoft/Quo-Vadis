// A view of saved public writing only. Edits always pass through the diary's
// normal editor so drafts, access checks, history, undo and sync still apply.
globalThis.Desktop12 = (() => {
  const D = DiaryDates, esc = Paper.escape;
  const date = id => new Date(id+"T00:00:00Z");
  const title = d => d.toLocaleDateString("en",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"});
  const stamp = row => String(row.id ?? "s"+row.seriesId);
  const noteColours = ["#ffe69a","#bfead9","#ffcdbc","#cbe1ff","#e5d6f5"];
  const text = s => String(s || "").replace(/\s+/g," ").trim();
  function attach(api,{shell,host,status,visible,caption}) {
    const {state,ui,act,books,overlay,sheet,closeSheet,openSheet} = api;
    const pages = () => (ui.settings.pages||[]).filter(p=>p&&!p.deleted&&!p.private&&!p.locked&&p.kind==="notebook");
    const list = k => ui.rows(k).filter(r=>visible(r)&&!r.done&&!r.carried);
    const focus = id => list(id+"/priority").map(r=>({label:"Focus   "+text(r.text),target:"openNote/"+id+"/priority/"+stamp(r)}));
    function appointments(id,from="") {
      return Planning6.appointments(id,ui.rows).filter(r=>visible(r)&&!r.done&&!r.carried&&r.key.slice(11)>=from)
        .map(r=>({label:r.key.slice(11)+"   "+text(r.text),target:"edit/"+r.key}));
    }
    function upcoming(today) {
      const now=new Date(), clock=[now.getHours(),now.getMinutes()].map(n=>String(n).padStart(2,"0")).join(":");
      const rows=[];
      for(let i=0;i<7&&rows.length<12;i++) {
        const d=D.add(today,i), id=D.key(d);
        for(const row of appointments(id,i?"":clock)) rows.push({...row,label:title(d)+"   "+row.label});
      }
      return rows.slice(0,12);
    }
    const weekly = () => D.key(state.start);
    const publicNotes = () => ui.rows(weekly()+"/note3").filter(r=>visible(r)&&!r.carried);
    const noteID = r => "note/"+r.key+"/"+stamp(r);
    let pinned=new Set(), agenda=false, last="", revision=0;
    function card(key,today) {
      const id=D.key(today);
      if(key==="today")return {key,heading:"Today · "+title(today),rows:[...focus(id),...appointments(id)],target:"today"};
      if(key==="next")return {key,heading:"Next seven days",rows:upcoming(today),target:"today"};
      if(key==="tasks") {
        const monday=D.key(D.monday(today));
        return {key,heading:"To do · This week",target:"today",rows:list(monday+"/note2").map(r=>({
          label:text(r.text),target:"openNote/"+r.key+"/"+stamp(r)
        }))};
      }
      if(key==="mini"||key==="companion") {
        const rows=[];
        for(let i=0;i<7;i++){
          const d=D.add(state.start,i), day=D.key(d);
          rows.push({label:title(d),target:"date/"+day,heading:true},...focus(day),...appointments(day));
        }
        if(key==="companion"){
          const weeklyRows=[];
          for(const i of DiaryDecor.sectionOrder){
            const k=weekly()+"/note"+i,active=list(k);
            if(!active.length)continue;
            weeklyRows.push({heading:true,label:(globalThis.Organise14?.name(state,i)||Paper.categories[i])+" · "+active.length,target:"date/"+weekly()});
            for(const row of active)weeklyRows.push({label:text(row.text),target:"openNote/"+k+"/"+stamp(row)});
          }
          const dark=ui.settings.mode==="Dark" || ui.settings.mode==="System"&&matchMedia("(prefers-color-scheme:dark)").matches;
          return {key,heading:caption(),rows,weeklyRows,target:"today",colour:dark?"#25232f":"#fbfaff"};
        }
        return {key,heading:caption(),rows,target:"today"};
      }
      if(key.startsWith("slip/")) {
        const week=key.slice(5), n=globalThis.Collection13?.forWeek?.(ui.settings,week)[0]?.note;
        if(n)return {key,heading:"Week of "+title(date(week)),body:n.text||"Sticker",colour:noteColours[n.colour],target:key};
      }
      if(key.startsWith("note/")) {
        const source=key.slice(5,key.lastIndexOf("/"));
        const row=ui.rows(source).find(r=>visible(r)&&!r.carried&&noteID(r)===key);
        if(row)return {key,heading:"Notes · "+title(date(source.slice(0,10))),body:row.text,
          colour:noteColours[0],target:"openNote/"+source+"/"+stamp(row)};
      }
      if(key.startsWith("page/")) {
        const page=pages().find(p=>p.id===key.slice(5));
        if(page)return {key,heading:page.title||"Notebook",body:page.body||"Open the notebook to see this page.",
          colour:noteColours[1],target:key};
      }
    }
    async function update(launch="",force=false) {
      if(!agenda&&!pinned.size&&!launch&&!last)return;
      const today=D.localDate(), ids=new Set(pinned);
      if(launch)ids.add(launch);
      const cards=Array.from(ids,key=>card(key,today)).filter(Boolean);
      const data={cards,upcoming:agenda?upcoming(today).slice(0,4):[],focus:agenda?focus(D.key(today)):[]};
      const packed=JSON.stringify(data);
      if(!force&&!launch&&packed===last)return;
      const seq=++revision;
      last=packed;
      if(launch)pinned.add(launch);
      try {
        const result=await host("panels12",{...data,launch});
        if(seq!==revision)return;
        if(!result?.ok)throw Error();
        pinned=new Set(result.panels||cards.map(c=>c.key));
        if(!agenda&&!pinned.size)last="";
      } catch {
        if(seq===revision){last="";if(launch)status("Couldn’t pin this item. Try opening it again.");}
      }
    }
    function configure(r) {
      if(!r?.ok)return;
      agenda=!!(r.tray&&r.agenda);
      update("",true);
    }
    host("status").then(configure).catch(()=>{});
    setInterval(()=>{if(agenda||pinned.size)update();},60000);
    function show(target) {
      if(target==="quickAdd"||target==="today"||target==="prevWeek"||target==="nextWeek")act(target);
      else if(/^date\/\d{4}-\d\d-\d\d$/.test(target))act(target);
      else if(/^edit\/\d{4}-\d\d-\d\d\/\d\d:\d\d$/.test(target)){
        if(!list(target.slice(5)).length)return true;
        act("date/"+target.slice(5,15));act(target);
      }else if(/^openNote\/\d{4}-\d\d-\d\d\/(?:note[0123]|priority)\/s?\d+$/.test(target)){
        const key=target.slice(9,target.lastIndexOf("/"));
        if(!ui.rows(key).some(r=>visible(r)&&stamp(r)===target.split("/").at(-1)))return true;
        act("date/"+key.slice(0,10));act(target);
      }else if(/^slip\/\d{4}-\d\d-\d\d$/.test(target)) {
        act("date/"+target.slice(5));act("sticky7");
      }else if(target.startsWith("page/")) {
        if(pages().some(p=>p.id===target.slice(5)))books.openPage(target.slice(5));
      }else return false;
      return true;
    }
    function tools(){
      const actions=[], button=(id,label,detail="")=>{
        actions.push(id);
        return '<button type="button" data-w12="'+(actions.length-1)+'">'+esc(label)+(detail?'<small>'+esc(detail)+'</small>':"")+'</button>';
      };
      const slip=globalThis.Collection13?.forWeek?.(ui.settings,weekly())[0]?.note;
      openSheet("Desktop tools",'<div class="q-inner w12-tools"><h3>Always on top</h3>'+
        '<div class="w12-grid">'+button("mini","Mini planner","Browse a week at a time")+button("today","Today","Focus and appointments")+
        button("next","Upcoming","Next seven days")+button("tasks","To do","This week’s open tasks")+'</div>'+
        button("companion","Weekly companion","Switch between your schedule and weekly lists in a resizable window")+
        '<h3>Floating sticky notes</h3><p>Pin as many as you need. Close a window to unpin it. Private writing stays in your diary.</p>'+
        '<div class="w12-grid">'+button("new","Add weekly note")+button("slip","Edit week sticker")+'</div>'+
        (slip?button("slip/"+weekly(),"Pin this week’s sticker",text(slip.text).slice(0,80)):"")+
        publicNotes().map(r=>button(noteID(r),"Pin · "+text(r.text).slice(0,90))).join("")+
        '<h3>Workspace</h3>'+button("split","Split notebook","Read and pin pages beside your week")+
        button("settings","Desktop settings","Tray agenda and Ctrl+Alt+N quick capture")+'</div>');
      sheet.querySelector(".w12-tools").onclick=e=>{
        const b=e.target.closest("[data-w12]");
        if(!b)return;
        const id=actions[+b.dataset.w12];
        if(id==="new"||id==="slip"||id==="split"||id==="settings") {
          closeSheet();
          if(id==="new")act("newNote/"+weekly()+"/note3");
          else if(id==="slip")act("sticky7");
          else act("desktop10/"+id);
        }else update(id);
      };
    }

    // Tabs contain only page IDs. A deletion or change to private removes
    // the tab on the very next render, even if the diary is unlocked.
    const pane=document.createElement("div");
    pane.id="w12-pane";pane.hidden=true;
    pane.innerHTML='<div role="separator" tabindex="0" aria-orientation="vertical" aria-label="Notebook width"></div>'+
      '<div class="w12-title"><strong>Notebook</strong><button data-action="nb/new">New page</button><button data-w12="close" aria-label="Close split notebook">×</button></div>'+
      '<select aria-label="Open a notebook tab"></select><div class="w12-tabs"></div><div class="w12-preview"></div>'+
      '<div class="w12-actions"><button data-w12="edit">Edit page</button><button data-w12="pin">Pin note</button></div>';
    shell.append(pane);
    const picker=pane.querySelector("select"), tabs=pane.querySelector(".w12-tabs"), preview=pane.querySelector(".w12-preview");
    const divider=pane.querySelector("[role=separator]"), root=document.documentElement;
    let open=[], selected, pageRef, options="", width=340;
    const safeWidth=()=>Math.max(220,Math.min(620,innerWidth-480));
    function widthChange(value) {
      width=Math.min(safeWidth(),Math.max(220,Math.round(value)));
      root.style.setProperty("--w12-width",width+"px");
      divider.setAttribute("aria-valuemin","220");divider.setAttribute("aria-valuemax",safeWidth());
      divider.setAttribute("aria-valuenow",width);
    }
    divider.onpointerdown=e=>{divider.setPointerCapture(e.pointerId);e.preventDefault();};
    divider.onpointermove=e=>{if(divider.hasPointerCapture(e.pointerId))widthChange(innerWidth-e.clientX);};
    divider.onkeydown=e=>{
      if(e.key==="ArrowLeft"||e.key==="ArrowRight")widthChange(width+(e.key==="ArrowLeft"?20:-20));
    };
    pane.onkeydown=e=>e.stopPropagation();
    window.addEventListener("resize",()=>{if(!pane.hidden)widthChange(width);});
    function split(){
      if(pane.hidden)return;
      const available=pages(), byId=new Map(available.map(p=>[p.id,p]));
      open=open.filter(id=>byId.has(id));
      if(!open.includes(selected))selected=open.at(-1);
      const page=byId.get(selected);
      const html='<option value="">Open a page in a tab…</option>'+available.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.title||"Untitled")+'</option>').join("");
      if(html!==options){picker.innerHTML=options=html;}
      if(pageRef===page&&tabs.dataset.items===JSON.stringify(open)&&tabs.dataset.labels===html)return;
      pageRef=page;
      tabs.dataset.items=JSON.stringify(open);tabs.dataset.labels=html;
      tabs.innerHTML=open.map((id,i)=>'<div><button data-tab="'+i+'" aria-pressed="'+(selected===id)+'">'+esc(byId.get(id).title||"Untitled")+
        '</button><button data-remove="'+i+'" aria-label="Close tab">×</button></div>').join("");
      tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({block:"nearest",inline:"nearest"});
      pane.querySelector(".w12-actions").hidden=!page;
      preview.innerHTML=page?Notebook7.preview(page):"<p>Choose a public notebook page or create a new one. Your diary stays open beside it.</p>";
      if(page)Notebook7.drawPreview(preview,page);
      preview.scrollTop=0;
    }
    function select(id) {
      if(!id)return;
      if(!open.includes(id))open.push(id);
      selected=id;split();
    }
    picker.onchange=()=>{select(picker.value);picker.value="";};
    function toggle(){
      pane.hidden=!pane.hidden;
      root.classList.toggle("w12-split",!pane.hidden);
      shell.querySelector('[data-action="desktop10/split"]').setAttribute("aria-pressed",!pane.hidden);
      if(!pane.hidden) {
        widthChange(width);
        if(!open.length)select(pages()[0]?.id);
        split();
      }else{
        pageRef=null;options="";picker.replaceChildren();preview.replaceChildren();tabs.replaceChildren();
        delete tabs.dataset.items;delete tabs.dataset.labels;
      }
      api.render();
    }
    pane.onclick=e=>{
      const b=e.target.closest("button");
      if(!b)return;
      if(b.hasAttribute("data-tab"))return select(open[+b.dataset.tab]);
      if(b.hasAttribute("data-remove")){open.splice(+b.dataset.remove,1);return split();}
      if(b.dataset.w12==="close")toggle();
      if(b.dataset.w12==="edit"&&selected)books.openPage(selected);
      if(b.dataset.w12==="pin"&&selected)update("page/"+selected);
    };
    return {configure,show,handle:action=>action==="desk"?tools():toggle(),refresh(force=false){split();update("",force);}};
  }
  return {attach};
})();
