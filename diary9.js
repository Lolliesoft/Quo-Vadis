// Optional tools live outside the weekly paper. Save through the same
// acknowledged preference transaction as the notebook, with no network calls.
globalThis.Diary9=(()=>{
  const D=DiaryDates, esc=Paper.escape, today=()=>D.key(D.localDate());
  const date=d=>new Date(d+"T00:00:00Z"), day=(d,n)=>D.key(D.add(date(d),n));
  const floor="2026-12-21", ceiling="2099-12-31";
  const valid=d=>typeof d==="string"&&/^\d{4}-\d\d-\d\d$/.test(d)&&d>=floor&&d<=ceiling&&Number.isFinite(+date(d))&&D.key(date(d))===d;
  const fmt=(d,shape={month:"short",day:"numeric",year:"numeric"})=>date(d).toLocaleDateString("en-CA",{...shape,timeZone:"UTC"});
  const types={bill:"Bill",pay:"Payday",subscription:"Subscription",expense:"Expense"};
  const repeats={once:"Once",week:"Weekly",fortnight:"Every two weeks",month:"Monthly",year:"Yearly"};
  const cash=new Intl.NumberFormat("en-CA",{style:"currency",currency:"CAD",currencyDisplay:"narrowSymbol"});
  const dollars=n=>cash.format(n/100);
  const options=(obj,val)=>Object.entries(obj).map(([k,v])=>`<option value="${esc(k)}" ${String(val)===k?"selected":""}>${esc(v)}</option>`).join("");
  const checked=v=>v?"checked":"";
  const count=(n,label)=>n+" "+label+(n===1?"":"s");
  const integer=(n,lo,hi,fallback)=>Number.isInteger(n)&&n>=lo&&n<=hi?n:fallback;

  function load(s,v){
    s.favourites9=Array.isArray(v.favourites9)?[...new Set(v.favourites9.filter(a=>typeof a==="string"))].slice(0,10):[];
    const a=v.alerts9||{};
    s.alerts9={briefing:a.briefing===true,briefAt:integer(a.briefAt,0,719,480),briefOpen:a.briefOpen===true,digest:a.digest===true,open:a.open===true,at:integer(a.at,0,1439,480)};
    const rows=Array.isArray(v.money9?.rows)?v.money9.rows:[];
    s.money9={rows:rows.filter(r=>r&&typeof r.id==="string"&&/^[a-z0-9_-]{1,80}$/i.test(r.id)&&valid(r.date)&&
      typeof r.name==="string"&&r.name.trim()&&Object.hasOwn(types,r.kind)&&Object.hasOwn(repeats,r.cadence)&&
      integer(r.cents,0,99999999999,-1)>=0).map(r=>({...r,until:valid(r.until)?r.until:"",
        paid:Array.isArray(r.paid)?r.paid.filter(valid):[],lead:[0,1,3,7].includes(r.lead)?r.lead:-1}))};
  }

  function tools(sheet,groups,s,rows,persist,showError){
    const box=sheet.querySelector(".menu9");
    if(!box)return;
    if(!s.favourites9)s.favourites9=[];
    box.innerHTML=`<div class="m9-search"><input type="search" aria-label="Search tools and settings" placeholder="Search tools &amp; settings"><button type="button" aria-pressed="false">Favourites</button></div>
      <div class="m9-pins"></div><p class="m9-hint" role="status" hidden></p>`;
    const query=box.querySelector("input"),edit=box.querySelector("button"),pins=box.querySelector(".m9-pins"),status=box.querySelector(".m9-hint");
    const old=groups.map(g=>g.open);
    let filtering=false,editing=false;
    const rowNodes=groups.flatMap((g,i)=>[...g.querySelectorAll(".q-row")].map(b=>({b,i,name:b.dataset.action,
      text:(b.innerText||b.textContent).toLowerCase()+" "+g.querySelector("summary").textContent.toLowerCase()})));
    function draw(){
      const words=query.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const active=!!words.length||editing;
      if(!filtering&&active)groups.forEach((g,i)=>old[i]=g.open);
      filtering=active;
      const chosen=s.favourites9.filter(a=>rows.has(a));
      pins.hidden=active||chosen.length===0;
      pins.innerHTML=pins.hidden?"":'<h3>Favourites</h3>'+chosen.map(a=>rows.get(a)).join("");
      const visible=new Set();
      for(const {b,i,name,text} of rowNodes){
        const hide=!words.every(w=>text.includes(w));
        if(!hide)visible.add(i);
        b.hidden=hide;
        b.classList.toggle("m9-pick",editing);
        if(editing)b.setAttribute("aria-pressed",String(chosen.includes(name)));
        else b.removeAttribute("aria-pressed");
      }
      groups.forEach((g,i)=>{
        g.hidden=active&&!visible.has(i);
        g.open=active||old[i];
        for(const b of g.querySelectorAll(":scope > :not(summary):not(.q-row)"))b.hidden=active;
      });
      status.textContent=!visible.size?"No matching tools. Try a shorter search.":editing?
        "Tap a tool to pin or unpin it. "+chosen.length+" of 10 pinned.":"";
      status.hidden=!status.textContent;
    }
    query.oninput=draw;
    edit.onclick=()=>{editing=!editing;edit.textContent=editing?"Done":"Favourites";edit.setAttribute("aria-pressed",String(editing));draw();};
    for(const {b,name} of rowNodes)b.addEventListener("click",async e=>{
      if(!editing)return;
      e.preventDefault();e.stopImmediatePropagation();
      const list=s.favourites9;
      if(list.includes(name))s.favourites9=list.filter(a=>a!==name);
      else if(list.length>=10)return showError("Unpin one of your ten favourites first.");
      else s.favourites9=[...list,name];
      await persist(null,true);
      draw();
    },true);
    draw();return ()=>filtering;
  }

  function occurrences(rows,lo,hi){
    const result=[];
    for(const r of rows){
      if(r.date>hi||r.until&&r.until<lo)continue;
      const start=date(r.date),from=date(lo),a=start.getUTCFullYear(),b=start.getUTCMonth(),c=start.getUTCDate();
      const span=r.cadence==="week"?7:r.cadence==="fortnight"?14:0;
      const months=r.cadence==="year"?12:r.cadence==="month"?1:0;
      const skip=span?(from-start)/(span*86400000):months?((from.getUTCFullYear()-a)*12+from.getUTCMonth()-b)/months:0;
      const settled=new Set(r.paid);
      for(let i=Math.max(0,Math.floor(skip));;i++){
        const m=b+i*months;
        const d=span?day(r.date,span*i):months?D.key(D.date(a,m,Math.min(c,D.date(a,m+1,0).getUTCDate()))):r.date;
        if(d>hi||d>ceiling||r.until&&d>r.until)break;
        if(d>=lo)result.push({r,d,paid:settled.has(d)});
        if(!span&&!months)break;
      }
    }
    return result.sort((a,b)=>a.d.localeCompare(b.d)||a.r.name.localeCompare(b.r.name));
  }
  function attach(api){
    const {ui,state,sheet,items,showError,openSheet,closeSheet,request,editor}=api;
    const {settings:s,entryRow,btn,primary,menu,persist}=ui;
    const q=sel=>sheet.querySelector(sel);
    const page=(title,html,back=menu)=>openSheet(title,'<div class="q-inner d9">'+html+'</div>',back,"panel");
    const choice=(key,label,selected)=>`<label class="d9-tick"><input type="checkbox" name="${key}" ${checked(selected)}>${label}</label>`;
    const line=(label,amount)=>`<div class="d9-total"><span>${esc(label)}</span><b>${dollars(amount)}</b></div>`;
    const stat=(label,detail)=>`<div class="d9-stat"><b>${esc(label)}</b><span>${esc(detail)}</span></div>`;
    const archived=d=>DiaryRefill.isArchived(s,Math.max(2027,Number(String(d).slice(0,4))));
    const pageMonth=d=>d.slice(0,7);
    const touchesArchive=r=>Object.keys(s.archives||{}).some(y=>archived(y)&&
      occurrences([r],y==="2027"?floor:y+"-01-01",y+"-12-31").length>0);
    let month=pageMonth(today()),view="month",selected,focusDate;
    function summary(rows){
      let incoming=0,spent=0,due=0;
      for(const {r,paid} of rows){
        if(r.kind==="pay")incoming+=r.cents;
        else if(paid)spent+=r.cents;
        else due+=r.cents;
      }
      return {incoming,spent,due};
    }
    const rowMoney=({r,d,paid})=>{
      const income=r.kind==="pay",title=income?"received":"paid";
      return `<div class="d9-item">
        <button type="button" role="checkbox" aria-checked="${paid}" aria-label="${esc(r.name)} ${title} ${d}" data-settle="${r.id}" data-date="${d}" ${archived(d)?"disabled":""}><span>${paid?"✓":""}</span></button>
        <button type="button" data-edit="${r.id}" data-date="${d}"><span><b>${esc(r.name)}</b><small>${esc(fmt(d,{month:"short",day:"numeric"}))} · ${types[r.kind]}</small></span>
        <span><b>${income?"+":""}${dollars(r.cents)}</b><small>${paid?(income?"Received":"Paid"):d<today()?"Overdue":income?"Expected":"Due"}</small></span></button></div>`;
    };
    function money(){
      const rows=s.money9.rows,now=today(),y=+month.slice(0,4),m=+month.slice(5)-1;
      const span=view==="year"?12:1,first=view==="year"?0:m;
      const begins=D.key(D.date(y,first,1)), ends=D.key(D.date(y,first+span,0));
      const visible=occurrences(rows,begins,ends),{incoming,spent,due}=summary(visible);
      const title=view==="year"?String(y):fmt(begins,{month:"long",year:"numeric"});
      const nav=`<div class="d9-nav">${btn("d9/prev","‹","","Previous period")}<b>${title}</b>${btn("d9/next","›","","Next period")}</div>`;
      const tabs=["month","year","upcoming","all"].map((k,i)=>btn("d9/"+k,["Month","Year","Upcoming","All"][i],"","",view===k)).join("");
      const upcoming=occurrences(rows,now,day(now,89)).filter(x=>!x.paid);
      const past=occurrences(rows,day(now,-30),day(now,-1)).filter(x=>!x.paid);
      const list=(arr,empty)=>arr.length?arr.map(rowMoney).join(""):"<p>"+empty+"</p>";
      let body="";
      if(view==="upcoming")body=(past.length?"<h3>Unsettled · last 30 days</h3>"+list(past,""):"")+
        "<h3>Next 90 days</h3>"+list(upcoming,"No commitments coming up.");
      else if(view==="all")body=rows.map(r=>`<button class="d9-plain" data-edit="${r.id}" data-date="${r.date}"><span>${esc(r.name)}
        <small>${types[r.kind]} · ${repeats[r.cadence]}${r.until?" · Ends "+fmt(r.until):""}</small></span><b>${dollars(r.cents)}</b></button>`).join("");
      else {
        body=nav+'<div class="d9-ledger">'+line("Paydays planned",incoming)+line("Paid expenses",spent)+line("Still to pay",due)+
          line("Planned balance",incoming-spent-due)+"</div>";
        if(view==="month")body+=list(visible,"No payments this month.")+"<p>Tick a payment to mark it paid or received. Tap its name to review the series.</p>";
        else body+=Array.from({length:12},(_,i)=>{
          const d=D.key(D.date(y,i,1)),amounts=summary(visible.filter(x=>pageMonth(x.d)===pageMonth(d)));
          return `<button class="d9-plain" data-month="${pageMonth(d)}"><span>${fmt(d,{month:"long"})}<small>Paid ${dollars(amounts.spent)} · Due ${dollars(amounts.due)}</small></span><b>${dollars(amounts.incoming-amounts.spent-amounts.due)}</b></button>`;
        }).join("");
      }
      page("Money planner",`<div class="d9-tabs">${tabs}</div>${primary("d9/add","+ Add payment")}
        ${rows.length?body:'<div class="d9-empty"><h3>Your payment diary</h3><p>Record bills, paydays, expenses and renewals. Add reminders only where you want them.</p><p>Amounts stay in your diary and its backups. Use one currency and avoid account or card numbers.</p></div>'}`);
      q(".d9").onclick=async e=>{
        const b=e.target.closest("button");
        if(!b)return;
        if(b.dataset.month){month=b.dataset.month;view="month";return money();}
        const r=rows.find(x=>x.id===(b.dataset.settle||b.dataset.edit));
        if(!r)return;
        const d=b.dataset.date;
        if(b.dataset.edit)return moneyEdit(r,d);
        if(archived(d))return;
        const top=sheet.scrollTop;
        r.paid=r.paid.includes(d)?r.paid.filter(p=>p!==d):[...r.paid,d];
        if(await persist(null,true)){money();sheet.scrollTop=top;}
      };
    }
    function moneyEdit(r,d){
      const start=month===pageMonth(today())||view!=="month"?today():month+"-01";
      selected=r;focusDate=d;
      const base=r||{date:start<floor?floor:start,kind:"bill",name:"",cadence:"month",lead:-1,paid:[]};
      const freeze=r&&(touchesArchive(r)||r.paid.length>0);
      const projects=globalThis.Plan8?.projects(s).filter(p=>!p.archived||p.id===base.project)||[];
      const projectOptions=projects.map(p=>`<option value="${esc(p.id)}" ${base.project===p.id?"selected":""}>${esc(p.title)}</option>`).join("");
      const attributes=`type="date" min="${floor}" max="${ceiling}"`;
      const edit=`<form id="payment9">
        <label>Name<input name="label" maxlength="72" placeholder="e.g. Car insurance" required value="${esc(base.name)}"></label>
        <div class="d9-pair"><label>Type<select name="kind">${options(types,base.kind)}</select></label>
        <label>Amount ($)<input type="text" inputmode="decimal" name="amount" maxlength="12" required placeholder="0.00" value="${r?(r.cents/100).toFixed(2):""}"></label></div>
        <label>First date<input name="start" ${attributes} value="${base.date}" required></label>
        ${projects.length||base.project?`<label>Project<select name="project"><option value="">None</option>
          ${base.project&&!projects.some(p=>p.id===base.project)?`<option value="${esc(base.project)}" selected>Linked project</option>`:""}
          ${projectOptions}</select></label>`:""}
        <label>Repeat<select name="cadence">${options(repeats,base.cadence)}</select></label>
        <label id="until9">Last date (optional)<input name="until" ${attributes} value="${base.until||""}"></label>
        <label>Morning reminder<select name="lead">${options({"-1":"Off",0:"On the day",1:"One day before",3:"Three days before",7:"A week before"},base.lead)}</select></label>
        <small>Uses the morning time in Reminders. Focus notifications must be on. Amounts stay off the notification.</small>
        ${freeze?"<p>Past payments are preserved. End this series and add a new payment to change the amount or timing.</p>":r?"<p>Changes apply to this whole series.</p>":""}
        <button class="q-primary">Save payment</button></form>`;
      page(r?"Payment details":"New payment",edit+(r&&!freeze?btn("d9/delete","Delete payment","q-textact"):""),money);
      const form=q("#payment9"),f=form.elements;
      const cadence=()=>q("#until9").hidden=f.cadence.value==="once";
      f.cadence.onchange=cadence;cadence();
      if(freeze)for(const k of ["label","kind","amount","start","cadence"])f[k].disabled=true;
      form.onsubmit=async e=>{
        e.preventDefault();
        const value=f.amount.value.trim().replace(",",".");
        const cents=Math.round(Number(value)*100),nd=f.start.value;
        const until=f.cadence.value!=="once"?f.until.value:"";
        if(!f.label.value.trim()||!/^\d{1,9}(\.\d{1,2})?$/.test(value)||!cents)return showError("Enter a name and a positive dollar amount with up to two decimal places.");
        if(!valid(nd)||!freeze&&archived(nd)||until&&(!valid(until)||until<nd||base.paid.some(p=>p>until)||archived(until)))
          return showError("Check the first and last dates. Keep all settled payments in the series and archived years unchanged.");
        const copy={...base,id:r?.id||crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(36)).join("-"),date:nd,until,cents,name:f.label.value.trim(),
          kind:f.kind.value,cadence:f.cadence.value,lead:+f.lead.value};
        if(f.project){
          if(f.project.value)copy.project=f.project.value;
          else delete copy.project;
        }
        for(const y of Object.keys(s.archives||{})){
          const dates=x=>occurrences(x?[x]:[],y==="2027"?floor:y+"-01-01",y+"-12-31").map(a=>a.d).join(",");
          if(archived(y)&&dates(r)!==dates(copy))return showError("This change affects an archived diary. Reopen that year or change the payment dates.");
        }
        if(r)s.money9.rows=s.money9.rows.map(x=>x.id===r.id?copy:x);else s.money9.rows.push(copy);
        if(await persist(null,true)){if(!r){month=pageMonth(nd);view="month";}money();}
      };
    }

    function digest(){
      const a=s.alerts9,time=String(Math.floor(a.at/60)).padStart(2,"0")+":"+String(a.at%60).padStart(2,"0");
      page("Daily digest",`<form id="digest9">
        <p>Choose one time for your daily planning reminders. Timed appointments, travel alerts and Monday review keep their own times.</p>
        ${choice("digest","Combine today’s Focus items and follow-ups",a.digest)}
        ${choice("open","Include overdue deadlines and follow up again each day",a.open)}
        <label>Digest time<input type="time" name="at" value="${time}" required></label>
        <p>Requires Focus reminders. Private entries are excluded. No notification is sent on an empty day.</p>
        <button class="q-primary">Save digest</button></form>${entryRow("reminders","bell","Reminders","Delivery and notification settings")}
        ${entryRow("d9/today","today","Review today’s items","Focus items, deadlines and follow-ups")}`);
      q("#digest9").onsubmit=async e=>{
        e.preventDefault();
        const f=e.target.elements,[h,m]=f.at.value.split(":").map(Number);
        s.alerts9={...a,at:h*60+m,digest:f.digest.checked,open:f.open.checked};
        if(await persist(null,true))closeSheet();
      };
    }
    function todayList(){
      const d=today(),open=r=>!r.done&&!r.carried&&!r.detail?.private&&!r.locked&&!r.eventKind;
      const list=ui.rows(d+"/priority").filter(open);
      for(const r of [...items.values()].flat()){
        if(!open(r)||archived(r.key)||list.some(x=>x.key===r.key&&x.id===r.id))continue;
        if(r.detail?.follow<=d||r.detail?.deadline<=d)list.push(r);
      }
      page("Today’s follow-ups",list.map((r,i)=>btn("d9/focus/"+i,`<span>${esc(r.text)}<small>${esc(r.detail?.follow||r.detail?.deadline||d)}</small></span>`,"d9-plain")).join("")||"<p>No open Focus items, deadlines or follow-ups today.</p>");
      selected=list;
    }
    async function health(){
      page("Diary health check",'<p id="checking9" role="status">Checking the diary…</p>');
      const active=q("#checking9");
      const check=async cmd=>{try{return await globalThis.DiaryNative.request(cmd);}catch{return null;}};
      const backup=await check({op:"autoBackup",action:"status"});
      if(!active.isConnected)return;
      const space=await check({op:"storageInfo"});
      if(!active.isConnected)return;
      const notify=await check({op:"reminders"});
      if(!active.isConnected)return;
      const indexed=new Map(),duplicates=[],broken=[];
      for(const row of [...items.values()].flat()){
        if(row.locked||row.detail?.private||row.carried)continue;
        const token=row.key+"|"+Planning6.itemIdentity(row);
        if(indexed.has(token))duplicates.push(row);
        indexed.set(token,row);
        if(row.detail?.clip&&!s.paper8?.clips?.[row.detail.clip]?.data)broken.push(row);
      }
      const stamp=backup?.lastSaved||backup?.history?.[0]?.when;
      const copy=!backup?.ok?"Unavailable":backup.attempts?.[0]?.saved===false?"Last attempt failed":backup.overdue?"Backup overdue":
        stamp?"Last saved "+new Date(stamp).toLocaleDateString():backup.enabled?"First copy pending":"No automatic copies yet";
      const size=n=>(n/1048576).toFixed(1)+" MB";
      const text=space?.ok&&Number.isFinite(space.bytes)?size(space.bytes)+" in backup · "+size(space.available)+" free":"Unavailable";
      const notice=!notify?.ok?"Unavailable":!notify.allowed?"Permission off":notify.priorityBlocked?"Focus channel blocked":
        !notify.priorities?"Focus reminders off":notify.exact?"Enabled · precise alarms":"Enabled · timing may vary";
      selected=[...broken,...duplicates];
      page("Diary health check",
        entryRow("safe/health","backup","Automatic backups",copy)+entryRow("folio/storage","archive","Storage & attachments",text)+
        entryRow("reminders","bell","Notifications",notice)+
        stat("Possible duplicates",duplicates.length+(duplicates.length===1?" matching entry":" matching entries"))+
        stat("Missing appointment files",count(broken.length,"missing link"))+
        selected.map((r,i)=>btn("d9/focus/"+i,`<span>${esc(r.text)}<small>${i<broken.length?"Missing file":"Same slot and text"} · ${esc(r.key)}</small></span>`,"d9-plain")).join("")+
        "<p>Checks saved entries, skipping private and carried items. Review matches before editing. No files or entries are removed.</p>"+btn("d9/health","Check again","q-secondary"));
    }

    // Insert these inside the ordinary editor so Save, Cancel and Undo stay atomic.
    function fields(row,key){
      q("#time9")?.remove();
      const leads=q(".q6-leads");
      if(!key.includes(":")||!leads)return;
      const d=row?.detail||{},here=Intl.DateTimeFormat().resolvedOptions().timeZone;
      const cities=new Set(["UTC",here,d.timeZone,...(Intl.supportedValuesOf?.("timeZone")||
        ["America/Toronto","America/Los_Angeles","America/Vancouver","Europe/London","Asia/Tokyo","Australia/Sydney"])].filter(Boolean));
      const choices=[...cities].map(z=>`<option value="${esc(z)}" ${d.timeZone===z?"selected":""}>${esc(z.replaceAll("_"," "))}</option>`).join("");
      leads.insertAdjacentHTML("afterend",`<div id="time9">
        <label>Add a custom reminder</label><div class="d9-custom">
          <input type="number" min="1" max="10080" step="1" id="min9" aria-label="Custom interval" placeholder="20">
          <select id="unit9" aria-label="Interval unit"><option value="1">minutes</option><option value="60">hours</option><option value="1440">days</option></select>
          <button type="button" id="plus9">Add</button></div>
        <small id="note9" role="status">Up to 10 reminders, as early as a week before.</small>
        <label>Leave now · travel minutes<input type="number" placeholder="Off" id="travel9" min="1" max="1440" value="${d.travelMinutes||""}"></label>
        <label>Appointment time zone<select id="zone9"><option value="">Use phone time</option>${choices}</select></label>
        <small id="local9"></small></div>`);
      q("#plus9").onclick=()=>{
        const input=q("#min9"),n=input.valueAsNumber*Number(q("#unit9").value),note=q("#note9");
        if(!input.checkValidity()||!Number.isInteger(n)||n<1||n>10080){note.textContent="Choose a whole interval from 1 minute to 7 days.";return;}
        let tick=q("#q6-lead"+n);
        if(!tick?.checked&&leads.querySelectorAll("input:checked").length>=10){note.textContent="Uncheck a reminder first.";return;}
        if(!tick){
          leads.insertAdjacentHTML("beforeend",`<label><input id="q6-lead${n}" type="checkbox">${n} min</label>`);
          tick=q("#q6-lead"+n);
        }
        tick.checked=true;input.value="";note.textContent="Selected "+n+" minutes before.";
      };
      const label=()=>{
        const zone=q("#zone9").value,info=q("#local9");
        if(!zone){info.textContent="With phone time, the hour stays the same when you travel.";return;}
        info.textContent="The diary shows the selected city’s time. Alerts follow that city.";
        try{
          const day=q("#appointment-date")?.value||key.slice(0,10),time=q("#appointment-time")?.value||key.slice(11);
          const want=Date.parse(day+"T"+time+":00Z");
          const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
          let t=want;
          for(let i=0;i<3;i++){
            const parts=Object.fromEntries(fmt.formatToParts(t).map(p=>[p.type,p.value]));
            t+=want-Date.parse(parts.year+"-"+parts.month+"-"+parts.day+"T"+parts.hour+":"+parts.minute+":00Z");
          }
          info.textContent+=" On this phone: "+new Date(t).toLocaleString([], {weekday:"short",hour:"numeric",minute:"2-digit"})+".";
        }catch{info.textContent="This city is unavailable on this phone. Choose another time zone.";}
      };
      for(const id of ["#zone9","#appointment-time","#appointment-date"])q(id)?.addEventListener("change",label);
      label();
    }
    function update(cmd){
      if(!q("#time9")||!cmd.key.includes(":"))return true;
      const travel=q("#travel9"),zone=q("#zone9").value;
      if(!travel.checkValidity()){showError("Enter travel time from 1 to 1440 minutes or leave it empty.");return false;}
      if(q("#min9").value){showError("Tap Add to include the custom reminder, or clear its interval.");return false;}
      cmd.detail??={};
      if((cmd.detail.alerts||[]).length>10){showError("Choose up to ten reminders.");return false;}
      cmd.detail.travelMinutes=+travel.value||0;
      cmd.detail.timeZone=zone;
      return true;
    }
    async function handle(path){
      const [,op,k]=path.split("/");
      if(!s.money9)load(s,s);
      switch(op){
        case "health":return health();
        case "digest":return digest();
        case "today":return todayList();
        case "focus":{
          const row=selected?.[+k];if(row)return editor(...row.key.split("/"),row);
          break;
        }
        case "money":view="month";month=pageMonth(today());return money();
        case "payment13":{
          const payment=s.money9.rows.find(r=>r.id===k&&!r.private&&!r.locked);
          if(payment)return moneyEdit(payment,payment.date);
          break;
        }
        case "prev":case "next":{
          const d=date(month+"-01"),dir=op==="prev"?-1:1;
          const target=D.key(D.date(d.getUTCFullYear(),d.getUTCMonth()+dir*(view==="year"?12:1),1));
          if(target.slice(0,7)<pageMonth(floor)||target>ceiling)return showError("That period is outside the diary.");
          month=pageMonth(target);return money();
        }
        case "month":case "year":case "upcoming":case "all":view=op;return money();
        case "add":return moneyEdit();
        case "delete":{
          if(!selected||selected.paid?.length||touchesArchive(selected))return;
          return page("Delete payment?",`<p>Delete ${esc(selected.name)} and all its scheduled dates?</p>`+
            primary("d9/remove","Confirm delete"),()=>moneyEdit(selected,focusDate));
        }
        case "remove":
          if(!selected||selected.paid?.length||touchesArchive(selected)||!s.money9.rows.includes(selected))return;
          s.money9.rows=s.money9.rows.filter(r=>r!==selected);
          if(await persist(null,true))money();
          break;
      }
    }
    return {handle,fields,update};
  }
  return {attach,tools,load,occurrences};
})();
