// The Windows host sets this marker before the shared planner starts.
globalThis.Desktop10 = (() => {
  const esc = text => Paper.escape(String(text ?? ""));
  const $ = q => document.querySelector(q);
  const days = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  let show = () => {}, canBackground = () => !window.DiaryDesktop;

  function attach(api) {
    if (!window.DiaryDesktop) return;
    const {state,ui,act,request,draw,paper,overlay,sheet,openSheet,closeSheet,showError} = api;
    const D = DiaryDates, root = document.documentElement;
    const host = (action,data={}) => DiaryNative.request({op:"desktop10",action,...data});
    root.classList.add("desktop10");
    let fullscreen = false, pin = false, lastPin, copied, hovered, drag, dropped, statusTimer;
    const button = (action,icon,text,tip=text) => '<button type="button" data-action="'+esc(action)+'" title="'+esc(tip)+'" aria-label="'+esc(tip)+'">'+
      (icon ? ui.icon(icon) : "")+(text ? '<span>'+esc(text)+'</span>' : "")+'</button>';
    const nav = [
      ["today","today","Today","Today · Home"],["week","week","Weekly planner"],["year","year","Year in View"],
      ["notebook","bookmark","Notebook","Notebook · Ctrl+B"],["journal","pen","Journal","Daily journal · Ctrl+J"],
      ["scratch","week","Scratchpad"],["p8/projects","folder","Projects"],["d9/money","archive","Money planner"]
    ];
    const tools = [
      ["desktop10/desk","devices10","Desktop tools"],["desktop10/split","bookmark","Split notebook"],
      ["desktop10/sticky","bookmark","Pin weekly lists"],["s10/home","devices10","Sync Centre"],
      ["themes","style","Themes & writing"],["desktop10/settings","sections","Desktop settings"],["menu","menu","All tools"]
    ];
    const shell = document.createElement("div");
    shell.id = "desk10";
    shell.innerHTML =
      '<nav aria-label="Diary navigation"><div class="w10-brand"><i></i><strong>PlanMyWeek</strong></div>'+
      button("desktop10/new","plus","New entry","New entry · Ctrl+N") +
      '<section>'+nav.map(a=>button(...a)).join("")+'</section><section>'+tools.map(a=>button(...a)).join("")+'</section></nav>'+
      '<header>'+button("prevWeek","prev","","Previous week · Alt+Left")+
      '<strong id="w10-range"></strong>'+button("nextWeek","next","","Next week · Alt+Right")+
      '<div></div>'+button("search","search","Search","Search diary · Ctrl+F")+button("pdf","backup","Print","Print · Ctrl+P")+
      button("desktop10/full","year","Full screen","Full screen · F11")+'</header>'+
      '<aside aria-label="Selected day"></aside><div id="w10-status" role="status" hidden></div>';
    document.body.prepend(shell);
    const link = shell.querySelector('nav [data-action="s10/home"]');
    const label = document.createElement("small");
    label.className = "w10-sync";
    link.querySelector("span").append(label);
    function updateLink() {
      const state = root.dataset.sync10 || "";
      label.textContent = state;
      link.title = state ? "Sync Centre · "+state : "Sync Centre";
      link.setAttribute("aria-label",link.title);
    }
    new MutationObserver(updateLink).observe(root,{attributes:true,attributeFilter:["data-sync10"]});
    updateLink();
    const syncModal = () => { shell.inert = !overlay.hidden || !!api.folio?.writing(); };
    new MutationObserver(syncModal).observe(overlay,{attributes:true,attributeFilter:["hidden"]});
    function status(text) {
      const box = $("#w10-status");
      box.textContent = text; box.hidden = false;
      clearTimeout(statusTimer);
      statusTimer = setTimeout(()=>box.hidden=true,3200);
    }
    const dayKey = () => {
      const selected = state.selectedDate || D.key(D.localDate());
      return selected >= D.key(state.start) && selected <= D.key(D.add(state.start,6)) ? selected : D.key(state.start);
    };
    const caption = () => "Week "+D.week(state.start)+" · "+ui.range(state.start);
    // The private text, including the title of an unlocked private entry,
    // never leaves the main window for the topmost list or day preview.
    const visible = row => !row.locked && !row.detail?.private;
    const desk = globalThis.Desktop12?.attach(api,{shell,host,status,visible,caption});
    function details() {
      const key = dayKey(), date = new Date(key+"T00:00:00Z");
      const pick = days.map((name,i)=>{
        const day = D.add(state.start,i), id = D.key(day);
        return '<button data-action="date/'+id+'" aria-pressed="'+(id===key)+'">'+days[i][0]+'<b>'+day.getUTCDate()+'</b></button>';
      }).join("");
      const appointments = Planning6.appointments(key,ui.rows).filter(visible).map(row=>({slot:row.key.slice(11),row}));
      const selected = appointments.map(({slot,row})=>'<button data-action="edit/'+key+'/'+slot+'"><time>'+slot+'</time><span>'+esc(row.text)+'</span></button>').join("");
      const dominant = ui.rows(key+"/priority").filter(visible);
      const label = date.toLocaleDateString("en",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});
      const lines = dominant.map(row=>'<button data-action="edit/'+key+'/priority">'+ui.icon(row.done?"done":"todo")+'<span>'+esc(row.text)+'</span></button>').join("");
      return '<h3>'+esc(label)+'</h3><div class="w10-days">'+pick+'</div><h4>Focus</h4>'+
        (lines || '<p>No items for this day</p>') + button("newNote/"+key+"/priority","plus","Add Focus item") +
        '<h4>Appointments</h4>'+(selected||'<p>Choose a time on the page to write an appointment.</p>')+
        '<h4>Reminders</h4><div id="w10-next"></div>'+button("reminders","bell","Reminder settings");
    }
    let nextCheck = 0, preview = "";
    function reminders(force=false) {
      if (!force && Date.now() < nextCheck) return;
      nextCheck = Date.now()+60000;
      host("upcoming").then(data=>{
        if (!data?.ok) return;
        preview = (data.upcoming||[]).map(ms=>'<p>'+esc(new Date(ms).toLocaleString("en",{weekday:"short",hour:"numeric",minute:"2-digit"}))+'</p>').join("")||'<p>Nothing scheduled</p>';
        if ($("#w10-next")) $("#w10-next").innerHTML = preview;
      });
    }
    function pinData() {
      const key = D.key(state.start);
      const lists = DiaryDecor.sectionOrder.map(n=>ui.rows(key+"/note"+n).filter(visible).map(row=>({
        label:(row.done?"✓  ":n===2?"○  ":"")+row.text.replace(/\s+/g," "),
        target:"openNote/"+row.key+"/"+(row.id??"s"+row.seriesId)
      })));
      const ctx=document.createElement("canvas").getContext("2d");
      const hex=property=>{ctx.fillStyle=getComputedStyle(shell).getPropertyValue(property);return ctx.fillStyle;};
      return {lists,caption:caption(),paper:hex("background-color"),ink:hex("color")};
    }
    function refresh() {
      syncModal();
      desk?.refresh();
      const brand = $(".w10-brand i");
      if (brand.dataset.scheme !== String(ui.settings.scheme)) {
        brand.dataset.scheme = ui.settings.scheme; brand.innerHTML = Notebook6.mark(ui.settings);
      }
      $("#w10-range").textContent = state.annual ? "Year in View · "+state.year : caption();
      for(const el of shell.querySelectorAll('nav [data-action="week"],nav [data-action="year"]'))
        el.setAttribute("aria-current",el.dataset.action===(state.annual?"year":"week")?"page":"false");
      const right=$("#desk10 aside");
      if (right.clientWidth) {
        const content=details();
        if(right.lastContent!==content) {
          right.innerHTML=right.lastContent=content;
          $("#w10-next").innerHTML=preview;
        }
        reminders();
      }
      if (pin) {
        const data = pinData(), packed=JSON.stringify(data);
        if (lastPin!==packed) {
          lastPin=packed;
          host("update",data).then(r=>pin=!!r?.sticky);
        }
      }
    }
    setInterval(()=>{if (!document.hidden && $("#desk10 aside").clientWidth) reminders();},60000);
    async function settings() {
      const r = await host("status");
      if (!r?.ok) return showError("Couldn’t read desktop settings.");
      const field = (id,title,help) => '<label><input type="checkbox" name="'+id+'" '+(r[id]?"checked":"")+'><span>'+title+'<small>'+help+'</small></span></label>';
      openSheet("Desktop settings",'<form id="w10-settings">'+
        field("notifications","Windows notifications",r.remindersHere===false?"Reminders are paused on this PC in Sync Centre.":"Receive discreet reminders while the app is running. Your writing stays hidden.")+
        field("tray","Keep running in the system tray","Close the window to keep automatic sync and reminders active when enabled. Right-click the tray icon to exit.")+
        field("agenda","Show agenda in the tray menu","Include upcoming appointments and today’s unfinished Focus items when the tray is enabled. Private entries stay hidden.")+
        field("capture","Quick capture · Ctrl+Alt+N","Open Quick add from any app while PlanMyWeek is running." +
          (r.capture && !r.registered ? " This shortcut is in use by another app." : ""))+
        field("startup","Launch when I sign in","Start this copy of PlanMyWeek with Windows.")+
        '<button class="save" type="submit">Save settings</button>'+
        '<details><summary>Keyboard and mouse</summary><p>Ctrl+N New entry · Ctrl+S Save · Ctrl+Z Undo<br>Ctrl+F Search · Ctrl+B Notebook · Ctrl+J Journal<br>Home Today · Alt+Left / Right Change week<br>Ctrl+P Print · F11 Focus mode</p>'+
        '<p>Drag an appointment over a week arrow and pause to turn the page. Drop it on a free time to move it. Hold Ctrl when dropping to copy. You can also use Ctrl+C and Ctrl+V while pointing at a time.</p>'+
        '<p>Drop a JPEG, PNG or PDF on an appointment and review it before saving. Scroll the hours with your mouse wheel.</p></details></form>');
      const form=$("#w10-settings");
      form.onsubmit=async e=>{
        e.preventDefault();
        const values=Object.fromEntries([...form.querySelectorAll("input")].map(el=>[el.name,el.checked]));
        const saved=await request({op:"desktop10",action:"save",...values},false);
        if(saved) {desk?.configure(saved);closeSheet();status("Desktop settings saved");}
      };
    }
    async function handle(action) {
      if(action==="desk"||action==="split")return desk?.handle(action);
      if (action==="settings") return settings();
      if (action==="full") {
        const r=await host("fullscreen");
        if (r?.ok) {
          fullscreen=!!r.fullscreen;
          root.classList.toggle("w10-focus",fullscreen);
          api.render();
          if (fullscreen) status("Press F11 to return to your desk");
        }
      }
      if (action==="sticky") {
        const data=pinData();
        const result=await host("sticky",data);
        if(result?.ok){pin=!!result.sticky;lastPin=JSON.stringify(data);}
        else status("Couldn’t open the pinned lists.");
      }
      if(action==="new") api.editor(dayKey(),"priority",null);
    }
    show = target=>{
      if(target==="refresh12")return desk?.refresh(true);
      if (!overlay.hidden || api.folio?.writing()) return;
      if(/^\d{4}-\d\d-\d\d\/planner13$/.test(target))return window.openReminder?.(target);
      if(desk?.show(target))return;
      const destination={newTask:"note2",newNote:"note3",newPhone:"note0",newEmail:"note1"};
      if (Object.hasOwn(destination,target)) act("newNote/"+D.key(state.start)+"/"+destination[target]);
      else if (/^openNote\/\d{4}-\d\d-\d\d\/note[0-3]\/s?\d+$/.test(target)) act(target);
    };

    function slot(el) { return el?.closest(".hour-slot")?.dataset.action?.slice(5); }
    function source(key) {
      const row=ui.rows(key)[0];
      if (!row || !visible(row)) return;
      return {key,id:row.id,seriesId:row.seriesId};
    }
    async function transfer(from,dest,copy) {
      if(!from || !dest || dest===from.key) return;
      const row = ui.rows(from.key).find(r=>visible(r) && r.id===from.id && r.seriesId===from.seriesId);
      if(!row) return status("Open the original appointment again.");
      if(ui.rows(dest).length) return status("That time is already booked.");
      if(DiaryRefill.isArchived(ui.settings,dest.slice(0,10))||(!copy && DiaryRefill.isArchived(ui.settings,from.key.slice(0,10))))
        return status("An archived year is read-only.");
      if(!copy && (row.repeat || row.seriesId)) return status("Open the repeating appointment to choose which dates to move.");
      const command={...from,op:copy?"copy":"save",dest,text:row.text};
      if (!await ui.planning.check(command,row)) return;
      if(await request(command)) {nextCheck=0;draw();ui.recovery.showBar();}
    }
    const editable = () => overlay.hidden && !api.folio?.writing() && !$("dialog[open]");
    canBackground = () => editable() && !drag && !dropped &&
      !document.activeElement?.matches("input,textarea,select,[contenteditable]") &&
      !sheet.hasAttribute("aria-busy");
    paper.addEventListener("pointerover",e=>hovered=slot(e.target));
    paper.addEventListener("pointerleave",()=>hovered=null);
    paper.addEventListener("pointerdown",e=>{
      const key=slot(e.target);
      if (!key || !editable() || e.pointerType!=="mouse" || e.button!==0) return;
      const row=source(key);
      if(!row) return;
      e.stopPropagation();
      drag={row,x:e.clientX,y:e.clientY};
    },true);
    function mark(el) {
      const target=el?.closest(".hour-slot");
      if (dropped!==target) {dropped?.classList.remove("w10-drop");target?.classList.add("w10-drop");dropped=target;}
    }
    // Keep the original row ID across page turns. A drop still uses the usual
    // conflict, repeat, archive and availability checks in transfer().
    let turning=null, turnTimer;
    function turn(arrow) {
      if(arrow===turning)return;
      clearTimeout(turnTimer);
      turning?.classList.remove("w12-turn");
      turning=arrow;
      if(!arrow)return;
      arrow.classList.add("w12-turn");
      turnTimer=setTimeout(()=>{
        if(!drag?.moving || !editable() || !turning)return;
        act(arrow.dataset.action);
        status(caption()+" · Drop on a free time");
      },550);
    }
    document.addEventListener("pointermove",e=>{
      if(!drag || Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6) return;
      drag.moving=true;mark(e.target);
      turn(e.target.closest('#desk10 header [data-action="prevWeek"],#desk10 header [data-action="nextWeek"]'));
    });
    document.addEventListener("pointerup",e=>{
      const old=drag;drag=null;
      if (!old?.moving) return;
      turn(null);mark();
      e.preventDefault();e.stopPropagation();
      if(editable())transfer(old.row,slot(e.target),e.ctrlKey);
    },true);
    function cancelDrag(){turn(null);mark();drag=null;}
    document.addEventListener("pointercancel",cancelDrag);
    window.addEventListener("blur",cancelDrag);
    document.addEventListener("keydown",e=>{
      const k=e.key.toLowerCase();
      if(drag&&k==="escape"){cancelDrag();e.preventDefault();e.stopPropagation();return;}
      let action;
      if (k==="f11") action="desktop10/full";
      else if (e.ctrlKey && k==="s" && !overlay.hidden && !$("dialog[open]")) {
        e.preventDefault();sheet.querySelector('button.save,[data-action="nb/save"]')?.click();return;
      }
      else if (!editable() || e.target.closest("input,textarea,select,[contenteditable]")) return;
      else if (e.altKey && (k==="arrowleft"||k==="arrowright")) action=k==="arrowleft"?"prevWeek":"nextWeek";
      else if (e.ctrlKey && (k==="c" || k==="v")) {
        const key=slot(e.target)||hovered;
        if(!key) return;
        e.preventDefault();
        if(k==="c"){copied=source(key);status(copied?"Appointment copied in PlanMyWeek":"Choose a public appointment.");}
        else if(copied) transfer(copied,key,true);
        return;
      }
      else if(e.ctrlKey) action=({n:"desktop10/new",f:"search",j:"journal",b:"notebook",p:"pdf",z:"safe/reverse"})[k];
      else if(k==="home")action="today";
      if(action) {e.preventDefault();e.stopPropagation();act(action);}
    },true);

    // Pass a validated attachment to the normal editor. It is committed in
    // the same SQLite transaction as the entry, and Cancel discards it.
    document.addEventListener("dragover",e=>{
      e.preventDefault();
      const allowed = editable() && slot(e.target) && e.dataTransfer.types.includes("Files");
      mark(allowed?e.target:null);
      e.dataTransfer.dropEffect=allowed?"copy":"none";
    });
    document.addEventListener("dragleave",e=>{if(!e.relatedTarget)mark();});
    document.addEventListener("drop",async e=>{
      e.preventDefault();mark();
      const key=slot(e.target), files=e.dataTransfer.files;
      if(!editable()||!key) return;
      if(files.length!==1) return status("Drop one photo or PDF on a time.");
      const file=files[0];
      try {
        const clip=await prepare(file);
        if(!editable() || !e.target.isConnected) return;
        if(ui.rows(key).some(r=>!visible(r)))return status("Open a private appointment to attach a file.");
        act("edit/"+key);
        const panel=$("#f8-entry");
        if(!panel?.acceptClip)return;
        panel.acceptClip(clip);
        panel.scrollIntoView({block:"nearest"});
      } catch {status("Choose a JPEG or PNG up to 16 MB, or a PDF up to 4 MB.");}
    });
    return {draw:refresh,handle,layout:()=>false};
  }

  async function prepare(file) {
    if(file.type==="application/pdf" && file.size<=4194304 && await file.slice(0,5).text()==="%PDF-") {
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);
      });
      return {type:file.type,name:file.name.slice(0,180),data};
    }
    if(!["image/jpeg","image/png"].includes(file.type)||file.size>16777216) throw Error();
    const image=await createImageBitmap(file);
    try {
      const scale=Math.min(1,1600/Math.max(image.width,image.height)), canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
      return {type:"image/jpeg",name:file.name.slice(0,172)+".jpg",data:canvas.toDataURL("image/jpeg",.84)};
    } finally {image.close();}
  }
  return {attach,show:target=>show(target),canBackground:()=>canBackground()};
})();
