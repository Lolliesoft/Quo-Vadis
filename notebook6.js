// Notebook pages travel with the diary. Work in progress stays private to this WebView.
globalThis.Notebook6 = (() => {
  const D = DiaryDates, esc = Paper.escape, key = D.key, N = Notebook7;
  const kinds = ["notebook","journal","scratch","list","template"];
  const kindLabels = ["Page","Daily journal","Scratchpad","Checklist","Template"];
  const papers = ["Ruled","Blank","Dotted","Graph"];
  const pageTones = ["Theme","White","Ivory","Cream","Parchment","Aged","Dark"];
  const finishes = ["Smooth","Light grain","Recycled"];
  const ribbons = ["None","Gold","Burgundy","Ocean","Plum","Forest"];
  const metals = ["Gold","Silver","Matching leather","Rose gold","Blind emboss"];
  const grains = ["Default","Calfskin","Basket weave","Suede","Vintage leather","Linen","Marbled","Two-tone","Pebble hide","Saffiano"];
  const stitches = ["Classic","Tonal","Contrast","None","Saddle"];
  const edges = ["Natural","Ivory","Gilt","Silver","Deckled"];
  const stocks = ["Standard","Fine","Heavy"];
  const thickness = ["Fine","Medium","Bold"];
  const assets = ["","dark-plum","soft-blush","deep-teal","midnight-blue","royal-purple","forest-green",
    "sage-cream","charcoal-gold","terracotta","cyber-yellow","neon-synth"];
  const resource = name => (document.querySelector('script[src="bridge.js"]') ? "" : "mockups/iteration6/") + "weekfold" + (name ? "-"+name : "") + ".svg";
  const mark = s => `<img alt="Weekfold" src="${resource(assets[s.scheme])}">`;
  const date = id => new Date(id + "T00:00:00Z");
  const validDay = id => typeof id==="string" && /^\d{4}-\d\d-\d\d$/.test(id) && Number.isFinite(+date(id)) && key(date(id))===id;
  const id = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const choice = (v,opts) => opts.includes(v) ? v : opts[0];
  const group = html => '<section class="q-group">'+html+'</section>';
  const hint = t => `<span class="q-caption">${esc(t)}</span>`;
  const select = (name,text,pairs,value) => `<label>${text}<select id="s6-${name}">${pairs.map(it=>{
    const [k,v]=Array.isArray(it)?it:[it,it];
    return `<option value="${esc(k)}"${String(k)===String(value)?" selected":""}>${esc(v)}</option>`;
  }).join("")}</select></label>`;
  function load(s,v){
    s.six = {};
    const x = v.six || {};
    for(const [k,values] of Object.entries({stock:pageTones,finish:finishes,metal:metals,ribbon:ribbons,weight:thickness,grain:grains,stitch:stitches,edge:edges,thickness:stocks}))
      s.six[k] = choice(x[k],values);
    s.six.elastic=x.elastic===true;
    s.six.initials=typeof x.initials==="string"?x.initials.slice(0,5).trim():"";
    s.six.name=typeof x.name==="string"?x.name.slice(0,26):"";
    s.six.flip=x.flip===true;
    s.six.writing=x.writing===true;
    s.pages=Array.isArray(v.pages)?v.pages.filter(p=>!N.expired(p)):[];
    s.pencilCase=N.presets(v.pencilCase);
  }
  let soundPrefs={}, audio, lastSound=0;
  function sound(which){
    if (!soundPrefs[which] || !window.AudioContext || performance.now()-lastSound<90) return;
    try {
      audio ||= new AudioContext();
      if(audio.state==="suspended") audio.resume().catch(()=>{});
      lastSound=performance.now();
      const flip=which==="flip", n=Math.round(audio.sampleRate*(flip?.24:.052));
      const buf=audio.createBuffer(1,n,audio.sampleRate), samples=buf.getChannelData(0);
      for(let i=0;i<n;i++) samples[i]=(Math.random()-.5)*Math.sin(Math.PI*i/n)*(flip?.24:.085);
      const source=audio.createBufferSource(), filter=audio.createBiquadFilter();
      source.buffer=buf;
      filter.type="bandpass";
      filter.frequency.setValueAtTime(flip?800:3400,audio.currentTime);
      filter.frequency.linearRampToValueAtTime(flip?4200:1700,audio.currentTime+buf.duration);
      source.connect(filter).connect(audio.destination);source.start();
    } catch { /* Sound is optional on older WebViews. */ }
  }
  function style(s,root){
    const x=s.six;
    soundPrefs=x;
    root.dataset.stock=x.stock;
    root.dataset.finish=x.finish;
    root.dataset.leather=x.grain||"Default";
    root.dataset.thickness=choice(x.thickness,stocks);
    root.dataset.edge=choice(x.edge,edges);
    root.style.setProperty("--s6-pen",["0px",".35px",".72px"][thickness.indexOf(x.weight)]);
    root.style.setProperty("--s6-ribbon",["transparent","#cda162","#a1284d","#05a4a6","#976ba3","#33734f"][ribbons.indexOf(x.ribbon)]);
    root.style.setProperty("--s6-metal",x.metal==="Silver"?"#e2e7ef":"#f3d7a0");
  }
  function book(s,year){
    const x=s.six, ribbon=["transparent","#cda162","#a1284d","#05a4a6","#976ba3","#33734f"][ribbons.indexOf(x.ribbon)]||"transparent";
    return `<span class="q-book" data-metal="${choice(x.metal,metals)}" data-grain="${choice(x.grain,grains)}" data-stitch="${choice(x.stitch,stitches)}" data-edge="${choice(x.edge,edges)}" data-thickness="${choice(x.thickness,stocks)}" style="--s6-ribbon:${ribbon}">
      ${N.image(s.paper8?.covers?.[year])?'<img class="f8-cover" alt="" src="'+s.paper8.covers[year]+'">':""}
      ${x.elastic?'<span class="f9-elastic" aria-hidden="true"></span>':""}
      ${x.initials?`<span class="f9-monogram">${esc(x.initials)}</span>`:""}
      <img alt="" class="s6-foil" src="${resource("foil")}"><small>PlanMyWeek</small>
      <strong>${Math.max(2027,Math.min(2099,Number(year)||2027))}</strong>
      ${x.name?`<em>${esc(x.name)}</em>`:""}${x.ribbon!=="None"?"<i></i>":""}</span>`;
  }
  function attach(api){
    const {sheet,ui,state,items,editor,openSheet,closeSheet,showError,first,last} = api;
    const {settings:s,icon,btn,entryRow,primary,menu,persist}=ui;
    const $=sel=>sheet.querySelector(sel);
    const val=k=>$("#s6-"+k)?.value||"";
    const panel=(title,body,back=menu)=>openSheet(esc(title),'<div class="q-inner s6">'+body+'</div>',back,"panel");
    const secondary=(action,t)=>btn(action,t,"q-secondary");
    const archive=day=>!!(typeof day==="string" && day && s.archives && Object.hasOwn(s.archives,day.slice(0,4)));
    const week=()=>key(state.start);
    function current(){
      const selected=state.selectedDate;
      if(validDay(selected)&&+D.monday(date(selected))===+state.start)return selected;
      const today=D.localDate();
      if(+D.monday(today)===+state.start)return key(today);
      return key(D.add(state.start,state.portrait&&state.side===1?4:0));
    }
    const pages=()=>s.pages.filter(p=>p&&typeof p.id==="string"&&typeof p.body==="string"&&!N.locked(p));
    const allPages=()=>pages().filter(p=>!p.deleted);
    const trashed=()=>pages().filter(p=>p.deleted&&!N.expired(p));
    const unlock=async callback=>{
      if(!window.DiaryJournalLocked || await window.unlockJournal7?.()) {
        if(!window.DiaryJournalLocked)callback();
      }
    };
    const unlockButton=act=>window.DiaryJournalLocked?secondary("nb/"+act,icon("finger")+" Unlock journal"):"";
    let currentDraft=null,editorField=null,page=null,dirty=false,editing=false,readonly=false,groupBy="",query="",shown=[];
    let fromWeek=false,afterLeave=null,autoTimer,revision=0,checkpoint=0,saving=false;
    const status=msg=>{const node=$("#n7-status");if(node)node.textContent=msg;};
    const pause=()=>clearTimeout(autoTimer);
    const storageKey="planmyweek.6.drafts";
    // A local reading position belongs to this device. Keep it separate from
    // the synced/exported page data and never store the text here.
    const readingKey="planmyweek.6.reading";
    function reading(){
      try{return JSON.parse(localStorage.getItem(readingKey));}catch{return null;}
    }
    function markReading(p,body){
      if(page!==p||!body.isConnected||(!p.updated&&!dirty)||p.kind==="scratch"||p.kind==="journal")return;
      try{
        localStorage.setItem(readingKey,JSON.stringify({id:p.id,scroll:body.scrollTop,position:body.selectionStart,
          sheet:sheet.scrollTop,sketch:$(".s6-sketch").open,links:$(".s6-links").open}));
      }catch{} // Reading position is optional even if device storage is full.
    }
    function followReading(p,body){
      const mark=reading();
      if(mark?.id===p.id){
        $(".s6-links").open=!!mark.links;
        $(".s6-sketch").open=!!mark.sketch;
        if(Number.isInteger(mark.position))body.setSelectionRange(mark.position,mark.position);
        body.scrollTop=Number(mark.scroll)||0;
        sheet.scrollTop=Number(mark.sheet)||0;
      }
      const update=()=>markReading(p,body);
      for (const event of ["scroll","select","keyup","pointerup","blur"])body.addEventListener(event,update);
      update();
    }
    sheet.addEventListener("scroll",()=>{
      const body=$("#s6-body");
      if(editing&&body)markReading(page,body);
    },{passive:true});
    function drafts(){
      try{
        const a=JSON.parse(localStorage.getItem(storageKey)||"[]");
        if(Array.isArray(a))return a.filter(d=>d&&typeof d.id==="string"&&["entry","page"].includes(d.type));
      }catch{}
      return [];
    }
    function remember(d,remove=false){
      if(!d)return;
      try{
        const rest=drafts().filter(x=>x.id!==d.id);
        if(!remove)rest.unshift({...d,time:Date.now()});
        if(rest.length)localStorage.setItem(storageKey,JSON.stringify(rest));
        else localStorage.removeItem(storageKey);
        return true;
      }catch{
        showError("Not enough space to store a draft. Save your changes before leaving.");
        return false;
      }
    }
    const clearEditor=()=>{if(editorField?.isConnected)remember(currentDraft,true);};
    const detachEditor=()=>{pause();editorField=null;currentDraft=null;editing=false;};
    // Use stable field names, never HTML, credentials or an entire request object.
    function watchEntry(field,context){
      editorField=field;
      const form=field.form;
      const collect=()=>{
        if(field!==editorField||!form.isConnected)return;
        const {key:k,original:o}=context();
        const fields={};
        for(const n of form.querySelectorAll("input[id],select[id],textarea[id]")){
          if(n.type==="password"||n.type==="file")continue;
          fields[n.id]=n.type==="checkbox"?n.checked:n.value;
        }
        const ink=DiaryWriting.values(sheet);
        const rid=o?.id||o?.seriesId||"new";
        currentDraft={type:"entry",id:"e:"+k+":"+rid,key:k,rid,private:!!(o?.detail?.private||$("#f8-private")?.checked),text:field.value,original:o?.text,fields,ink};
        remember(currentDraft,!field.value.trim()&&!o);
      };
      form.addEventListener("input",collect);
      form.addEventListener("change",collect);
      form.addEventListener("click",e=>{if(e.target.closest("[data-paint]"))queueMicrotask(collect);});
    }
    function offerDraft(force=false){
      const list=drafts().filter(d=>!N.locked(d.page) && !N.locked(d) && !s.pages.some(p=>p.id===d.page?.id && N.locked(p)));
      if(!force&&!list.length)return;
      fromWeek=false;
      shown=list;
      panel("Unfinished drafts",hint("Resume an edit or discard its draft. Your saved entries are unchanged.")+
        unlockButton("unlockDrafts")+(list.length?list.map((d,i)=>group(`<strong>${esc(d.page?.title||d.text?.slice(0,80)||"Untitled")}</strong>`+
        hint((d.key?.split("/")[0]||"Notebook")+" · "+new Date(d.time).toLocaleString())+
        `<div class="s6-pair">${secondary("nb/drop/"+i,"Discard")}${primary("nb/resume/"+i,"Resume")}</div>`)).join(""):
        hint("No unfinished edits."))+secondary("nb/done","Back to diary"),closeSheet);
    }
    function resume(d){
      if(d.page?.private&&!window.DiaryPrivateOpen)return api.folio.unlock().then(ok=>{if(ok)resume(d);});
      if(!d)return;
      if(d.type==="page"){
        if(N.locked(d.page))return unlock(()=>resume(d));
        const saved=pages().find(p=>p.id===d.page.id&&p.kind===d.page.kind);
        // Recover photos referenced by a draft before making a conflict copy.
        d={...d,page:{...d.page,photos:{...saved?.photos,...d.page.photos}}};
        const copy=saved?!!(saved.deleted||saved.updated!==d.base):!!d.base;
        // A conflict in a private journal must never create a public page.
        if(copy&&d.page.kind==="journal")return journalConflict(d);
        return edit(copy?{...d.page,id:id(),kind:"notebook",updated:0,title:d.page.title+" (draft copy)"}:
          {...d.page,versions:saved?.versions||[]},true,d.id);
      }
      const [day,slot]=d.key.split("/");
      const row=ui.rows(d.key).find(r=>(r.id||r.seriesId)===d.rid);
      const occupied=slot.includes(":")&&ui.rows(d.key).length;
      if((d.rid!=="new"&&(!row||row.text!==d.original))||(!row&&occupied))
        return panel("Entry changed",hint("The saved entry has changed. Keep this draft as a separate notebook page.")+
          group(esc(d.text))+primary("nb/retain/"+shown.indexOf(d),"Save to notebook"),()=>offerDraft(true));
      editor(day,slot,row||null);
      if(!editorField)return;
      const form=editorField.form;
      for(const [k,v]of Object.entries(d.fields||{})){
        const el=form.elements.namedItem(k);
        if(!el||el.type==="password"||el.type==="file")continue;
        if(el.type==="checkbox")el.checked=v===true;
        else if(k==="appointment-time"&&el.setClock)el.setClock(v);
        else if(k==="q5-duration"&&Number.isInteger(+v)&&+v>0&&+v<=1140)Planning6.chooseValue(el,+v,v+" min");
        else if(el.type!=="select-one"||Array.from(el.options).some(o=>o.value===v))el.value=v;
        el.dispatchEvent(new Event("change",{bubbles:true}));
      }
      if(d.ink)DiaryWriting.edit(sheet,{...row,...d.ink},s);
      editorField.value=d.text;
      editorField.dispatchEvent(new Event("input",{bubbles:true}));
    }
    function home(){
      panel("Notebook",
        `<div class="s6-pair">${primary("nb/new",icon("plus")+" New page")}${secondary("nb/list",icon("todo")+" Checklist")}</div>`+
        entryRow("scratch","pen","Weekly scratchpad",ui.range(state.start))+
        (s.pages.some(p=>p.private)&&!window.DiaryPrivateOpen?entryRow("folio/pages","finger","🔒 Private pages","Unlock with your device"):"")+
        entryRow("journal","today",window.DiaryJournalLocked?"Unlock daily journal":"Daily journal",current())+
        (trashed().length?entryRow("nb/trash","undo","Recently deleted pages",trashed().length+" · Recover within 30 days"):"")+
        `<input type="search" aria-label="Search notebook" id="s6-query" placeholder="Search pages and sketches" value="${esc(query)}">`+
        select("folderFilter","Show",[[ "","All pages"],["fav","Favourites"],["template","Templates"],["list","Checklists"],["journal","Journal"],["scratch","Scratchpads"],
        ...Array.from(new Set(allPages().map(p=>p.folder).filter(Boolean))).sort().map(f=>["f:"+f,f])],groupBy)+
        '<div id="s6-pages"></div>',fromWeek?closeSheet:menu);
      $("#s6-query").oninput=()=>{query=val("query");renderList();};
      $("#s6-folderFilter").onchange=()=>{groupBy=val("folderFilter");renderList();};
      renderList();
    }
    function renderList(){
      const term=query.toLowerCase().trim();
      shown=allPages().filter(p=>(!groupBy||groupBy==="fav"&&p.fav||p.kind===groupBy||"f:"+p.folder===groupBy)&&
        (!term||[p.title,p.folder,p.body,p.day,p.week].join(" ").toLowerCase().includes(term)))
        .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||Number(!!b.fav)-Number(!!a.fav)||b.updated-a.updated);
      $("#s6-pages").innerHTML=shown.map((p,i)=>entryRow("nb/page/"+i,p.fav?"done":p.kind==="list"?"todo":"week",
        (p.pinned?"Pinned · ":"")+(p.title||"Untitled"),[p.folder,p.day||p.week,p.body.split("\n")[0]?.slice(0,50)||kindLabels[kinds.indexOf(p.kind)]].filter(Boolean).join(" · "))).join("")||
        hint(allPages().length?"No matching pages.":"Start with a blank page or a shopping list.");
    }
    function blank(kind="notebook",day=null){
      const title=kind==="scratch"?"Week of "+day:kind==="journal"?"Journal · "+day:kind==="list"?"Shopping list":"";
      return {id:id(),kind,title,week:kind==="scratch"?day:null,day:kind==="journal"?day:null,body:"",folder:"",link:null,
        paper:papers[0],fav:false,strokes:[],updated:0};
    }
    function dated(kind,day,selected=false){
      if(kind==="journal"&&window.DiaryJournalLocked)return unlock(()=>dated(kind,day,selected));
      if(!validDay(day)||date(day)<first||D.monday(date(day))>last)return;
      const d=kind==="scratch"?key(D.monday(date(day))):day;
      if(selected)state.selectedDate=d;
      if (!window.DiaryPrivateOpen && s.pages.some(p=>p.private&&!p.deleted&&p.kind===kind&&(p.day||p.week)===d))
        return api.folio.unlock().then(ok=>{if(ok)dated(kind,day,selected);});
      const saved=allPages().find(p=>p.kind===kind&&(p.day||p.week)===d);
      const draft=drafts().find(x=>x.type==="page"&&x.page?.kind===kind&&
        (saved?x.page.id===saved.id:(x.page.day||x.page.week)===d));
      if(draft&&!archive(d))return resume(draft);
      edit(saved||blank(kind,d));
    }
    function openPage(p){
      if(!p||p.deleted)return home();
      if(p.private&&!window.DiaryPrivateOpen)return api.folio.unlock().then(ok=>{if(ok)openPage(p);});
      if(N.locked(p))return unlock(()=>openPage(p));
      const draft=drafts().find(x=>x.type==="page"&&x.page?.id===p.id);
      if(draft&&!archive(p.day||p.week))return resume(draft);
      edit(p);
    }
    function shortcut(which){
      fromWeek=true;
      if(which==="journal")return dated("journal",current());
      if(which==="scratch")return dated("scratch",week());
      const mark=reading();
      if(mark?.id){
        const saved=allPages().find(p=>p.id===mark.id);
        if(saved)return openPage(saved);
        const draft=drafts().find(x=>x.type==="page"&&x.page?.id===mark.id&&!x.base);
        if(draft)return resume(draft);
      }
      query=groupBy="";
      home();
    }
    let draftKey="";
    function edit(p,resumed=false,originalDraftId=null){
      if(p.private&&!window.DiaryPrivateOpen)return api.folio.unlock().then(ok=>{if(ok)edit(p,resumed,originalDraftId);});
      if(N.locked(p))return unlock(()=>edit(p,resumed,originalDraftId));
      afterLeave=null; revision=checkpoint=0;
      api.sync10?.markPage(p);
      page=JSON.parse(JSON.stringify(p));
      if(!Array.isArray(page.strokes))page.strokes=[];
      if(!Array.isArray(page.checks))page.checks=[];
      page.photoIds=N.photos(page);
      page.photos ||= {};
      page.paper=choice(page.paper,papers);
      draftKey=originalDraftId||"p:"+page.id;
      dirty=resumed;
      readonly=archive(page.day||page.week);
      view();
    }
    function storeDraft(){
      const saved=s.pages.find(p=>p?.id===page.id&&p.kind===page.kind);
      return remember({id:draftKey,type:"page",page:N.draftPage(page,saved),base:page.updated});
    }
    function changed(){
      if(readonly||!editing)return;
      dirty=true;
      revision++;
      const held=storeDraft();
      const body=$("#s6-body");
      if(body)markReading(page,body);
      status(held?"Draft":"Unsaved");
      queueSave();
    }
    function queueSave(){
      pause();
      if(!editing||!dirty||readonly)return;
      autoTimer=setTimeout(async()=>{
        if(!editing||!dirty||readonly||N.locked(page)||saving||!$("#s6-body"))return;
        // Leave a new, empty page as a draft. No phantom dated pages on a tap.
        if(!page.updated&&!page.body.trim()&&!page.strokes.length&&!page.photoIds.length)return;
        if(sheet.hasAttribute("aria-busy")){queueSave();return;}
        try{await save(page,false,true);}catch{status("Unsaved");showError("Autosave failed. Try Save page.");}
      },2300);
    }
    function finish(){
      const next=afterLeave;
      afterLeave=null;
      if(next)return next();
      return fromWeek?closeSheet():home();
    }
    function leave(next=null){
      if($(".n7-focus")&&!next){$('[data-n7="focus"]').click();return;}
      if(saving)return;
      afterLeave=next;
      if(!dirty||readonly)return finish();
      panel("Unfinished page",hint("Save now, keep a private draft on this phone, or discard the changes.")+
        primary("nb/save","Save page")+secondary("nb/keep","Keep as draft")+secondary("nb/discard","Discard changes"),
        ()=>{afterLeave=null;view();});
    }
    function journalDays(day){
      if(!validDay(day))return "";
      const chosen=date(day), monday=D.monday(chosen), today=key(D.localDate());
      const buttons=Array.from({length:7},(_,i)=>{
        const d=D.add(monday,i),v=key(d);
        return btn("nb/day/"+v,Paper.name(d).slice(0,3)+"<strong>"+d.getUTCDate()+"</strong>",
          v===today?"s6-today":"",Paper.label(d)+(v===today?" · Today":""),v===day);
      }).join("");
      return '<div class="s6-days" role="group" aria-label="Journal dates">'+buttons+
        '</div><strong class="s6-current-date" aria-live="polite">'+Paper.label(chosen)+' '+chosen.getUTCFullYear()+
        (day===today?" · Today":"")+'</strong>';
    }
    function view(){
      if(N.locked(page))return unlock(view);
      const p=page,isJournal=p.kind==="journal",isScratch=p.kind==="scratch",isList=["list","template"].includes(p.kind);
      const appointments=Array.from(items.values()).flat().filter(r=>/\/\d\d:\d\d$/.test(r.key)).sort((a,b)=>a.key.localeCompare(b.key));
      const linkRow=appointments.find(r=>r.id===p.link);
      const prompt=isJournal?"What happened today? What am I proud of? What would I like to remember?":
        isList?"One item on each line":"Start writing…";
      const editingTools=`<div class="s6-pair">${select("paper","Page style",papers,p.paper)}
        <label>Folder<input id="s6-folder" list="s6-folders" value="${esc(p.folder||"")}" placeholder="Unfiled" maxlength="80"></label>
        <datalist id="s6-folders">${[...new Set(allPages().map(v=>v.folder).filter(Boolean))].map(f=>`<option value="${esc(f)}"></option>`).join("")}</datalist></div>`;
      const links=`<details class="s6-links" ${!fromWeek&&(p.link||p.week)?"open":""}><summary>Links & dates</summary>
        <label>${isJournal?"Journal date":"Week containing"}<input id="s6-day" type="date" min="${key(first)}" max="${key(D.add(last,6))}" value="${esc(p.day||p.week||"")}"></label>
        ${!isJournal&&!isScratch?secondary("nb/this","Link to this week"):""}
        ${select("link","Appointment",[["","No appointment"],...(!linkRow&&p.link?[[p.link,"Previous appointment"]]:[]),
          ...appointments.map(r=>[r.id,r.key.replace("/"," · ")+" · "+r.text])],p.link||"")}
        ${linkRow||p.day||p.week?secondary("nb/visit","Show in diary"):""}</details>`;
      const sketch=`<details class="s6-sketch" ${p.strokes.length?"open":""}>
        <summary>Handwriting & sketch</summary>
        <canvas width="920" height="920" aria-label="Draw with a finger or stylus"></canvas>
        ${readonly?"":`<div class="s6-pair">${select("tool","Pen",["Ink","Teal","Berry","Gold","Highlighter","Eraser"],"Ink")}
          ${select("nib","Stroke",thickness,s.six.weight)}</div>
          <div class="s6-pair">${secondary("nb/undo","Undo stroke")}${secondary("nb/redo","Redo stroke")}</div>`}
       </details>`;
      const shortcutActions=fromWeek?'<div class="s6-pair">'+secondary("nb/index","All pages")+
        (readonly?primary("nb/done","Back to diary"):primary("nb/save","Save page"))+"</div>":"";
      panel(readonly?"Archived page":isScratch?"Weekly scratchpad":kindLabels[kinds.indexOf(p.kind)]||"Notebook",
        (isJournal?'<div class="s6-date-selector">'+journalDays(p.day)+'</div>':"")+
        (isScratch&&validDay(p.week)?'<strong class="s6-current-date">'+ui.range(date(p.week))+' · Week '+D.week(date(p.week))+'</strong>':"")+
        `<div class="s6-title"><input aria-label="Title" id="s6-title" placeholder="Untitled" maxlength="140" value="${esc(p.title)}">
         ${btn("nb/star",p.fav?"★":"☆","s6-star","Favourite",!!p.fav)}</div>`+
        (readonly?hint("Archived pages are read-only."):fromWeek?"":editingTools)+
        (isJournal&&!fromWeek?hint("Memories · Accomplishments · Reflections"):"")+
        N.toolbar(readonly)+
        `<div class="s6-leaf" data-rules="${p.paper}"><textarea id="s6-body" rows="8" aria-label="Page text" placeholder="${prompt}">${esc(p.body)}</textarea></div>`+
        (isList?`<div id="s6-checks"></div>`:"")+shortcutActions+
        (isJournal?secondary("nb/memories","On this day"):"")+
        (isScratch&&!readonly?secondary("nb/convert","Turn selected text into a task"):"")+
        `<div class="n7-photos">${N.gallery(p,!readonly)}</div>`+
        (readonly?"":`<div class="s6-pair">${secondary("nb/photo","Add photo")}${secondary("nb/pin",p.pinned?"Unpin page":"Pin page")}</div>`)+
        (readonly?"":'<div class="s6-pair">'+secondary("nb/camera","Take photo")+secondary("nb/scan","Scan paper")+"</div>"+secondary("nb/private",p.private?"Remove page lock":"Make this page private"))+
        (fromWeek&&!readonly?editingTools:"")+sketch+links+
        secondary("nb/print","Print or save PDF")+
        (N.history(p).length?secondary("nb/history","Previous versions"):"")+
        (readonly||fromWeek?"":primary("nb/save","Save page"))+
        (isList&&!readonly?secondary("nb/fresh","Start a fresh list")+(p.kind==="list"?secondary("nb/template","Save a copy as a template"):""):"")+
        (isScratch&&!readonly?secondary("nb/move","Move to next week"):"")+
        (!readonly&&p.updated?secondary("nb/delete",isScratch?"Dismiss scratchpad":"Delete page"):""),leave);
      editing=true;
      const body=$("#s6-body");
      N.attach({p,s,root:$(".s6"),readonly,changed,persist,error:showError});
      status(dirty?"Draft":page.updated?"Saved":"");
      function checklist(){
        const host=$("#s6-checks");
        if(!host)return;
        host.innerHTML=p.body.split("\n").map((item,i)=>item.trim()?`<label><input type="checkbox" data-check="${i}" ${p.checks[i]?"checked":""} ${readonly?"disabled":""}><span>${esc(item)}</span></label>`:"").join("");
      }
      checklist();
      if(readonly){
        sheet.querySelectorAll("input,select,.s6-star").forEach(el=>el.disabled=true);
        body.readOnly=true;
      }
      $(".s6").addEventListener("input",e=>{
        if(readonly)return;
        const el=e.target;
        if(el===body){
          const old=p.body.split("\n"),next=body.value.split("\n");
          const checked=old.filter((_,i)=>p.checks[i]);
          p.checks=isList?next.map(t=>{const pos=checked.indexOf(t);if(pos<0)return false;checked.splice(pos,1);return true;}):[];
          p.body=body.value;
          checklist();
        }else if(el.dataset.check!==undefined)p.checks[+el.dataset.check]=el.checked;
        else if(el.id==="s6-paper"){p.paper=el.value;$(".s6-leaf").dataset.rules=el.value;}
        else if(el.id==="s6-day"){
          if(!el.value&&(isJournal||isScratch))return;
          if(isJournal){
            if(p.title==="Journal · "+p.day)p.title=$("#s6-title").value="Journal · "+el.value;
            p.day=el.value;
            $(".s6-date-selector").innerHTML=journalDays(p.day);
          }else{
            const start=el.value?key(D.monday(date(el.value))):null;
            if(isScratch&&validDay(start)){
              if(p.title==="Week of "+p.week)p.title=$("#s6-title").value="Week of "+start;
              $(".s6-current-date").textContent=ui.range(date(start))+" · Week "+D.week(date(start));
            }
            p.week=start;
          }
        }else if(el.id==="s6-link")p.link=el.value||null;
        else if(el.id==="s6-title")p.title=el.value;
        else if(el.id==="s6-folder")p.folder=el.value;
        else return;
        changed();
      });
      sketchPad(p);
      followReading(p,body);
      if(dirty)queueSave();
    }
    let undoStroke,redoStroke;
    function sketchPad(p){
      const canvas=$("canvas"),ctx=canvas.getContext("2d"),redo=[];
      const line=stroke=>N.drawStroke(ctx,stroke);
      const redraw=()=>N.draw(ctx,p);
      redraw();
      if(readonly)return;
      undoStroke=()=>{if(p.strokes.length){redo.push(p.strokes.pop());redraw();changed();}};
      redoStroke=()=>{if(redo.length){p.strokes.push(redo.pop());redraw();changed();}};
      let drawing=null,pen;
      const point=e=>{
        const box=canvas.getBoundingClientRect();
        return [Math.round(920*(e.clientX-box.left)/box.width),Math.round(920*(e.clientY-box.top)/box.height)];
      };
      canvas.onpointerdown=e=>{
        if(drawing)return;
        e.preventDefault();
        pen=e.pointerId;canvas.setPointerCapture(pen);
        drawing=[$("#s6-tool").selectedIndex,$("#s6-nib").selectedIndex,point(e)];
        p.strokes.push(drawing);
        redo.length=0;
        line(drawing);
      };
      canvas.onpointermove=e=>{
        if(!drawing||pen!==e.pointerId)return;
        const [a,b,pts]=drawing, [x,y]=point(e), [ox,oy]=pts.slice(-2);
        if((x-ox)**2+(y-oy)**2<5)return;
        pts.push(x,y);
        line([a,b,[ox,oy,x,y]]);
      };
      canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
        if(drawing&&pen===e.pointerId){drawing=null;redraw();changed();}
      };
    }

    // Take an immutable snapshot before waiting for SQLite. Typing while
    // autosave is in flight must leave the newer text and draft untouched.
    async function save(p,remove=false,automatic=false){
      if(saving||N.locked(p))return false;
      pause();
      const previous=s.pages, prior=previous.find(x=>x?.id===p.id),current=page,token=revision;
      if(archive(p.day||p.week)||archive(prior?.day||prior?.week))return showError("Choose a date outside the archive.");
      if(!remove&&(p.week&&(!validDay(p.week)||date(p.week)<first||date(p.week)>last)||
        p.day&&(!validDay(p.day)||date(p.day)<first||D.monday(date(p.day))>last)))return showError("Choose a valid diary date.");
      if(!remove&&["journal","scratch"].includes(p.kind)&&allPages().some(x=>x.id!==p.id&&x.kind===p.kind&&(x.day||x.week)===(p.day||p.week)))
        return showError("That date already has a page. Pick a different date to keep both.");
      if(prior && (prior.updated!==p.updated || prior.deleted) || !prior && p.updated){
        status("Unsaved");
        return showError("Another edit changed this page. Keep this draft, then reopen it to review the changes.");
      }
      const next=previous.filter(x=>x?.id!==p.id&&!N.expired(x));
      const snap=JSON.parse(JSON.stringify({...p,title:p.title.trim()||"Untitled",versions:undefined}));
      const withHistory=!automatic||!checkpoint||Date.now()-checkpoint>=5*60000;
      const saved=N.savedPage(snap,prior,withHistory);
      if(remove)saved.deleted=Date.now();
      next.push(saved);
      saving=true;
      status("Saving…");
      try{
        s.pages=next;
        if(!await persist(null,automatic)){
          s.pages=previous;
          status("Unsaved");
          return false;
        }
      }catch(e){s.pages=previous;throw e;}
      finally{saving=false;}
      if(automatic){
        if(current!==page)return false;
        if(withHistory)checkpoint=Date.now();
        page.updated=saved.updated;
        page.versions=saved.versions;
        if(token!==revision){
          storeDraft();
          status("Draft");queueSave();return false;
        }
      }
      remember({id:draftKey},true);
      if(remove&&reading()?.id===p.id){
        try{localStorage.removeItem(readingKey);}catch{}
      }
      dirty=false;
      status("Saved");
      if(!automatic){query=groupBy="";finish();}
      return true;
    }
    function trash(){
      shown=trashed().sort((a,b)=>b.deleted-a.deleted);
      panel("Recently deleted pages",
        hint("Pages, photos and sketches stay here for 30 days.")+unlockButton("unlockTrash")+
        (shown.map((p,i)=>entryRow("nb/removed/"+i,"undo",p.title,
          "Deleted "+new Date(p.deleted).toLocaleDateString())).join("")||hint("No deleted pages.")),home);
    }
    function journalConflict(d){
      // Keep a journal draft private and offer a different day if its
      // original date is occupied by a saved entry or an older draft.
      panel("Keep both entries",hint("The original entry changed. Choose an unused date to keep a separate copy of this journal draft.")+
        N.preview(d.page)+`<label>New date<input id="n7-draft-date" type="date" min="${key(first)}" max="${key(D.add(last,6))}"></label>`+
        primary("nb/rescue","Open draft copy"),()=>offerDraft(true));
      N.drawPreview(sheet,d.page);
      shown=[d];
    }
    function rescue(){
      const day=$("#n7-draft-date").value, d=shown[0];
      if(!validDay(day)||archive(day)||!(date(day)>=first&&D.monday(date(day))<=last)||
        allPages().some(p=>p.kind==="journal"&&p.day===day)||
        drafts().some(x=>x!==d&&x.id!==d.id&&x.page?.kind==="journal"&&x.page.day===day))
        return showError("Choose a different day without a journal entry.");
      edit({...d.page,id:id(),updated:0,day,title:"Journal · "+day},true,d.id);
    }
    function history(){
      if(N.locked(page))return unlock(history);
      if(!window.DiaryPrivateOpen&&N.history(page).some(p=>p.private))return api.folio.unlock().then(ok=>{if(ok)history();});
      shown=N.history(page).map(v=>({...v,photos:page.photos}));
      panel("Previous versions",hint("The last 10 saved versions are available. Restoring keeps your current page in this history.")+
        shown.map((p,i)=>entryRow("nb/version/"+i,"week",new Date(p.updated).toLocaleString(),p.title)).join(""),view);
    }
    function memories(){
      if(N.locked(page))return unlock(memories);
      const d=page.day, year=+d.slice(0,4);
      shown=allPages().filter(p=>p.kind==="journal"&&validDay(p.day)&&p.day.slice(4)===d.slice(4)&&
        +p.day.slice(0,4)<year&&+p.day.slice(0,4)>=year-10).sort((a,b)=>b.day.localeCompare(a.day));
      panel("On this day",hint(Paper.label(date(d))+" · Up to ten previous years")+
        (shown.map((p,i)=>entryRow("nb/memory/"+i,"week",p.day,p.title)).join("")||
        hint("No earlier entries for this date yet.")),view);
    }
    function inspect(k,i){
      const p=shown[i];
      if(!p)return;
      if(p.private&&!window.DiaryPrivateOpen)return api.folio.unlock().then(ok=>{if(ok)inspect(k,i);});
      if(N.locked(p))return unlock(()=>inspect(k,i));
      const removed=k==="removed",memory=k==="memory",back=removed?trash:memory?memories:history;
      let buttons="";
      if(!memory&&!archive(p.day||p.week)&&!(!removed&&readonly)){
        const action=removed?"restore":"revert";
        buttons=primary("nb/"+action+"/"+i,removed?"Recover page":"Restore this version");
      }
      panel(memory?p.day:removed?"Deleted page":"Saved version",
        N.preview(p)+buttons+secondary("nb/"+(removed?"trash":memory?"memories":"history"),"Back"),back);
      N.drawPreview(sheet,p);
    }
    async function recover(i){
      const p=shown[i];
      if(!p||!p.deleted||N.expired(p)||N.locked(p))return;
      if(archive(p.day||p.week))return showError("Reopen the archived year before recovering this page.");
      const collision=allPages().some(x=>x.kind===p.kind&&(x.day||x.week)===(p.day||p.week));
      if(collision&&p.kind==="journal"){
        return showError("A journal entry already exists for this day. Change its date first to keep both entries.");
      }
      const restored={...p,updated:Date.now()};
      delete restored.deleted;
      if(collision&&p.kind==="scratch")restored.kind="notebook";
      const old=s.pages;
      s.pages=old.map(x=>x?.id===p.id?restored:x);
      if(!await persist(null)){s.pages=old;return;}
      query=groupBy="";home();
    }
    async function attachPhoto(mode){
      const p=page; pause();
      try{
        const result=mode?{photo:(await Android8.capture(api.request,mode,showError))?.data}:await api.request({op:"photo"},false);
        if(mode&&!result.photo)return;
        if(!result||result.cancelled||page!==p||!editing||N.locked(p))return;
        if(!N.image(result.photo))return showError("Choose a photo that can be read on this device.");
        const ref=id();
        p.photos[ref]=result.photo;
        p.photoIds.push(ref);
        $(".n7-photos").innerHTML=N.gallery(p,true);
        changed();
      }finally{if(editing)queueSave();}
    }
    function convert(){
      const input=$("#s6-body"),text=page.body.slice(input.selectionStart,input.selectionEnd).trim();
      if(!text)return showError("Select the words to copy from your scratchpad first.");
      const days=Array.from({length:7},(_,i)=>D.add(date(page.week),i)).map(d=>[key(d),Paper.label(d)]);
      panel("Copy to the diary",hint("The scratchpad keeps the original text.")+
        group(`<label>Task<textarea rows="3" id="n7-task">${esc(text)}</textarea></label>`+
        select("where","Add to",[["note2","Weekly To do"],...days.map(([d,t])=>[d,"Focus · "+t])],"note2"))+
        primary("nb/createTask","Review task"),view);
    }
    async function createTask(){
      const where=val("where"),task=$("#n7-task").value.trim(),weekly=where==="note2";
      const target=weekly?page.week:where;
      if(!task||task.length>(weekly?240:80))return showError("Enter up to "+(weekly?240:80)+" characters.");
      if(archive(target))return showError("Choose a date outside the archive.");
      if(dirty&&!await save(page,false,true))return;
      editor(target,weekly?"note2":"priority",null);
      if(editorField?.isConnected){
        editorField.value=task;
        editorField.dispatchEvent(new Event("input",{bubbles:true}));
      }
    }
    function settingsPage(){
      const x=s.six;
      panel("Paper, embossing & sound",book(s,state.year)+group(
        `<label>Name or initials<input id="s6-name" maxlength="26" value="${esc(x.name)}" placeholder="Optional"></label>
        <label>Monogram<input id="s6-initials" maxlength="5" value="${esc(x.initials||"")}" placeholder="ABC"></label>
        <label class="s6-check"><input id="s6-elastic" type="checkbox" ${x.elastic?"checked":""}>Elastic closure</label>`+
        `<div class="s6-pair">${select("metal","Embossing",metals,x.metal)}${select("ribbon","Ribbon",ribbons,x.ribbon)}</div>`)+
        group(`<div class="s6-pair">${select("grain","Leather",grains,x.grain)}${select("stitch","Stitching",stitches,x.stitch)}</div>`+
        `<div class="s6-pair">${select("stock","Diary paper",pageTones,x.stock)}${select("finish","Finish",finishes,x.finish)}</div>`+
        `<div class="s6-pair">${select("thickness","Paper thickness",stocks,x.thickness)}${select("edge","Page edges",edges,x.edge)}</div>`+
        select("weight","Pen thickness",thickness,x.weight)+
        `<div class="s6-leaf s6-sample" data-rules="Ruled">A week to remember</div>`)+
        group(["flip","writing"].map(k=>`<label class="s6-check"><input type="checkbox" id="s6-${k}" ${x[k]?"checked":""}>${k==="flip"?"Page turn":"Writing"} sound</label>`).join(""))+
        primary("nb/apply","Save changes"),()=>{style(s,document.documentElement);menu();});
      const values=()=>({name:val("name").trim(),initials:val("initials").trim(),elastic:$("#s6-elastic").checked,
        ...Object.fromEntries(["metal","ribbon","stock","finish","weight","grain","stitch","thickness","edge"].map(k=>[k,val(k)])),
        flip:$("#s6-flip").checked,writing:$("#s6-writing").checked});
      $(".s6").oninput=e=>{
        const t={...s,six:values()};
        style(t,document.documentElement);
        $(".s6 .q-book").outerHTML=book(t,state.year);
        if(e.target.checked&&e.target.id!=="s6-elastic")sound(e.target.id==="s6-flip"?"flip":"writing");
      };
      $(".s6").readOptions=values;
    }
    async function act(k,i){
      if(saving)return;
      if(k==="done")return closeSheet();
      if(k==="unlockDrafts")return unlock(()=>offerDraft(true));
      if(k==="unlockTrash")return unlock(trash);
      if(k==="trash")return trash();
      if(["removed","memory","version"].includes(k))return inspect(k,i);
      if(k==="restore")return recover(i);
      if(k==="rescue")return rescue();
      if(k==="history")return history();
      if(k==="memories")return memories();
      if(k==="print"){
        pause();
        try{await N.print(page,api.request);}finally{queueSave();}
        return;
      }
      if(k==="resume")return resume(shown[i]);
      if(k==="drop"){remember(shown[i],true);return offerDraft(true);}
      if(k==="retain"){
        const d=shown[i];draftKey=d.id;
        return save({...blank(),title:d.key,body:d.text});
      }
      if(k==="apply"){s.six=$(".s6").readOptions();if(await persist(null))menu();return;}
      if(k==="new"||k==="list")return edit(blank(k==="new"?"notebook":"list"));
      if(k==="page")return openPage(shown[i]);
      if(k==="index")return leave(()=>{query=groupBy="";home();});
      if(k==="day")return i===page.day?undefined:leave(()=>dated("journal",i,true));
      if(k==="keep"){
        if(!storeDraft())return;
        return finish();
      }
      if(k==="discard"){remember({id:draftKey},true);return finish();}
      if(k==="fresh"){
        const p={...page,title:page.title.replace(/ · Template$/,""),id:id(),kind:"list",day:null,week:null,updated:0,checks:[],versions:[]};
        return edit(p,true);
      }
      if(k==="visit"){
        if(dirty)return showError("Save this page before opening the diary.");
        const row=Array.from(items.values()).flat().find(r=>r.id===page.link);
        if(row){
          ui.navigate(date(row.key.slice(0,10)));
          api.revealTime(row.key.split("/")[1]);
        }else if(page.day||page.week)ui.navigate(date(page.day||page.week));
        else showError("This appointment is no longer available.");
        return;
      }
      if(readonly)return;
      switch(k){
        case "convert":return convert();
        case "createTask":return createTask();
        case "private":
          if(await api.folio.unlock()){page.private=!page.private;changed();view();}
          return;
        case "scan":case "camera":return attachPhoto(k);
        case "photo":return attachPhoto();
        case "removePhoto":
          page.photoIds.splice(+i,1);
          $(".n7-photos").innerHTML=N.gallery(page,true);changed();return;
        case "pin":
          page.pinned=!page.pinned;
          $('[data-action="nb/pin"]').textContent=page.pinned?"Unpin page":"Pin page";
          changed();return;
        case "revert":{
          const prior=shown[i];
          if(!prior||prior.id!==page.id||N.locked(prior))return;
          if(dirty&&!await save(page,false,true))return;
          const copy={...prior,photos:page.photos,updated:page.updated};
          checkpoint=0;
          if(await save(copy,false,true))edit(s.pages.find(x=>x.id===page.id));
          return;
        }
        case "star":
          page.fav=!page.fav;
          $(".s6-star").textContent=page.fav?"★":"☆";
          $(".s6-star").setAttribute("aria-pressed",String(page.fav));changed();return;
        case "this":page.week=week();changed();return view();
        case "undo":return undoStroke();
        case "redo":return redoStroke();
        case "save":return save(page);
        case "move":
          if(date(page.week)>=last)return showError("Choose a week in the diary.");
          return save({...page,week:key(D.add(date(page.week),7)),
            title:page.title==="Week of "+page.week?"Week of "+key(D.add(date(page.week),7)):page.title});
        case "template":return save({...page,id:id(),kind:"template",checks:[],updated:0,versions:[],title:(page.title||"List")+" · Template"});
        case "delete":return panel("Remove this page?",hint("You can recover this page and its attachments in Recently deleted pages for 30 days.")+
          primary("nb/remove","Remove page")+secondary("nb/cancel","Keep page"),view);
        case "remove":return save(page,true);
        case "cancel":return view();
      }
    }
    function info(){
      panel("Personal edition",group("<h3>PlanMyWeek</h3><strong>Permanently unlocked</strong>"+
        hint("This personal edition has no subscription, expiry date or purchase checks."))+
        group("<h3>Privacy</h3>"+hint("Your diary, sketches and drafts are stored on this device. Drafts stay on the phone. Use fingerprint lock to restrict access. Notifications and widgets can display entry text unless you hide it.")+
        hint("Only import calendars you have permission to use. Files you export or save to a provider are subject to that provider’s privacy settings. Keep backup passwords safe. Voice typing may use your device’s speech service."))+
        group("<h3>Reminders & backups</h3>"+hint("Android may delay or silence reminders. Check important dates independently, and verify that your backups can be opened before relying on them."))+
        group("<h3>Credits</h3>"+hint("Regional holiday dates from Python holidays 0.85, MIT licence.")+hint("Roboto and Roboto Condensed · Apache 2.0. Caveat, Patrick Hand, Dancing Script, Kalam and Architects Daughter · SIL Open Font License 1.1. Font notices and licences are included with the app."))+
        primary("nb/about","Back to About"),ui.about);
    }
    function handle(kind,arg,sub){
      switch(kind){
        case "drafts":offerDraft(true);break;
        case "writeNow":shortcut(arg);break;
        case "notebook":fromWeek=false;home();break;
        case "openPage":fromWeek=true;openPage(allPages().find(p=>p.id===arg));break;
        case "scratch":fromWeek=!!$("#s6-pages")&&fromWeek;dated("scratch",week());break;
        case "journal":fromWeek=!!arg||!!$("#s6-pages")&&fromWeek;dated("journal",arg||current(),!!arg);break;
        case "personalInfo":info();break;
        case "previewCover":panel("Diary cover",'<div class="s6-large">'+book(s,state.year)+'</div>'+primary("folio/inside","Inside cover")+secondary("nb/about","Back to About"),ui.about);break;
        case "paperOptions":settingsPage();break;
        case "nb":
          if(arg==="about")ui.about();
          else act(arg,sub).catch(()=>showError("The change could not be saved. Please check this page."));
          break;
        default:return false;
      }
      return true;
    }
    sheet.addEventListener("input",e=>{
      if(e.target.matches("textarea, input[type=text]"))sound("writing");
    });
    return {handle,watchEntry,clearEditor,detachEditor,offerDraft,home,openPage:id=>openPage(s.pages.find(p=>!p.deleted&&p.id===id))};
  }
  return {style,load,book,mark,attach,sound};
})();
