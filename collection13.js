// Weekly paper tools share the normal preference transaction. Bookmarks and
// sticky notes each have their own sync key, independent of where they appear.
globalThis.Collection13=(()=>{
  const D=DiaryDates,{key,add,monday}=D, esc=Paper.escape;
  const stamp=id=>new Date(id+"T00:00:00Z");
  const dateLabel=id=>stamp(id).toLocaleDateString("en-CA",{timeZone:"UTC",year:"numeric",month:"short",day:"numeric"});
  const monthName=id=>Paper.month(stamp(id))+" "+id.slice(0,4);
  const weekOf=id=>key(monday(stamp(id)));
  const valid=id=>typeof id==="string"&&/^\d{4}-\d\d-\d\d$/.test(id)&&id>="2026-12-21"&&id<="2100-01-03"&&Number.isFinite(+stamp(id))&&key(stamp(id))===id;
  const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const clean=id=>typeof id==="string"&&/^[a-zA-Z0-9_-]{1,96}$/.test(id)&&!(id in Object.prototype);
  const hex=c=>typeof c==="string"&&/^#[0-9a-f]{6}$/i.test(c);
  const privateItem=r=>!!(r?.private||r?.detail?.private||r?.locked||r?.deleted||r?.deletedAt);
  const colors=["#ffe69a","#bfead9","#ffcdbc","#cbe1ff","#e5d6f5","#fff6dc"];
  const stickers=["","★","♥","✈","✿","♫","☕","⚑"];
  const ribbons=[["Important week","#bd334c"],["Vacation","#1969b2"],["Financial planning","#287551"],["Personal milestone","#7350b5"]];
  const legacy=["#a03858","#00697b","#866321","#6856ab","#35824f"];
  const clamp=(x,min,max,d)=>Number.isFinite(x)?Math.min(max,Math.max(min,x)):d;
  function load(s,p){
    const notes={}, book={};
    for(const [id,n] of Object.entries(p.notes||{})){
      if(!clean(id)||!n||typeof n.text!=="string")continue;
      const start=valid(n.week)?n.week:valid(id)?id:null;
      if(!start)continue;
      const week=weekOf(start);
      const strokes=Array.isArray(n.strokes)?n.strokes.filter(a=>Array.isArray(a)&&
        Number.isInteger(a[0])&&a[0]>=0&&a[0]<=5&&[0,1,2].includes(a[1])&&
        Array.isArray(a[2])&&a[2].length>=2&&a[2].length%2===0&&a[2].every(Number.isFinite)):[];
      notes[id]={...n,week,through:valid(n.through)&&n.through>=week?weekOf(n.through):week,
        day:Number.isInteger(n.day)&&n.day>=0&&n.day<7?n.day:-1,
        colour:Number.isInteger(n.colour)&&colors[n.colour]?n.colour:0,
        mini:!!n.mini,sticker:Number.isInteger(n.sticker)&&stickers[n.sticker]?n.sticker:0,
        x:clamp(n.x,0,1,.92),y:clamp(n.y,0,1,.24),strokes};
    }
    for(const [id,m] of Object.entries(p.ribbons||{})){
      if(!clean(id)||!m||!valid(m.date)||!hex(m.colour)||typeof m.name!=="string")continue;
      book[id]={...m,kind:m.kind==="month"?"month":"week",name:m.name.slice(0,60),side:m.side===1?1:0};
    }
    s.paper7.notes=notes;
    s.paper7.ribbons=book;
  }
  function forWeek(s,week) {
    return Object.entries(s.paper7?.notes||{}).filter(([,n])=>!privateItem(n)&&n.week<=week&&n.through>=week)
      .map(([id,note])=>({id,note}));
  }
  const frozen=(s,n)=>Object.keys(s.archives||{}).some(y=>y>=n.week.slice(0,4)&&y<=n.through.slice(0,4)&&DiaryRefill.isArchived(s,y));
  const listMarks=s=>[
    ...Object.entries(s.paper7?.ribbons||{}).filter(([,m])=>!privateItem(m)).map(([id,m])=>({...m,id})),
    ...(s.paper7?.marks||[]).flatMap((m,i)=>!privateItem(m)&&valid(m.date)?[{
      id:"old-"+i,date:m.date,kind:"week",side:m.side===1?1:0,colour:legacy[m.tint],name:m.name||"Week "+D.week(stamp(m.date)),old:i
    }]:[])
  ].sort((a,b)=>a.date.localeCompare(b.date));
  const inWeek=(mark,week)=>mark.kind==="month"
    ? mark.date.slice(0,7)===week.slice(0,7)||mark.date.slice(0,7)===key(add(stamp(week),6)).slice(0,7)
    : weekOf(mark.date)===week;
  const caption=m=>m.kind==="month"?monthName(m.date):"Week "+D.week(stamp(m.date))+" · "+dateLabel(weekOf(m.date));
  const ribbon=m=>'<i class="c13-ribbon" style="--thread:'+m.colour+'"></i>';
  const group=h=>'<section class="q-group">'+h+'</section>';
  const field=(name,html)=>'<label class="c13-field">'+name+html+'</label>';
  const choice=(v,text,on)=>'<option value="'+esc(v)+'" '+(on?'selected':'')+'>'+esc(text)+'</option>';
  function attach(api){
    const {sheet,state,items,paper,ui,showError,act,openSheet,closeSheet,render,request}=api;
    const {settings:s,menu,entryRow:row,btn,primary,persist,navigate}=ui;
    const $=query=>sheet.querySelector(query);
    const week=()=>key(state.start);
    const archived=id=>DiaryRefill.isArchived(s,id);
    const panel=(heading,html,back=menu)=>openSheet(heading,'<div class="q-inner library7 c13">'+html+'</div>',back,"panel");
    const option=(route,text)=>btn(route,text,"q-secondary");
    const bookYear=y=>Number.isInteger(y)&&y>=2027&&y<=2099;
    function look(y){
      const stored=s.diaryCovers?.[y];
      const c=stored?.cover??s.archives?.[y]??s.cover;
      const [name,colour]=ui.covers[c]||ui.covers[0];
      const book=Notebook6.book({...s,six:stored?.six||s.six},y);
      return {name:name==="Forest"?"Forest Green":name,colour,book};
    }
    function years(){
      const result=new Set([state.year,2027,...Object.keys(s.archives||{}).map(Number),...Object.keys(s.diaryCovers||{}).map(Number)]);
      for(const [k,rows] of items)if(rows.some(r=>!privateItem(r)))result.add(+k.slice(0,4));
      for(const p of s.pages||[])if(!privateItem(p)&&!Notebook7.locked(p))result.add(+(p.day||p.week||"").slice(0,4));
      for(const n of Object.values(s.paper7?.notes||{}))if(!privateItem(n))result.add(+n.week.slice(0,4));
      for(const m of listMarks(s))result.add(+m.date.slice(0,4));
      return [...result].filter(bookYear).sort((a,b)=>b-a);
    }
    function shelf(){
      const volumes=years();
      const books=volumes.map(y=>{
        const {name,colour,book}=look(y);
        return btn("volume7/"+y,'<span class="c13-binding" style="--q-leather:'+colour+'">'+book+
          '</span><b>'+esc(name)+'</b><small>'+(archived(y)?"Archived":y===state.year?"On screen":"Open")+'</small>',
          "l7-volume","Open diary "+y+" · "+name);
      }).join("");
      panel("My Diaries",'<div class="c13-intro"><span>My collection</span><b>'+volumes.length+(volumes.length===1?' diary':' diaries')+
        '</b></div><div class="c13-shelf">'+books+'</div>'+
        group(row("years","year","Browse all years","Jump to a year, including blank diaries")+
          row("search","search","Search across years","Find an entry or a note")+
          row("refill","moveNext","Year-end refill","Archive a diary and choose a new cover")));
    }
    function annualPages(y){
      return (s.pages||[]).filter(p=>p&&!privateItem(p)&&!Notebook7.locked(p)&&
        ((p.day||p.week)?(p.day||p.week).startsWith(y+"-"):new Date(p.updated).getFullYear()===y));
    }
    const pictures=y=>annualPages(y).flatMap(p=>Notebook7.photos(p).map(k=>({src:p.photos[k],caption:p.title||"Photograph",p})));
    function memories(y){
      const from=list=>(list||[]).filter(r=>!privateItem(r)&&(r.day||r.completed||"").startsWith(y+"-"))
        .map(r=>({id:r.day||r.completed,name:r.label,detail:r.note}));
      const saved=annualPages(y).filter(p=>p.fav).map(p=>({id:p.day||p.week,name:p.title||"Favourite page",page:p.id}));
      const reflections=window.DiaryJournalLocked?[]:Object.entries(s.journal8?.reflections||{})
        .filter(([d,r])=>d.startsWith(y+"-")&&r?.favourite&&!privateItem(r)).map(([id,r])=>({id,name:r.text||r.mood}));
      return [...from(s.journal8?.milestones),...from(s.journal8?.goals),...saved,...reflections]
        .sort((a,b)=>String(a.id).localeCompare(String(b.id)));
    }
    function volume(y){
      if(!bookYear(y))return shelf();
      const {name,colour,book}=look(y),record=memories(y),photos=pictures(y);
      const stats=new Map([["Appointments",0],["Focus",0],["Done",0]]);
      for(const [k,rows] of items)if(k.startsWith(y+"-"))for(const r of rows){
        if(privateItem(r)||r.carried)continue;
        if(k.includes(":"))stats.set("Appointments",stats.get("Appointments")+1);
        if(k.endsWith("/priority")&&!r.eventKind)stats.set("Focus",stats.get("Focus")+1);
        if(r.done)stats.set("Done",stats.get("Done")+1);
      }
      const neighbours=years(),i=neighbours.indexOf(y);
      const controls='<div class="c13-neighbours">'+[neighbours[i+1],neighbours[i-1]].map((v,j)=>v?
        btn("volume7/"+v,(j?"":"‹ ")+v+(j?" ›":""),"","Open "+v):'<span></span>').join("")+'</div>';
      const highlights=record.map(r=>row(r.page?"openPage/"+r.page:"date/"+r.id,"bookmark",r.name,
        [valid(r.id)?dateLabel(r.id):"",r.detail].filter(Boolean).join(" · "))).join("");
      const album=photos.map(({src,caption},i)=>btn("c13/photo/"+y+"/"+i,'<img src="'+src+'" loading="lazy" alt="">',"",caption)).join("");
      panel("Diary · "+y,controls+'<div class="c13-feature" style="--q-leather:'+colour+'">'+book+
        '<div><b>'+esc(name)+'</b><small>'+(archived(y)?"Archived · Read-only":"Open diary")+'</small></div></div>'+
        '<div class="c13-stats">'+[...stats].map(([k,v])=>'<div><strong>'+v+'</strong>'+k+'</div>').join("")+'</div>'+
        group(row("volumeOpen7/"+y,"year","Open Year in View")+row("volumeWeek7/"+y,"week","Open first week")+
          row("day12/report/year/"+y,"done","Yearly insights","Activity, habits and project time"))+
        '<h3>Memories</h3>'+(highlights?group(highlights):'<p>Favourite pages, milestones and completed goals will appear here.</p>')+
        '<h3>Photographs</h3>'+(album?'<div class="c13-album">'+album+'</div>':'<p>No photographs on the available pages for this year.</p>')+
        (window.DiaryJournalLocked?'<p>Locked journal pages are hidden.</p>':"")+
        '<h3>Keep this year</h3>'+group(row("c13/keepsake/"+y,"archive","Diary keepsake","Cover, weekly spreads and selected memories")+
          row("j8/keepsake/"+y,"archive","Year in Review","Choose highlights and photographs")+
          row("keepsake7/"+y,"archive","Export full year to PDF","Year in View and weekly pages")+
          row("refill/year/"+y,"moveNext",archived(y)?"Archive options":"Prepare next refill")),shelf);
    }
    function photo(y,i){
      const picture=pictures(y)[i];
      if(!picture)return volume(y);
      panel("Photograph · "+y,'<figure class="c13-photo"><img src="'+picture.src+'" alt="Selected photograph"><figcaption>'+
        esc(picture.caption)+'</figcaption></figure>'+option("openPage/"+picture.p.id,"Open original page"),()=>volume(y));
    }

    // New ribbons live in a map. The original single page marker and custom
    // ribbons remain available without rewriting a legacy collection on load.
    const findMark=id=>listMarks(s).find(m=>m.id===id);
    function bookmarks(){
      const [saved,side]=(s.bookmark||"").split("/");
      const existing=listMarks(s);
      const rows=existing.map(m=>'<div class="c13-mark">'+
        btn("c13/jump/"+m.id,ribbon(m)+'<span>'+esc(m.name)+'<small>'+esc(caption(m))+'</small></span>',"")+
        btn("c13/edit/"+m.id,ui.icon("pen"),"","Edit "+m.name)+'</div>').join("");
      panel("Weekly bookmarks",'<div class="c13-intro"><span>Ribbons</span><b>'+existing.length+' saved</b></div>'+
        primary("c13/edit","Add a coloured ribbon")+(rows?group(rows):'<p>Mark a week or month and return to it with a tap.</p>')+
        '<h3>Page marker</h3>'+group(
          (saved?row("q5/jump","week","Open bookmarked week",dateLabel(saved)+" · "+(+side?"Fri–Sun":"Mon–Thu")):"")+
          row("q5/mark","plus",saved?"Move marker here":"Mark this page",ui.range(state.start))+
          (saved?row("q5/remove","close","Remove page marker"):"")));
    }
    function editMark(id){
      const m=id?findMark(id):null;
      if(id&&!m)return bookmarks();
      const tint=m?.colour||ribbons[0][1];
      const base=state.annual?state.year+(state.half?"-07-01":"-01-01"):week();
      const day=m?.date|| (valid(base)?base:week());
      const preview=()=>'<div class="c13-sample">'+ribbon({colour:tint})+'<b></b></div>';
      panel(id?"Edit ribbon":"New ribbon",preview()+
        '<div class="c13-presets">'+ribbons.map(([text,c],i)=>btn("c13/preset/"+i,ribbon({colour:c})+esc(text),"")).join("")+'</div>'+
        field("Name",'<input id="c13-label" maxlength="60" value="'+esc(m?.name||ribbons[0][0])+'">')+
        field("Ribbon colour",'<input id="c13-colour" type="color" value="'+tint+'">')+
        field("Go to",'<select id="c13-kind">'+choice("week","Week containing this date",m?.kind!=="month")+
          choice("month","First week of this month",m?.kind==="month")+'</select>')+
        field("Date",'<input type="date" id="c13-date" value="'+day+'" min="2026-12-21" max="2099-12-31">')+
        primary("c13/mark/"+(id||""),"Save ribbon")+(id?option("c13/unmark/"+id,"Remove ribbon"):""),bookmarks);
      $(".c13-sample b").textContent=m?.name||ribbons[0][0];
      $("#c13-label").oninput=()=>$(".c13-sample b").textContent=$("#c13-label").value;
      $("#c13-colour").oninput=()=>$(".c13-sample i").style.setProperty("--thread",$("#c13-colour").value);
    }
    function preset(i){
      const [name,c]=ribbons[i];
      $("#c13-label").value=name; $("#c13-colour").value=c;
      $("#c13-label").oninput(); $("#c13-colour").oninput();
    }
    async function saveMark(id,remove=false){
      const p=s.paper7, old=id?findMark(id):null;
      if(id&&!old)return bookmarks();
      if(remove){
        if(old.old!=null)p.marks.splice(old.old,1);else delete p.ribbons[id];
      }else{
        const name=$("#c13-label").value.trim(), colour=$("#c13-colour").value;
        const kind=$("#c13-kind").value, day=$("#c13-date").value;
        if(!name||!hex(colour)||!valid(day)||!$("#c13-date").checkValidity())return showError("Enter a name, a colour and a date in your diary.");
        const target=kind==="month"?day.slice(0,7)+"-01":day;
        const date=valid(target)?target:"2026-12-21";
        const side=kind==="month"?Number([0,5,6].includes(stamp(date).getUTCDay())):
          date===week()?state.side:Number([0,5,6].includes(stamp(date).getUTCDay()));
        if(old?.old!=null)p.marks.splice(old.old,1);
        p.ribbons[old?.old!=null||!old?"r-"+uid():id]={date,name,colour,kind,side};
      }
      if(await persist(null))bookmarks();
    }

    const weekItems=()=>forWeek(s,week());
    const currentScope=n=>n.day<0?"Week of "+dateLabel(week()):dateLabel(key(add(state.start,n.day)));
    const defaultNote=()=>({week:week(),through:week(),day:-1,text:"",strokes:[],colour:0,sticker:0,mini:false,
      x:.94,y:Math.min(.81,.19+weekItems().length*.16)});
    const scope=(n,w)=>n.day===-1?"Whole week":Paper.name(add(stamp(w),n.day));
    function allNotes(){
      const list=Object.entries(s.paper7.notes).filter(([,n])=>!privateItem(n)).sort((a,b)=>b[1].week.localeCompare(a[1].week));
      const entries=list.map(([id,n])=>row("c13/open/"+id,"pen",(n.text||"Handwriting or sticker").slice(0,68),
        scope(n,n.week)+" · "+dateLabel(n.week)+(n.through!==n.week?" – "+dateLabel(n.through):""))).join("");
      panel("Sticky notes",primary("c13/new","New note for this week")+(entries?group(entries):"<p>No notes yet.</p>"));
    }
    function goNote(id){
      const n=s.paper7.notes[id];
      if(!n||privateItem(n))return allNotes();
      navigate(add(stamp(n.week),Math.max(n.day,0)));
      sticky(id);
    }
    const swatches=(values,name,sel,names)=>'<div class="l7-swatches">'+values.map((v,i)=>
      '<label><input type="radio" name="'+name+'" value="'+i+'" aria-label="'+names[i]+'" '+(i===sel?"checked":"")+
      '><span style="background:'+(name==="paper"?v:"var(--q-wash)")+'">'+(name==="paper"?"":v||"×")+'</span></label>').join("")+'</div>';
    const lastDate="2099-12-31";
    const endOf=w=>key(add(stamp(w),6));
    function sticky(id){
      const source=id?s.paper7.notes[id]:null;
      if(id&&(!source||privateItem(source)))return allNotes();
      const n=source?{...source,strokes:source.strokes.slice()}:defaultNote();
      const read=frozen(s,n)||archived(week());
      const tools='<div class="c13-pens">'+field("Ink",'<select id="c13-tool">'+
        ["Navy","Teal","Rose","Ochre","Highlight","Eraser"].map((v,i)=>choice(i,v,i===0)).join("")+'</select>')+
        field("Point",'<select id="c13-tip">'+["Fine","Medium","Bold"].map((v,i)=>choice(i,v,i===1)).join("")+'</select>')+
        '<button type="button" id="c13-undo" aria-label="Undo last stroke">↶</button>'+
        '<button type="button" id="c13-redo" aria-label="Redo last stroke">↷</button></div>';
      const card='<div class="l7-slip c13-slip" style="--slip:'+colors[n.colour]+'"><small>'+esc(currentScope(n))+
        '</small><textarea id="l7-body" rows="3" maxlength="2000" placeholder="Write a note…" aria-label="Sticky note" '+
        (read?"readonly":"")+'>'+esc(n.text)+'</textarea>'+
        '<div class="c13-pad"><canvas width="920" height="552" aria-label="Handwriting pad"></canvas>'+
        '<span>Write or draw here</span></div></div>';
      const dateOptions=choice(-1,"Whole week",n.day<0)+Array.from({length:7},(_,i)=>
        choice(i,Paper.name(add(stamp(n.week),i)),n.day===i)).join("");
      const controls=btn("c13/index","All notes","")+(archived(week())?"":btn("c13/new","+ New note",""));
      const toolbar='<div class="c13-neighbours">'+controls+'</div>';
      const moveTo=key(add(stamp(n.week),n.week===key(api.last)?-7:7));
      panel(read?"Archived sticky note":"Sticky notes & stickers",toolbar+card+(read?
        '<p>This note touches an archived diary. Reopen the year to edit it.</p>':
        tools+swatches(colors,"paper",n.colour,["Honey","Mint","Peach","Sky","Lilac","Cream"])+
        swatches(stickers,"sticker",n.sticker,["No sticker","Star","Heart","Travel","Flower","Music","Coffee","Flag"])+
        '<div class="c13-fields">'+field("Attach to",'<select id="c13-day">'+dateOptions+'</select>')+
        field("Pin through",'<input type="date" min="'+n.week+'" max="'+lastDate+'" id="c13-through" value="'+
          (endOf(n.through)>lastDate?lastDate:endOf(n.through))+'">')+'</div>'+
        '<p>From '+dateLabel(n.week)+'. One note follows you each week through the selected week. Drag it on the diary to reposition.</p>'+
        '<label class="l7-check"><input type="checkbox" id="l7-mini" '+(n.mini?"checked":"")+'>Fold into a small tab</label>'+
        primary("slip7/save","Place on diary")+
        '<h3>Use this note</h3>'+option("slip7/copy","Save a copy to Notebook")+
        '<div class="c13-pair">'+option("c13/convert/priority","Make Focus")+option("c13/convert/note2","Make To do")+'</div>'+
        '<h3>Move this note</h3>'+field("Week containing",'<input id="l7-date" type="date" min="2026-12-21" max="'+lastDate+'" value="'+moveTo+'">')+
        option("slip7/move","Move note and sticker")+(id?option("slip7/remove","Remove sticky note"):"")));
      const canvas=$(".c13-pad canvas");
      inkPad(canvas,n,read);
      if(read)return;
      $("#c13-day").onchange=()=>$(".c13-slip small").textContent=currentScope({...n,day:+$("#c13-day").value});
      sheet.querySelectorAll('[name=paper]').forEach(el=>el.onchange=()=>$(".l7-slip").style.setProperty("--slip",colors[+el.value]));
      // All form state belongs to this editor. Closing the sheet releases the
      // draft, including strokes. Never attach unfinished work to a sync save.
      $(".c13-slip").draft13=()=>({id,source,n:{...n,text:$("#l7-body").value.trim(),day:+$("#c13-day").value,
        through:$("#c13-through").checkValidity()&&valid($("#c13-through").value)?weekOf($("#c13-through").value):null,
        colour:+$("[name=paper]:checked").value,sticker:+$("[name=sticker]:checked").value,mini:$("#l7-mini").checked}});
    }
    function inkPad(canvas,n,read){
      const ctx=canvas.getContext("2d"),redo=[], undoBtn=$("#c13-undo"),redoBtn=$("#c13-redo");
      function draw(){
        Notebook7.draw(ctx,n);
        canvas.nextElementSibling.hidden=!!n.strokes.length||read;
        if(read)return;
        undoBtn.disabled=!n.strokes.length;redoBtn.disabled=!redo.length;
      }
      draw();if(read)return;
      undoBtn.onclick=()=>{if(n.strokes.length)redo.push(n.strokes.pop());draw();};
      redoBtn.onclick=()=>{if(redo.length)n.strokes.push(redo.pop());draw();};
      let active,line;
      function point(e){
        const box=canvas.getBoundingClientRect();
        return [Math.round(clamp((e.clientX-box.left)*canvas.width/box.width,0,canvas.width,0)),
          Math.round(clamp((e.clientY-box.top)*canvas.height/box.height,0,canvas.height,0))];
      }
      canvas.onpointerdown=e=>{
        if(active!=null||!e.isPrimary||e.button!==0)return;
        e.preventDefault();
        active=e.pointerId;canvas.setPointerCapture(active);
        line=[+$("#c13-tool").value,+$("#c13-tip").value,point(e)];
        n.strokes.push(line);redo.length=0;
        canvas.nextElementSibling.hidden=true;
        Notebook7.drawStroke(ctx,line);
      };
      canvas.onpointermove=e=>{
        if(active!==e.pointerId)return;
        const [a,b,pts]=line,[x,y]=point(e),[px,py]=pts.slice(-2);
        if((x-px)**2+(y-py)**2<5)return;
        pts.push(x,y);
        Notebook7.drawStroke(ctx,[a,b,[px,py,x,y]]);
      };
      canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
        if(active===e.pointerId){active=null;draw();}
      };
    }

    // Do not overwrite a newer sync revision while this note is open.
    function recordCurrent(id,source){
      if(!id)return true;
      const latest=s.paper7.notes[id];
      return !!latest&&!privateItem(latest)&&!frozen(s,latest)&&JSON.stringify(latest)===JSON.stringify(source);
    }
    async function saveNote(kind){
      const draft=$(".c13-slip")?.draft13?.();
      if(!draft||archived(week()))return;
      const {id,source,n}=draft;
      if(!recordCurrent(id,source))return showError("This sticky note changed. Reopen it before saving.");
      if(kind==="remove"){
        const confirm=document.createElement("section");
        confirm.className="c13-confirm";
        confirm.innerHTML='<p>Remove this note, including its handwriting, from every pinned week?</p>'+
          '<button type="button" class="q-primary">Remove note</button>';
        if($(".c13-confirm"))return;
        $(".c13").append(confirm);
        confirm.scrollIntoView({block:"nearest"});
        confirm.querySelector("button").onclick=async()=>{
          if(!recordCurrent(id,source))return showError("This note has changed. Reopen it first.");
          delete s.paper7.notes[id];
          if(await persist(null))closeSheet();
        };
        return;
      }
      if(!n.text&&!n.strokes.length&&!n.sticker)return showError("Write, draw or select a sticker first.");
      if(!n.through||n.through<n.week)return showError("Choose a date in this week or a later one.");
      if(kind==="move"){
        const day=$("#l7-date").value;
        if(!valid(day)||!$("#l7-date").checkValidity())return showError("Choose a date in this diary.");
        const target=weekOf(day);
        const days=(stamp(n.through)-stamp(n.week))/86400000;
        n.week=target;
        n.through=key(add(stamp(target),days));
        if(n.through>key(api.last))return showError("This set of pinned weeks would extend past the diary.");
      }
      if(frozen(s,n))return showError("Choose weeks outside archived diaries.");
      if(kind==="copy"){
        if(!n.text&&!n.strokes.length)return showError("Write or draw something to copy first.");
        if((s.pages||[]).some(p=>!privateItem(p)&&p.kind==="notebook"&&p.week===n.week&&p.body===n.text&&
          JSON.stringify(p.strokes||[])===JSON.stringify(n.strokes)))return showError("This note already has a notebook copy.");
        s.pages.push({id:uid(),title:n.text.split("\n")[0].slice(0,54)||"Sketch · "+dateLabel(n.week),
          body:n.text,kind:"notebook",week:n.week,day:null,paper:"Ruled",checks:[],strokes:n.strokes,
          folder:"",fav:false,link:null,updated:Date.now()});
      }
      if(source&&n.day!==source.day)n.placed=false;
      s.paper7.notes[id||"n-"+uid()]=n;
      if(await persist(null)){
        if(kind==="move")navigate(add(stamp(n.week),Math.max(n.day,0)));
        else if(n.day>=0&&state.portrait&&state.side!==Number(n.day>=4))navigate(add(state.start,n.day));
        else closeSheet();
      }
    }
    function convert(kind){
      const draft=$(".c13-slip")?.draft13?.();
      if(!draft||archived(week())||!["note2","priority"].includes(kind))return;
      const {source,n,id}=draft;
      const weekly=kind==="note2", label=weekly?"To do":"Focus",max=weekly?240:80;
      const current=key(D.localDate());
      const target=n.day<0?(weekOf(current)===week()?current:week()):key(add(state.start,n.day));
      const existing=$(".c13-convert");
      existing?.remove();
      const pane=document.createElement("section");
      pane.className="c13-convert";
      pane.innerHTML='<h3>Make a '+label+' item</h3>'+
        field(weekly?"Week containing":"Date",'<input id="c13-target" type="date" min="2026-12-21" max="2099-12-31" value="'+target+'">')+
        field("Item",'<textarea id="c13-item" rows="2" maxlength="'+max+'" placeholder="Describe the handwriting">'+esc(n.text)+'</textarea>')+
        '<p>Enter up to '+max+' characters. The sticky note and handwriting stay on the diary.</p>'+
        '<button type="button" class="q-primary">Save note and add '+label+'</button>';
      $(".c13-pair").after(pane);
      pane.scrollIntoView({block:"nearest"});
      pane.querySelector("button").onclick=async()=>{
        const title=$("#c13-item").value.trim(),day=$("#c13-target").value;
        const latest=$(".c13-slip")?.draft13?.().n;
        if(!latest||(!latest.text&&!latest.strokes.length&&!latest.sticker))return showError("Write a note or draw something first.");
        if(!recordCurrent(id,source))return showError("Reopen the sticky note to see the latest change.");
        if(!title||title.length>max)return showError("Enter an item of up to "+max+" characters.");
        if(!valid(day)||!$("#c13-target").checkValidity()||!latest.through)return showError("Choose valid dates.");
        const on=weekly?weekOf(day):day;
        if(archived(on)||frozen(s,latest))return showError("Choose an open diary.");
        const noteId=id||"n-"+uid();
        s.paper7.notes[noteId]=latest;
        if(!await persist(null,true))return;
        const saved=await request({op:"save",key:on+"/"+kind,text:title,priority:!weekly});
        if(!saved){
          render();sticky(noteId);
          showError("Your sticky note was saved. The "+label+" item could not be added.");
          return;
        }
        navigate(stamp(day));
      };
    }
    function place(button,n){
      const grid=state.portrait?DiaryDecor.portraitLayout(state).bottom/state.h:1;
      const width=state.portrait?paper.clientWidth:paper.clientWidth*.835;
      const x=Math.max(1,width-button.offsetWidth-8), y=Math.max(1,grid*paper.clientHeight-button.offsetHeight-12);
      let offset=n.x;
      if(!n.placed&&n.day>=0){
        const date=key(add(state.start,n.day));
        const header=paper.querySelector('[data-action="edit/'+date+'/priority"]')?.getBoundingClientRect();
        if(header)offset=clamp((header.left-paper.getBoundingClientRect().left+(header.width-button.offsetWidth)/2-4)/x,0,1,n.x);
      }
      button.style.left=4+x*offset+"px";
      button.style.top=4+y*n.y+"px";
      return {x,y,offset};
    }
    function positionNote(button,id,n){
      const area=place(button,n);
      if(frozen(s,n))return;
      let start=null,dragged=false;
      const local={...n};
      button.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0||api.folio?.writing())return;
        e.stopPropagation();
        start={x:e.clientX,y:e.clientY,id:e.pointerId};dragged=false;
        button.setPointerCapture(e.pointerId);
      };
      button.onpointermove=e=>{
        if(start?.id!==e.pointerId)return;
        const dx=e.clientX-start.x,dy=e.clientY-start.y;
        if(!dragged&&Math.hypot(dx,dy)<6)return;
        dragged=true;button.classList.add("c13-moving");
        local.placed=true;
        local.x=clamp(area.offset+dx/area.x,0,1,n.x);
        local.y=clamp(n.y+dy/area.y,0,1,n.y);
        place(button,local);
      };
      button.onpointercancel=()=>{start=null;button.classList.remove("c13-moving");place(button,n);};
      button.onpointerup=async e=>{
        if(start?.id!==e.pointerId)return;
        start=null;button.classList.remove("c13-moving");
        if(!dragged||!button.isConnected)return;
        if(!recordCurrent(id,n))return render();
        s.paper7.notes[id]=local;
        await persist(null);
      };
      button.onclick=e=>{if(dragged&&e.detail){e.preventDefault();e.stopPropagation();}};
    }
    function draw(){
      if(!s.paper7||state.annual||api.folio?.writing())return;
      const marks=listMarks(s).filter(m=>inWeek(m,week()));
      if(marks.length)paper.insertAdjacentHTML("beforeend",btn("bookmark",marks.slice(0,4).map(ribbon).join("")+
        (marks.length>4?"+"+(marks.length-4):""),"c13-threads","Weekly bookmarks · "+marks.map(m=>m.name).join(", ")));
      const list=weekItems();
      list.forEach(({id,note:n},i)=>{
        if(state.portrait&&n.day!==-1&&Number(n.day>=4)!==state.side)return;
        const ink=n.strokes.length>0;
        const body='<span>'+esc(stickers[n.sticker])+' '+esc(n.day===-1?"Week":scope(n,n.week))+'</span>'+
          (n.mini?"":(n.text?'<strong>'+esc(n.text.slice(0,140))+'</strong>':"")+
          (ink?'<canvas width="920" height="552"></canvas>':""));
        const action=i===0?"sticky7":"c13/note/"+id;
        paper.insertAdjacentHTML("beforeend",btn(action,body,"c13-post"+(n.mini?" c13-folded":""),
          "Open sticky note · "+currentScope(n)));
        const button=paper.lastElementChild;
        button.style.setProperty("--slip",colors[n.colour]);
        if(ink&&!n.mini)Notebook7.draw(button.querySelector("canvas").getContext("2d"),n);
        positionNote(button,id,n);
      });
    }
    function handle(action){
      const [route,cmd,id,extra]=action.split("/");
      const legacyRoutes={shelf7:shelf,volume7:()=>volume(+cmd),bookmark:bookmarks,
        sticky7:()=>sticky(weekItems()[0]?.id),slip7:()=>saveNote(cmd)};
      const commands={shelf,book:()=>volume(+id),photo:()=>photo(+id,+extra),
        keepsake:()=>bookYear(+id)&&ui.keepsake13(+id),bookmarks,edit:()=>editMark(id),preset:()=>preset(+id),
        jump:()=>{const m=findMark(id);if(m)navigate(stamp(m.date),m.side);},
        mark:()=>saveMark(id),unmark:()=>saveMark(id,true),index:allNotes,new:()=>sticky(),note:()=>sticky(id),
        open:()=>goNote(id),convert:()=>convert(id)};
      const handlers=route==="c13"?commands:legacyRoutes, command=route==="c13"?cmd:route;
      if(!Object.hasOwn(handlers,command))return false;
      Promise.resolve().then(handlers[command]).catch(()=>showError("Could not complete this action. Please try again."));
      return true;
    }
    return {handle,draw};
  }
  return {load,attach,forWeek};
})();
