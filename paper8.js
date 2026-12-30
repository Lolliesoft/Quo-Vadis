// Optional personalisation of the original weekly spread.
globalThis.Paper8=(()=>{
  const D=DiaryDates, esc=Paper.escape, key=D.key;
  const slots=[
    ["writeNow/notebook","Notebook","week"],["writeNow/scratch","Scratchpad","pen"],["writeNow/journal","Journal","today"],
    ["p8/projects","Projects","archive"],["j8/habits","Habits","done"],["p8/someday","Someday","bookmark"],
    ["p8/tomorrow","Tomorrow","today"],["quickAdd","Quick add","pen"],["folio/ink","Week ink","style"],
    ["p8/compare","Compare","week"],["j8/index","A–Z","archive"],["a8/centre","Alerts","bell"]
  ];
  const palette=["#126e9a","#b14d67","#147863","#9756ad","#cea13a"];
  const cleanObj=o=>o&&typeof o==="object"&&!Array.isArray(o)?o:{};
  const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
  const labelDate=d=>d.toLocaleDateString("en-CA",{timeZone:"UTC",month:"short",day:"numeric"});
  const validDay=d=>typeof d==="string"&&/^(20\d\d)-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&key(new Date(d+"T00:00:00Z"))===d;
  const defaults={ca:"default",us:"default",equinox:true,solstice:true,religion:true,dst:false,moon:true,astronomy:true};
  const appearance={equinox:"Equinoxes",solstice:"Solstices",religion:"Religious & cultural observances",dst:"Local clock changes",astronomy:"Astronomical events",moon:"Moon phases on the year planner"};
  function load(s,v){
    const f=cleanObj(v.paper8), dates={...defaults,...cleanObj(f.dates)};
    const buttons=Array.isArray(f.buttons)&&f.buttons.length===3&&new Set(f.buttons).size===3&&f.buttons.every(a=>slots.some(i=>i[0]===a))?f.buttons:slots.slice(0,3).map(i=>i[0]);
    s.paper8={buttons,dates,margins:cleanObj(f.margins),drawings:cleanObj(f.drawings),covers:cleanObj(f.covers),clips:cleanObj(f.clips),
      corners:f.corners!==false,custom:(Array.isArray(f.custom)?f.custom:[]).filter(x=>x&&validDay(x.day)&&typeof x.name==="string")};
    Paper9.load(s.paper8,f);
    DiaryDecor.configure?.(s.paper8);
  }
  function regional(days,year,f,easter){
    if(!f)return;
    const opts=f.dates;
    for(const [day,rows] of days){
      const keep=[];
      for(const e of rows){
        if(e.country){
          const country=e.country.split(" · ").filter(c=>opts[c==="CAN"?"ca":"us"]==="default").join(" · ");
          if(country)keep.push({...e,country});
        }else if(/equinox/i.test(e.name)?opts.equinox:/solstice/i.test(e.name)?opts.solstice:opts.religion)keep.push(e);
      }
      if(keep.length)days.set(day,keep);else days.delete(day);
    }
    const put=(date,name,country="")=>{
      const day=key(date);
      if(day.slice(0,4)!==String(year))return;
      let list=days.get(day);
      if(!list){list=[];days.set(day,list);}
      const same=list.find(e=>e.name===name);
      if(!same)list.push({name,country});
      else if(country&&!same.country.includes(country))same.country=[same.country,country].filter(Boolean).join(" · ");
    };
    const source=globalThis.DiaryRegions8;
    for(const region of [opts.ca,opts.us]){
      const idx=source?.regions?.[region]?.[year-2026], row=source?.tables[idx]||[];
      for(let i=0;i<row.length;i+=2){
        const date=D.date(year,Math.floor(row[i]/100)-1,row[i]%100);
        put(date,source.names[row[i+1]],region.slice(3));
      }
    }
    if(opts.dst){
      let yesterday=new Date(year,0,0,12).getTimezoneOffset();
      for(let i=1;i<=366;i++){
        const zone=new Date(year,0,i,12).getTimezoneOffset();
        if(yesterday!==zone)put(D.date(year,0,i),zone<yesterday?"Clocks forward":"Clocks back");
        yesterday=zone;
      }
    }
    for(const d of f.custom){
      if(d.category==="religion"&&!opts.religion||d.category==="astronomy"&&!opts.astronomy)continue;
      if(d.annual?year>=+d.day.slice(0,4):year===+d.day.slice(0,4)){
        const t=year+d.day.slice(4);
        if(validDay(t))put(new Date(t+"T00:00:00Z"),d.name,d.category==="personal"?"Personal":"");
      }
    }
  }
  function attach(api){
    const {items,ui,state,request,openSheet,closeSheet,render,sheet,paper,showError,books,editor}=api;
    const {settings:s,menu,btn,icon,primary,entryRow,persist}=ui;
    const f=()=>s.paper8, $=q=>sheet.querySelector(q), group=html=>'<section class="q-group">'+html+'</section>';
    const page=(title,html,back=menu)=>openSheet(title,'<div class="q-inner f8">'+html+'</div>',back,"panel");
    const second=(route,title)=>btn("folio/"+route,title,"q-secondary");
    const select=(name,title,options,chosen)=>'<label>'+title+'<select id="f8-'+name+'">'+options.map(([id,label])=>'<option value="'+esc(id)+'"'+(id===chosen?" selected":"")+'>'+esc(label)+'</option>').join("")+'</select></label>';
    const toggle=(name,title,on)=>'<label class="f8-switch"><input type="checkbox" id="f8-'+name+'" '+(on?"checked":"")+'>'+title+'</label>';
    let strokeMode=false, working=[], canvas, marks=[], pen=0, pendingClip, clipId, original;
    const locked=()=>!window.DiaryPrivateOpen;
    const stationery=Paper9.attach(api,start,palette);
    function redact(result){
      if(!locked())return;
      const protect=r=>!r?.detail?.private?r:{id:r.id,key:r.key,priority:r.priority,duration:r.duration,repeat:r.repeat,
        done:r.done,carried:r.carried,skip:r.skip,locked:true,detail:{private:true,until:r.detail.until,bufferBefore:r.detail.bufferBefore,bufferAfter:r.detail.bufferAfter,travelMinutes:r.detail.travelMinutes},text:"🔒 Private"};
      result.entries=result.entries.map(protect);
      for(const d of result.deleted||[])d.entry=protect(d.entry);
    }
    async function unlock(){
      if(!locked())return true;
      if(!await request({op:"private8",open:true},false))return false;
      window.DiaryPrivateOpen=true;
      // Refresh the rows without replacing a live editor, settings or unsaved page.
      if(!await request({op:"recentlyDeleted"})){window.DiaryPrivateOpen=false;return false;}
      api.draw();return true;
    }
    async function openRow(row){
      if(!await unlock())return;
      const actual=ui.rows(row.key).find(r=>(r.id||r.seriesId)===(row.id||row.seriesId));
      if(actual)editor(...row.key.split("/"),actual);
    }
    function privacy(){
      page("Private entries",group('<p>Choose <b>Make private</b> in the entry editor, or <b>Make this page private</b> in Notebook. A lock replaces private text on the week.</p>'+
      '<p>Use your fingerprint or Android screen lock to open private items together. Returning from another app requires authentication while these items are open. Widgets and reminders omit them.</p>'+
      '<p>This controls access on the phone. A plain JSON backup includes the writing. Choose an encrypted backup for storage elsewhere.</p>')+
      primary("folio/auth",locked()?"Unlock private entries":"Hide private entries")+
      (locked()?"":group([...items.values()].flat().filter(r=>r.detail?.private).map(r=>entryRow("folio/entry/"+r.id,"finger",r.text,r.key.replace("/"," · "))).join("")+
        s.pages.filter(p=>p.private&&!p.deleted&&!Notebook7.locked(p)).map(p=>entryRow("openPage/"+p.id,"week",p.title||"Untitled")).join(""))));
    }
    function fields(row,k){
      $("#f8-entry")?.remove();
      original=row;pendingClip=null;clipId=row?.detail?.clip||"";
      const box=document.createElement("details");box.id="f8-entry";box.className="f8";
      box.innerHTML='<summary>Privacy, stamps & paper clips'+(row?.detail?.private?" 🔒":"")+(clipId?" · Attached":"")+'</summary>'+
        toggle("private","Make private",row?.detail?.private)+
        '<label>Stamp<input type="text" id="f8-stamp" maxlength="30" list="f8-stamps" placeholder="Choose or write a stamp"></label>'+
        '<datalist id="f8-stamps">'+["Paid","Confirmed","Cancelled","Important","Completed"].map(t=>'<option value="'+t+'"></option>').join("")+'</datalist>'+
        '<div class="f8-stamps">'+["Paid","Confirmed","Cancelled","Important","Completed","Clear"].map(t=>'<button type="button">'+t+'</button>').join("")+'</div>'+
        (k.includes(":")?'<div id="f8-clip"></div><div class="f8-tools">'+["photo","camera","scan","file"].map((mode,i)=>'<button type="button" data-clip="'+mode+'">'+["Photo","Camera","Scan","PDF"][i]+'</button>').join("")+'</div>':"");
      $("form .actions").before(box);
      $("#f8-stamp").value=row?.detail?.stamp||"";
      for(const b of box.querySelectorAll(".f8-stamps button"))b.onclick=()=>{
        $("#f8-stamp").value=b.textContent==="Clear"?"":b.textContent;
        $("#f8-stamp").dispatchEvent(new Event("input",{bubbles:true}));
      };
      const clipView=()=>{
        const host=$("#f8-clip");if(!host)return;
        const clip=pendingClip||f().clips[clipId];
        host.innerHTML=clip?'<p>'+esc(clip.name||"Attachment")+'</p>'+
          (Notebook7.image(clip.data)?'<img class="f8-photo" alt="Attached photo" src="'+clip.data+'">':'<button id="f8-file" type="button">Open PDF</button>')+
          '<button type="button" id="f8-remove">Detach on save</button>':"<p>Attach a photo, receipt or PDF.</p>";
        if(clip){
          if($("#f8-file"))$("#f8-file").onclick=()=>Android8.openFile(request,clip);
          $("#f8-remove").onclick=()=>{pendingClip=null;clipId="";clipView();};
        }
      };
      clipView();
      if(window.DiaryDesktop)box.acceptClip=clip=>{
        if(!box.isConnected || !$("#f8-clip"))return;
        clipId=uid();pendingClip=clip;box.open=true;clipView();
      };
      for(const b of box.querySelectorAll("[data-clip]"))b.onclick=async()=>{
        const clip=await Android8.capture(request,b.dataset.clip,showError);
        if(clip&&box.isConnected){clipId=uid();pendingClip=clip;clipView();}
      };
    }
    async function update(c){
      if(!$("#f8-entry"))return true;
      const hidden=$("#f8-private").checked;
      if((hidden||original?.detail?.private)&&!await unlock())return false;
      const stamp=$("#f8-stamp").value.trim();
      if(hidden||stamp||clipId||original?.detail?.stamp||original?.detail?.private||original?.detail?.clip){
        c.detail={...c.detail,private:hidden,stamp,clip:clipId};
      }
      if(pendingClip&&c.op!=="save"){
        showError("Save your attachment on this appointment before copying it.");return false;
      }
      if(pendingClip){
        const prefs=JSON.stringify({...s,paper8:{...f(),clips:{...f().clips,[clipId]:pendingClip}}});
        if(prefs.length>24*1024*1024){showError("There isn’t room for this attachment. Review storage or use a smaller picture.");return false;}
        c.prefs=prefs;
      }
      return true;
    }
    function committed(c){
      if(c.op==="save"&&c.prefs&&pendingClip&&c.detail?.clip===clipId){f().clips[clipId]=pendingClip;pendingClip=null;ui.confirmSettings(c.prefs);}
    }
    const regionNames={"AB":"Alberta","BC":"British Columbia","MB":"Manitoba","NB":"New Brunswick","NL":"Newfoundland and Labrador","NS":"Nova Scotia","NT":"Northwest Territories","NU":"Nunavut","ON":"Ontario","PE":"Prince Edward Island","QC":"Quebec","SK":"Saskatchewan","YT":"Yukon","AK":"Alaska","AL":"Alabama","AR":"Arkansas","AS":"American Samoa","AZ":"Arizona","CA":"California","CO":"Colorado","CT":"Connecticut","DC":"District of Columbia","DE":"Delaware","FL":"Florida","GA":"Georgia","GU":"Guam","HI":"Hawaii","IA":"Iowa","ID":"Idaho","IL":"Illinois","IN":"Indiana","KS":"Kansas","KY":"Kentucky","LA":"Louisiana","MA":"Massachusetts","MD":"Maryland","ME":"Maine","MI":"Michigan","MN":"Minnesota","MO":"Missouri","MP":"Northern Mariana Islands","MS":"Mississippi","MT":"Montana","NC":"North Carolina","ND":"North Dakota","NE":"Nebraska","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico","NV":"Nevada","NY":"New York","OH":"Ohio","OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","PR":"Puerto Rico","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota","TN":"Tennessee","TX":"Texas","UM":"US Minor Outlying Islands","UT":"Utah","VA":"Virginia","VI":"US Virgin Islands","VT":"Vermont","WA":"Washington","WI":"Wisconsin","WV":"West Virginia","WY":"Wyoming"};
    function dates(){
      const d=f().dates;
      function regions(country){
        return [["default","Federal / general calendar"],["off","Hide"]].concat(
          Object.keys(globalThis.DiaryRegions8?.regions||{}).filter(k=>k.startsWith(country+"-")).map(k=>[k,regionNames[k.slice(3)]+" ("+k.slice(3)+")"]).sort((a,b)=>a[1].localeCompare(b[1])));
      }
      page("Holidays & observances",group(select("ca","Canada · Province or territory",regions("CA"),d.ca)+
        select("us","United States · State or territory",regions("US"),d.us)+
        "<small>Choose a region for local and observed dates. Future rules may change. Local clock changes follow your phone’s time zone.</small>")+
        group(Object.entries(appearance).map(([k,label])=>toggle(k,label,d[k])).join("")+
        "<small>Public holidays remain on the regional calendar. Add your own religious or astronomical dates below. Moon marks use the dates available in your diary.</small>")+
        '<h3>My dates</h3>'+group(f().custom.map((x,i)=>'<div class="f8-date"><span>'+esc(x.name)+'<small>'+esc(x.day)+(x.annual?" · Annual":"")+'</small></span>'+toggle("omit"+i,"Remove",false)+'</div>').join("")+
        '<label>New observance<input id="f8-name" placeholder="Optional" maxlength="48"></label>'+
        '<label>Date<input type="date" id="f8-day" min="2026-12-21" max="2099-12-31" value="'+key(state.start)+'"></label>'+
        select("type","Type",[["personal","Personal holiday"],["religion","Religious observance"],["astronomy","Astronomical event"]],"personal")+
        toggle("annual","Repeat each year",false))+
        primary("folio/saveDates","Save calendar")+'<small>Regional dates from Python holidays 0.85. These are planning references. Check your local calendar for changes.</small>');
    }
    async function saveDates(){
      const day=$("#f8-day").value,name=$("#f8-name").value.trim(),annual=$("#f8-annual").checked;
      const custom=f().custom.filter((_,i)=>!$("#f8-omit"+i).checked);
      if(name){
        if(!validDay(day)||day<"2026-12-21"||day>"2099-12-31")return showError("Choose a date in your diary.");
        if(custom.some(x=>x.name===name&&x.day===day))return showError("That observance is already here.");
        custom.push({name,day,annual,category:$("#f8-type").value});
      }
      const dates={ca:$("#f8-ca").value,us:$("#f8-us").value};
      for(const k in appearance)dates[k]=$("#f8-"+k).checked;
      Object.assign(f(),{dates,custom});
      DiaryDecor.configure(f());
      if(await persist(null))closeSheet();
    }
    function shortcuts(){
      page("Writing shortcuts",'<p>Choose three shortcuts for both halves of the portrait week.</p>'+
        group(f().buttons.map((v,i)=>select("key"+i,["Left","Centre","Right"][i],slots,v)).join(""))+
        group(toggle("corners","Drag a bottom corner to turn a full week",f().corners))+
        primary("folio/apply","Save shortcuts")+second("reset","Restore original shortcuts"));
    }
    async function saveKeys(reset){
      const arr=reset?slots.slice(0,3).map(i=>i[0]):[0,1,2].map(i=>$("#f8-key"+i).value);
      if(new Set(arr).size<3)return showError("Choose a different shortcut for each position.");
      f().buttons=arr;f().corners=$("#f8-corners").checked;
      if(await persist(null))closeSheet();
    }
    const year=()=>state.annual?state.year:Math.max(2027,D.add(state.start,3).getUTCFullYear());
    function cover(){
      const y=year(),archived=DiaryRefill.isArchived(s,y);
      page("Cover photograph",'<div class="f8-book">'+Notebook6.book(s,y)+'</div><p>Personalise the '+y+' cover in My Diaries, the opening page and About.</p>'+
        (archived?'<p>Reopen this archived year before changing its cover.</p>':
          primary("folio/photo","Choose photograph")+(f().covers[y]?second("removeCover","Remove photograph"):""))+
        entryRow("paperOptions","style","Materials & stitching","Vintage leather, linen, marbled and more"));
    }
    async function changeCover(mode){
      const y=year();
      if(DiaryRefill.isArchived(s,y))return;
      if(mode==="photo"){
        const a=await Android8.capture(request,"photo",showError);
        if(!Notebook7.image(a?.data))return;
        f().covers[y]=a.data;
      }else delete f().covers[y];
      if(await persist(null))cover();
    }
    const fmt=n=>n>=1073741824?(n/1073741824).toFixed(1)+" GB":n>=1048576?(n/1048576).toFixed(1)+" MB":Math.ceil(n/1024)+" KB";
    async function storage(){
      const result=await request({op:"storageInfo"},false);
      if(!result)return;
      const entries=[...items.values()].flat();
      const files=Object.keys(f().clips);
      page("Storage & attachments",group('<h3>'+fmt(result.bytes)+' in your backup</h3>'+
        '<p>'+fmt(result.available)+' available on this phone.</p>'+
        '<p>'+s.pages.length+(s.pages.length===1?" page":" pages")+" · "+files.length+(files.length===1?" paper clip":" paper clips")+" · "+Object.keys(f().covers).length+' cover photos</p>'+
        '<p>Writing and settings use '+fmt(JSON.stringify(s).length)+' of 24 MB of text capacity. Your backup can contain up to 64 MB.</p>')+
        entryRow("backup","backup","Backup & restore","Merge selected entries or pages")+
        (locked()&&files.length?second("showFiles","Unlock to review attachments"):await clipList(entries,files)));
    }
    async function clipList(entries,files){
      if(!files.length)return '<p>No attached files.</p>';
      const deleted=await request({op:"recentlyDeleted"});
      if(!deleted)return "";
      const held=new Set([...(deleted.deleted||[]).map(d=>d.entry.detail?.clip),...entries.map(r=>r.detail?.clip)]);
      return '<h3>Paper clips</h3><p>Only detached files may be removed. Entries in Recently deleted keep their files. Removing a file may affect an earlier undo. Save a backup first.</p>'+
        group(files.map((id,i)=>{
          const c=f().clips[id],entry=entries.find(r=>r.detail?.clip===id);
          const desc=esc(c.name||"Attachment")+" · "+fmt((c.data?.length||0)*.75);
          return entry?entryRow("folio/entry/"+entry.id,"archive",desc,entry.key.replace("/"," · ")):
            held.has(id)?'<p>'+desc+' · Recently deleted</p>':toggle("discard"+i,desc,false);
        }).join(""))+second("purge","Review selected files");
    }
    let removing=[];
    async function purge(commit){
      if(!commit){
        removing=Object.keys(f().clips).filter((id,i)=>$("#f8-discard"+i)?.checked);
        if(!removing.length)return showError("Select a detached file first.");
        return page("Remove detached files?",'<p>Permanently remove '+removing.length+' selected file(s) from this diary?</p>'+primary("folio/purgeNow","Remove selected files"),storage);
      }
      const status=await request({op:"recentlyDeleted"});
      if(!status)return;
      const used=new Set([...status.entries,...(status.deleted||[]).map(d=>d.entry)].map(r=>r.detail?.clip));
      for(const id of removing)if(!used.has(id))delete f().clips[id];
      if(await persist(null))storage();
    }
    // Anchor a stroke in the actual printed day column and half-hour. The
    // same stroke follows scrolling and rotation instead of floating on glass.
    function positions(){
      const box=paper.getBoundingClientRect(), rects=[];
      for(const el of paper.querySelectorAll('rect.grid-slot,rect.hit[data-action$="/priority"]')){
        const [,day,t]=(el.dataset.anchor || el.dataset.action).split("/");
        if(!validDay(day)||!(t==="priority"||/^\d\d:\d\d$/.test(t)))continue;
        const r=el.getBoundingClientRect();
        if(!r.height||!r.width)continue;
        const k=day+"/"+t.replace(":15",":00").replace(":45",":30");
        const prior=rects[rects.length-1];
        if(prior?.id===k){prior.h=r.bottom-box.top-prior.y;continue;}
        rects.push({id:k,x:r.left-box.left,y:r.top-box.top,w:r.width,h:r.height});
      }
      marks=rects;return box;
    }
    function plot(ctx,line,m){
      if(!Array.isArray(line.points)||!line.points.length)return;
      m=Paper9.frame(line,m);
      ctx.beginPath();ctx.strokeStyle=palette[line.pen]||palette[0];
      ctx.lineWidth=line.pen===4?8:2;ctx.globalAlpha=line.pen===4?.4:1;
      ctx.lineCap="round";ctx.lineJoin="round";
      for(let i=0;i<line.points.length;i+=2){
        const x=m.x+line.points[i]*m.w/1000,y=m.y+line.points[i+1]*m.h/1000;
        if(!i)ctx.moveTo(x-.1,y);
        ctx.lineTo(x,y);
      }
      ctx.stroke();ctx.globalAlpha=1;
    }
    function paint(){
      const ctx=canvas.getContext("2d");
      ctx.clearRect(0,0,canvas.width,canvas.height);
      const map=new Map(marks.map(m=>[m.id,m]));
      for(const line of working){
        const r=map.get(line.id);
        if(r)plot(ctx,line,r);
      }
    }
    const monday=()=>key(state.start);
    function draw(){
      if(!f()||state.annual)return;
      const shortcuts=paper.querySelectorAll(".writing-shortcuts [data-action^='writeNow/']");
      shortcuts.forEach((button,i)=>{
        const item=slots.find(x=>x[0]===f().buttons[i]);
        if(!item||button.dataset.action===item[0])return;
        button.dataset.action=item[0];button.setAttribute("aria-label",item[1]);
        button.innerHTML=icon(item[2])+esc(item[1]);
      });
      if(!strokeMode)working=Array.isArray(f().drawings[monday()])?f().drawings[monday()]:[];
      if(!strokeMode&&!working.length)return;
      const box=positions();
      canvas=document.createElement("canvas");
      const dpr=Math.min(3,devicePixelRatio||1);
      canvas.width=Math.round(box.width*dpr);canvas.height=Math.round(box.height*dpr);
      canvas.className="f8-layer";canvas.setAttribute("aria-hidden","true");
      canvas.getContext("2d").scale(dpr,dpr);
      paper.append(canvas);
      paint();
      if(!strokeMode)return;
      canvas.classList.add("f8-edit");
      let current=null;
      function track(e){
        const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
        const at=marks.find(m=>x>=m.x&&x<=m.x+m.w&&y>=m.y&&y<=m.y+m.h);
        if(!at||DiaryRefill.isArchived(s,at.id)){current=null;return;}
        if(pen>=6){
          if(e.type==="pointerdown"){
            const stamp=f().marks[pen-6],group=uid();
            const placed={group,x:Math.round((x-at.x)*1000/at.w),y:Math.round((y-at.y)*1000/at.h)};
            for(const points of stamp.lines)working.push({id:at.id,pen:stamp.pen,points,placed});
            paint();
          }
          return;
        }
        if(pen===5){
          for(let j=working.length-1;j>=0;j--){
            const l=working[j];
            if(l.id!==at.id)continue;
            const r=Paper9.frame(l,at);
            if(l.points.some((v,i)=>i%2===0&&Math.hypot((x-r.x)-v*r.w/1000,(y-r.y)-l.points[i+1]*r.h/1000)<10)){
              erase(j);paint();break;
            }
          }
          return;
        }
        if(!current||current.id!==at.id){
          current={id:at.id,pen,points:[]};working.push(current);
        }
        const point=[Math.round((x-at.x)*1000/at.w),Math.round((y-at.y)*1000/at.h)];
        current.points.push(...point);
        const seg=current.points.slice(-4);
        plot(canvas.getContext("2d"),{pen,points:seg},at);
      }
      canvas.onpointerdown=e=>{if(e.isPrimary){canvas.setPointerCapture(e.pointerId);current=null;track(e);}};
      canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))track(e);};
      canvas.onpointercancel=canvas.onpointerup=()=>{current=null;};
    }
    function ink(){
      const week=monday();
      if(state.annual)return showError("Open a week first to write on its page.");
      if(DiaryRefill.isArchived(s,week))return showError("Reopen this archived diary to make changes.");
      const rows=Array.from({length:7},(_,i)=>D.add(state.start,i)).map(d=>{
        const note=f().margins[key(d)]||"";
        return '<label>'+esc(labelDate(d))+'<input data-margin="'+key(d)+'" value="'+esc(note)+'" maxlength="100" placeholder="Add a margin note"></label>';
      });
      page("Write on this week",'<p>Write inside a day’s Focus box or on the time grid with your finger or stylus. Save before turning the page. A stroke stays with its day and time.</p>'+
        primary("folio/start","Write directly on this week")+second("startSigns","Save notes & open stamps")+'<h3>Margin notes · '+ui.range(state.start)+'</h3>'+
        group(rows.join(""))+primary("folio/saveMargins","Save notes"));
    }
    function saveMargins(){
      for(const el of sheet.querySelectorAll("[data-margin]")){
        const id=el.dataset.margin;
        if(DiaryRefill.isArchived(s,id))continue;
        if(el.value.trim())f().margins[id]=el.value.trim();else delete f().margins[id];
      }
    }
    function erase(i){
      const group=working[i]?.placed?.group;
      if(group)working=working.filter(line=>line.placed?.group!==group);
      else if(i>=0)working.splice(i,1);
    }
    function start(tool=0){
      if(state.annual)return showError("Open a week to place your mark.");
      if(DiaryRefill.isArchived(s,monday()))return showError("Reopen this archived diary to make changes.");
      closeSheet();strokeMode=true;
      working=structuredClone(f().drawings[monday()]||[]);
      const tools=document.createElement("div");
      tools.className="f8-ink";tools.role="toolbar";tools.setAttribute("aria-label","Writing tools");
      tools.innerHTML='<select aria-label="Writing tool">'+["Ocean","Berry","Teal","Violet","Marker","Eraser",...f().marks.map(m=>"Stamp · "+m.name)].map((x,i)=>'<option value="'+i+'">'+esc(x)+'</option>').join("")+'</select>'+
        '<button type="button">Undo</button><button type="button">Cancel</button><button type="button">Save</button>';
      const picker=tools.querySelector("select");
      picker.onchange=e=>pen=+e.target.value;
      picker.selectedIndex=pen=tool;
      const [undo,cancel,save]=tools.querySelectorAll("button");
      undo.onclick=()=>{erase(working.length-1);paint();};
      cancel.onclick=()=>stop();
      save.onclick=()=>finish();
      document.querySelector(".screen").append(tools);
      api.draw();
    }
    function stop(){
      document.querySelector(".f8-ink")?.remove();strokeMode=false;render();
    }
    async function finish(){
      if(!strokeMode)return;
      if(working.length)f().drawings[monday()]=working;
      else delete f().drawings[monday()];
      if(await persist(null,true))stop();
    }
    function margins(){
      if(strokeMode||state.annual)return;
      for(const rect of paper.querySelectorAll('rect[data-action$="/priority"]')){
        const day=rect.dataset.action.split("/")[1],note=f().margins[day];
        if(!note)continue;
        const box=paper.getBoundingClientRect(),r=rect.getBoundingClientRect();
        const flag=document.createElement("button");
        flag.className="f8-margin";flag.type="button";flag.dataset.action="folio/margin/"+day;
        flag.textContent=note;flag.setAttribute("aria-label","Margin note · "+note);
        flag.style.cssText="left:"+(r.left-box.left+2)+"px;top:"+(r.bottom-box.top-20)+"px;max-width:"+Math.max(26,r.width*.53)+"px";
        paper.append(flag);
      }
    }
    async function handle(action){
      const [,kind,id]=action.split("/");
      switch(kind){
        case "refill9":return ui.printRefill();
        case "inside":return stationery.inside();
        case "signs":return stationery.signs();
        case "private":return privacy();
        case "auth":
          if(locked()){if(await unlock())privacy();}
          else if(await request({op:"private8",open:false},false)){
            window.DiaryPrivateOpen=false;
            if(await request({op:"load"})){closeSheet();render();}else location.reload();
          }
          break;
        case "pages":if(await unlock())books.home();break;
        case "entry":{
          const entry=[...items.values()].flat().find(r=>r.id===id);
          if(entry)editor(...entry.key.split("/"),entry);
          break;
        }
        case "shortcuts":return shortcuts();
        case "apply":case "reset":return saveKeys(kind==="reset");
        case "dates":return dates();
        case "saveDates":return saveDates();
        case "cover":return cover();
        case "photo":case "removeCover":return changeCover(kind);
        case "storage":return storage();
        case "showFiles":if(await unlock())storage();break;
        case "purge":case "purgeNow":return purge(kind==="purgeNow");
        case "ink":return ink();
        case "margin":
          page("Margin note · "+esc(id),group("<p>"+esc(f().margins[id])+"</p>")+
            (DiaryRefill.isArchived(s,id)?"":primary("folio/ink","Edit notes")),closeSheet);break;
        case "start":case "startSigns":case "saveMargins":
          saveMargins();
          if(await persist(null,true)){
            if(kind==="start")start();
            else if(kind==="startSigns"){render();stationery.signs();}
            else {closeSheet();render();}
          }break;
      }
    }
    return {handle,unlock,openRow,redact,fields,update,committed,draw(){draw();if(f())margins();},writing:()=>strokeMode,finish};
  }
  function label(r){
    const d=r?.detail;
    return !d?.stamp&&!d?.clip?r:{...r,text:(d.clip?"📎 ":"")+(d.stamp?"["+d.stamp+"] ":"")+r.text};
  }
  return {load,attach,regional,label,palette};
})();
