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
    let status, busy=false, dirty=false, votes={}, note="",lastWeek="",lastPlace="",moved=false;
    let autoTimer, review=false;
    const week=()=>"week/"+DiaryDates.key(state.start)+"/"+state.side;
    function locationChanged(){
      const w=week();
      if(!lastWeek)lastWeek=w;
      badge();
      if(!state.annual&&w!==lastWeek){lastWeek=w;lastPlace=w;moved=true;}
    }
    function markPage(p){
      if(p?.kind==="notebook"&&!p.private&&p.id){lastPlace="page/"+p.id;moved=true;}
    }
    const waiting=()=>!status?.exchange&&(!status?.online||status.link?.wifi&&!status.onWifi);
    function badge(){
      const flag=!status?.connected?"":review?"Review":waiting()?(status.online?"Wi-Fi":"Offline"):dirty?"Pending":"";
      const tag=document.querySelector("#phone-header .heading small");
      if(tag)tag.dataset.state=flag;
      if(flag)document.documentElement.dataset.sync10=flag;
      else delete document.documentElement.dataset.sync10;
    }
    function accept(info){
      status=info;
      dirty=!!info.pending;
      if(!info.connected){review=false;votes={};}
      badge();
    }
    async function home(){
      panel("Devices & sync","<p>Checking this device…</p>",menu);
      const info=await call("status",{check:true});
      if(!info) {
        q(".s10")?.insertAdjacentHTML("beforeend",row("leave","lock","Reconnect with a recovery kit","Forget this link if the device key is unavailable"));
        return;
      }
      accept(info);overview();
    }
    function overview(message=""){
      if(!status.connected){
        panel("Devices & sync",'<div class="s10-intro">'+icon("devices10")+'<h3>Your diary, wherever you plan</h3><p>Your entries stay on this device until you choose to sync. Start on the device with your diary.</p></div>'+
          group(row("create","folder","Connect a folder","OneDrive or Google Drive"),row("join","devices10","Pair another device","Scan or enter your recovery code"))+
          '<p>Use the same private folder on all your devices. PlanMyWeek encrypts the diary before saving it there. Keep using automatic backups for recovery.</p>'+group(entryRow("safe/auto","backup","Automatic backups","Check your recovery options")),menu);
        return;
      }
      const l=status.link;
      const title=review?"Review changes":status.exchange?"Manual file exchange":waiting()?(status.online?"Waiting for Wi-Fi":"Offline") : dirty?"Changes pending":l.last?"Folder checked":"Ready to compare";
      const detail=status.exchange?"Open the newest file, sync, then save the updated file for your other device.":
        waiting()?"You can keep writing. Sync when you reconnect.":"Your drive handles uploads. Check the other device to confirm delivery.";
      panel("Devices & sync",'<section class="s10-head"><div>'+icon("devices10")+'<span>'+esc(l.provider)+' · '+esc(l.name)+'</span></div><h3>'+title+'</h3><p>'+when(l.last)+'</p></section>'+
        (message||note?'<p role="status" class="s10-notice">'+esc(message||note)+'</p>':"")+
        '<p>'+detail+'</p>'+go("run",review?"Review changes":"Sync now")+
        (status.exchange?group(row("import","folder","Open encrypted file","Choose the latest .pmw from the other device"),row("export","backup","Save encrypted file","Choose your shared drive after syncing")):"")+
        (l.position&&l.place?group(row("place","bookmark","Continue where I left off",l.place.startsWith("week/")?"Week of "+l.place.split("/")[1]:"Notebook page")):"")+
        group(row("options","sections","Sync preferences","Choose what travels with you"),row("peers","devices10","Linked devices",l.peers.length?new Set([...l.peers.map(p=>p.id),l.id]).size+" seen in this diary":"This device"),row("history","clock","Sync history","Recent checks and changes"),row("media","folder","Attachments",l.scope.attachments?"Included in sync":"Kept locally"))+
        group(row("kit","lock","Pairing & recovery kit","Show QR code or print a copy"),row("leave","close","Disconnect this device","Keep all local entries")),menu);
      note="";
    }
    function setup(join){
      panel(join?"Pair another device":"Connect a folder",'<p>'+(join?"Choose the drive and folder used by your first device. Enter its pairing code.":"Create a private, empty PlanMyWeek folder inside your drive. Choose that same folder on every device.")+'</p>'+
        '<label>Drive<select id="drive10"><option>OneDrive</option><option>Google Drive</option></select></label>'+
        '<label>Device name<input id="device10" maxlength="60" value="'+esc(status.device||"My device")+'"></label>'+
        (join?'<label>Recovery code<textarea id="code10" autocomplete="off" spellcheck="false" autocapitalize="characters" placeholder="PMW10-…"></textarea></label>'+
          (window.DiaryDesktop?"":btn("s10/scan","Photograph QR code","q-secondary")):"")+
        (status.manualAvailable?option("exchange","Exchange individual files","Use this if your drive doesn’t offer a writable folder. You choose each file manually.",false):"")+
        '<p>Appointments, Dominants, weekly lists, notebook pages and private items are included. Daily journals, payment plans, attachments and your theme start off. You can change these before syncing.</p>'+
        go(join?"pair":"connect",join?"Verify and pair":"Set up sync"));
    }
    function preferences(){
      const l=status.link,s=l.scope;
      panel("Sync preferences",'<h3>On this device</h3>'+
        (status.exchange?'<p>Manual file exchange is on. You control each transfer in the file picker.</p>':
          group(option("auto","Sync when I open the diary","Check the folder on launch and when returning online.",l.auto),
          option("wifi","Wi-Fi or wired only","Wait before checking the folder on mobile data. Your drive app controls its own uploads.",l.wifi)))+
        '<h3>Also include</h3>'+group(option("journal","Daily journal","Journal pages and reflections",s.journal),
          option("money","Money planner","Payments and renewals",s.money),
          option("attachments","Photos and attachments","Include larger files on this device",s.attachments),
          option("appearance","Appearance","Share writing and theme choices",s.appearance),
          option("position","Remember my place","Offer the last week or notebook page after sync",l.position))+
        '<p>Turning an option off leaves previous copies intact. Set preferences on each device. Notification and lock settings always stay local.</p>'+go("save","Save preferences"));
    }
    function devices(){
      const l=status.link;
      panel("Linked devices",'<p>Devices seen in this encrypted diary and the last change each saved.</p>'+
        group([{id:l.id,name:l.name,when:l.last},...l.peers.filter(p=>p.id!==l.id)].map(p=>
          '<div class="s10-device">'+icon("devices10")+'<span>'+esc(p.name)+(l.id===p.id?" · This device":"")+'<small>'+when(p.when)+'</small></span></div>').join(""))+
        go("kit","Pair another device")+'<p>Disconnect on each device you stop using. For a lost device, remove drive access and use a new folder and code on your trusted devices. Old copies can still be opened with the old code.</p>'+
        group(row("leave","close","Disconnect this device","Keep your diary here")));
    }
    function history(){
      panel("Sync history",group(status.link.history.map(h=>'<div class="s10-log"><b>'+when(h.when)+'</b><small>'+esc(h.text)+'</small></div>').join(""))+
        '<p>Each published change creates an encrypted file. Keep the latest file from every device, including devices that have been offline.</p>');
    }
    function media(){
      const clips=Object.values(ui.settings.paper8?.clips||{});
      const size=clips.reduce((n,c)=>n+(c?.data?.length||0)*.75,0);
      panel("Attachments",'<section class="s10-head"><h3>'+clips.length+' paper clips</h3><p>About '+bytes(size)+' on this device</p></section>'+
        '<p>Last file written here · '+(status.link.size?bytes(status.link.size):"No file yet")+'</p>'+
        group(row("options","sections","Photos and attachments",status.link.scope.attachments?"Included in sync":"Kept locally"),entryRow("folio/storage","folder","Storage & attachments","Review space and unused files"))+
        '<p>Each revision includes the selected media. Large photos can make the folder grow quickly. Review old files in your drive after all devices are up to date.</p>');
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
        '<ol><li>Sync the original diary and wait for '+provider+' to finish uploading.</li><li>Open Devices & sync on the other device. Choose Pair another device.</li><li>Scan or enter this code and choose the same private folder. Check your preferences, then sync.</li></ol>'+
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
    function conflicts(info){
      review=true;badge();
      panel("Review changes",'<p>'+info.total+' to review. Choose which version to keep. Nothing changes until all differences are resolved.</p>'+
        info.conflicts.map((c,i)=>'<fieldset><legend>'+esc(c.kind)+'</legend>'+
          [["local","This device",c.local],["remote","Other device",c.remote],...(c.both?[["both","Keep both","Save both versions"]]:[])].map(([v,label,t])=>
          '<label class="s10-option"><input type="radio" name="v'+i+'" value="'+v+'"><span>'+label+'<small>'+esc(t)+'</small></span></label>').join("")+'</fieldset>').join("")+
        go("resolve",info.total>info.conflicts.length?"Continue reviewing":"Apply choices and sync")+btn("s10/later","Decide later","q-secondary"));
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
      if(auto&&(!overlay.hidden||api.folio?.writing()||document.hidden||review))return;
      busy=true;
      try{
        if(!auto)panel("Devices & sync",'<p role="status">Comparing encrypted diary files…</p>');
        const result=await call("sync",{choices:auto?{}:votes,place:lastPlace||week(),moved,background:auto});
        if(!result){
          if(!auto){const p=q(".s10 p");if(p)p.textContent="Sync paused. Go back to check your settings.";}
          else {dirty=true;badge();}
          return;
        }
        if(result.conflicts){
          if(auto){review=true;badge();return;}
          return conflicts(result);
        }
        review=false;votes={};accept(result);
        if(result.completed)moved=false;
        if(result.reload){
          if(!await request({op:"load"}))return;
          render();
        }
        if(!auto)overview(result.message);
      } finally{busy=false;}
    }
    function follow(){
      const [kind,id,side]=status.link.place.split("/");
      if(kind==="page"){
        if(!ui.settings.pages?.some(p=>p.id===id&&!p.deleted&&!p.private&&p.kind==="notebook"))return showError("This notebook page isn’t on this device.");
        return books.openPage(id);
      }
      const day=new Date(id+"T00:00:00Z");
      if(kind!=="week"||!(day>=api.first&&day<=api.last))return showError("This week is outside the diary.");
      Object.assign(state,{start:DiaryDates.monday(day),side:+(side==="1"),annual:false});
      closeSheet();render();
    }
    async function handle(action){
      const id=action.split("/")[1];
      if(id==="home")return home();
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
      if(id==="save")info=await call("settings",Object.fromEntries(["auto","wifi","journal","money","appearance","position","attachments"].map(k=>[k,checked(k)])));
      if(id==="disconnect")info=await call("disconnect",{confirm:true});
      if(id==="import"||id==="export")info=await call(id);
      if(info){accept(info);overview(id==="import"?"File opened. Sync to compare changes.":id==="export"?"File saved. Wait for your drive to finish uploading.":"");}
    }
    function resume(launch=false){
      clearTimeout(autoTimer);
      autoTimer=setTimeout(async()=>{
        if(busy||document.hidden||!window.DiaryBuild)return;
        const info=await raw("status",{check:launch}).catch(()=>null);
        if(!info?.ok||info.connected==null||busy)return;
        const wasDirty=dirty;
        accept(info);
        dirty ||=wasDirty&&info.connected;
        badge();
        if(info.link?.auto&&!waiting()&&!review)await run(true);
      },launch?1200:750);
    }
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden && q("#kit10") && !document.getElementById("printKit10"))overview();
    });
    addEventListener("offline",()=>{if(status){status.online=false;badge();}});
    addEventListener("online",()=>resume());
    return {handle,resume,markPage,locationChanged,changed(){if(status?.connected){dirty=true;badge();}}};
  }
  return {attach};
})();
