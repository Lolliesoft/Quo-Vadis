// Archive bytes, file paths, passwords and private entries stay native.
// Mutations are rechecked by the store before a new edition of the week loads.
globalThis.Recovery15=(()=>{
  const esc=Paper.escape,D=DiaryDates;
  async function mutate(api,fields){
    const r=await api.request({op:"recovery15",...fields},false);
    if(!r?.changed || !await api.request({op:"load"}))return false;
    api.render();
    return true;
  }
  function discard(api,kind,row){
    return mutate(api,{action:"discard",kind,id:row.id,text:row.text,
      ...(kind==="list"?{key:row.week+"/note2",section:row.section,week:row.week}:{})});
  }
  function attach(api){
    const {sheet,state,request,panel,group,entryRow,heading,dateTime,info,openBin,binPage,menu,recordTitle,showError}=api;
    let removed=[];
    const q=s=>sheet.querySelector(s);
    const button=(id,text,style="q-secondary")=>'<button type="button" class="'+style+'" data-h15="'+id+'">'+esc(text)+'</button>';
    const bind=(id,run)=>{
      const el=q('[data-h15="'+id+'"]');
      if(el)el.onclick=()=>Promise.resolve().then(run).catch(()=>showError("Review this item again before continuing."));
    };
    const call=(action,params={})=>request({op:"recovery15",action,...params},false);
    const details=r=>r.kind==="inbox"?"Inbox":(r.name||"Checklist")+" · "+r.week;
    async function readBin(){
      const data=await call("bin");
      removed=data?.removed||[];
      return !!data;
    }
    function binRows(){
      if(!removed.length)return "";
      return '<h3>Inbox & checklists</h3>'+group(removed.map((r,i)=>entryRow("safe/bin15/"+i,
        r.kind==="inbox"?"pen":"check",r.text,details(r)+" · "+r.days+(r.days===1?" day":" days")+" left")).join(""));
    }
    function confirmBin(index){
      const row=removed[+index];
      if(!row)return openBin();
      panel("Restore item",heading("undo",row.text,details(row))+
        info("clock","Removed "+dateTime(row.when))+
        button("recover","Restore item","q-primary")+button("cancel","Cancel"),binPage);
      bind("cancel",()=>binPage());
      bind("recover",async()=>{
        if(await mutate(api,{action:"recover",token:row.token,...(row.week?{key:row.week+"/note2"}:{})}))await openBin();
      });
    }
    const title=r=>r.id.startsWith("point15-")?"Saved recovery point":r.id.startsWith("auto-")?"Encrypted backup":
      r.id==="before-entry15"?"Before restoring one entry":r.id.startsWith("before-")?"Before "+r.id.slice(7).replaceAll("-"," "):"Local copy";
    async function home(action="overview"){
      const data=await call(action);
      if(!data)return;
      const copies=[...(data.automatic||[]),...(data.copies||[])].sort((a,b)=>b.when-a.when);
      const events=data.events||[],latest=data.copies?.[0];
      const warn=data.warning||data.verified===false;
      const stateText=!latest?"No local recovery point":data.verified?"Latest local copy verified":"Check the latest local copy";
      const status=latest?dateTime(latest.when):"Save a recovery point before making a large change.";
      const description=data.scheduled?"Automatic backups enabled":"Automatic backups off";
      const automatic=data.automatic?.[0];
      const time=automatic?" · Last saved "+dateTime(automatic.when):"";
      panel("Activity & recovery",'<div class="r15">'+
        heading(warn?"archive":"check",stateText,status)+
        (data.automatic?group(entryRow("safe/health","backup","Backup health",
          (data.warning?"Needs attention · ":"")+description+time)):"")+
        group(entryRow("safe/bin","bin","Recently deleted","Diary entries, Inbox & custom checklists")+
          '<button type="button" class="q-row" data-h15="events">'+api.icon("clock")+'<span>Activity history<small>Recent changes on this device</small></span>'+api.icon("next")+'</button>')+
        '<h3>Compare a backup</h3>'+
        '<p>Open an older week, check changes or recover one missing item. Your current diary stays in place.</p>'+
        button("open",window.DiaryDesktop?"Choose a JSON or QVB file":"Choose a backup file")+
        (copies.length?group(copies.map((r,i)=>'<button type="button" class="q-row" data-h15="copy-'+i+'">'+
          api.icon(r.id.startsWith("auto-")?"lock":"week")+'<span>'+esc(title(r))+'<small>'+esc(dateTime(r.when))+
          (r.verified?" · Verified":"")+'</small></span>'+api.icon("next")+'</button>').join("")):"")+
        button("point","Save a recovery point","q-primary")+
        info("lock","The last seven manual points stay on this device. Keep a separate backup for phone or PC loss.")+
        '</div>',menu);
      bind("events",()=>activity(events));
      bind("open",()=>preview("file","Selected file"));
      bind("point",()=>home("point"));
      copies.forEach((r,i)=>bind("copy-"+i,()=>preview(r.id,title(r)+" · "+dateTime(r.when))));
    }
    function activity(events,page=0){
      const slice=events.slice(page*30,(page+1)*30);
      let previous="";
      panel("Activity history",'<div class="r15">'+
        info("lock","This device keeps up to 500 recent actions from version 15 onward. It omits entry text and private details.")+
        (slice.length?slice.map(item=>{
          const stamp=new Date(item.when),day=stamp.toLocaleDateString(undefined,{dateStyle:"long"});
          const header=day===previous?"":'<h3>'+esc(day)+'</h3>';previous=day;
          return header+'<div class="r15-event"><time>'+esc(stamp.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}))+
            '</time><span>'+esc(item.action)+'</span><b>'+item.amount+'</b></div>';
        }).join(""):"<p>No changes recorded yet.</p>")+
        '<div class="r15-actions">'+(page?button("newer","Newer"):"")+
        ((page+1)*30<events.length?button("older","Older"):"")+'</div></div>',()=>home());
      bind("older",()=>activity(events,page+1));bind("newer",()=>activity(events,page-1));
    }
    async function preview(source,label){
      const response=await call("compare",{source});
      if(!response||response.cancelled)return;
      const rows=response.rows.slice().sort((a,b)=>a.key.localeCompare(b.key));
      const names={same:"Match",changed:"Edited",missing:"Backup only",current:"Diary only"};
      const format=r=>recordTitle(r.key)+(r.repeat?" · "+r.repeat+" series":"")+(r.done?" · Completed":"");
      const day=key=>new Date(key.slice(0,10)+"T00:00:00Z");
      const dateKey=r=>r.key.endsWith("/month")?r.key.slice(0,7)+"-01":r.key.slice(0,10);
      let start=D.monday(state.start),week=true,filter="all",offset=0;
      function show(){
        const from=D.key(start),end=D.key(D.add(start,6));
        const inView=rows.filter(r=>!week||dateKey(r)>=from&&dateKey(r)<=end);
        const matches=inView.filter(r=>filter==="all"||filter==="changes"&&r.status!=="same"||r.status===filter);
        const area=matches.slice(offset,offset+30);
        const n=kind=>inView.filter(r=>r.status===kind).length;
        const infoText=Object.entries(names).map(([key,name])=>'<span><b>'+n(key)+'</b>'+name+'</span>').join("");
        panel("Compare a week",'<div class="r15">'+
          '<p>'+esc(label)+'</p><div class="r15-actions">'+button("week",week?"Show all dates":"Choose a week")+'</div>'+
          (week?'<label>Week containing<input id="r15-date" type="date" value="'+from+'"></label>'+
            '<div class="r15-actions">'+button("previous","Previous week")+button("next","Next week")+'</div>':"")+
          '<div class="r15-summary" role="status">'+infoText+'</div>'+
          '<label>Show<select id="r15-filter">'+Object.entries({all:"All entries",changes:"Differences",...names}).map(([id,name])=>
            '<option value="'+id+'" '+(id===filter?"selected":"")+'>'+name+'</option>').join("")+'</select></label>'+
          info("lock","Private entries are omitted. Repeat series appear on their starting dates. No settings or pages will change.")+
          (area.length?area.map((r,i)=>'<article class="r15-row"><small>'+esc(format(r))+'</small><strong>'+names[r.status]+'</strong>'+
            '<p>'+esc(r.text)+'</p>'+
            (r.status==="changed"?'<small>Current diary · '+esc(r.current||r.text)+
              (r.currentDay?" · "+esc(recordTitle(r.currentDay)):"")+
              (r.completed!=null?(r.completed?" · Completed":" · Open"):"")+
              (!r.current&&!r.currentDay&&r.completed==null?" · Other details differ":"")+'</small>':"")+
            (r.archived?'<small>Archived year</small>':"")+
            (r.canAdd?button("add-"+i,r.copy?"Review older copy":"Review restore"):"")+'</article>').join(""):
            '<p>No entries in this selection.</p>')+
          '<div class="r15-actions">'+(offset?button("prior","Previous entries"):"")+
          (offset+30<matches.length?button("more","More entries"):"")+'</div></div>',()=>home());
        const refresh=()=>{offset=0;show();};
        bind("week",()=>{week=!week;refresh();});
        bind("previous",()=>{start=D.add(start,-7);week=true;refresh();});
        bind("next",()=>{start=D.add(start,7);refresh();});
        bind("prior",()=>{offset-=30;show();});
        bind("more",()=>{offset+=30;show();});
        q("#r15-filter").onchange=e=>{filter=e.target.value;refresh();};
        if(week)q("#r15-date").onchange=e=>{
          if(!e.target.value||!Number.isFinite(+day(e.target.value)))return;
          start=D.monday(day(e.target.value));refresh();
        };
        area.forEach((r,i)=>bind("add-"+i,()=>confirm(r)));
      }
      function confirm(r){
        panel("Restore one entry",heading("undo",r.text,format(r))+
          info("archive",r.copy?"Save this older text as a separate item. Keep your existing version.":"Add just this entry. An existing booking or a duplicate will prevent the restore.")+
          (source==="file"?info("folder","Select the same backup again to confirm its contents."):"")+
          button("restore",r.copy?"Add a separate copy":"Restore one entry","q-primary")+button("cancel","Cancel"),show);
        bind("cancel",show);
        bind("restore",async()=>{
          const changed=await mutate(api,{action:"restore",source,id:r.id,key:r.key,
            sourceRevision:response.sourceRevision,currentRevision:response.currentRevision});
          if(changed)panel("Entry restored",heading("done","One item added",format(r))+
            info("check","Your other entries are unchanged. A recovery point was saved.")+
            api.primary("safe/close","Back to diary"),()=>home());
        });
      }
      show();
    }
    return {home,readBin,binRows,confirmBin};
  }
  return {discard,attach};
})();
