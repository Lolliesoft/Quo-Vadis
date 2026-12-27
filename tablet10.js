// The layout belongs to this window. It never rewrites the diary or travels in a backup.
globalThis.Tablet10 = (() => {
  const escape = Paper.escape;
  const key = "planmyweek.tablet10";
  const icon = id => '<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
  function attach(api) {
    if (globalThis.DiaryDesktop) return;
    const {state,ui,paper,overlay,render,books,folio,openSheet,closeSheet,sheet} = api;
    const root = document.documentElement, header = document.getElementById("phone-header");
    let prefs;
    try { prefs = JSON.parse(localStorage.getItem(key)); } catch {}
    let view = ["spread","page"].includes(prefs?.view) ? prefs.view : "auto";
    let fold = Number.isInteger(prefs?.fold) && prefs.fold>=40 && prefs.fold<=60 ? prefs.fold : 50;
    let stylus = !!prefs?.stylus;
    let notebook = false, dock, selected;
    new MutationObserver(()=>{
      if (dock) {
        dock.inert = !overlay.hidden || folio.writing();
        if (overlay.hidden) panel();
      }
    }).observe(overlay,{attributes:true,attributeFilter:["hidden"]});
    const canDock = () => innerWidth >= 940;
    const save = () => {
      try { localStorage.setItem(key, JSON.stringify({view,fold,stylus})); } catch {}
    };
    function layout() {
      const wide = innerWidth>=600 && innerHeight>=560;
      root.classList.toggle("tablet10", wide);
      state.tablet = wide;
      const beside = wide && canDock() && notebook;
      root.classList.toggle("t10-dock", beside);
      if (!beside) { dock?.remove(); dock = null; }
      if (!wide) return innerHeight > innerWidth;
      const sideWidth = beside ? Math.max(320, Math.min(420, Math.round(innerWidth*.27))) : 0;
      root.style.setProperty("--t10-width",sideWidth+"px");
      root.style.setProperty("--t10-fold",(state.annual ? 50 : fold)+"%");
      const space = innerWidth - sideWidth;
      // Keep the single-page tabs in narrow split windows. An explicit spread
      // is still possible on an unfolded device in portrait.
      return view === "page" || (view === "auto" && space < 900);
    }
    function options() {
      const choice = (value,label) => '<option value="'+value+'"'+(view===value?" selected":"")+'>'+label+'</option>';
      openSheet("Writing space",
        '<div class="t10-options"><label>Diary layout<select id="t10-view">'+
        choice("auto","Automatic")+choice("spread","Open book")+choice("page","One page at a time")+
        '</select></label><p>Automatic shows both pages together when the diary has room. A narrower window gives each day a wider column.</p>'+
        '<label>Open book · page widths<output id="t10-percent"></output>'+
        '<input id="t10-fold" type="range" min="40" max="60" step="1" value="'+fold+'"></label>'+
        '<div><span>Wider weekend</span><button type="button" id="t10-even">Even</button><span>Wider weekdays</span></div>'+
        '<label class="t10-switch"><input id="t10-stylus" type="checkbox"'+(stylus?" checked":"")+'>Pen only</label>'+
        '<p>Ignore finger and palm touches on drawing surfaces. Use this with an S Pen or another pen that your device recognizes as a stylus.</p>'+
        '<button id="t10-apply" class="q-primary">Apply to this device</button></div>',null,"panel");
      const field = id => sheet.querySelector("#t10-"+id);
      const slider = field("fold");
      slider.oninput = () => { field("percent").value = slider.value+"% / "+(100-slider.value)+"%"; };
      slider.oninput();
      field("even").onclick = () => { slider.value=50; slider.oninput(); };
      field("apply").onclick = () => {
        view = field("view").value;
        fold = +slider.value;
        stylus = field("stylus").checked;
        save(); closeSheet(); render();
      };
    }
    function panel() {
      if (!root.classList.contains("t10-dock")) return;
      // Only ordinary, public pages belong on a persistent reading surface.
      const pages = (ui.settings.pages || []).filter(p=>p?.kind==="notebook" && !p.private &&
        !p.deleted && typeof p.body==="string" && typeof p.id==="string")
        .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned) || b.updated-a.updated);
      const current = pages.find(p=>p.id===selected) || pages[0];
      if (!dock) {
        dock = document.createElement("aside");
        dock.id = "t10-pages";
        dock.setAttribute("aria-label","Notebook beside diary");
        paper.after(dock);
      }
      dock.inert = !overlay.hidden || folio.writing();
      const prior = dock.querySelector("article")?.scrollTop || 0;
      const title = p => escape(p.title || "Untitled page");
      dock.innerHTML = '<div class="t10-shelf"><strong>Notebook</strong><button data-action="nb/new">New page</button>'+
        '<button aria-label="Close notebook" data-t10="dock">'+icon("close")+'</button></div>'+
        (current ? '<select aria-label="Choose a notebook page">'+pages.map((p,i)=>
          '<option value="'+i+'"'+(p===current?" selected":"")+'>'+title(p)+'</option>').join("")+
          '</select><article tabindex="0"><small>'+escape(current.folder||"Notebook")+'</small><h3>'+title(current)+
          '</h3><p>'+escape(current.body)+'</p></article><button id="t10-edit">Open page</button>' :
          '<article><h3>Your notebook</h3><p>Create a page to read alongside this week. Private pages stay in the notebook.</p></article>')+
        '<button data-action="notebook">Browse all pages</button>';
      if (!current) return;
      dock.querySelector("select").onchange = event => {
        selected = pages[event.target.value].id;
        panel(); dock.querySelector("article").scrollTop=0;
      };
      dock.querySelector("article").scrollTop = selected===current.id ? prior : 0;
      selected = current.id;
      dock.querySelector("#t10-edit").onclick = () => books.handle("openPage",current.id);
    }
    function draw() {
      if (!state.tablet) return;
      if (!header.querySelector("[data-t10]")) {
        header.insertAdjacentHTML("beforeend",
          '<button class="t10-control" data-action="today">'+ui.icon("today")+'Today</button>'+
          '<button class="t10-control" data-action="'+(state.annual?"week":"year")+'">'+
            ui.icon(state.annual?"week":"year")+(state.annual?"Week":"Year")+'</button>'+
          (state.annual?"":'<button class="t10-control" data-action="folio/ink">'+icon("edit")+'Write</button>')+
          '<button class="t10-control" data-t10="dock">'+icon("book")+'Notebook</button>'+
          '<button class="t10-control" data-t10="options">'+icon("landscape")+'Layout</button>');
      }
      const toggle = header.querySelector('[data-t10="dock"]');
      if (canDock()) toggle.setAttribute("aria-pressed",String(notebook));
      else toggle.removeAttribute("aria-pressed");
      panel();
      const tools = document.querySelector(".f8-ink");
      if (tools && !tools.querySelector("[data-t10]"))
        tools.insertAdjacentHTML("afterbegin",'<button data-t10="pen" aria-pressed="'+stylus+'">Pen only</button>');
    }
    document.addEventListener("click", e=>{
      const control = e.target.closest("[data-t10]");
      if (!control || !state.tablet || !overlay.hidden) return;
      if (control.dataset.t10==="pen") {
        stylus = !stylus; save();
        control.setAttribute("aria-pressed", String(stylus));
        return;
      }
      if (folio.writing()) return;
      if (control.dataset.t10==="options") return options();
      if (!canDock()) return api.act("notebook");
      notebook = !notebook;
      render();
    });
    // Capture before the existing notebook, stamp and weekly ink handlers.
    // Pointer events let a pen continue drawing while a palm touches the glass.
    let pen = null, lastPen = -Infinity;
    function filter(e) {
      if (e.pointerType==="pen" && e.pointerId===pen && (e.type==="pointerup" || e.type==="pointercancel")) {
        pen=null; lastPen=performance.now();
      }
      if (!state.tablet || !e.target.matches?.("canvas")) return;
      if (e.pointerType==="pen") {
        if (e.type==="pointerdown") pen=e.pointerId;
        lastPen=performance.now();
      } else if (stylus || (e.pointerType==="touch" && (pen!==null || performance.now()-lastPen<400))) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }
    for (const type of ["pointerdown","pointermove","pointerup","pointercancel"])
      document.addEventListener(type,filter,{capture:true,passive:false});
    window.addEventListener("blur",()=>{pen=null;});
    return {layout,draw};
  }
  return {attach};
})();
