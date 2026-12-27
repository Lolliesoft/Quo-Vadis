// Local page tools. The stored document is plain text with style spans, never imported HTML.
globalThis.Notebook7 = (() => {
  const esc=Paper.escape;
  const faces=["Pen","QVPatrick","QVDance","Arial, sans-serif","Georgia, serif","Kalam","ArchitectsDaughter"];
  const labels=["Caveat","Patrick Hand","Dancing Script","Sans serif","Serif","Kalam","Architects Daughter"];
  const inks=["Fountain","Black","Burgundy","Forest","Violet","Copper"];
  const markers=["None","Yellow","Green","Pink","Blue","Lilac"];
  const bounded=(v,low,high,def)=>Number.isInteger(v)&&low<=v&&v<=high?v:def;
  function pen(style={}){
    return {
      pen:bounded(style?.pen,0,faces.length-1,3),
      size:bounded(style?.size??style?.letterSize,15,27,19),
      ink:bounded(style?.ink,1,inks.length,1),
      highlight:bounded(style?.highlight,1,markers.length,1)
    };
  }
  const dayMs=86400000;
  const expired=p=>!!p?.deleted && p.deleted<=Date.now()-30*dayMs;
  const locked=p=>(!!window.DiaryJournalLocked && p?.kind==="journal") || (!!p?.private && !window.DiaryPrivateOpen);
  const image=src=>typeof src==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src);
  function photos(p){
    return (Array.isArray(p.photoIds)?p.photoIds:[]).filter(k=>typeof k==="string" && image(p.photos?.[k]));
  }
  // Every revision refers to its page's JPEG pool. Keep new photos in the
  // local draft and avoid copying already-saved JPEGs on each keystroke.
  function draftPage(p,saved){
    const {versions,photos,...fields}=p;
    const fresh={};
    for(const k of p.photoIds||[])if(photos?.[k] && saved?.photos?.[k]!==photos[k])fresh[k]=photos[k];
    return {...fields,photos:fresh};
  }
  function revision(p){
    const {photos,versions,deleted,...snapshot}=p;
    return snapshot;
  }
  function history(p){
    return (Array.isArray(p.versions)?p.versions:[]).filter(x=>x && x.id===p.id && x.kind===p.kind && typeof x.body==="string");
  }
  function savedPage(p,previous,checkpoint){
    const result={...p,updated:Math.max(Date.now(),(Number(previous?.updated)||0)+1)};
    delete result.deleted;
    const versions=previous?history(previous):[];
    if(checkpoint && previous && !previous.deleted){
      const old=revision(previous);
      if(JSON.stringify(old)!==JSON.stringify(revision(p)))versions.unshift(old);
    }
    result.versions=versions.slice(0,10);
    if(result.photos){
      const keys=new Set([result,...result.versions].flatMap(v=>v.photoIds||[]));
      result.photos=Object.fromEntries(Object.entries(result.photos).filter(([id])=>keys.has(id)));
    }
    return result;
  }
  function runs(p){
    return (Array.isArray(p.runs)?p.runs:[]).filter(r=>r && Number.isInteger(r.a) && Number.isInteger(r.b) &&
      0<=r.a && r.a<r.b && r.b<=p.body.length);
  }
  // A splice shifts formatting with the text. Preserve unaffected prefixes
  // and suffixes, coalescing adjacent identical runs to keep typing compact.
  function normalise(out){
    const joined=[];
    for(const r of out){
      if(r.b<=r.a)continue;
      const last=joined.at(-1);
      if(last && last.b===r.a && last.bold===r.bold && last.italic===r.italic &&
        last.underline===r.underline && JSON.stringify(last.style)===JSON.stringify(r.style))last.b=r.b;
      else if(r.style||r.bold||r.italic||r.underline)joined.push(r);
    }
    return joined;
  }
  function splice(p,next,typing){
    const old=p.body;
    if(old===next)return;
    let a=0, b=old.length, end=next.length;
    while(a<b&&a<end&&old[a]===next[a])a++;
    while(b>a&&end>a&&old[b-1]===next[end-1]){b--;end--;}
    const before=[],after=[];
    for(const r of runs(p)){
      if(r.a<a)before.push({...r,b:Math.min(r.b,a)});
      if(r.b>b)after.push({...r,a:Math.max(b,r.a)+end-b,b:r.b+end-b});
    }
    p.runs=normalise([...before,{...typing,a,b:end},...after]);
  }
  function applyStyle(p,a,b,cmd,style){
    const out=[];
    let pos=a;
    const spans=runs(p);
    const toggle=!spans.find(r=>r.a<=a && r.b>a)?.[cmd];
    const decorate=(r,start,end)=>cmd==="clear"?{a:start,b:end}:
      {...r,a:start,b:end,[cmd]:cmd==="style"?pen(style):toggle};
    for(const r of spans){
      if(r.a<a)out.push({...r,b:Math.min(r.b,a)});
      if(r.b<=a)continue;
      if(pos<b && r.a>pos)out.push(decorate({},pos,Math.min(r.a,b)));
      if(r.a<b)out.push(decorate(r,Math.max(a,r.a),Math.min(b,r.b)));
      if(r.b>b)out.push({...r,a:Math.max(b,r.a)});
      pos=Math.max(pos,r.b);
    }
    if(pos<b)out.push(decorate({},pos,b));
    p.runs=normalise(out);
  }
  function attributes(s){
    const f=pen(s);
    const colour=DiaryWriting.attr(f,f).match(/style="([^"]*)"/)?.[1]||"";
    return 'style="'+colour+';color:var(--qw-ink);background:var(--qw-marker);font-family:'+
      faces[f.pen]+';font-size:'+f.size+'px"';
  }
  function richText(p,interactive=false){
    function chars(a,b){
      return esc(p.body.slice(a,b)).replace(/[☐☑]/g,(c,i)=>interactive?
        `<button class="n7-check" type="button" data-inline="${a+i}" aria-label="Toggle check" aria-pressed="${c==="☑"}">${c}</button>`:c);
    }
    let html="",pos=0;
    for(const r of runs(p)){
      if(r.a<pos)continue;
      let txt=chars(r.a,r.b);
      if(r.bold)txt="<strong>"+txt+"</strong>";
      if(r.italic)txt="<em>"+txt+"</em>";
      if(r.underline)txt="<u>"+txt+"</u>";
      if(r.style)txt='<span '+attributes(r.style)+'>'+txt+'</span>';
      html+=chars(pos,r.a)+txt;
      pos=r.b;
    }
    return html+chars(pos,p.body.length);
  }
  function toolbar(readonly){
    return `<div class="n7-bar">
      <button type="button" data-n7="case" aria-expanded="false" aria-controls="n7-kit" ${readonly?"hidden":""}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15 15 4l5 5L9 20l-6 1zm0 0 5 5m4-14 5 5M3 21h17"/></svg>Pencil case</button>
      <span id="n7-status" role="status" aria-live="polite"></span>
      <button type="button" data-n7="read" ${readonly?"hidden":""}>Read</button>
      <button type="button" data-n7="focus" aria-pressed="false">Focus</button>
      </div>
      <div id="n7-kit" hidden></div>`;
  }
  function presets(value){
    return (Array.isArray(value)?value:[]).filter(p=>p&&typeof p.name==="string").slice(0,12)
      .map(p=>({...pen(p),name:p.name.slice(0,24)}));
  }
  function attach({p,s,root,readonly,changed,persist,error}){
    const $=sel=>root.querySelector(sel);
    const body=$("#s6-body"),kit=$("#n7-kit"),leaf=$(".s6-leaf"),title=$("#n7-status");
    const preview=document.createElement("div");
    preview.className="n7-reader";
    leaf.append(preview);
    let selected={...pen(s),highlight:1},typing={},reading=false;
    function read(on){
      if(reading===on&&preview.hidden===!on)return;
      reading=on;
      if(on)preview.innerHTML=richText(p,!readonly)||'<span class="q-caption">No writing yet.</span>';
      preview.hidden=!on;
      body.hidden=on;
      $('[data-n7="read"]').textContent=on?"Write":"Read";
    }
    function toggleFocus(){
      const active=root.classList.toggle("n7-focus");
      $('button[data-n7="focus"]').setAttribute("aria-pressed",String(active));
      $('button[data-n7="focus"]').textContent=active?"Exit":"Focus";
      root.closest("#sheet").scrollTop=0;
      if(!active)body.style.removeProperty("height");
    }
    function drawKit(){
      const options=(values,current,base=0)=>values.map((v,i)=>`<option value="${i+base}" ${current===i+base?"selected":""}>${v}</option>`).join("");
      const tools=[["bold","<strong>B</strong>","Bold"],["italic","<em>I</em>","Italic"],["underline","<u>U</u>","Underline"],
        ["bullet","•","Bullet"],["check","☐","Checkbox"],["clear","T×","Clear formatting"]].map(([k,txt,label])=>
          `<button type="button" data-n7="${k}" aria-label="${label}" aria-pressed="${!!typing[k]}">${txt}</button>`).join("");
      const slots=presets(s.pencilCase);
      kit.innerHTML=`<div class="n7-row">${tools}</div>
        <div class="n7-favourites">${slots.map((f,i)=>`<button type="button" data-n7="preset" data-i="${i}"><span ${attributes(f)}>${esc(f.name)}</span></button>`).join("")}</div>
        <div class="s6-pair"><label>Writing<select data-pen="pen">${options(labels,selected.pen)}</select></label>
        <label>Size<select data-pen="size">${options(Array.from({length:13},(_,i)=>i+15),selected.size,15)}</select></label>
        <label>Ink<select data-pen="ink">${options(inks,selected.ink,1)}</select></label>
        <label>Highlighter<select data-pen="highlight">${options(markers,selected.highlight,1)}</select></label></div>
        <div class="s6-pair"><div id="n7-sample"></div><button type="button" data-n7="apply">Apply pen</button></div>
        <div class="s6-pair"><input id="n7-name" placeholder="Pen name" maxlength="24" aria-label="Pen name"><button type="button" data-n7="savePen">Save pen</button></div>
        <small>Apply to selected words or your next text. Use Read to see the finished page and tick boxes.</small>
        <div class="n7-draw-tools"><button type="button" data-n7="draw">Sketch</button>
        <button type="button" data-n7="highlight">Highlighter</button>
        <button type="button" data-n7="erase">Eraser</button></div>`;
      sample();
    }
    function sample(){ $("#n7-sample").innerHTML='<span '+attributes(selected)+'>My pen</span>'; }
    kit.onchange=e=>{if(e.target.dataset.pen){selected[e.target.dataset.pen]=Number(e.target.value);sample();}};
    function replace(a,b,str){
      read(false);
      body.setRangeText(str,a,b,"end");
      body.dispatchEvent(new Event("input",{bubbles:true}));
    }
    preview.onclick=e=>{
      if(readonly||e.target.dataset.inline==null)return;
      const i=+e.target.dataset.inline,top=preview.scrollTop;
      replace(i,i+1,p.body[i]==="☐"?"☑":"☐");
      read(true);
      preview.scrollTop=top;
    };
    async function onTool(cmd,el){
      if(cmd==="focus")return toggleFocus();
      if(readonly)return;
      if(cmd==="case"){
        kit.hidden=!kit.hidden;
        el.setAttribute("aria-expanded",String(!kit.hidden));
        if(!kit.hidden)drawKit();
        return;
      }
      if(cmd==="read")return read(!reading);
      if(["draw","highlight","erase"].includes(cmd)){
        if(root.classList.contains("n7-focus"))toggleFocus();
        const box=$(".s6-sketch");
        box.open=true;
        $("#s6-tool").value={draw:"Ink",highlight:"Highlighter",erase:"Eraser"}[cmd];
        box.scrollIntoView({block:"start"});
        return;
      }
      if(cmd==="savePen"){
        const name=$("#n7-name").value.trim();
        if(!name)return error("Name the pen before saving it.");
        const previous=s.pencilCase, rest=presets(previous).filter(f=>f.name!==name);
        if(rest.length>=12)return error("Your pencil case holds 12 pens. Use an existing name to replace a pen.");
        s.pencilCase=[{...pen(selected),name},...rest];
        if(!await persist(null)){s.pencilCase=previous;return;}
        drawKit();title.textContent="Pen saved";return;
      }
      const a=body.selectionStart,b=body.selectionEnd;
      if(cmd==="bullet"||cmd==="check"){
        const marker=cmd==="bullet"?"• ":"☐ ";
        replace(a,b,marker+p.body.slice(a,b).replace(/\n/g,"\n"+marker));
        return;
      }
      if(cmd==="preset"){
        const slot=presets(s.pencilCase)[+el.dataset.i];
        selected=pen(slot);drawKit();$("#n7-name").value=slot.name;
        cmd="apply";
      }
      if(cmd==="apply")cmd="style";
      if(a===b){
        if(cmd==="clear")typing={};
        else if(cmd==="style")typing.style=pen(selected);
        else typing[cmd]=!typing[cmd];
        read(false);
        drawKit();
        title.textContent="Pen ready";
        body.focus();return;
      }
      applyStyle(p,a,b,cmd,selected);changed();
      read(false);read(true);
    }
    root.addEventListener("click",e=>{
      const el=e.target.closest("[data-n7]");
      if(el)onTool(el.dataset.n7,el).catch(()=>error("Couldn't apply the pen. Your writing is still here."));
    });
    root.addEventListener("input",e=>{if(e.target===body)splice(p,body.value,typing);});
    read(!!runs(p).length||/[☑☐]/.test(p.body));
    return {refresh(){if(reading){read(false);read(true);}}};
  }

  function drawStroke(ctx,stroke){
    if(!Array.isArray(stroke))return;
    const [color,size,points]=stroke;
    if(!Array.isArray(points)||points.length<2)return;
    const highlight=color===4, eraser=color===5;
    ctx.save();
    ctx.globalCompositeOperation=eraser?"destination-out":"source-over";
    ctx.strokeStyle=[getComputedStyle(ctx.canvas).color,"#12998b","#d65073","#d18a2f","#f8cc20","#000"][color]||"#1e3963";
    ctx.globalAlpha=highlight?.42:1;
    ctx.lineWidth=([3,6,11][size]||3)*(highlight||eraser?6:1);
    ctx.lineCap="round";ctx.lineJoin="round";
    ctx.beginPath();ctx.moveTo(points[0],points[1]);
    if(points.length===2)ctx.lineTo(points[0]+.1,points[1]+.1);
    for(let j=2;j<points.length;j+=2)ctx.lineTo(points[j],points[j+1]);
    ctx.stroke();ctx.restore();
  }
  function draw(ctx,p){
    ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    for(const stroke of p.strokes||[])drawStroke(ctx,stroke);
  }
  function gallery(p,editable=false){
    return photos(p).map((key,i)=>`<figure><img loading="lazy" decoding="async" src="${p.photos[key]}" alt="Photo ${i+1}">${editable?
      `<button type="button" data-action="nb/removePhoto/${i}">Remove photo ${i+1}</button>`:""}</figure>`).join("");
  }
  function preview(p){
    const list=["list","template"].includes(p.kind);
    return '<article class="n7-preview"><strong>'+esc(p.title||"Untitled")+'</strong>'+
      '<div class="n7-readback">'+(list?p.body.split("\n").map((t,i)=>(p.checks?.[i]?"☑ ":"☐ ")+esc(t)).join("\n"):richText(p))+'</div>'+
      (p.strokes?.length?'<canvas width="920" height="920" aria-label="Sketch"></canvas>':"")+gallery(p)+'</article>';
  }
  function drawPreview(host,p){
    const canvas=host.querySelector(".n7-preview canvas");
    if(canvas)draw(canvas.getContext("2d"),p);
  }
  async function print(p,request){
    if(locked(p)||document.getElementById("print-pages"))return;
    const host=document.createElement("section"),format=document.createElement("style");
    host.id="print-pages";
    host.className="n7-print";
    format.textContent="@media print{@page{size:A4 portrait;margin:14mm}}";
    document.head.append(format);
    document.body.append(host);
    try{
      host.innerHTML='<header>PlanMyWeek · '+esc(p.day||p.week||"Notebook")+'</header>'+preview(p);
      drawPreview(host,p);
      await Promise.all([document.fonts.ready,...Array.from(host.querySelectorAll("img"),img=>img.decode())]);
      if(!locked(p))await request({op:"print",size:"A4",portrait:true},false);
    }finally{
      host.remove();format.remove();
    }
  }
  return {savedPage,history,expired,locked,draftPage,richText,toolbar,attach,drawStroke,draw,gallery,
    image,photos,print,presets,preview,drawPreview};
})();
