// Loaded only by the separate commercial preview. All purchase state here is
// simulated. Never use this locally editable record for a production grant.
(function (root) {
  const api=typeof module==="object" ? require("./access.js") : root.StoreSimulation;
  const reading=new Set(["load","backup","autoBackup","storageInfo","calendarExport","print","cloudCopy",
    "reminders","private8","journalAccess","lockSettings","lockNow","setLock","privacySettings","refreshRecents",
    "notify11","haptic","desktop10","pinWidget","listBackups","recoveryStatus","weather13","weather16"]);
  function protectedSlot(v) {
    if(typeof v==="string")return /^\d{4}-\d\d(?:-\d\d)?\/(?:priority|month|note[0-3]|year|focus)$/i.test(v);
    if(!v||typeof v!=="object")return false;
    return Object.entries(v).some(([k,value])=>k!=="text"&&k!=="prefs"&&protectedSlot(value));
  }
  function gate(s,cmd) {
    if(cmd.op==="sync10"){
      if(["status","disconnect","pause"].includes(cmd.action))return "";
      if(!api.can(s,"devices"))return "plus";
      // Rehearsals must not launch sign-in or pair with a personal cloud diary.
      if(cmd.action.startsWith("drive")||cmd.action==="relay"||cmd.action==="join"||
          cmd.action==="create"&&!cmd.exchange)return "sandbox";
      return "";
    }
    if(reading.has(cmd.op))return "";
    const mode=api.mode(s);
    if(mode==="trial"||mode==="subscriber")return "";
    if(mode==="readOnly")return "readOnly";
    if(protectedSlot(cmd)||["contact13","review","batch15","schedule15","weekPlan13","applyTasks","carryBatch","carryWeek","routine","reorder","pin",
        "convert","undo","redo","restore","recover"].includes(cmd.op))return "limited";
    return "";
  }
  if(typeof module==="object"){module.exports={gate};return;}
  const key="PlanMyWeek.Preview12";
  const native=root.DiaryNative;
  const raw=native.request.bind(native);
  let s,first;
  const today=()=>Math.floor(Date.now()/86400000);
  try {
    const last=JSON.parse(localStorage.getItem(key));
    if(last&&Number.isInteger(last.first)&&last.state&&Number.isInteger(last.state.day)){
      s=last.state;first=last.first;
    }
  }catch{}
  if(!s){first=today();s=api.start();}
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify({first,state:s}));}catch{}};
  const elapsed=()=>Math.max(s.day,Math.min(100000,today()-first+1));
  const prompt=api.open(s,elapsed());
  persist();
  const dialog=document.createElement("dialog");
  dialog.className="purchase12";
  dialog.setAttribute("aria-labelledby","plan-title12");
  document.body.append(dialog);
  const style=document.createElement("style");
  style.textContent=".purchase12{color-scheme:light dark;box-sizing:border-box;width:min(25rem,94vw);max-height:90dvh;overflow:auto;padding:1.3rem;border:1px solid #79899766;border-radius:1.3rem;color:CanvasText;background:Canvas;font:16px/1.45 system-ui;text-align:left}.purchase12::backdrop{background:#060a22a8}.purchase12 h2{margin:.25rem 0;font-size:1.4em}.purchase12 p{font-size:.92em;margin:.7rem 0}.purchase12 button{display:block;width:100%;min-height:44px;background:#789c9e23;color:inherit;border-radius:.75rem;border:1px solid #71848c40;margin:.45rem 0;padding:.6rem;font:600 .94em system-ui}.purchase12 button:first-of-type{background:#146460;color:#fff}.purchase12 small{display:block;font-size:.79em;opacity:.83}.purchase12 button:focus-visible{outline:3px solid #8b7cec}";
  document.head.append(style);
  // Disposable, local testing APK only. No effect on the clock, stored diary or any real account.
  const stages = '<section class="clock13"><strong>Test a day</strong>'+
    '<div><button type="button" data-billing="day1">Day 1</button>'+
    '<button type="button" data-billing="day5">Day 5</button>'+
    '<button type="button" data-billing="day35">Day 35</button></div>'+
    '<small>Choosing a day resets the simulated plan and keeps your test entries.</small></section>';
  style.textContent += ".purchase12 .clock13{background:#7a8a9a18;padding:12px;border-radius:14px;margin-block:12px}.purchase12 .clock13 div{display:flex;gap:6px}.purchase12 .clock13 button{min-height:46px;background:Canvas;color:CanvasText;border:1px solid #75849a88;padding:6px 0}.purchase12 .clock13 button[aria-pressed=true]{background:#104c69;color:white}.purchase12 .clock13 strong{font-size:.96em}.purchase12 small{line-height:1.3}.purchase12 h2{margin-top:5px}";
  const btn=(a,text)=>'<button type="button" data-billing="'+a+'">'+text+'</button>';
  function show(reason=""){
    const linked=api.entitlement(s),p=s.purchase,mode=api.mode(s);
    const title=reason==="plus"?"PlanMyWeek Plus":linked?"Your annual plan":"Choose your plan";
    const details={
      trial:"All features are open through day 4.",
      limited:"Focus, weekly lists and Year in View need a plan. Appointments and writing stay editable through day 34.",
      readOnly:"Your diary is read-only. You can still read and export your entries.",
      subscriber:linked?"Your "+api.plans[linked].name+" plan includes Android and Windows.":""
    };
    let content='<small>COMMERCIAL PREVIEW · DAY '+s.day+'</small><h2 id="plan-title12">'+title+'</h2>'+
      '<p>'+details[mode]+'</p><small>Simulated checkout. No money changes hands. Real cloud sign-in is disabled in this preview.</small>';
    if(s.pending||s.upgradePending){
      const plan=api.plans[s.upgradePending?"plus":s.choice];
      content+='<p>'+plan.name+' · '+plan.price+' per year. Renews annually until cancelled.</p>'+
        btn("confirm","Confirm simulated "+(s.upgradePending?"upgrade":"purchase"))+btn("cancel","Cancel");
    }else if(linked){
      content+='<p>'+api.plans[linked].price+' per year · '+(p.renewing?"Renews":"Ends")+' on day '+p.end+'.</p>'+
        (linked==="annual"?btn("upgrade","Upgrade to Plus · $10.99 per year"):"")+
        btn("renew",p.renewing?"Cancel annual renewal":"Resume annual renewal");
    }else {
      content+='<p>Both plans include the diary, handwriting, journal, money planner, backups and PDF export on Android and Windows.</p>'+
        '<p>Plus adds encrypted cloud sync, device management and version history.</p>'+
        (api.valid(s)?"":btn("annual","PlanMyWeek · $7.99 per year")+btn("plus","PlanMyWeek Plus · $10.99 per year"))+
        btn("restore","Restore purchase");
    }
    const message={sandbox:"Online pairing is disabled in this rehearsal.",missing:"No active simulated purchase found.",
      restored:"Plan restored.",success:"Simulated plan updated.",offline:"Reconnect to verify this purchase."}[reason]||"";
    dialog.innerHTML=content+'<p role="status">'+message+'</p>'+btn("close",mode==="readOnly"?"Read my diary":"Return to diary");
    if(!s.pending&&!s.upgradePending) {
      dialog.querySelector("h2").insertAdjacentHTML("afterend",stages);
      dialog.querySelectorAll(".clock13 button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.billing==="day"+s.day)));
    }
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
    (dialog.querySelector("[aria-pressed=true]")||dialog.querySelector("button")).focus({preventScroll:true});
  }
  dialog.addEventListener("close",()=>{s.pending=s.upgradePending=false;persist();});
  dialog.addEventListener("click",event=>{
    const a=event.target.closest("[data-billing]")?.dataset.billing;
    if(!a)return;
    let message="";
    if(a==="close")return dialog.close();
    if(["day1","day5","day35"].includes(a)){
      const day=Number(a.slice(3));
      first=today()-day+1;
      s=api.start(s.market);
      api.open(s,day);
      persist();
      show();
      return;
    }
    if(a==="confirm"){
      const success=s.upgradePending?api.upgrade(s,true):api.confirm(s,true);
      message=success?"success":"offline";
    }else if(a==="annual"||a==="plus"){if(!api.begin(s,a))message="offline";}
    else if(a==="upgrade"){if(!api.beginUpgrade(s))message="offline";}
    else if(a==="cancel"){api.confirm(s,false);api.upgrade(s,false);}
    else if(a==="renew"){if(!api.renewal(s,!s.purchase.renewing))message="offline";}
    else if(a==="restore")message=api.restore(s)?"restored":"missing";
    persist();show(message);
  });
  document.addEventListener("click",event=>{
    if(!event.target.closest('[data-action="plan12"]'))return;
    event.preventDefault();event.stopImmediatePropagation();show();
  },true);
  native.request=async cmd=>{
    if(elapsed()!==s.day){api.open(s,elapsed());persist();}
    const reason=gate(s,cmd);
    if(reason){
      if(!cmd.background)show(reason);
      return {ok:false,error:reason==="sandbox"?"Real cloud sign-in is disabled in the preview.":
        "Open About and choose Manage subscription. Your existing entries are safe."};
    }
    const answer=await raw(cmd);
    if(cmd.op==="load"&&answer.ok&&offer){
      offer=false;
      setTimeout(()=>show(),0);
    }
    return answer;
  };
  let offer=prompt;
})(globalThis);
