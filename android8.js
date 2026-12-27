// Android-only panels. No network requests or background access to Contacts.
globalThis.Android8=(()=>{
  const backgrounds={theme:"Follow diary",paper:"Ivory",ink:"Charcoal",sage:"Sage",navy:"Midnight blue"};
  const colors={theme:"var(--q-paper)",paper:"#fff7e7",ink:"#241f29",sage:"#ddeee3",navy:"#102e48"};
  const shortcuts={off:"Off",quick:"Quick add",todo:"Add a To do",dominant:"Add a Dominant"};
  const esc=v=>Paper.escape(String(v??""));
  const dateOf=v=>new Date(v+"T00:00:00Z");
  const choose=(obj,value)=>Object.entries(obj).map(([k,label])=>`<option value="${k}" ${value===k?"selected":""}>${label}</option>`).join("");
  function load(settings,v){
    const a=v?.android8||{},contacts={};
    for(const [id,c] of Object.entries(a.contacts||{}))
      if(/^\d+$/.test(id)&&typeof c?.name==="string"&&typeof c.phone==="string")
        contacts[id]={name:c.name.slice(0,255),phone:c.phone.slice(0,80)};
    const num=(n,min,max,fallback)=>Number.isInteger(n)&&n>=min&&n<=max?n:fallback;
    settings.android8={
      contacts,shortcut:Object.hasOwn(shortcuts,a.shortcut)?a.shortcut:"off",
      background:Object.hasOwn(backgrounds,a.background)?a.background:"theme",
      opacity:num(a.opacity,0,100,100),size:num(a.size,11,20,14),
      preview:a.preview===true,previewAt:num(a.previewAt,0,1439,1200)
    };
  }
  function captureDialog(title,html){
    const dlg=document.createElement("dialog");
    dlg.className="q6-dialog a8-dialog";
    dlg.setAttribute("aria-label",title);
    dlg.innerHTML="<h2>"+title+"</h2>"+html+'<button type="button" class="q-textact" data-stop>Cancel</button>';
    document.body.append(dlg);
    dlg.querySelector("[data-stop]").onclick=()=>dlg.close("cancel");
    const result=new Promise(resolve=>dlg.addEventListener("close",()=>{resolve(dlg.returnValue);dlg.remove();},{once:true}));
    dlg.showModal();
    return {dlg,result};
  }
  async function crop(data,scan){
    const image=new Image();
    image.src=data;
    await image.decode();
    const {dlg,result}=captureDialog(scan?"Scan document":"Review photo",`
      <div class="a8-stage"><canvas aria-label="Attachment preview"></canvas></div>
      <div class="a8-row"><button type="button" class="q-secondary" data-turn>Rotate 90°</button>
      <select aria-label="Image style" data-tone>${choose({colour:"Colour",paper:"Document",mono:"Black and white"},scan?"paper":"colour")}</select></div>
      <details><summary>Trim edges</summary><div class="a8-trim">`+
      ["Left","Right","Top","Bottom"].map(label=>`<label>${label}<input type="range" aria-label="${label} crop" min="0" max="46" value="0"></label>`).join("")+
      `</div></details><button class="q-primary" data-accept>Use ${scan?"scan":"photo"}</button>`);
    const canvas=dlg.querySelector("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
    const bars=[...dlg.querySelectorAll("input")],tone=dlg.querySelector("[data-tone]");
    let turn=0;
    function render(){
      const swap=turn%2===1, w=swap?image.height:image.width, h=swap?image.width:image.height;
      const [left,right,top,bottom]=bars.map(b=>Number(b.value)*.01);
      canvas.width=Math.max(1,Math.round(w*(1-left-right)));
      canvas.height=Math.max(1,Math.round(h*(1-top-bottom)));
      ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.translate(w*(.5-left),h*(.5-top));ctx.rotate(turn*Math.PI/2);
      ctx.drawImage(image,-image.width/2,-image.height/2);
      if(tone.value==="colour")return;
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      const bytes=pixels.data, hist=new Uint32Array(256);
      for(let i=0;i<bytes.length;i+=4){
        const grey=(bytes[i]*77+bytes[i+1]*150+bytes[i+2]*29)>>8;
        hist[grey]++;bytes[i]=grey;
      }
      const percentile=f=>{let n=bytes.length*.25*f;for(let i=0;i<256;i++)if((n-=hist[i])<=0)return i;return 255;};
      const dark=Math.min(100,percentile(.01)),light=Math.max(dark+40,percentile(.88));
      for(let i=0;i<bytes.length;i+=4){
        const x=(bytes[i]-dark)*255/(light-dark);
        bytes[i]=bytes[i+1]=bytes[i+2]=tone.value==="mono"?(x<158?0:255):x;
      }
      ctx.putImageData(pixels,0,0);
    }
    dlg.querySelector("[data-turn]").onclick=()=>{turn=(turn+1)%4;bars.forEach(b=>b.value="0");render();};
    dlg.oninput=render;
    dlg.querySelector("[data-accept]").onclick=()=>dlg.close("save");
    render();
    if(await result!=="save")return null;
    return canvas.toDataURL("image/jpeg",scan ? .88 : .82);
  }
  async function capture(request,mode,showError=()=>{}){
    try{
      if(!["photo","camera","file","scan"].includes(mode))return null;
      let source=mode;
      if(mode==="scan"){
        const {dlg,result}=captureDialog("Scan a page",'<p>For a receipt, business card or handwritten page, start with a clear, flat image.</p><button data-source="scan" class="q-primary">Take photo</button><button data-source="photo" class="q-secondary">Choose image</button>');
        dlg.querySelectorAll("[data-source]").forEach(b=>b.onclick=()=>dlg.close(b.dataset.source));
        source=await result;
        if(!["photo","scan"].includes(source))return null;
      }
      const answer=await request(source==="photo"?{op:"photo"}:{op:"android8",action:source},false);
      if(!answer||answer.cancelled)return null;
      if(mode==="file"&&answer.data?.startsWith("data:application/pdf;base64,"))
        return {name:answer.name||"Document.pdf",type:"application/pdf",data:answer.data};
      if(!answer.photo?.startsWith("data:image/jpeg;base64,"))throw Error("Unsupported attachment");
      const data=mode==="photo"?answer.photo:await crop(answer.photo,mode==="scan");
      if(!data)return null;
      return {name:(mode==="scan"?"Scan":"Photo")+" "+DiaryDates.key(DiaryDates.localDate())+".jpg",type:"image/jpeg",data};
    }catch{showError("Couldn’t prepare this attachment. Try a different photo or PDF.");return null;}
  }
  async function openFile(request,file){
    if(file?.type==="application/pdf"&&file.data?.startsWith("data:application/pdf;base64,"))
      return request({op:"android8",action:"open",data:file.data},false);
    if(file?.type==="image/jpeg"&&file.data?.startsWith("data:image/jpeg;base64,")){
      const {dlg,result}=captureDialog("Attachment",'<img alt="Diary attachment"><button class="q-primary" data-ok>Done</button>');
      dlg.querySelector("img").src=file.data;
      dlg.querySelector("[data-ok]").onclick=()=>dlg.close();
      return result;
    }
  }
  function attach(api){
    const {ui,openSheet,closeSheet,request,sheet,items,showError}=api;
    const {settings:s,menu,btn,persist,entryRow}=ui;
    const state=()=>{if(!s.android8)load(s,{});return s.android8;};
    const call=(action,fields={})=>request({op:"android8",action,...fields},false);
    const panel=(title,html,back=menu)=>openSheet(title,'<div class="q-inner a8-page">'+html+'</div>',back,"panel");
    const fmt=t=>new Date(t).toLocaleString("en-CA",{month:"short",day:"numeric",weekday:"short",hour:"numeric",minute:"2-digit"});
    const clock=minutes=>String(Math.floor(minutes/60)).padStart(2,"0")+":"+String(minutes%60).padStart(2,"0");
    const $=selector=>sheet.querySelector(selector);
    async function save(change){
      const prev=state();
      s.android8={...prev,...change};
      if(await persist(null))return true;
      s.android8=prev;
      return false;
    }
    let tab="upcoming",rows=[],events=[],current;
    async function centre(mode=tab){
      const info=await call("centre");
      if(!info)return;
      tab=mode;
      const list=Array.isArray(info.rows)?info.rows:[];
      const a=state();
      const names={upcoming:"Upcoming",snoozed:"Snoozed",missed:"Missed"};
      const desc={upcoming:"Next scheduled reminders within 30 days.",snoozed:"Postponed reminders. Cancelling a snooze leaves your entry intact.",missed:"Still-open reminders from the past seven days with no delivery recorded."};
      rows=list.filter(row=>row.section===tab);
      panel("Notification centre",`<div class="a8-tabs">`+Object.entries(names).map(([k,title])=>
        btn("a8/tab/"+k,title+"<small>"+list.filter(r=>r.section===k).length+"</small>","",title,k===tab)).join("")+
        `</div><p>${desc[tab]}</p>`+
        (!info.allowed?btn("a8/permission","Notifications are off · Android settings","q-secondary"):"")+
        `<div class="a8-notices">`+(rows.map((r,i)=>`<div>`+
          btn("a8/go/"+i,`<small>${esc(fmt(r.at))}</small><strong>${esc(r.title)}</strong>${r.body?"<span>"+esc(r.body)+"</span>":""}`,"a8-row-button")+
          (tab==="snoozed"?btn("a8/cancel/"+i,"Cancel snooze","q-textact"):"")+"</div>").join("")||`<p>No ${tab} reminders.</p>`)+
        `</div><form id="a8-preview"><label class="a8-line">Tomorrow’s page<input type="checkbox" name="enabled" ${a.preview?"checked":""}></label>
        <label class="a8-line">Evening reminder<input type="time" required name="time" value="${clock(a.previewAt)}"></label>
        <button class="q-secondary">Save reminder</button></form>`+btn("a8/tab/"+tab,"Refresh","q-textact"));
      $("#a8-preview").onsubmit=async e=>{
        e.preventDefault();
        const f=e.target.elements;
        const [h,m]=f.time.value.split(":").map(Number);
        if(await save({preview:f.enabled.checked,previewAt:h*60+m}))await centre();
      };
    }
    function style(){
      const a=state();
      const slider=(id,label,min,max,n)=>`<label>${label}<output></output><input type="range" name="${id}" min="${min}" max="${max}" value="${n}"></label>`;
      panel("Widget appearance",`<form id="a8-style">
        <div class="a8-preview"><div><b>PlanMyWeek</b><span>9:30 · Morning walk</span><span>11:00 · Studio</span><small>2 appointments</small></div></div>
        <label class="a8-line">Background<select name="background">${choose(backgrounds,a.background)}</select></label>
        ${slider("opacity","Background opacity",0,100,a.opacity)}
        ${slider("size","Text size",11,20,a.size)}
        <p>Applies to all PlanMyWeek widgets. Resize on the home screen for more room.</p>
        <button class="q-primary">Save appearance</button></form>`);
      const form=$("#a8-style"),f=form.elements;
      form.oninput=()=>{
        const bg=f.background.value;
        const card=$(".a8-preview>div");
        card.style.background="color-mix(in srgb,"+colors[bg]+" "+f.opacity.value+"%,transparent)";
        card.style.color=bg==="theme"?"var(--q-ink)":bg==="navy"||bg==="ink"?"#fffbfe":"#261c28";
        card.style.fontSize=f.size.value+"px";
        f.opacity.previousElementSibling.value=f.opacity.value+"%";
        f.size.previousElementSibling.value=f.size.value+" sp";
      };
      form.oninput();
      form.onsubmit=async e=>{
        e.preventDefault();
        if(await save({opacity:+f.opacity.value,size:+f.size.value,background:f.background.value}))closeSheet();
      };
    }
    async function lock(){
      const info=await call("centre");
      if(!info)return;
      panel("Lock screen shortcut",`<form id="a8-quick"><p>Add a silent notification with a shortcut on phones that allow lock screen notifications. It shows no diary entries. Unlocking and fingerprint rules still apply.</p>
        <label class="a8-line">Shortcut<select name="shortcut">${choose(shortcuts,state().shortcut)}</select></label>
        <p>${info.allowed&&!info.shortcutBlocked?"Choose Off to remove it. Android controls visibility.":"Enable PlanMyWeek notifications and the Quick entry channel in Android."}</p>
        <button class="q-primary">Save shortcut</button></form>`+btn("a8/permission","Android notification settings","q-secondary"));
      $("#a8-quick").onsubmit=async e=>{
        e.preventDefault();
        if(await save({shortcut:e.target.elements.shortcut.value}))closeSheet();
      };
    }

    const eligible=r=>r&&!r.locked&&!r.detail?.private&&/\/\d\d:\d\d$/.test(r.key)&&!r.carried;
    function links(){
      const today=DiaryDates.key(DiaryDates.localDate());
      events=Array.from(items.values()).flat().filter(eligible).sort((a,b)=>{
        const rank=r=>r.key<today?1:0;
        return rank(a)-rank(b)||(rank(a)?b.key.localeCompare(a.key):a.key.localeCompare(b.key));
      });
      panel("Appointment connections",`<p>Link a phone number or share a single appointment. Private entries are excluded.</p>
        <label>Find an appointment<input type="search" placeholder="Name or date"></label>
        <div id="a8-list"></div>`);
      const update=()=>{
        const term=$('input[type=search]').value.toLowerCase();
        const list=events.map((row,i)=>({row,i})).filter(({row})=>
          (row.text+" "+row.key+" "+(state().contacts[row.id]?.name||"")).toLowerCase().includes(term));
        $("#a8-list").innerHTML=list.slice(0,75).map(({row,i})=>entryRow("a8/event/"+i,"clock",row.text,row.key.replace("/"," · "))).join("")+
          (list.length>75?"<p>Search to narrow the list.</p>":list.length?"":"<p>No matching appointments.</p>");
      };
      $('input[type=search]').oninput=update;update();
    }
    function resolve(id,day){
      const row=Array.from(items.values()).flat().find(r=>r.id===id&&eligible(r));
      if(!row||!day||day===row.key.slice(0,10))return row;
      if(!row.repeat||!/^\d{4}-\d\d-\d\d$/.test(day))return null;
      return ui.rows(day+row.key.slice(10)).find(r=>r.seriesId===id&&eligible(r));
    }
    function connected(row,invite=false){
      if(!eligible(row))return showError("Choose an available, non-private appointment.");
      current={id:row.id||row.seriesId,day:row.key.slice(0,10)};
      const person=state().contacts[current.id],tel=person?.phone.replace(/[^\d+]/g,"");
      const duration=row.duration||30;
      const top=`<div class="q-group a8-summary"><strong>${esc(row.text)}</strong>
        <span>${esc(row.key.replace("/"," · "))} · ${duration} min</span>
        ${row.detail?.location?"<span>"+esc(row.detail.location)+"</span>":""}</div>`;
      if(invite){
        panel("Calendar invitation",top+
          '<p>Share this occurrence as a calendar file (.ics). Only the title, start and end times, and location are included. Choose a receiving app and recipient in Android.</p>'+
          btn("a8/send","Share calendar file","q-primary")+btn("a8/other","Contact details","q-secondary"),links);
        return;
      }
      panel("Appointment contact",top+
        (person?`<div class="q-group a8-summary"><strong>${esc(person.name)}</strong><span>${esc(person.phone)}</span></div>`+
          (/^\+?\d{7,15}$/.test(tel)?btn("a8/dial","Open dialler","q-primary"):"")+
          btn("a8/unlink","Remove link","q-textact"):"<p>Pick one phone number in Android Contacts. Its name and number will be saved with your diary.</p>")+
        (row.repeat||row.seriesId?"<p>The link is shared across this repeating series.</p>":"")+
        btn("a8/contact",person?"Change contact":"Choose contact",person?"q-secondary":"q-primary")+
        btn("a8/share","Share calendar invitation","q-secondary"),links);
    }
    async function action(name,x,y){
      switch(name){
        case "centre":return centre("upcoming");
        case "tab":return centre(x);
        case "go":if(rows[x]){closeSheet();window.openReminder(rows[x].key);}return;
        case "cancel":if(rows[x]&&await call("cancel",{key:rows[x].key}))await centre();return;
        case "permission":return request({op:"notifications"},false);
        case "style":return style();
        case "lock":return lock();
        case "links":return links();
        case "event":return connected(events[x]);
        case "contacts":case "invite":return connected(resolve(x,y),name==="invite");
      }
      if(!current)return;
      const {id,day}=current,row=resolve(id,day);
      if(!eligible(row))return showError("Choose an available, non-private appointment.");
      if(name==="share"||name==="other")return connected(row,name==="share");
      if(name==="send")return call("invite",{id,key:row.key});
      if(name==="dial")return request({op:"androidTool",tool:"phone",value:state().contacts[id]?.phone.replace(/[^\d+]/g,"")},false);
      if(name==="contact"||name==="unlink"){
        const contacts={...state().contacts};
        if(name==="contact"){
          const r=await call("contact");
          if(!r||r.cancelled||!r.phone)return;
          contacts[id]={name:r.name,phone:r.phone};
        }else delete contacts[id];
        if(await save({contacts}))connected(row);
      }
    }
    function handle(path){
      if(!path.startsWith("a8/"))return false;
      action(...path.split("/").slice(1)).catch(()=>showError("Couldn’t complete that Android action."));
      return true;
    }
    return {handle};
  }
  return {load,attach,capture,openFile};
})();
