// Custom typefaces are private by default. Only generated family IDs enter CSS.
// The diary continues using its built-in pen if a device cannot load a face.
globalThis.Writing16=(()=>{
  const esc=Paper.escape, limit=4*1024*1024, budget=8*1024*1024;
  const cache=new Map();
  const clean=s=>String(s||"").replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,48);
  const bytes=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  function pack(data){
    let binary="";
    for(let i=0;i<data.length;i+=8192)binary+=String.fromCharCode(...data.subarray(i,i+8192));
    return btoa(binary);
  }
  // Read a display name from the SFNT name table. The font engine separately
  // checks all tables and parses the complete file before a choice can be saved.
  function displayName(data){
    const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
    const word=i=>view.getUint16(i),integer=i=>view.getUint32(i);
    if(data.length<12||![0x10000,0x4f54544f].includes(integer(0)))throw Error("Choose a TrueType or OpenType font.");
    const count=word(4);
    if(!count||count>512||12+count*16>data.length)throw Error("This font directory is incomplete.");
    let family="",full="";
    for(let i=12;i<12+count*16;i+=16){
      const offset=integer(i+8),size=integer(i+12);
      if(offset+size>data.length)throw Error("Incomplete font file.");
      if(integer(i)!==0x6e616d65||size<6)continue;
      const base=offset+word(offset+4);
      for(let j=0;j<word(offset+2);j++){
        const row=offset+6+j*12;
        if(row+12>offset+size)break;
        const type=word(row+6),n=word(row+8),pos=base+word(row+10);
        if((type!==1&&type!==4)||n>512||pos+n>offset+size)continue;
        const text=clean(new TextDecoder(word(row)===1?"windows-1252":"utf-16be").decode(data.subarray(pos,pos+n)));
        if(type===4&&(!full||word(row+4)===1033))full=text;
        if(type===1&&!family)family=text;
      }
    }
    return full||family||"Personal font";
  }
  const valid=r=>r&&typeof r.id==="string"&&/^[a-f0-9]{32}$/.test(r.id)&&typeof r.data==="string"&&
    r.data.length>12&&r.data.length<=Math.ceil(limit/3)*4&&typeof r.name==="string";
  const family=row=>"PMW_"+row.id;
  const unique=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,"0")).join("");
  async function prepare(row){
    const before=cache.get(row.id);
    if(before?.data===row.data)return before.promise;
    if(before)document.fonts.delete(before.face);
    const face=new FontFace(family(row),bytes(row.data));
    const unit={face,data:row.data,loaded:false};
    cache.set(row.id,unit);
    unit.promise=face.load().then(()=>{
      if(cache.get(row.id)===unit){document.fonts.add(face);unit.loaded=true;}
      return face;
    });
    return unit.promise;
  }
  function load(s,v){
    // Keep unrecognised records intact when writing unrelated settings.
    s.personalFonts=Array.isArray(v.personalFonts)?v.personalFonts:[];
    const a=v.writing16||{};
    s.writing16={active:typeof a.active==="string"?a.active:"",stars:Array.isArray(a.stars)?a.stars.filter(x=>typeof x==="string"):[]};
    for(const [id,r] of cache)if(!s.personalFonts.some(f=>f?.id===id&&f.data===r.data)){
      document.fonts.delete(r.face);cache.delete(id);
    }
  }
  const chosen=s=>s.personalFonts?.find(r=>valid(r)&&r.id===s.writing16?.active);
  function selected(s,render){
    const row=chosen(s);
    if(!row)return null;
    const unit=cache.get(row.id);
    if(!unit)prepare(row).then(()=>{if(chosen(s)===row)render()}).catch(()=>{});
    if(unit?.face.status==="error")return null;
    return [clean(row.name),family(row)+", sans-serif",row.hand===true ? .94 : .81];
  }
  function attach(api){
    const {sheet,openSheet,showError,request,back}=api;
    const {settings:s,fonts,entryRow,icon,persist}=api.ui;
    const q=selector=>sheet.querySelector(selector);
    const isStar=id=>s.writing16.stars.includes(id);
    const current=()=>chosen(s)?.id||"pen"+s.pen;
    const listing=()=>[...s.personalFonts.filter(valid).map(r=>({id:r.id,font:family(r),name:clean(r.name),source:r})),
      ...fonts.map(([name,font],n)=>({id:"pen"+n,font,name,n}))];
    const run=fn=>async e=>{e.preventDefault();try{await fn(e)}catch(err){showError(err?.message||"Could not complete the font change.")}};
    const panel=(name,body,returnTo=back)=>openSheet(name,'<div class="q-inner w16">'+body+'</div>',returnTo,"panel");
    const name=()=>clean(chosen(s)?.name)||fonts[s.pen][0];
    const summary=()=>'<div class="q-list">'+entryRow("w16","pen","My fonts & handwriting",name()+" · Import, create or choose favourites")+'</div>';
    const save=async()=>{
      if(JSON.stringify(s).length>24000000)throw Error("This font would exceed the space available for writing and attachments.");
      if(!await persist(null))throw Error("Could not save this font change. Your previous settings are still in place.");
    };
    async function choose(item){
      if(item.source)await prepare(item.source);
      s.writing16.active=item.source?item.id:"";
      if(!item.source)s.pen=item.n;
      await save();
    }
    async function store(name,data,hand){
      name=clean(name);
      if(!name)throw Error("Give your font a name.");
      if(!(data instanceof Uint8Array)||!data.length||data.length>limit)throw Error("Choose a font up to 4 MB.");
      displayName(data);
      const encoded=pack(data);
      const same=s.personalFonts.find(r=>valid(r)&&r.data===encoded);
      if(same)return choose({id:same.id,source:same});
      if(listing().some(r=>r.name.toLowerCase()===name.toLowerCase()))throw Error("Choose a different name. This name is already in use.");
      if(s.personalFonts.reduce((n,r)=>n+(r?.data?.length||0),0)+encoded.length>budget)
        throw Error("Your personal font library is full. Remove a font to make room.");
      const row={id:unique(),name,data:encoded,hand};
      const original=s.writing16.active;
      try{
        await prepare(row);
        s.personalFonts.push(row);
        s.writing16.active=row.id;
        await save();
      }catch(error){
        s.personalFonts=s.personalFonts.filter(r=>r.id!==row.id);
        s.writing16.active=original;
        const hit=cache.get(row.id);
        if(hit)document.fonts.delete(hit.face);
        cache.delete(row.id);
        throw error;
      }
    }
    async function file(action,more={}){
      const result=await request({op:"writing16",action,...more},false);
      if(!result)throw Error(q('[role=alert]')?.textContent||"File unavailable.");
      return result.cancelled?null:result;
    }
    function sample(f){
      return '<div class="w16-spec" style="font-family:'+f+'"><span>Lunch with Jo at 12:15</span><span>Pick up the photo prints</span></div>';
    }
    async function importFont(){
      const result=await file("font");
      if(!result)return;
      let title,face,data;
      try{
        data=bytes(result.base64);
        title=displayName(data);
        face=await new FontFace("PMW_Import",data).load();
      }catch{throw Error("This font could not be read. Choose a valid .ttf or .otf file up to 4 MB.");}
      for(const loaded of [...document.fonts])if(loaded.family==="PMW_Import")document.fonts.delete(loaded);
      document.fonts.add(face);
      panel("Import a font",sample("PMW_Import")+'<form id="w16-import-form"><label for="w16-name">Font name</label>'+
        '<input id="w16-name" required maxlength="48"><p class="q-caption">Only your diary writing changes. Printed headings and appointment times keep their original type.</p>'+
        '<button class="q-primary" type="submit">Save and use font</button></form>',open);
      q("#w16-name").value=title;
      q("#w16-import-form").onsubmit=run(async()=>{await store(q("#w16-name").value,data,false);document.fonts.delete(face);open()});
    }
    function maker(){
      globalThis.Handwriting16.open(api,{
        save:async(title,data)=>store(title,data,true),
        pickImage:async()=>(await file("image"))?.image||null,
        saveWorksheet:async(_,data)=>!!(await file("worksheet",{base64:pack(data instanceof Uint8Array?data:new Uint8Array(data))}))?.saved,
        back:open
      });
    }
    function confirmRemove(item){
      panel("Remove font",'<h3>'+esc(item.name)+'</h3><p>Your entries will keep their text. If this font is selected, the diary will use your built-in pen. Synced font removals may reach other devices.</p>'+
        '<button id="w16-remove" class="q-primary" type="button">Remove font</button><button id="w16-cancel" class="q-secondary" type="button">Cancel</button>',open);
      q("#w16-cancel").onclick=open;
      q("#w16-remove").onclick=run(async()=>{
        s.personalFonts=s.personalFonts.filter(r=>r?.id!==item.id);
        if(s.writing16.active===item.id)s.writing16.active="";
        s.writing16.stars=s.writing16.stars.filter(id=>id!==item.id);
        await save();
        if(cache.has(item.id))document.fonts.delete(cache.get(item.id).face);
        cache.delete(item.id);open();
      });
    }
    function open(){
      const items=listing().sort((a,b)=>Number(isStar(b.id))-Number(isStar(a.id)));
      const row=item=>{
        const id=item.id,on=id===current(),star=isStar(id);
        return '<div class="w16-row"><button type="button" data-face16="'+id+'" aria-pressed="'+on+'"><span>'+
          esc(item.name)+(on?' · Selected':'')+'</span><small style="font-family:'+item.font+'">Meet at the lake</small></button>'+
          '<button type="button" class="w16-star" aria-label="Favourite '+esc(item.name)+'" data-star16="'+id+'" aria-pressed="'+star+'">'+(star?'★':'☆')+'</button>'+
          (item.source?'<button type="button" aria-label="Remove '+esc(item.name)+'" data-remove16="'+id+'">'+icon('bin')+'</button>':'')+'</div>';
      };
      const faves=items.filter(item=>isStar(item.id)),others=items.filter(item=>!isStar(item.id));
      panel("My fonts & handwriting",sample("var(--q-font)")+
        '<div class="w16-tools"><button type="button" id="w16-import" class="q-secondary">'+icon("folder")+' Import font</button>'+
        '<button type="button" id="w16-make" class="q-secondary">'+icon("pen")+' Create handwriting</button></div>'+
        '<p class="q-caption">TTF or OTF up to 4 MB each · 6 MB library. For sharing, turn on Personal fonts in Sync preferences on both devices.</p>'+
        (faves.length?'<h3>Favourites</h3><div class="q-list">'+faves.map(row).join("")+'</div>':'')+
        (others.length?'<h3>Available fonts</h3><div class="q-list">'+others.map(row).join("")+'</div>':'')+
        '<button type="button" id="w16-back" class="q-primary">Done</button>');
      q("#w16-import").onclick=run(importFont);
      q("#w16-make").onclick=run(maker);
      q("#w16-back").onclick=back;
      for(const item of items){
        const find=attr=>q('[data-'+attr+'16="'+item.id+'"]');
        const button=find("face");
        button.onclick=run(async()=>{await choose(item);open()});
        find("star").onclick=run(async()=>{
          const v=s.writing16;
          v.stars=isStar(item.id)?v.stars.filter(x=>x!==item.id):[...v.stars,item.id];
          await save();open();
        });
        if(item.source){
          find("remove").onclick=()=>confirmRemove(item);
          prepare(item.source).catch(()=>{button.disabled=true;button.querySelector("small").textContent="Unavailable on this device"});
        }
      }
    }
    return {name,summary,open};
  }
  return {load,selected,attach};
})();
