// Optional paper tools and the diary shelf. Only deliberate actions persist.
globalThis.Library7=(()=>{
  const D=DiaryDates, esc=Paper.escape;
  const colours=["#ffe69a","#bfead9","#ffcdbc","#cbe1ff","#e5d6f5"];
  const ribbons=["#a03858","#00697b","#866321","#6856ab","#35824f"];
  const stickers=["","★","♥","✈","✿","♫","☕","⚑"];
  const date=value=>new Date(value+"T00:00:00Z");
  const valid=v=>/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(+date(v))&&D.key(date(v))===v;
  const hex=c=>typeof c==="string"&&/^#[0-9a-f]{6}$/i.test(c);
  const title=t=>typeof t==="string"?t.trim().slice(0,38):"";
  function load(s,raw){
    s.diaryCovers={};
    for(const [year,v] of Object.entries(raw.diaryCovers||{})){
      if(!/^20\d\d$/.test(year)||!v||!Number.isInteger(v.cover)||v.cover<0||v.cover>9)continue;
      const clean={}; Notebook6.load(clean,{six:v.six});
      s.diaryCovers[year]={cover:v.cover,six:clean.six,texture:v.texture};
    }
    const p=raw.paper7||{};
    const schemes=(Array.isArray(p.schemes)?p.schemes:[]).filter(x=>x&&title(x.name)&&hex(x.ink)&&hex(x.dark));
    const marks=(Array.isArray(p.marks)?p.marks:[]).filter(x=>x&&valid(x.date)&&ribbons[x.tint]&&typeof x.name==="string");
    const notes={};
    for(const [id,n] of Object.entries(p.notes||{})){
      if(valid(id)&&n&&typeof n.text==="string")notes[id]={
        text:n.text,colour:colours[n.colour]?Number(n.colour):0,
        mini:!!n.mini,sticker:stickers[n.sticker]?Number(n.sticker):0
      };
    }
    s.paper7={schemes,notes,marks,active:schemes.some(x=>x.name===p.active)?p.active:""};
    globalThis.Collection13?.load(s,p);
  }
  function style(s,root){
    const scheme=s.paper7?.schemes.find(x=>x.name===s.paper7.active);
    if(!scheme)return;
    const custom=root.dataset.classic ? (root.dataset.classic==="night"?scheme.dark:scheme.ink) :
      `light-dark(${scheme.ink},${scheme.dark})`;
    root.style.setProperty("--q-ink",custom);
    root.style.setProperty("--q-base",scheme.ink);
    root.style.setProperty("--q-basefg","#fff");
    root.style.setProperty("--q-topsub",scheme.dark);
  }
  function attach(api){
    const {sheet,state,paper,ui,items,showError,render,openSheet,closeSheet,request,first,last}=api;
    const {settings:s,menu,navigate,entryRow:row,btn,primary,persist}=ui;
    const $=q=>sheet.querySelector(q);
    const week=()=>D.key(state.start);
    const dayLabel=id=>date(id).toLocaleDateString("en-CA",{timeZone:"UTC",year:"numeric",month:"short",day:"numeric"});
    const option=(id,text)=>btn(id,text,"q-secondary");
    const page=(label,body,back=menu)=>openSheet(label,'<div class="q-inner library7">'+body+'</div>',back,"panel");
    const set=()=>s.paper7|| (load(s,{}),s.paper7);
    const panel=html=>'<section class="q-group">'+html+'</section>';
    const note=()=>set().notes[week()];
    const archived=()=>DiaryRefill.isArchived(s,week());
    window.unlockJournal7=async()=>{
      if(!window.DiaryJournalLocked)return true;
      if(!await request({op:"journalAccess"},false))return false;
      window.DiaryJournalLocked=false;
      return true;
    };
    function decorate(){
      if(globalThis.Collection13)return;
      if(state.annual||!state.portrait)return;
      const n=note(),mark=set().marks.find(m=>D.key(D.monday(date(m.date)))===week());
      if(!n && !mark)return;
      const flag=n?stickers[n.sticker]:"";
      const text=n&&n.text&&!n.mini?n.text:"";
      const fragment=`<span style="--slip:${n?colours[n.colour]:"#fff"};--thread:${mark?ribbons[mark.tint]:"transparent"}" class="l7-tab ${text?"l7-full":""} ${!n?"l7-thread":""}">${flag?esc(flag):""}${esc(text)}</span>`;
      paper.insertAdjacentHTML("beforeend",btn(n?"sticky7":"custom7",fragment,"l7-pin",n?"Open sticky note":"Open bookmarks"));
    }
    function sticky(){
      const n=note()||{text:"",colour:0,sticker:0},read=archived();
      const slip=`<div class="l7-slip" style="--slip:${colours[n.colour]}">
        <small>${esc(ui.range(state.start))}</small>
        <textarea id="l7-body" rows="5" maxlength="2000" placeholder="Remember this week…" aria-label="Sticky note" ${read?"readonly":""}>${esc(n.text)}</textarea></div>`;
      if(read)return page("Archived week",slip+"<p>Reopen the year to edit this note.</p>");
      const choices=(values,name,sel,labels)=>values.map((v,i)=>`<label><input type="radio" name="${name}" value="${i}" aria-label="${labels[i]}" ${i===sel?"checked":""}><span style="background:${name==="paper"?v:"var(--q-wash)"}">${name==="paper"?"":v||"×"}</span></label>`).join("");
      page("Sticky notes & stickers",slip+
        '<div class="l7-swatches">'+choices(colours,"paper",n.colour,["Honey","Mint","Peach","Sky","Lilac"])+'</div>'+
        '<div class="l7-swatches">'+choices(stickers,"sticker",n.sticker,["No sticker","Star","Heart","Travel","Flower","Music","Coffee","Flag"])+'</div>'+
        '<label class="l7-check"><input type="checkbox" id="l7-mini" '+(n.mini?"checked":"")+'> Fold into the corner</label>'+
        primary("slip7/save","Place on this week")+
        option("slip7/copy","Save a copy to Notebook")+
        panel(`<label>Move to the week containing<input id="l7-date" type="date" min="${D.key(first)}" max="2099-12-31" value="${D.key(D.add(state.start,+state.start===+last?-7:7))}"></label>`+
        option("slip7/move","Move note and sticker"))+(note()?option("slip7/remove","Dismiss from this week"):""));
      sheet.querySelectorAll('[name=paper]').forEach(el=>el.onchange=()=>$(".l7-slip").style.setProperty("--slip",colours[+el.value]));
    }
    async function changeSlip(action){
      if(archived())return;
      const notes=set().notes,src=week(),text=$("#l7-body").value.trim();
      const n={text,colour:+$("[name=paper]:checked").value,sticker:+$("[name=sticker]:checked").value,mini:$("#l7-mini").checked};
      if(action==="remove"){
        return page("Dismiss note?","<p>The note and sticker will be removed from this week.</p>"+primary("slip7/delete","Remove from week"),sticky);
      }
      if(!text&&(!n.sticker||action==="copy"))return showError("Write a note first.");
      let dest=src;
      if(action==="move"){
        const id=$("#l7-date").value;
        if(!valid(id)||!$("#l7-date").checkValidity())return showError("Choose a date in this diary.");
        dest=D.key(D.monday(date(id)));
        if(dest===src||notes[dest]||DiaryRefill.isArchived(s,dest))return showError("Choose a different, open week with no sticky note.");
        delete notes[src];
      }
      if(action==="copy"){
        if(s.pages.some(p=>!p.deleted&&p.week===src&&p.kind==="notebook"&&p.body===text))return showError("This note already has a notebook copy.");
        s.pages.push({id:crypto.randomUUID(),title:text.split("\n")[0].slice(0,54),body:text,kind:"notebook",week:src,day:null,
          paper:"Ruled",checks:[],strokes:[],folder:"",fav:false,link:null,updated:Date.now()});
      }
      notes[dest]=n;
      if(await persist(null))dest===src?closeSheet():navigate(date(dest));
    }
    function shelf(){
      const years=new Set([state.year,2027,...Object.keys(s.archives).map(Number),...Object.keys(s.diaryCovers||{}).map(Number)]);
      for(const key of items.keys())years.add(+key.slice(0,4));
      for(const p of s.pages)if(!p.deleted&&(p.kind!=="journal"||!window.DiaryJournalLocked))years.add(+(p.day||p.week||"").slice(0,4));
      const books=[...years].filter(y=>y>=2027&&y<=2099).sort((a,b)=>b-a).map(y=>{
        const closed=DiaryRefill.isArchived(s,y),look=closed?s.diaryCovers[y]:null;
        const colour=ui.covers[look?.cover??s.archives[y]??s.cover]||ui.covers[0];
        return btn("volume7/"+y,`<span style="--q-leather:${colour[1]}">${Notebook6.book(look||s,y)}</span><b>${y}</b><small>${closed?"Archived":y===state.year?"On screen":"Open"}</small>`,"l7-volume","Open diary "+y);
      }).join("");
      page("My Diaries",`<div class="l7-shelf">${books}</div>`+
        panel(row("search","search","Search across years","Find entries in the diary")+
        row("years","year","Browse all years","Open Year in View")+
        row("refill","moveNext","Year-end refill","Archive this year and choose the next cover")));
    }
    function volume(y){
      const closed=DiaryRefill.isArchived(s,y);
      page("Diary · "+y,'<p>'+(closed?"Archived · Read-only":"Choose a page or a printable keepsake.")+'</p>'+
        panel(row("volumeOpen7/"+y,"year","Open Year in View")+
        row("volumeWeek7/"+y,"week","Open first week")+
        row("keepsake7/"+y,"archive","Export full year to PDF","Year in View and weekly pages")+
        row("j8/keepsake/"+y,"archive","Year in Review","Make a keepsake PDF")+
        row("refill/year/"+y,"moveNext",closed?"Archive options":"Prepare next refill")),shelf);
    }

    function customise(){
      const p=set(),scheme=p.schemes.find(x=>x.name===p.active);
      const mark=(m,i)=>`<div class="l7-pair">${btn("mark7/"+i,'<i style="background:'+ribbons[m.tint]+'"></i>'+esc(m.name||dayLabel(m.date))+'<small>'+esc(dayLabel(m.date))+'</small>',"q-row")}${btn("unmark7/"+i,"×","l7-remove","Remove ribbon "+(m.name||dayLabel(m.date)))}</div>`;
      const saved=p.schemes.map((x,i)=>`<div class="l7-pair">${btn("apply7/"+i,'<i style="background:'+x.ink+'"></i>'+esc(x.name)+(x.name===p.active?" ✓":""),"q-row")}${btn("remove7/"+i,"×","l7-remove","Remove scheme "+x.name)}</div>`).join("");
      page("My colours & ribbons",
        '<h3>Colour schemes</h3>'+panel(saved+
        `<label>Scheme name<input id="l7-name" maxlength="38" value="${esc(p.active)}" placeholder="My ink"></label>
        <div class="l7-pair"><label>Light paper<input type="color" id="l7-light" value="${scheme?.ink||"#154765"}"></label>
        <label>Dark paper<input type="color" id="l7-dark" value="${scheme?.dark||"#8ad6cf"}"></label></div>`+
        primary("addColour7","Save and use colours")+(scheme?option("apply7/base","Use theme colours"):""))+
        '<h3>Bookmark ribbons</h3>'+panel(p.marks.map(mark).join("")+`
        <label>Label<input id="l7-label" maxlength="38" placeholder="${esc(dayLabel(week()))}"></label>
        <div class="l7-swatches">${ribbons.map((c,i)=>`<label><input type="radio" name="ribbon" value="${i}" aria-label="${["Burgundy","Ocean","Gold","Plum","Forest"][i]}" ${!i?"checked":""}><span style="background:${c}"></span></label>`).join("")}</div>`+
        option("addMark7","Mark this week")));
    }
    async function changePaper(k,i){
      const p=set(),saved=p.schemes;
      if(k==="addColour7"){
        const name=title($("#l7-name").value),ink=$("#l7-light").value,dark=$("#l7-dark").value;
        const brightness=c=>[1,3,5].reduce((sum,n,i)=>sum+parseInt(c.slice(n,n+2),16)*[.299,.587,.114][i],0);
        if(!name)return showError("Enter a name for these colours.");
        if(brightness(ink)>125||brightness(dark)<160)return showError("Choose a deeper ink for light paper and a brighter ink for dark paper.");
        p.schemes=saved.filter(x=>x.name!==name).concat({name,ink,dark});
        p.active=name;
      }else if(k==="apply7")p.active=saved[i]?.name||"";
      else if(k==="remove7"){if(p.active===saved[i].name)p.active=""; saved.splice(+i,1);}
      else if(k==="addMark7"){
        const tint=+$("[name=ribbon]:checked").value;
        p.marks=p.marks.filter(x=>x.date!==week()||x.tint!==tint);
        p.marks.push({date:week(),side:state.side,tint,name:title($("#l7-label").value)});
      }else if(k==="unmark7")p.marks.splice(+i,1);
      if(await persist(null))customise();
    }
    async function privacy(){
      const r=await request({op:"privacySettings"},false);
      if(!r)return;
      const field=(id,txt,value)=>`<label class="l7-check"><input id="l7-${id}" type="checkbox" ${value?"checked":""}>${txt}</label>`;
      page("Journal & screen privacy",panel(field("lock","Lock my journal",r.journal)+
        "<p>Use your fingerprint or phone screen lock before opening journal pages or exporting them. After unlocking your journal, returning to the app also requires authentication to protect the open session.</p>"+
        (!r.available?"<p>Set up a screen lock on Android 11 or later first.</p>":""))+
        panel(field("hide","Hide in Recent apps",r.screen)+
        "<p>Hides the preview and prevents screenshots. This protection is always on while a diary or journal lock is enabled.</p>")+
        primary("protect7","Save privacy settings"));
    }
    async function transfer(step){
      if(step==="send"){
        page("Prepare a copy",'<p>Save an encrypted .qvb file to a location you can open on your new phone. Keep the backup password separately.</p>'+
          primary("transfer7/write","Choose a destination")+option("safe/password","Set a backup password"),()=>transfer());
        return;
      }
      if(step==="write"){
        if(!await request({op:"cloudCopy",share:false},false))return;
        page("Copy verified","<p>The saved file matched the encrypted copy. Keep your original diary installed. Open PlanMyWeek on your new phone and select Transfer to a new phone → Receive a diary.</p>"+primary("dismiss","Done"),null);
        return;
      }
      if(step==="receive"){
        page("Receive a diary","<p>Choose the encrypted copy and enter its password. Compare the contents before continuing. Merge keeps this phone’s versions. Replace all restores the complete diary and settings after a second confirmation.</p>"+
          panel(row("safe/open","backup","Choose encrypted copy",".qvb · Compare before restoring")+row("restoreData","folder","Choose older JSON backup","Readable .json file"))+
          "<p>After restoring, confirm that your entries and photos are visible. Set up this phone’s permissions, lock and backup folder separately.</p>",()=>transfer());
        return;
      }
      const info=await request({op:"storageInfo"},false);
      if(!info)return;
      const bytes=n=>n>=1073741824?(n/1073741824).toFixed(1)+" GB":n>=1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.ceil(n/1024))+" KB";
      page("Transfer to a new phone",
        `<div class="l7-size"><span>Diary backup<b>${bytes(info.bytes)}</b></span><span>Free on phone<b>${bytes(info.available)}</b></span></div>`+
        panel(row("transfer7/send","backup","Prepare a copy","On your original phone")+row("transfer7/receive","folder","Receive a diary","On your new phone"))+
        "<p>Saved pages, photos, entries and reminder settings travel together. Finish your drafts first. Keep both copies until the new phone has verified the restore.</p>"+
        option("safe/health","Check backup health"));
    }
    function glasses(){
      closeSheet();
      state.glasses=!state.glasses;
      if(state.glasses){
        const holder=document.createElement("div");
        holder.id="l7-reader";
        paper.before(holder);
        holder.append(paper);
        holder.insertAdjacentHTML("afterend",btn("reading7","1×","l7-reset","Return to normal size"));
      }else{
        const holder=paper.parentElement;
        holder.before(paper);
        holder.remove();
        document.querySelector(".l7-reset")?.remove();
      }
      render();
    }
    const handlers={
      shelf7:shelf,volume7:y=>volume(+y),volumeOpen7:y=>ui.openYear(+y),volumeWeek7:y=>navigate(D.date(+y,0,1)),
      keepsake7:y=>{ui.openYear(+y);ui.fullPdf();},
      reading7:glasses,custom7:customise,sticky7:sticky,mark7:i=>{const m=set().marks[i];navigate(date(m.date),m.side?1:0);},
      slip7:async a=>{
        if(a!=="delete")return changeSlip(a);
        if(archived())return;
        delete set().notes[week()];
        if(await persist(null))closeSheet();
      },
      transfer7:transfer,privacy7:privacy,protect7:async()=>{
        const r=await request({op:"privacySettings",journal:$("#l7-lock").checked,screen:$("#l7-hide").checked},false);
        if(!r)return;
        window.DiaryJournalLocked=r.locked;closeSheet();render();
      }
    };
    function handle(k,v){
      if(["apply7","addColour7","remove7","unmark7","addMark7"].includes(k))changePaper(k,v);
      else if(Object.hasOwn(handlers,k))Promise.resolve(handlers[k](v)).catch(()=>showError("Could not complete this action. Please try again."));
      else return false;
      return true;
    }
    return {handle,decorate};
  }
  return {attach,load,style};
})();
