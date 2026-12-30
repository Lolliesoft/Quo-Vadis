/* Optional device sync. No account, token, file path or QR code goes into
   diary preferences, browser storage, a URL or a transfer backup. */
globalThis.Sync10=(()=>{
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const when=v=>v?new Date(v).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"No sync yet";
  const bytes=v=>v>=1048576?(v/1048576).toFixed(1)+" MB":Math.ceil(v/1024)+" KB";
  function attach(api){
    const {sheet,ui,state,request,openSheet,closeSheet,overlay,render,showError,books}=api;
    const {menu,icon,entryRow,primary,btn}=ui;
    const panel=(title,body,back=home)=>openSheet(title,'<div class="q-inner s10">'+body+'</div>',back,"panel");
    const q=s=>sheet.querySelector(s);
    const group=(...rows)=>'<div class="q-list">'+rows.join("")+'</div>';
    const row=(key,image,title,detail)=>entryRow("s10/"+key,image,title,detail);
    const go=(key,label)=>primary("s10/"+key,label);
    const option=(name,title,detail,on)=>'<label class="s10-option"><input type="checkbox" name="'+name+'" '+(on?"checked":"")+'><span>'+title+'<small>'+detail+'</small></span></label>';
    const checked=name=>!!q('[name="'+name+'"]')?.checked;
    const call=(action,args={})=>request({op:"sync10",action,...args},false);
    const raw=(action,args={})=>window.DiaryNative.request({op:"sync10",action,...args});
    let status, busy=false, dirty=false, votes={}, note="",lastWeek="",lastPlace="",moved=false,returnTo14=menu;
    let newlyPaired=false,autoTimer, review=false, reminders, reloadPending=false, pollTimer, focusTimer, serial=0, once=false;
    let networkRestored=false,idleChecks=0,busyChecks=0;
    const reconnect=()=>status?.link?.direct&&["auth","account","permission"].includes(status.link.retryReason);
    const delayed=()=>status?.link?.rateUntil>Date.now()||
      status?.link?.retry>Date.now()&&!(networkRestored&&status.link.retryReason==="offline");
    const paused=()=>status?.link?.until<0||status?.link?.until>Date.now();
    const canRun=()=>!busy && api.canSync11() && window.Desktop10?.canBackground?.()!==false;
    const week=()=>"week/"+DiaryDates.key(state.start)+"/"+state.side;
    function locationChanged(){
      const w=week();
      if(!lastWeek)lastWeek=w;
      badge();
      if(!state.annual&&w!==lastWeek){lastWeek=w;lastPlace=w;moved=true;if(status?.link?.position)schedule(4000);}
    }
    function markPage(p){
      if(p?.kind==="notebook"&&!p.private&&p.id){lastPlace="page/"+p.id;moved=true;if(status?.link?.position)schedule(4000);}
    }
    const waiting=()=>!status?.exchange&&(!status?.online||status.link?.wifi&&!status.onWifi);
    const peers14=()=>status.link.peers.filter(p=>p.id!==status.link.id);
    const receipt15=(l,p)=>l.direct&&l.seen?.includes(p.id)&&l.receipts?.[p.id];
    function receipts15(l){
      if(!l.direct||!peers14().length)return "";
      return '<div class="s15-receipts">'+peers14().map(p=>{
        const at=receipt15(l,p);
        return '<div><b>'+esc(p.name)+'</b><span>'+esc(at?"Confirmed this copy · "+when(at):
          l.seen?.includes(p.id)?"Confirmed this copy":l.receipts?.[p.id]?"Waiting · Last confirmation "+when(l.receipts[p.id]):
          "Waiting for first confirmation")+'</span></div>';
      }).join("")+'</div>';
    }
    function badge(){
      const l=status?.link;
      const confirmed=l?.direct&&l.last&&peers14().length&&peers14().every(p=>l.seen?.includes(p.id));
      const flag=!status?.connected?"":busy?"Syncing":review?"Review":paused()?"Paused":waiting()?(status.online?"Wi-Fi":"Offline"):
        reconnect()?"Sign in":l.problem?"Retry":dirty?"Queued":l.notice?"Waiting":confirmed?"Synced":
        l.direct&&l.last?"Sent":l.relay&&l.relayTime?"USB":l.last?"Checked":"Ready";
      if(flag)document.documentElement.dataset.sync10=flag;
      else delete document.documentElement.dataset.sync10;
      const bar=document.getElementById("phone-header");
      if(!bar)return;
      let action=bar.querySelector(".s14-badge");
      if(!flag)return action?.remove();
      if(!action){
        action=document.createElement("button");
        action.type="button";
        action.className="s14-badge";
        action.dataset.action="s10/status14";
        bar.insertBefore(action,bar.querySelector('[data-action="search"]'));
      }
      action.textContent=flag;
      action.setAttribute("aria-label","Sync Centre · "+flag);
      action.title=flag==="Synced"?"Other devices confirmed this revision":flag==="Sent"?"Waiting for device confirmation":
        flag==="Review"?"Choose which changes to keep":"Sync Centre · "+flag;
    }
    function accept(info){
      status=info;
      dirty=!!info.pending;
      if(!info.connected){review=false;votes={};}
      else if(info.link.review!=null)review=info.link.review;
      const warning=review?"Changes need your review in Sync Centre.":reconnect()?"Reconnect "+info.link.provider+" in Sync Centre.":
        info.link?.problem&&!["offline","rate"].includes(info.link.retryReason)?"Sync needs attention. Check Sync Centre.":"";
      if(warning && warning!==lastWarning12){
        const notice=document.getElementById("announcement");
        if(notice)notice.textContent=warning;
      }
      lastWarning12=warning;
      badge();
      poll();
    }
    let lastWarning12="";
    async function home(){
      panel("Sync Centre","<p>Checking this device…</p>",returnTo14);
      const info=await call("status",{check:true});
      if(!info) {
        q(".s10")?.insertAdjacentHTML("beforeend",row("leave","lock","Reconnect with a recovery kit","Forget this link if the device key is unavailable"));
        return;
      }
      accept(info);
      if(info.googleAvailable||info.oneDriveAvailable){
        const device=await window.DiaryNative.request({op:"notify11",action:"status"}).catch(()=>null);
        reminders=device?.ok?device.enabled:undefined;
      }
      if(q(".s10"))overview();
    }
    function overview(message=""){
      if(!status.connected){
        panel("Sync Centre",'<div class="s10-intro">'+icon("devices10")+'<h3>Your diary, wherever you plan</h3><p>Your entries stay on this device until you choose to sync. Start on the device with your diary.</p></div>'+
          (status.oneDriveAvailable?group(row("oneDrive","devices10","Automatic OneDrive sync","Connect a Microsoft account")):"")+
          (status.googleAvailable?group(row("google","devices10","Automatic Google Drive sync","Start here or join your existing diary")):"")+
          group(row("create","folder","Connect a folder","OneDrive or Google Drive"),row("join","devices10","Pair another device","Scan or enter your recovery code"))+
          '<p>Use the same private folder on all your devices. PlanMyWeek encrypts the diary before saving it there. Keep using automatic backups for recovery.</p>'+group(entryRow("safe/auto","backup","Automatic backups","Check your recovery options")),returnTo14);
        return;
      }
      const l=status.link;
      const title=review?"Review changes":paused()?"Sync paused":waiting()?(status.online?"Waiting for Wi-Fi":"Offline"):
        reconnect()?"Sign in to resume sync":l.problem?"Sync needs attention":dirty?"Changes pending":l.direct?(l.last?"Drive checked":"Ready to sync"):l.relay?"USB exchange":status.exchange?"Manual file exchange":l.last?"Folder checked":"Ready to compare";
      const detail=paused()?(l.until<0?"Paused until you resume.":"Paused until "+when(l.until)+"."):
        waiting()?"Keep writing. Your changes stay on this device.":l.problem||l.notice||
        (l.direct?(l.auto?"Automatic sync is on. ":"Sync manually. ")+(l.seen?.length>1?(l.seen.length===2?"One other device":(l.seen.length-1)+" other devices")+" confirmed this revision.":"Check My Devices for confirmation."):
         l.relay?"Plug the paired phone into your PC. Keep PlanMyWeek running on Windows. The PC’s Google Drive folder handles uploads.":
         status.exchange?"Open the newest file, sync, then save the updated file for your other device.":"Your drive handles uploads. Check the other device to confirm delivery.");
      panel("Sync Centre",'<section class="s10-head"><div>'+icon("devices10")+'<span>'+esc(l.provider)+' · '+esc(l.name)+'</span></div><h3>'+title+'</h3><p>'+(l.last?"Last check · ":"")+when(l.last)+'</p></section>'+
        receipts15(l)+
        (message!==title&&message!==detail&&(message||note)?'<p role="status" class="s10-notice">'+esc(message||note)+'</p>':"")+
        '<p>'+esc(detail)+'</p>'+
        (delayed()&&!paused()?'<p class="s10-notice">'+(l.auto?"Next automatic check":"Try again")+' · '+when(l.retry||l.rateUntil)+'</p>':"")+
        (paused()?go("resume","Resume sync"):reconnect()?go("retrySignIn","Reconnect "+esc(l.provider)):go("run",review?"Review changes":"Sync now"))+
        group(row("compare14","devices10","Compare my devices","See entry differences without syncing"),
          row("pending12","archive","Waiting to sync","Review additions, edits and removals"),
          l.undoWhen15&&!review?row("previewUndo15","clock","Undo last sync","Preview incoming changes from "+when(l.undoWhen15)):"",
          l.direct?row("driveTest","done","Test connection","Check access without changing your entries"):"",
          l.direct?row("versions12","clock","Cloud versions","Preview a previous copy"):"",
          l.provider==="OneDrive"&&status.oneDriveAvailable?row("oneDrive","devices10","OneDrive connection","Review or sign in again"):"",
          l.provider==="OneDrive"&&l.direct?row("storage","folder","Drive storage","Usage and previous copies"):"",
          l.direct&&status.oneDriveAvailable&&status.googleAvailable?row("drivePreview","devices10","Switch cloud provider","Preview before copying"):"")+
        (status.googleAvailable&&l.provider==="Google Drive"?group(
          row("google","devices10",l.direct?"Google Drive connection":"Automatic Google Drive sync",l.direct?"Reconnect or review your connection":"Keep this pairing and sync without a cable"),
          l.direct?row("storage","folder","Drive storage","Check usage and older copies"):status.relayAvailable?row("usb","devices10","USB exchange",l.relay?"On · paired phone only":"Off · use your PC’s Drive folder"):""):"")+
        (status.exchange?group(row("import","folder","Open encrypted file","Choose the latest .pmw from the other device"),row("export","backup","Save encrypted file","Choose your shared drive after syncing")):"")+
        (l.position&&l.place?group(row("place","bookmark","Continue where I left off",l.place.startsWith("week/")?"Week of "+l.place.split("/")[1]:"Notebook page")):"")+
        group(row("options","sections","Sync preferences","Choose what travels with you"),paused()?"":row("pause","clock","Pause sync","One hour, until tomorrow or indefinitely"),row("peers","devices10","My Devices",l.peers.length?new Set([...l.peers.map(p=>p.id),l.id]).size+" seen in this diary":"This device"),row("history","clock","Sync history","Recent checks and changes"),row("media","folder","Attachments",l.scope.attachments?"Included in sync":"Kept locally"))+
        group(row("diagnostics","info","Connection details","Safe summary for support"),row("kit","lock","Pairing & recovery kit","Show QR code or print a copy"),row("leave","close","Disconnect this device","Keep all local entries")),returnTo14);
      note="";
    }
    function setup(join){
      panel(join?"Pair another device":"Connect a folder",'<p>'+(join?"Choose the drive and folder used by your first device. Enter its pairing code.":"Create a private, empty PlanMyWeek folder inside your drive. Choose that same folder on every device.")+'</p>'+
        '<label>Drive<select id="drive10"><option>OneDrive</option><option>Google Drive</option></select></label>'+
        '<label>Device name<input id="device10" maxlength="60" value="'+esc(status.device||"My device")+'"></label>'+
        (join?'<label>Recovery code<textarea id="code10" autocomplete="off" spellcheck="false" autocapitalize="characters" placeholder="PMW10-…"></textarea></label>'+
          (window.DiaryDesktop?"":btn("s10/scan","Photograph QR code","q-secondary")):"")+
        (status.manualAvailable?option("exchange","Exchange individual files","Use this if your drive doesn’t offer a writable folder. You choose each file manually.",false):"")+
        '<p>Appointments, Focus items, weekly lists, notebook pages and private items are included. Daily journals, payment plans, attachments and your theme start off. You can change these before syncing.</p>'+
        go(join?"pair":"connect",join?"Verify and pair":"Set up sync"));
    }
    function preferences(){
      const l=status.link,s=l.scope;
      panel("Sync preferences",'<h3>On this device</h3>'+
        (status.exchange&&!l.relay?'<p>Manual file exchange is on. You control each transfer in the file picker.</p>':
          group(option("auto","Automatic sync","Check after edits, on opening and when you reconnect.",l.auto||newlyPaired&&l.direct),
          status.exchange?"":option("wifi","Wi-Fi or wired only","Wait before checking over mobile data.",l.wifi)))+
        (typeof reminders==="boolean"?group(option("notify","Reminders on this device","Switch off here to avoid duplicate alerts. Your individual reminder choices are kept.",reminders)):"")+
        '<h3>Deletion protection</h3><label class="s15-limit">Review deletions at or above<input type="number" inputmode="numeric" id="s15-limit" min="1" max="100" step="1" value="'+esc(l.reviewAt15??5)+'"></label>'+
        '<p>Count entries per sync, from 1 to 100. Choose 1 to review every removal. Below the limit, a deliberate deletion syncs if the other copy is unchanged. Edited entries and unverified removals still need review.</p>'+
        '<h3>Also include</h3>'+group(option("journal","Daily journal","Journal pages and reflections",s.journal),
          option("money","Money planner","Payments and renewals",s.money),
          option("attachments","Photos and attachments","Include larger files on this device",s.attachments),
          option("appearance","Appearance","Share writing and theme choices",s.appearance),
          option("fonts","Personal fonts","Include imported and handwritten font files, favourites and font selection. Only share fonts you have permission to copy.",s.fonts),
          option("position","Remember my place","Reopen the last synced week or non-private notebook page on startup",l.position))+
        '<p>Turning an option off leaves previous copies intact. Set preferences on each device. Notification and lock settings always stay local.</p>'+go("save","Save preferences"));
    }
    let provider12="Google Drive", proof12="", target12="";
    const microsoft=()=>provider12==="OneDrive";
    const clientField=()=>microsoft()?'<label>Microsoft application (client) ID<input id="client12" autocomplete="off" value="'+esc(status.oneDriveClientId)+'" placeholder="Public application ID"></label><small>Use your registered Microsoft public client. Never enter a password or client secret here.</small>':"";
    function previewScope(){
      const s=status.link?.scope||{};
      return '<h3>Pairing preview</h3><p>Appointments, Focus, weekly lists and notebook pages, including private items, travel encrypted. '+
        [["journal","Daily journal"],["money","Money planner"],["attachments","Attachments"],["appearance","Appearance"],["fonts","Personal fonts"]].map(([k,v])=>v+(s[k]?" included":" stays here")).join(" · ")+
        '.</p><p>Use the same cloud account on both devices. For a replacement device, choose Join, enter your recovery code, then review your collections and sync. Keep backups until you’ve checked your entries.</p>';
    }
    function devices(){
      const l=status.link;
      const others=l.peers.filter(p=>p.id!==l.id);
      panel("My Devices",'<section class="s10-head"><div>'+icon("devices10")+esc(l.name)+' · This device</div><p>'+
        (paused()?"Paused":waiting()?"Offline":l.problem?"Needs attention":"Connected")+' · Last sync '+when(l.last)+'</p></section>'+
        group(row("compare14","devices10","Compare my devices","Read-only comparison of saved entries"),
          row("rename","pen","Rename this device",l.name),row("options","bell","Reminder delivery",reminders===false?"Off here":"Choose reminders on each device"))+
        others.map(p=>group('<div class="s10-device">'+icon("devices10")+'<span>'+esc(p.name)+'<small>'+
          (l.seen?.includes(p.id)?"Confirmed latest copy":"Waiting for confirmation")+' · '+(l.receipts?.[p.id]?"Last receipt "+when(l.receipts[p.id]):"Last upload "+when(p.when))+'</small></span></div>'+
          (l.direct?row("lost/"+p.id,"lock","Retire this device","Review changes to your recovery code"):""))).join("")+
        '<p>Connection times reflect verified activity. An offline device may have newer entries.</p>'+
        group(row("kit","devices10","Pair another device","Recovery code and QR"),row("leave","close","Disconnect this device","Keep your diary here")));
    }
    const dates14=v=>v?new Date(v).toLocaleString(undefined,{year:"numeric",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"Time unavailable";
    function compare14(){
      const l=status.link, others=peers14();
      const devices=others.length?others.map((p,i)=>row("read14/"+i,"devices10",p.name,
        receipt15(l,p)?"Confirmed this copy · "+when(receipt15(l,p)):"Last known upload · "+when(p.when))).join(""):row("read14/latest","devices10","Find another device","Read the other upload from this diary");
      const offline=waiting()&&l.direct;
      panel("Compare my devices",'<section class="s10-head"><div>'+icon("devices10")+esc(l.name)+'</div>'+
        '<h3>Read-only comparison</h3><p>Check saved entries against a device’s last shared copy. This leaves both diaries unchanged.</p></section>'+
        (offline?'<p>Reconnect to check another device. The saved copy is available offline after your first successful sync.</p>':
          '<h3>Compare with</h3>'+group(devices))+
        (l.last?group(row("read14/saved","clock","Last sync on this device",dates14(l.last)+" · Available offline")):"")+
        '<p>Changes still on another phone or PC cannot appear until that device shares them. A receipt confirms the copy it received.</p>'+
        (l.last||!offline?"":row("options","sections","Sync preferences","Check connection settings")));
    }
    function slot14(key){
      const [day,slot]=String(key||"").split("/");
      const date=new Date(day+(day.length===7?"-01":"")+"T00:00:00Z");
      const label=isNaN(date)?"Diary":date.toLocaleDateString(undefined,{year:"numeric",month:"short",day:day.length===7?undefined:"numeric",timeZone:"UTC"});
      const category={priority:"Focus",month:"Monthly focus",note0:"Phone",note1:"Email",note2:"To do",note3:"Notes"};
      return label+" · "+(category[slot]||slot);
    }
    async function read14(target,offset=0){
      const l=status.link, saved=target==="saved";
      const peer=saved||target==="latest"?"":peers14()[+target]?.id;
      if(peer==null)return compare14();
      const result=await call("compare14",{saved,peer,offset});
      if(!result?.items||!q(".s10"))return;
      const other=result.name;
      const card=(name,count)=>'<div><span>'+esc(name)+'</span><b>'+count+'</b></div>';
      const metric=(label,count)=>'<div><b>'+count+'</b><span>'+label+'</span></div>';
      const detail=(name,title,done)=>title?'<p><b>'+esc(name)+'</b> '+esc(title)+(done?" · Completed":"")+'</p>':"";
      const one=r=>{
        const label=r.kind==="other"?"Only in copy":r.kind==="here"?"Only here":"Edited";
        const both=r.localChange&&r.otherChange;
        const why=r.removed?(r.removed==="here"?"Removed here":"Removed in copy"):
          saved?"Changed since last sync":both?"Both differ from last sync":r.localChange?"Changed here since last sync":
          r.otherChange?"Copy differs from last sync":"";
        return '<article class="s14-change"><div><strong>'+esc(r.hidden?"Private entry":slot14(r.key))+
          '</strong><span>'+label+'</span></div>'+(r.hidden?"":detail(l.name,r.here,r.completed==="here")+
          (r.otherKey?'<small>'+esc(slot14(r.otherKey))+'</small>':"")+detail(other,r.other,r.completed==="other")+
          (r.here&&r.here===r.other&&!r.completed&&!r.otherKey?'<small>Details or settings differ.</small>':"")+
          (r.changed?'<small>Last recorded edit here · '+dates14(r.changed)+'</small>':""))+
          (why?'<small>'+why+'</small>':"")+'</article>';
      };
      const end=result.offset+result.items.length;
      const page=(n,title)=>btn("s10/read14/"+target+"/"+n,title,"q-secondary");
      const extra={"pages":"Notebook","journal":"Journal","money9.rows":"Money planner","appearance":"Appearance","personalFonts":"Personal fonts","writing16":"Font choices",
        "settings":"Settings","planning8.projects":"Projects","organise9.inbox":"Inbox",
        "organise14.sections":"Weekly sections","organise14.customItems":"Custom weekly items"};
      const optional=[["journal","Journal"],["money","Money planner"],["attachments","Attachments"],["appearance","Appearance"],["fonts","Personal fonts"]];
      const excluded=optional.filter(([key])=>!l.scope[key]).map(([,label])=>label);
      const source=result.source==="saved"?"Last successful sync":result.source==="receipt"?"Confirmed by "+other:"Uploaded by "+other;
      const repeat=result.hereRepeats+result.otherRepeats;
      panel("Compare my devices",'<div class="s14-counts">'+card(l.name,result.localCount)+card(other,result.otherCount)+'</div>'+
        '<p>'+esc(source)+' · '+dates14(result.when)+'</p>'+
        (result.source==="older"?'<p class="s10-notice">This upload predates your latest shared copy. The device has yet to confirm that copy. Differences may already be resolved.</p>':"")+
        '<div class="s14-tally">'+metric("Match",result.matching)+metric("Only here",result.onlyHere)+
          metric("Only in copy",result.onlyOther)+metric("Edited",result.different)+'</div>'+
        '<p>Counts include saved diary entries. Repeating series count once. Pages and settings are separate.</p>'+
        (repeat?'<p class="s10-notice">Possible repeats · '+result.hereRepeats+' here and '+result.otherRepeats+' in the copy. Matching titles in one slot may be intentional. Nothing was removed.</p>':"")+
        (result.total?'<h3>Differences'+(result.total>100?' · '+(result.offset+1)+'–'+end+' of '+result.total:"")+'</h3>'+
          group(result.items.map(one).join(""))+(result.offset?page(Math.max(0,result.offset-100),"Previous differences"):"")+
          (end<result.total?page(end,"More differences"):""):'<p class="s10-notice">All saved entries match this copy.</p>')+
        (result.collections.length?'<details><summary>Other differences</summary>'+result.collections.map(c=>
          '<p>'+esc(extra[c.group]||c.group.replaceAll("."," · "))+' · '+c.differences+'</p>').join("")+'</details>':"")+
        '<p>'+(excluded.length?"Excluded here · "+excluded.join(", ")+". ":"")+
          'An offline device may have newer changes. Comparing never merges or removes anything.</p>'+
        (paused()||waiting()||reconnect()?"":go("run",review?"Review changes":"Sync now"))+
        btn("s10/compare14","Compare another copy","q-secondary"),compare14);
    }
    async function manage12(id,arg){
      const l=status.link;
      if(id==="rename")return panel("Rename device",'<label>Name<input maxlength="60" id="name12" value="'+esc(l.name)+'"></label>'+go("rename12","Save name"),devices);
      if(id==="lost"){
        const peer=l.peers.find(p=>p.id===arg);
        panel("Retire "+esc(peer.name),"<p>First secure your cloud account and sign out the lost device. Sync any trusted devices with outstanding edits.</p><p>A new encrypted copy will include this device’s selected collections. All other devices need the new recovery code. Old copies and entries on the lost device remain readable with the old code.</p>"+go("rotate12/"+arg,"Create new pairing and code"),devices);
        return;
      }
      if(id==="pending12"){
        const r=await call(id);
        if(!r)return;
        return panel("Waiting to sync",r.groups.length?group(r.groups.map(g=>'<div class="s10-log"><b>'+esc(({entries:"Diary entries",pages:"Notebook pages",settings:"Preferences",journals:"Journal","money9.rows":"Money planner"})[g.group]||g.group.replaceAll("."," · "))+'</b><small>'+g.added+' new · '+g.changed+' edited · '+g.removed+' removed</small></div>').join("")):
          "<p>No pending changes in the selected collections. Device settings and reading position are checked separately.</p>");
      }
      if(id==="versions12"){
        const r=await call(id);
        if(r)panel("Cloud versions","<p>Review an encrypted copy before recovering it. Up to 100 recent versions are shown.</p>"+group(r.versions.map(v=>row("preview12/"+v.id,"clock",when(v.when),bytes(v.size))).join("")||"<p>No versions yet.</p>"));
        return;
      }
      if(id==="preview12"){
        const r=await call(id,{id:arg});
        if(!r)return;
        proof12=r.proof;target12=arg;
        return panel("Review recovery","<h3>"+when(r.when)+"</h3><p>"+r.added+" entries to add · "+r.edited+" entries to update · "+r.pages+" page changes.</p><p>Older values in the selected collections, including settings, will replace matching values. New entries stay in place. A safety copy is made first and sync pauses for review.</p>"+go("restore12","Recover this version"),()=>manage12("versions12"));
      }
      if(id==="drivePreview"){
        provider12=l.provider==="OneDrive"?"Google Drive":"OneDrive";
        const r=await call(id,{provider:provider12});
        if(r)panel("Switch to "+provider12,"<p>"+esc(r.message)+"</p><p>"+r.heads+" latest files · "+bytes(r.bytes)+"</p>"+previewScope()+clientField()+
          "<p>The original cloud copy stays in place. Switch your other devices before editing there.</p>"+go("driveSwitch","Connect and verify copy"));
        return;
      }
      const args={rename12:{name:q("#name12")?.value},driveSwitch:{confirm:true,provider:provider12,clientId:q("#client12")?.value.trim()},
        rotate12:{id:arg,confirm:true},restore12:{id:target12,proof:proof12,confirm:true}};
      const info=await call(id,args[id]||{});
      if(!info)return;
      if(id==="driveTest")return overview(info.message||"Connection verified.");
      accept(info);
      if(info.reload&&await request({op:"load"}))render();
      if(id==="rotate12")return kit();
      return overview(info.message);
    }
    function oneDrive(){
      provider12="OneDrive";
      panel("OneDrive","<p>Sign in with Microsoft to sync an encrypted diary in PlanMyWeek’s application folder. Use the verification code shown by this app only on Microsoft’s sign-in page.</p>"+
        (status.link?.direct?group(row("reconnect","lock","Reconnect OneDrive","Use the same Microsoft account")):
        group(row("first","devices10","Start on this device","Create a new encrypted copy"),row("second","lock","Join from this device","Recover or pair a second device"))));
    }

    function history(){
      const l=status.link;
      panel("Sync history",'<section class="s10-head"><div>'+esc(l.name)+'</div><p>Last published · '+when(l.uploaded)+'</p><p>Received changes · '+when(l.received)+'</p>'+(l.relay?'<p>USB contact · '+when(l.relayTime)+'</p>':'')+'</section>'+group(l.history.map(h=>'<div class="s10-log"><b>'+when(h.when)+'</b><small>'+esc(h.text)+'</small></div>').join(""))+
        '<p>Each published change creates an encrypted file. Keep the latest file from every device, including devices that have been offline.</p>');
    }
    function media(){
      const clips=Object.values(ui.settings.paper8?.clips||{});
      const size=clips.reduce((n,c)=>n+(c?.data?.length||0)*.75,0);
      panel("Attachments",'<section class="s10-head"><h3>'+clips.length+' paper clips</h3><p>About '+bytes(size)+' on this device</p></section>'+
        '<p>Last file written here · '+(status.link.size?bytes(status.link.size):"No file yet")+'</p>'+
        group(row("options","sections","Photos and attachments",status.link.scope.attachments?"Included in sync":"Kept locally"),entryRow("folio/storage","folder","Storage & attachments","Review space and unused files"))+
        (status.link.direct?'<p>Photos and PDFs are encrypted separately. Only new files need to upload.</p>'+group(row("storage","folder","Drive storage","Check older copies")):'<p>Each file includes the selected media. Review old files in your drive after all devices are up to date.</p>'));
    }
    function google(){
      provider12="Google Drive";
      const l=status.link;
      const intro='<section class="s10-head"><div>'+icon("devices10")+'Google Drive</div><h3>'+(l?.direct?"Connected":"Sync without a cable")+'</h3><p>PlanMyWeek encrypts changes on this device and uses its own PlanMyWeek Auto Sync folder. Sign in with the same Google account on both devices.</p></section>';
      if(l?.direct)return panel("Google Drive",intro+group(row("reconnect","lock","Reconnect Google Drive","Confirm access with your original account"),row("storage","folder","Drive storage","Usage and previous versions"))+
        (status.canRevert?group(row("revert","backup","Return to file exchange","Keep Drive files and copy the latest revisions back")):""));
      panel("Automatic sync",intro+(l?'<p>Keep your recovery code, device names and sync preferences. A recovery copy is made here first. Start on one device, then join from the other.</p>':'<p>Start with the diary you already use. You’ll choose which collections to include before the first sync.</p>')+
        group(row("first","devices10","Start on this device","Create the encrypted copy in Google Drive"),row("second","lock","Join from this device",l?"Use the pairing already saved here":"Use your first device’s recovery code"))+
        '<p>Google access is limited to files used by this app. You can keep planning offline.</p>');
    }
    function connectGoogle(join){
      const paired=status.connected;
      panel((join?"Join ":"Start ")+provider12,previewScope()+clientField()+
        (paired?'<p>Continue as <b>'+esc(status.link.name)+'</b>. Automatic sync will turn on for this diary. Your original files stay where they are.</p>':
          '<label>Device name<input id="device10" maxlength="60" value="'+esc(status.device||"My device")+'"></label>'+
          (join?'<label>Recovery code<textarea id="code10" autocomplete="off" spellcheck="false" placeholder="PMW10-…"></textarea></label>'+
            (window.DiaryDesktop?"":btn("s10/scan","Photograph QR code","q-secondary")):""))+
        (join?'<p>Wait for the first device to finish uploading before joining.</p>':"")+
        (!microsoft()&&window.DiaryDesktop?'<p>For this personal build, choose your Google desktop client JSON if asked, then finish sign-in in your browser.</p>':"")+
        go(join?"driveJoin":"driveStart",microsoft()?"Continue with Microsoft":"Continue with Google"),microsoft()?oneDrive:google);
    }
    async function storage(clean=false){
      const r=await call(clean?"driveCleanup":"driveStorage",{confirm:clean});
      if(!r)return;
      const gb=v=>(v/1073741824).toFixed(2)+" GB";
      panel("Drive storage",'<section class="s10-head"><div>'+icon("folder")+'PlanMyWeek Auto Sync</div><h3>'+bytes(r.used)+'</h3><p>'+bytes(r.media)+' in photos and PDFs · '+r.count+' files</p></section>'+
        (r.quota?'<p>Account usage · '+gb(r.usage)+' of '+gb(r.quota)+'</p>':'')+
        (clean?'<p role="status">Moved '+r.moved+' older copies to Drive trash.</p>':'')+
        '<h3>Older copies</h3><p>'+r.old+' eligible. Keep each device’s four newest copies, all copies from the last 30 days and all attachments. Only verified older copies can be moved to Drive trash.</p>'+
        (r.old?go("cleanup","Review cleanup"):""));
    }
    function confirmLeave(){
      panel("Disconnect this device","<h3>Keep your local diary</h3><p>This removes the link and recovery key here. Your existing entries and encrypted files stay in place. You’ll need a saved code to reconnect. This won’t revoke access on another device.</p>"+
        (status?.connected?group(row("kit","lock","Check recovery kit","Keep the code in a safe place")):"")+
        go("disconnect","Disconnect and keep entries"));
    }
    async function kit(){
      const info=await call("kit");
      if(!info)return;
      const provider=esc(status.link.provider);
      panel("Pairing & recovery",'<article id="kit10"><h3>PlanMyWeek · '+provider+'</h3><p>Keep this key private. Anyone with this code and your encrypted files can read the diary.</p>'+
        '<img alt="Pairing QR code" src="data:image/png;base64,'+esc(info.qr)+'"><code>'+esc(info.code)+'</code>'+
        '<ol><li>Sync the original diary and wait for '+provider+' to finish uploading.</li><li>Open Sync Centre on the other device. '+(status.link.direct?'Choose Automatic '+provider+' sync, then Join from this device.':'Choose Pair another device and select the same private folder.')+'</li><li>Scan or enter this code. Check your preferences, then sync.</li></ol>'+
        '<p>The code alone cannot restore a diary. Keep the encrypted files and a separate backup.</p></article>'+go("print","Print recovery kit"));
    }
    async function printKit(){
      const kit=q("#kit10");
      if(!kit||document.getElementById("printKit10"))return;
      const copy=kit.cloneNode(true);
      copy.id="printKit10";document.body.append(copy);
      try{
        await copy.querySelector("img").decode();
        if(window.DiaryDesktop)window.print();
        else await request({op:"print",portrait:true,size:"Letter"},false);
      }catch{showError("Couldn’t prepare the recovery kit for printing.");}
      finally{copy.remove();}
    }
    async function previewUndo15(){
      if(busy)return;
      const preview=await call("previewUndo15");
      if(!preview?.ok||!q(".s10"))return;
      const count=(value,label)=>'<div><b>'+esc(value)+'</b><span>'+label+'</span></div>';
      panel("Undo last sync",'<h3>'+esc(dates14(preview.when))+'</h3>'+
        '<p>Return this device to the moment before the last incoming changes. Other devices and the cloud keep their current copies.</p>'+
        '<div class="s14-tally s15-summary">'+count(preview.added,"Restore")+count(preview.edited,"Revert")+count(preview.removed,"Remove")+'</div>'+
        (preview.prefs?'<p>Notebook pages or other synced collections will also return to their previous state.</p>':"")+
        '<p class="s10-notice">Sync will pause here. Check your diary and compare the devices before resuming.</p>'+
        go("undo15","Undo here and pause sync")+btn("s10/laterUndo15","Cancel","q-secondary"));
      q('[data-action="s10/undo15"]').onclick=async e=>{
        e.stopPropagation();
        if(busy)return;
        const button=e.currentTarget;
        busy=true;button.disabled=true;
        try{
          const info=await call("undo15",{proof:preview.proof,confirm:true});
          if(!info?.ok)return;
          accept(info);
          if(info.reload&&await request({op:"load"}))render();
          overview(info.message);
        }finally{busy=false;button.disabled=false;badge();}
      };
    }
    function conflicts(info,selected=[]){
      review=true;badge();
      const peer=info.previousCopy?"Earlier shared copy":info.otherDevice||"Other device";
      const here=info.combined?"Combined copy":status.link.name;
      const options=[["local",here],["remote",peer]];
      const partial=info.total>info.conflicts.length;
      panel("Review changes",'<p>'+info.total+' to review. Choose which version to keep. Nothing changes until all differences are resolved.</p>'+
        (info.published?'<p class="s10-notice">'+esc(peer)+' · Uploaded '+dates14(info.published)+'</p>':"")+
        (info.conflicts.length>1?'<div class="s15-bulk">'+options.map(([v,label])=>
          '<button type="button" data-bulk15="'+v+'">Preview all from '+esc(label)+'</button>').join("")+'</div>'+
          (partial?'<p>Bulk choices cover these '+info.conflicts.length+' items only. Review the next page separately.</p>':""):"")+
        info.conflicts.map((c,i)=>'<fieldset><legend>'+esc(c.kind)+'</legend>'+
          [["local",here,c.local],["remote",peer,c.remote],...(c.both?[["both","Keep both","Save both versions"]]:[])].map(([v,label,t])=>
          '<label class="s10-option"><input type="radio" name="v'+i+'" value="'+v+'" '+(selected[i]===v?"checked":"")+'><span>'+esc(label)+'<small>'+esc(t)+'</small></span></label>').join("")+'</fieldset>').join("")+
        '<p class="s14-progress" role="status"></p>'+
        go("resolve",info.total>info.conflicts.length?"Continue reviewing":"Apply choices and sync")+btn("s10/later","Decide later","q-secondary"));
      const progress=()=>q(".s14-progress").textContent=sheet.querySelectorAll(".s10 input[type=radio]:checked").length+
        " of "+info.conflicts.length+" selected on this page";
      q(".s10").onchange=progress;
      progress();
      for (const [v,label] of options){
        const bulk=q('[data-bulk15="'+v+'"]');
        if(!bulk)continue;
        bulk.onclick=()=>{
          const previous=info.conflicts.map((c,i)=>q('input[name=v'+i+']:checked')?.value);
          const removed=info.conflicts.filter(c=>["Deleted","Recently deleted"].includes(c[v])).length;
          const back=()=>conflicts(info,previous);
          panel("Preview choices",'<h3>'+esc(label)+'</h3>'+
            '<p>Keep this version for '+info.conflicts.length+' conflicts on this page. Other compatible changes still sync normally.</p>'+
            '<p class="s10-notice">'+removed+' selected for removal · '+(info.conflicts.length-removed)+' selected to keep</p>'+
            group(info.conflicts.map(c=>'<div class="s14-change"><b>'+esc(c.kind)+'</b><p>'+esc(c[v])+'</p><small>Replaces '+esc(c[v==="local"?"remote":"local"])+'</small></div>').join(""))+
            go("applyAll15","Use these selections")+btn("s10/cancelAll15","Back to individual choices","q-secondary")+
            '<p>You can change any selection before applying the sync.</p>',back);
          q('[data-action="s10/applyAll15"]').onclick=e=>{e.stopPropagation();conflicts(info,info.conflicts.map(()=>v));};
          q('[data-action="s10/cancelAll15"]').onclick=e=>{e.stopPropagation();back();};
        };
      }
      q('[data-action="s10/resolve"]').onclick=e=>{
        e.stopPropagation();
        for(const [i,c] of info.conflicts.entries()){
          const choice=q('input[name=v'+i+']:checked');
          if(!choice)return showError("Choose a version for every change or decide later.");
          votes[c.id]=choice.value;
        }
        run();
      };
    }
    async function run(auto=false){
      if(busy||!status?.connected)return;
      if(auto&&(!canRun()||document.hidden||review||paused()||reconnect()||delayed()))return;
      const before=serial,place=lastPlace||week(),canFollow=once&&!moved;
      busy=true;badge();
      try{
        if(!auto)panel("Sync Centre",'<p role="status">Comparing encrypted diary files…</p>');
        const args={choices:auto?{}:votes,place,moved,background:auto,networkRestored:auto&&networkRestored};
        networkRestored=false;
        const result=auto?await raw("sync",args).catch(()=>null):await call("sync",args);
        if(result?.locked)return;
        if(!result?.ok){
          const wasDirty=dirty;
          const check=await raw("status").catch(()=>null);
          if(check?.ok&&check.connected&&check.link.problem){
            accept(check);dirty ||=wasDirty;
            if(!auto)overview();
          }else if(!auto){const p=q(".s10 p");if(p)p.textContent="Sync paused. Go back to check your settings.";}
          else if(status?.link){dirty=true;status.link.problem=result?.error||"Check the connection.";}
          return;
        }
        if(result.conflicts){
          if(auto){review=true;badge();return;}
          return conflicts(result);
        }
        idleChecks=auto&&result.completed&&!result.reload&&!dirty&&!moved?Math.min(2,idleChecks+1):0;
        review=false;votes={};accept(result);
        if(result.completed&&place===(lastPlace||week()))moved=false;
        if(before!==serial)dirty=true;
        if(result.reload){
          if(auto&&!api.canSync11())reloadPending=true;
          else if(await request({op:"load"}))render();
          else reloadPending=true;
        }
        if(!auto)overview(result.message);
        if(auto&&result.completed&&canFollow&&!moved&&status.link?.position&&status.link.place&&api.canSync11()&&!document.hidden){
          follow(true);moved=false;
        }
        if(result.completed)once=false;
      } finally{busy=false;badge();poll();if(reloadPending)refreshSoon();}
    }
    function follow(silent=false){
      const [kind,id,side]=status.link.place.split("/");
      if(kind==="page"){
        if(!ui.settings.pages?.some(p=>p.id===id&&!p.deleted&&!p.private&&p.kind==="notebook"))return silent||showError("This notebook page isn’t on this device.");
        return books.openPage(id);
      }
      const day=new Date(id+"T00:00:00Z");
      if(kind!=="week"||!(day>=api.first&&day<=api.last))return silent||showError("This week is outside the diary.");
      Object.assign(state,{start:DiaryDates.monday(day),side:+(side==="1"),annual:false});
      closeSheet();render();
    }
    async function handle(action){
      const id=action.split("/")[1];
      if(id==="home"||id==="status14"){
        returnTo14=id==="status14"?closeSheet:menu;
        return home();
      }
      if(id==="compare14")return compare14();
      if(id==="previewUndo15")return previewUndo15();
      if(id==="laterUndo15")return overview();
      if(id==="read14")return read14(action.split("/")[2],Number(action.split("/")[3])||0);
      if(id==="diagnostics"){
        const l=status.link,b=window.DiaryBuild||{};
        const fields=[["PlanMyWeek",String(b.version||"preview")+" · "+(b.build||"")],
          ["Platform",window.DiaryDesktop?"Windows":"Android"],["Provider",l.provider],
          ["Method",l.direct?"Automatic cloud":l.relay?"USB":status.exchange?"Individual files":"Folder"],
          ["Network",waiting()?"Waiting":"Available"],["Automatic checks",l.auto?"On":"Off"],
          ["Last verified",when(l.last)],["Next attempt",reconnect()?"After sign-in":l.retry>Date.now()?when(l.retry):"Normal interval"],
          ["Attention",review?"Conflict review":l.problem?"Check sign-in or connection":paused()?"Paused":"None"]];
        return panel("Connection details",group(fields.map(([name,value])=>'<div class="s10-log"><b>'+name+'</b><small>'+esc(value)+'</small></div>').join(""))+
          "<p>This summary excludes names, diary text, file locations and sign-in details. Nothing is sent automatically.</p>"+entryRow("d9/health","done","Diary health check"));
      }
      if(id==="oneDrive")return oneDrive();
      if(["rename","lost","rename12","pending12","versions12","preview12","restore12","drivePreview","driveSwitch","driveTest","rotate12"].includes(id))return manage12(id,action.split("/")[2]);
      if(id==="google")return google();
      if(id==="retrySignIn"){
        provider12=status.link.provider;
        return handle("s10/reconnect");
      }
      if(id==="first"||id==="second")return connectGoogle(id==="second");
      if(id==="driveStart"||id==="driveJoin"||id==="reconnect"){
        const name=q("#device10")?.value.trim(),code=q("#code10")?.value.trim();
        if(!status.connected&&(!name||id==="driveJoin"&&!code))return showError("Enter a name and the requested recovery code.");
        const existing=status.connected;
        const clientId=q("#client12")?.value.trim()||status.oneDriveClientId;
        if(microsoft()&&!clientId)return showError("Enter the Microsoft public application ID.");
        const info=await call(id==="reconnect"?"driveConnect":id,{confirm:true,name,code,...(microsoft()?{provider:provider12,clientId}:{})});
        if(!info)return;
        accept(info);
        if(existing)return run();
        newlyPaired=true;
        return preferences();
      }
      if(id==="storage")return storage();
      if(id==="cleanup")return panel("Review cleanup","<p>Move up to 50 eligible older copies to your cloud trash? Check your other devices and keep a separate backup first.</p>"+go("clean","Move older copies to trash"),()=>storage());
      if(id==="clean")return storage(true);
      if(id==="revert")return panel("Return to file exchange","<p>Copy verified revisions back to your previous folder and turn off automatic sync here. Return the other device to file exchange too, so both read the same changes.</p>"+go("driveRevert","Return to file exchange"),google);
      if(id==="usb")return panel("USB exchange","<p>Transfer encrypted files between an authorized Android phone and this Windows PC using USB debugging. The PC must have Android platform tools and access to the shared Drive folder. Turn this on for both devices.</p><p>Use only a trusted PC. The phone and PC must already be paired. This option does not sync wirelessly.</p>"+go("relay",status.link.relay?"Turn off USB exchange":"Enable USB exchange"));
      if(id==="pause")return panel("Pause sync","<p>Keep writing on this device. Your changes wait until sync resumes.</p>"+group(row("hour","clock","For one hour",when(Date.now()+3600000)),row("tomorrow","clock","Until tomorrow","Resume at local midnight"),row("manual","devices10","Until I resume","Resume from Sync Centre")));
      if(id==="create"||id==="join")return setup(id==="join");
      if(id==="scan"){
        const info=await call("scan");
        if(info?.code&&q("#code10"))q("#code10").value=info.code;
        return;
      }
      if(id==="connect"||id==="pair"){
        const name=q("#device10").value.trim(),code=q("#code10")?.value.trim();
        if(!name||id==="pair"&&!code)return showError("Enter a device name and the requested code.");
        const info=await call(id==="pair"?"join":"create",{provider:q("#drive10").value,name,code,exchange:checked("exchange")});
        if(info){accept(info);preferences();}
        return;
      }
      if(id==="run"){votes={};return run();}
      if(id==="later"){votes={};return overview("Sync paused. Both versions are unchanged.");}
      if(id==="options")return preferences();
      if(id==="peers")return devices();
      if(id==="history")return history();
      if(id==="media")return media();
      if(id==="kit")return kit();
      if(id==="print")return printKit();
      if(id==="place")return follow();
      if(id==="leave")return confirmLeave();
      let info;
      if(id==="save"){
        const reviewAt15=Number(q("#s15-limit")?.value);
        if(!Number.isInteger(reviewAt15)||reviewAt15<1||reviewAt15>100)return showError("Choose a review threshold between 1 and 100.");
        if(typeof reminders==="boolean"&&checked("notify")!==reminders){
          const change=await request({op:"notify11",action:"set",enabled:checked("notify")},false);
          if(!change)return;
          reminders=change.enabled;
        }
        const args=Object.fromEntries(["auto","wifi","journal","money","appearance","fonts","position","attachments"].map(k=>[k,checked(k)]));
        args.reviewAt15=reviewAt15;
        if(!q("[name=wifi]"))args.wifi=status.link.wifi;
        info=await call("settings",args);
        if(info)newlyPaired=false;
      }
      if(["hour","tomorrow","manual","resume"].includes(id))info=await call("pause",{until:id});
      if(id==="relay")info=await call("relay",{enabled:!status.link.relay});
      if(id==="driveRevert")info=await call(id,{confirm:true});
      if(id==="disconnect")info=await call("disconnect",{confirm:true});
      if(id==="import"||id==="export")info=await call(id);
      if(info){
        accept(info);
        if(info.link?.auto&&["save","resume","relay"].includes(id)&&!paused()&&!review)return run();
        overview(id==="import"?"File opened. Sync to compare changes.":id==="export"?"File saved. Wait for your drive to finish uploading.":"");
      }
    }
    function refreshSoon(){
      clearTimeout(focusTimer);
      if((document.hidden&&!window.DiaryDesktop))return;
      focusTimer=setTimeout(async()=>{
        if((document.hidden&&!window.DiaryDesktop)||!reloadPending)return;
        if(!canRun())return refreshSoon();
        reloadPending=false;
        if(await request({op:"load"}))render();
        else reloadPending=true;
      },850);
    }
    function poll(){
      clearTimeout(pollTimer);
      const l=status?.link;
      if(!l?.auto||document.hidden||review||reconnect()||l.until<0||!window.DiaryBuild)return;
      const next=Math.max(l.until||0,l.rateUntil||0,l.retry||0)-Date.now();
      const delay=next>0?next+250:waiting()?180000:45000*(2**idleChecks);
      pollTimer=setTimeout(()=>schedule(250),Math.min(86400000,delay));
    }
    function schedule(delay){
      clearTimeout(autoTimer);
      if(document.hidden||!window.DiaryBuild)return;
      autoTimer=setTimeout(async()=>{
        if(document.hidden||!window.DiaryBuild)return;
        if(!canRun())return schedule(Math.min(30000,3200*(2**Math.min(busyChecks++,4))));
        busyChecks=0;
        if(navigator.onLine===false&&!status?.exchange&&status?.link)return poll();
        const info=await raw("status",{check:once}).catch(()=>null);
        if(!info?.ok||info.connected==null||busy)return;
        const wasDirty=dirty;
        accept(info);
        dirty ||=wasDirty&&info.connected;
        badge();
        if(info.link?.auto&&!waiting()&&!review&&!paused()&&!reconnect()&&!delayed())await run(true);
      },delay);
    }
    function resume(launch=false){
      busyChecks=idleChecks=0;
      if(launch)once=true;
      if(reloadPending)refreshSoon();
      schedule(launch?1200:750);
    }
    window.Sync11CanRun=canRun;
    window.Sync11Activity=reload=>{
      reloadPending ||=reload;
      if(reloadPending)refreshSoon();
      if(!document.hidden)schedule(1300);
    };
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden){clearTimeout(autoTimer);clearTimeout(pollTimer);}
      if(document.hidden && q("#kit10") && !document.getElementById("printKit10"))overview();
      if(!document.hidden)resume();
    });
    addEventListener("offline",()=>{
      networkRestored=false;
      if(status){status.online=false;badge();poll();}
    });
    addEventListener("online",()=>{networkRestored=true;resume();});
    return {handle,resume,markPage,locationChanged,changed(){serial++;if(status?.connected){dirty=true;badge();if(status.link.auto)schedule(3000);}}};
  }
  return {attach};
})();
