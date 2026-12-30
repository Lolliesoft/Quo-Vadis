(() => {
  const D = DiaryDates, P = Paper;
  const root = document.documentElement, $ = selector => document.querySelector(selector);
  const paper = $("#paper"), overlay = $("#overlay"), sheet = $("#sheet");
  const first = D.date(2026,11,21), last = D.monday(D.date(2099,11,31));
  const native = globalThis.DiaryNative;
  const initial = new URLSearchParams(native ? "" : location.hash.slice(1));
  const samples = {
    "2027-11-08/priority":"Send proofs",
    "2027-11-08/09:00":"Team meeting",
    "2027-11-08/16:30":"Pick up frames",
    "2027-11-09/12:00":"Lunch · Alex",
    "2027-11-09/18:00":"Yoga",
    "2027-11-10/10:30":"Dentist",
    "2027-11-10/15:00":"Site visit",
    "2027-11-11/14:00":"Review budget",
    "2027-11-12/priority":"Book train",
    "2027-11-12/11:00":"Coffee with Jo",
    "2027-11-12/17:00":"Flowers",
    "2027-11-13/09:30":"Market",
    "2027-11-13/19:00":"Dinner · 7",
    "2027-11-14/10:00":"Brunch",
    "2027-11-14/16:00":"Walk",
    "2027-11-08/note0":"Call the garage",
    "2027-11-08/note1":"Send photos to Ana",
    "2027-11-08/note2":"Pick up dry cleaning\nBuy stamps",
    "2027-11-08/note3":"Look up train times for\nthe weekend.",
    "2027-11/month":"Travel"
  };
  const edits = new Map(), items = new Map();
  let pending = false, ready = !native, queuedReminder;
  function currentPage() {
    const today = D.localDate();
    const monday = D.monday(today);
    if (monday < first) return {start:first, side:0};
    if (monday > last) return {start:last, side:1};
    return {start:monday, side:Number([5,6,0].includes(today.getUTCDay()))};
  }
  let landscapePreference = !initial.has("portrait");
  let mobile = false;
  const state = {
    portrait:false, side:initial.has("right") ? 1 : 0, half:initial.has("second") ? 1 : 0,
    listsCollapsed:false, collapsedSections:new Set([0,1]),
    annual:initial.has("year"), samples:initial.has("ink"),
    year:2027, start:D.date(2027,10,8), h:740,
    read(k) { if (native) return ui.rows(k)[0]?.text || ""; return edits.get(k) ?? (this.samples ? samples[k] : "") ?? ""; },
    hasDay(id) { return this.days.has(id); },
    isPriority(k) { return ui?.rows(k)[0]?.priority; },
    rows(k) { return native ? ui.rows(k) : []; },
    noteItems(k) { return native ? ui.rows(k) : null; },
    priorityItems(k) {
      if (!native) return null;
      const direct=ui.rows(k);
      const extra=k.endsWith("/priority")&&globalThis.Focus16?Focus16.additions(ui.rows,k.slice(0,10)):[];
      const entries=extra.length?direct.concat(extra):direct;
      return entries.some(r=>r.detail?.order!=null) ? entries :
        [...entries].sort((a,b) => Number(!!(a.done || a.carried)) - Number(!!(b.done || b.carried)));
    }
  };
  if (native) {
    Object.assign(state, currentPage());
    root.classList.add("native");
  }

  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const button = (id, content, title, extra = "") =>
    `<button type="button" data-action="${id}" aria-label="${title}" ${extra}>${content}</button>`;
  let migratedCount = null;
  const ui = native && DiaryUI({state, items, request, openSheet, closeSheet, render, sheet, showError,
    first, last, button, editor, revealTime, act, verifiedCount: () => migratedCount});
  const mobileApi = {state,items,request,openSheet,closeSheet,render,sheet,showError,first,last,ui,editor,revealTime,draw,paper,overlay,pressRow,pressMenu};
  const books = native && Notebook6.attach(mobileApi);
  const tools = native && globalThis.AndroidTools?.(mobileApi);
  if (native) ui.planning = Planning6(mobileApi);
  const five = native && DiaryFive(mobileApi);
  const library = native && Library7.attach(mobileApi);
  Object.assign(mobileApi,{books,act,toggleDone});
  const plan8 = native && globalThis.Plan8?.attach(mobileApi);
  const organise9 = native && globalThis.Organise9?.attach(mobileApi);
  const schedule9 = native && globalThis.Schedule9?.attach(mobileApi);
  if (native) mobileApi.schedule9 = schedule9;
  const journal8 = native && globalThis.Journal8?.attach(mobileApi);
  const android8 = native && globalThis.Android8?.attach(mobileApi);
  const folio = native && globalThis.Paper8?.attach(mobileApi);
  if (native) mobileApi.folio = folio;
  const diary9 = native && globalThis.Diary9?.attach(mobileApi);
  const tablet10 = native && globalThis.Tablet10?.attach(mobileApi);
  const desktop10 = native && globalThis.Desktop10?.attach(mobileApi);
  const sync10 = native && globalThis.Sync10?.attach(mobileApi);
  mobileApi.sync10 = sync10;
  const collection13 = native && globalThis.Collection13?.attach(mobileApi);
  const tools13 = native && globalThis.Tools13?.attach(mobileApi);
  mobileApi.tools13=tools13;
  mobileApi.schedule15=native && globalThis.Schedule15?.attach(mobileApi);
  const plan13 = native && globalThis.Plan13?.attach(mobileApi);
  const day12 = native && globalThis.Day12?.attach(mobileApi);
  const organise14 = native && globalThis.Organise14?.attach(mobileApi);
  mobileApi.appointments14 = native && globalThis.Appointments14?.attach(mobileApi);
  mobileApi.diary15=native && globalThis.Diary15?.attach(mobileApi);
  const week14 = native && globalThis.Week14?.attach(mobileApi);
  mobileApi.focus16=native && globalThis.Focus16?.attach(mobileApi);
  mobileApi.canSync11 = () => ready && !pending && !queuedReminder && !state.glasses &&
    !origin && !folio?.writing() && overlay.hidden;
  const sampleButton = () => button("samples", icon("edit")+'Sample entries<i class="toggle"></i>', "Sample entries",
    `class="option" role="switch" aria-checked="${state.samples}"`);
  const pageDate = str => new Date(str + "T00:00:00Z");
  const dateRange = () => {
    const a = state.start, b = D.add(a,6);
    if (a.getUTCFullYear() !== b.getUTCFullYear()) return a.getUTCDate() + " Dec – " + b.getUTCDate() + " Jan " + b.getUTCFullYear();
    const short = d => P.month(d).slice(0,3);
    return (a.getUTCMonth() === b.getUTCMonth()
      ? a.getUTCDate() + "–" + b.getUTCDate() + " " + P.month(a)
      : a.getUTCDate() + " " + short(a) + " – " + b.getUTCDate() + " " + short(b)) + " " + a.getUTCFullYear();
  };

  function controls() {
    const {annual, portrait, start, side, half} = state;
    const title = annual ? "Year in View " + state.year : dateRange();
    if (native) {
      $("#announcement").textContent = title;
      return ui.controls();
    }
    const prev = button("prevWeek", icon("prev"), "Previous week", +start <= +first ? "disabled" : "");
    const next = button("nextWeek", icon("next"), "Next week", +start >= +last ? "disabled" : "");
    const more = button("menu", icon("dots"), "Planner menu");
    const active = on => `aria-pressed="${on}"`;
    const jump = annual ? ["week", icon("book") + "Week", "Weekly planner"] :
      ["year", icon("calendar") + "Year", "Year in View 2027"];
    const tab = (n, txt) => button("tab/" + n, txt, txt, active(n === (annual ? half : side)));

    $("#phone-header").innerHTML = annual ? button("week", icon("prev"), "Back to week") + "<span>" + title + "</span>" + more :
      prev + button("menu", title, "Week " + D.week(start) + " · " + title, 'class="title"') + next + more;
    $("#phone-footer").innerHTML = (annual ? tab(0, "Jan – Jun") + tab(1, "Jul – Dec") :
      tab(0, "Mon – Thu") + tab(1, "Fri – Sun")) + button(...jump);
    if (!native) {
      const date = button("menu", dateRange(), "Planner menu", 'class="range"');
      $("#navigation").innerHTML = (annual ? "" : `<div class="turner">${prev}${date}${next}</div>`) +
        button(jump[0], jump[1] + " planner", jump[2], 'class="jump"');
      for (const role of ["landscape","portrait"]) {
        $('[data-action="' + role + '"]').setAttribute("aria-pressed", portrait === (role === "portrait"));
      }
      $(".top [data-action=samples]").setAttribute("aria-checked", state.samples);
    }
    $("#announcement").textContent = title + (portrait ? " · Page " + ((annual ? half : side)+1) : "");
  }

  // These offsets belong to the week, not to a particular half of the page.
  // Keep them through page turns, edits, hour changes and screen rotation.
  const listOffsets = new Map();
  // Non-empty dates change with an acknowledged transaction. Scrolling the
  // weekly grid should cost the same for one page as for several years.
  let savedDays = new Set();
  let revealAddedList;
  function draw() {
    const {width, height} = paper.getBoundingClientRect();
    state.paperHeight = height;
    const {portrait, annual, side, half} = state;
    state.today = D.localDate();
    state.h = Math.max(portrait ? 925 : 660, Math.min(portrait ? 1750 : 910,
      Math.round(height / width * (portrait ? 750 : 1500))));
    state.days = native ? (annual ? new Set(savedDays) : savedDays) : new Set([...(state.samples ? Object.keys(samples) : []), ...edits.keys()]
      .filter(k => state.read(k) && !k.includes("/note")).map(k => k.split("/")[0]));
    state.indexEvents?.();
    if (annual) ui?.markRepeats(state.days, state.year);
    paper.classList.toggle("weekfold", !annual);
    const prevStack=paper.querySelector(".weekly-stack")?.scrollTop||0;
    week14?.prepare();
    for (const list of paper.querySelectorAll(".list-scroll:not([hidden])")) listOffsets.set(list.dataset.key, list.scrollTop);
    if (revealAddedList) state.collapsedSections.delete(Number(revealAddedList.at(-1)));
    paper.innerHTML = (portrait ? [annual ? half : side] : [0,1]).map(n => P.page(state, n)).join("") +
      (annual ? "" : P.weeklyLists(state));
    organise14?.draw();
    week14?.draw();
    const stack=paper.querySelector(".weekly-stack");
    if (stack) stack.scrollTop=prevStack;
    for (const list of paper.querySelectorAll(".list-scroll:not([hidden])")) {
      const key = list.dataset.key;
      list.scrollTop = key === revealAddedList ? list.scrollHeight : listOffsets.get(key) || 0;
      const height = list.clientHeight;
      if(key===revealAddedList) list.scrollIntoView({block:"nearest"});
      if (height && list.scrollHeight > height) {
        const style = list.parentElement.style;
        style.setProperty("--thumb", 100 * height / list.scrollHeight + "%");
        const track = () => style.setProperty("--shift", 100 * list.scrollTop / height + "%");
        list.addEventListener("scroll", track, {passive:true});
        track();
      }
    }
    revealAddedList = null;
    paper.querySelector(".lists-toggle")?.setAttribute("aria-expanded",String(!state.listsCollapsed));
    DiaryDecor.fit(paper);
    mobileApi.appointments14?.draw();
    five?.afterDraw();
    library?.decorate();
    collection13?.draw();
    folio?.draw();
    tablet10?.draw();
    desktop10?.draw();
  }

  // Keep the corners current across midnight, a suspended WebView and clock changes.
  let dayTimer;
  function refreshDate() {
    clearTimeout(dayTimer);
    if (document.hidden) return;
    if (ready && +state.today !== +D.localDate()) {
      if (ui?.settings.open && overlay.hidden) act("today");
      else draw();
    }
    const midnight = new Date();
    midnight.setHours(24,0,0,0);
    dayTimer = setTimeout(refreshDate, Math.max(1000, midnight - Date.now()));
  }

  function render() {
    mobile = !!native || matchMedia("(pointer:coarse), (max-width:620px), (max-height:540px)").matches;
    state.portrait = mobile ? (desktop10?.layout() ?? tablet10?.layout() ?? (innerHeight > innerWidth)) : !landscapePreference;
    root.classList.toggle("handset", mobile);
    root.classList.toggle("portrait", state.portrait);
    if (!ready) return;
    if (!state.annual) state.year = Math.max(2027,D.add(state.start,3).getUTCFullYear());
    ui?.updatePage();
    if (native && !state.annual) {
      try { localStorage.setItem("lastWeek",D.key(state.start)+"/"+state.side); } catch {}
    }
    controls();
    sync10?.locationChanged();
    draw();
  }

  function turn(dir) {
    if (state.annual) {
      if (state.portrait && [0,1].includes(state.half + dir)) state.half += dir;
      else if (native && state.year + dir >= 2026 && state.year + dir <= 2099) {
        state.year += dir;
        state.half = dir < 0 ? 1 : 0;
      } else if (!native && !state.portrait) state.annual = false;
    } else if (state.portrait && state.side + dir >= 0 && state.side + dir <= 1) {
      state.side += dir;
    } else {
      const d = D.add(state.start, dir * 7);
      if (d < first || d > last) return;
      if (state.portrait) state.side = 1 - state.side;
      state.start = d;
    }
  }

  let lastFocus, onDismiss;
  function openSheet(title, body, back, cls="") {
    ui?.recovery.dismissBar();
    sheet.className = cls;
    overlay.classList.toggle("drawer",cls.includes("navigation"));
    if (overlay.hidden) lastFocus = document.activeElement;
    books?.detachEditor();
    onDismiss = back;
    overlay.hidden = false;
    const dismissButton = button("dismiss", icon(back ? "prev" : "close"), back ? "Back" : "Close");
    sheet.innerHTML = '<h2 id="sheet-title">' + (back && cls ? dismissButton + title : title + dismissButton) + "</h2>" + body;
    sheet.scrollTop = 0;
    document.querySelectorAll(".viewer, #paper, #phone-header, #phone-footer").forEach(el => el.inert = true);
    if (!cls) sheet.querySelector("input,textarea,.option,button:last-child")?.focus({preventScroll:true});
  }
  function closeSheet() {
    if (overlay.hidden || pending) return;
    books?.detachEditor();
    onDismiss = null;
    overlay.hidden = true;
    sheet.replaceChildren();
    sheet.className = "";
    overlay.classList.remove("drawer");
    document.querySelectorAll("[inert]").forEach(el => el.inert = false);
    if (lastFocus?.isConnected) lastFocus.focus({preventScroll:true});
    ui?.recovery.showBar();
    if (queuedReminder) queueMicrotask(followReminder);
  }

  function dismiss() {
    if (pending || !ready) return;
    books?.clearEditor();
    if (onDismiss && !queuedReminder) onDismiss();
    else closeSheet();
  }

  function showError(message) {
    if (overlay.hidden) openSheet("Couldn't save change", "");
    let error = sheet.querySelector("[role=alert]");
    if (!error) {
      error = document.createElement("p");
      error.setAttribute("role", "alert");
      sheet.append(error);
    }
    error.textContent = message;
    error.scrollIntoView({block:"nearest"});
  }

  // Keep the last confirmed snapshot on screen until SQLite acknowledges a write.
  function haptic(kind) {
    if (ui?.settings.haptics) native?.request({op:"haptic",kind}).catch(()=>{});
  }
  async function request(command, storage=true, quiet=false) {
    if (pending) return false;
    pending = true;
    if (!quiet) sheet.inert = true;
    sheet.setAttribute("aria-busy", "true");
    sheet.querySelector("[role=alert]")?.remove();
    let response;
    try {
      response = await native.request(command);
    } catch {
      // Treat bridge interruptions like a failed save. Never retry a write silently.
    } finally {
      sheet.inert = false;
      sheet.removeAttribute("aria-busy");
      pending = false;
    }
    if (!response?.ok || (storage && !Array.isArray(response.entries))) {
      if(!command.background){
        if(command.op==="contact13" && overlay.hidden) openSheet(command.action==="dial"?"Phone":"Email", "");
        showError(response?.error || "The diary didn't respond. Please try again.");
      }
      return false;
    }
    if (!storage) return response;
    if (command.op === "save" && command.done && (command.id || command.seriesId) &&
      ui.rows(command.key).some(row=>!row.done && (command.id ? row.id===command.id : row.seriesId===command.seriesId)))
      haptic("done");
    if (command.op === "review" && command.selection?.some(item=>item.action === "done")) haptic("done");
    folio?.redact(response);
    folio?.committed(command);
    if(command.op!=="load") sync10?.changed();
    ui.recovery.committed(command, response);
    items.clear();
    edits.clear();
    savedDays = new Set();
    for (const row of response.entries) {
      if (!row.key.includes("/note") && row.text) savedDays.add(row.key.slice(0,row.key.indexOf("/")));
      if (!items.has(row.key)) items.set(row.key, []);
      items.get(row.key).push(row);
      edits.set(row.key, row.text);
    }
    ui.rebuild();
    if (command.op === "load") {
      migratedCount = response.migrationVerified ? response.migratedCount : null;
      ui.hydrate(response.prefs);
    }
    return response;
  }

  function reopenPosition() {
    const saved = window.DiaryPosition;
    delete window.DiaryPosition;
    if (!saved) return null;
    try {
      const pos = JSON.parse(saved);
      const start = D.monday(pageDate(pos.week));
      if (!(start >= first && start <= last && Number.isInteger(pos.year) && pos.year >= 2026 && pos.year <= 2099)) return null;
      Object.assign(state, {start, side:Number(pos.side===1), half:Number(pos.half===1),
        year:pos.year, annual:!!pos.annual, listsCollapsed:!!pos.listsCollapsed});
      DiaryDecor.hourOffset(state);
      if (pos.hourStart === null || (Number.isFinite(pos.hourStart) && pos.hourStart >= 5 && pos.hourStart < 24))
        state.hourStart = pos.hourStart;
      return pos;
    } catch { return null; }
  }

  async function load() {
    openSheet("Opening diary", "<p>Reading your entries…</p>");
    sheet.querySelector("[data-action=dismiss]").hidden = true;
    if (!await request({op:"load"})) {
      $("#sheet-title").textContent = "Couldn’t open diary";
      sheet.querySelector("p").remove();
      sheet.insertAdjacentHTML("beforeend", button("retry", "Try again", "Try again", 'class="option"'));
      return;
    }
    const position = reopenPosition();
    if (position) coverHandled = true;
    if (!position && !ui.settings.open) {
      try {
        const [id,side] = localStorage.getItem("lastWeek").split("/");
        const start = D.monday(pageDate(id));
        if (start >= first && start <= last) Object.assign(state, {start, side:Number(side==="1")});
      } catch {}
    }
    ready = true;
    queueMicrotask(() => { if (overlay.hidden && !queuedReminder) books.offerDraft(); });
    closeSheet();
    render();
    if (position?.toMenu && !queuedReminder) ui.menu();
    sync10?.resume(true);
    plan13?.onOpen();
    day12?.onOpen();
  }

  function menu() {
    if (native) return ui.menu();
    const submenu = state.annual ? button("week", icon("book") + "Weekly planner", "Weekly planner", 'class="option"') :
      button("year", icon("calendar") + "Year in View 2027", "Year planner", 'class="option"');
    openSheet(state.annual ? "Year in View 2027" : "Week " + D.week(state.start) + " · " + dateRange(),
      submenu + sampleButton() +
      '<p>Swipe to turn pages. Tap a time, Focus box or note to write. Tap a mini calendar for the year.</p>' +
      '<p>Sample entries appear on 8–14 November. Changes last until you reload this preview.</p>');
  }

  // A notification can arrive before SQLite loads or while another entry is being written.
  function followReminder() {
    if (!ready || !queuedReminder) return;
    if (pending || sheet.querySelector("form, .w13 [data-focus13], .w13 [data-choice13], .w13 [data-action=\"w13/apply\"]")) {
      if (!sheet.querySelector(".waiting-reminder")) {
        sheet.insertAdjacentHTML("beforeend", '<p role="status" class="waiting-reminder">Finish editing to open the reminder.</p>');
      }
      return;
    }
    const key = queuedReminder;
    queuedReminder = null;
    if (/\/due14\d+$/.test(key)) return diary9?.handle("d9/today");
    if (key.endsWith("/planner13")) return plan13?.handle("w13/start/"+key.slice(0,10));
    if (key.endsWith("/brief12")) return day12?.handle("morning");
    if (/\/(money9|digest9)$/.test(key)) return diary9?.handle(key.endsWith("/money9")?"d9/money":"d9/today");
    if (key==="tomorrow8") return plan8?.handle("p8/tomorrow");
    if (key==="habits"||key.startsWith("habits/")) return journal8?.handle("j8/"+key);
    if (key === "backupHealth") return ui.recovery.dispatch("health");
    if (Mobile6.route?.(key,mobileApi,books)) return;
    if (tools?.handle(key) || five?.notification(key)) return;
    if (key === "today") return act("today");
    const [id, slot] = key.split("/");
    if (/^20\d{2}-(0[1-9]|1[0-2])\/month$/.test(key)) {
      state.annual = true;
      state.year = Number(id.slice(0,4));
      state.half = Number(id.slice(5) > 6);
      state.start = D.monday(pageDate(id + "-01"));
    } else {
      if (!/^\d{4}-\d\d-\d\d\/(review|priority|\d\d:\d\d)$/.test(key)) return;
      const day = pageDate(id);
      if (!Number.isFinite(+day) || D.key(day) !== id || day < first || day > D.add(last,6)) return;
      state.annual = false;
      state.start = D.monday(day);
      state.side = Number(slot !== "review" && [0,5,6].includes(day.getUTCDay()));
      if (slot === "review") {
        state.selectedDate = D.key(state.start);
        state.listsCollapsed = false;
        state.reviewWeek = state.selectedDate;
        DiaryDecor.resetHours(state);
      }
      if (slot.includes(":")) revealTime(slot);
    }
    closeSheet();
    render();
    // A review opens the week itself. A stale alert never creates a new entry.
    if (slot !== "review" && ui.rows(key).length) editor(id, slot);
  }

  async function reminderRequest(owner, command) {
    const result = await native.request(command).catch(() => null);
    if (!owner.isConnected) return;
    if (result?.ok) return result;
    showError(result?.error || "Unable to check reminders. Please try again.");
  }

  async function reminders() {
    const trigger = sheet.querySelector('[data-action="reminders"]') || document.querySelector('#desk10 [data-action="reminders"]');
    if (!trigger) return;
    trigger.disabled = true;
    let prefs = await reminderRequest(trigger, {op:"reminders"});
    trigger.disabled = false;
    if (!prefs) return;

    const toggle = (id, label, help) => button(id, '<span>' + label + '<small>' + help +
      '</small></span><i class="toggle"></i>', label, 'class="option" role="switch" aria-checked="' + prefs[id] + '"');
    const leads = [0,5,10,15,30,60].map(min => '<option value="' + min + '">' +
      (min ? min + " min before" : "At start") + "</option>").join("");
    openSheet("Reminders", '<form id="reminders">' +
      toggle("priorities", "Focus reminders", "Daily Focus items, marked appointments and the monthly Focus on the 1st.") +
      toggle("monday", "Monday review", "One alert for your To do, Notes, Phone and Email lists.") +
      '<label>Morning time<input type="time" required name="morning"></label>' +
      '<label>Appointments<select name="lead">' + leads + '</select></label>' +
      '<div class="permissions">' +
        '<div id="blocked" hidden><p></p>' + button("notifications", "Notification settings " + icon("next"), "Notification settings") + '</div>' +
        '<div id="timing" hidden><p>Reminders may arrive late. Allow alarms for precise timing.</p>' +
          button("alarms", "Alarms &amp; reminders " + icon("next"), "Alarms and reminders") + '</div>' +
      '</div><p role="status"></p>' +
      '<div class="actions">' + button("testReminder", "Send test", "Send test notification") +
        button("dismiss", "Cancel", "Cancel") + '<button class="save" type="submit">Save</button></div></form>', menu);
    const form = $("#reminders");
    const find = action => form.querySelector('[data-action="' + action + '"]');
    const enabled = action => find(action).getAttribute("aria-checked") === "true";
    const {morning, lead} = form.elements;
    morning.valueAsNumber = prefs.morningMinutes * 60000;
    lead.value = prefs.leadMinutes;
    const status = form.querySelector('[role="status"]');
    const blocked = $("#blocked"), timing = $("#timing");
    const test = find("testReminder");
    function update() {
      const priorities = enabled("priorities"), monday = enabled("monday");
      morning.disabled = !priorities && !monday;
      lead.disabled = !priorities;
      const blockedPriorities = priorities && prefs.priorityBlocked;
      const blockedMonday = monday && prefs.mondayBlocked;
      blocked.hidden = morning.disabled || (prefs.allowed && !blockedPriorities && !blockedMonday);
      blocked.querySelector("p").textContent = window.DiaryDesktop ? "Enable Windows notifications in Desktop settings." :
        !prefs.allowed || (blockedPriorities && blockedMonday) ?
        "Android notifications are off for PlanMyWeek." : blockedPriorities ?
          "Android is blocking Focus reminders." : "Android is blocking Monday reviews.";
      timing.hidden = morning.disabled || !prefs.allowed || prefs.exact;
      test.hidden = !prefs.allowed || (prefs.priorityBlocked && prefs.mondayBlocked);
    }
    function edited() {
      status.textContent = "";
      form.querySelector("[role=alert]")?.remove();
      find("dismiss").textContent = "Cancel";
      find("dismiss").setAttribute("aria-label", "Cancel");
    }
    form.oninput = edited;
    for (const control of form.querySelectorAll('[role="switch"]')) {
      control.onclick = () => {
        control.setAttribute("aria-checked", !enabled(control.dataset.action));
        edited();
        update();
      };
    }
    // A trip to Android settings must not reset the time or switches in this form.
    form.refreshPermissions = async () => {
      const result = await reminderRequest(form, {op:"reminders"});
      if (result) {
        prefs = result;
        update();
      }
    };
    for (const op of ["notifications", "alarms", "testReminder"]) {
      const control = find(op);
      if (window.DiaryDesktop && op === "notifications") {
        control.onclick = () => desktop10.handle("settings");
        continue;
      }
      control.onclick = async () => {
        status.textContent = "";
        form.querySelector("[role=alert]")?.remove();
        control.disabled = true;
        const result = await reminderRequest(form, {op});
        control.disabled = false;
        if (result && op === "testReminder") status.textContent = "Test sent. Check your notifications.";
      };
    }
    form.onsubmit = async event => {
      event.preventDefault();
      if (pending) return;
      pending = true;
      sheet.inert = true;
      form.querySelector("[role=alert]")?.remove();
      const saved = await reminderRequest(form, {
        op:"setReminders", priorities:enabled("priorities"), monday:enabled("monday"),
        morningMinutes:morning.value ? morning.valueAsNumber / 60000 : prefs.morningMinutes,
        leadMinutes:Number(lead.value)
      });
      pending = false;
      sheet.inert = false;
      if (!saved) return;
      prefs = saved;
      update();
      if (blocked.hidden) return closeSheet();
      status.textContent = window.DiaryDesktop ? "Saved. Turn on Windows notifications to receive your reminders." :
        "Saved. Allow notifications in Android to receive your reminders.";
      find("dismiss").textContent = "Done";
      find("dismiss").setAttribute("aria-label", "Done");
    };
    update();
  }

  async function toggleDone(row) {
    if (row.locked) return folio.unlock();
    const {key, id, text, done, priority} = row;
    if (DiaryRefill.isArchived(ui.settings,key)) {
      const [day,slot]=key.split("/");
      editor(day,slot,row);
      return false;
    }
    if (!await request({op:"save", key, id, seriesId:row.seriesId, text, done:!done, priority})) return false;
    draw();
    if (queuedReminder && overlay.hidden) followReminder();
    return true;
  }

  function itemList(id, slot, scroll = 0) {
    const key = id + "/" + slot;
    const note = slot.startsWith("note");
    const rows = note ? state.noteItems(key) : state.priorityItems(key);
    if (!rows.length) return closeSheet();
    const title = note ? P.escape(globalThis.Organise14?.name(state,+slot[4])||P.categories[Number(slot[4])]) + " · Week " + D.week(pageDate(id)) :
      slot === "month" ? P.months[Number(id.slice(5))-1] + " Focus items" : "Focus items · " + P.label(pageDate(id));
    const add = note ? "Add item" : "Add Focus item";
    const allowCarry = slot !== "month" && state.start < last && ui.settings.forward &&
      ui.settings.forwardGroups[note ? Number(slot[4])+1 : 0];
    const includesLinks=rows.some(r=>r.key!==key);
    const hint = includesLinks ? "Linked items open the original. Uncheck Show in Focus there to remove only the link." :
      allowCarry ? "Carry an unfinished item forward and keep the original here." :
      "Tap an item to edit it. Check the circle when it’s done.";
    openSheet(title, '<div class="item-list"></div>' +
      button("addItem", icon("edit") + add, add, 'class="option"') + "<p>" + hint + "</p>");
    ui.recovery.inlineBar();
    const list = sheet.querySelector(".item-list");
    for (const row of rows) {
      const li = document.createElement("div");
      li.className = "note-item" + (row.done ? " completed" : "");
      if(row.key!==key)li.classList.add("f16-linked");
      const forward = row.carried ? '<span class="forwarded">Carried</span>' :
        row.done || !allowCarry || row.key!==key ? "" : '<button class="carry-one">Carry' + icon("next") + '</button>';
      li.innerHTML = '<button class="check-item" role="checkbox" aria-checked="' + row.done +
        '"><span></span></button><button class="edit-item"></button>' + forward;
      const check = li.querySelector(".check-item");
      check.setAttribute("aria-label", (row.done ? "Reopen " : "Complete ") + row.text);
      check.onclick = async () => {
        if (await toggleDone(row)) itemList(id, slot, sheet.scrollTop);
      };
      const edit = li.querySelector(".edit-item");
      edit.textContent = row.text;
      const destination=Planning6.contactValue(row);
      if(destination){
        const address=document.createElement("small");
        address.className="contact-value13";
        address.textContent=destination;
        edit.append(address);
        edit.insertAdjacentHTML("afterend",Planning6.contactButton(row));
      }
      DiaryWriting.decorate(edit,row,ui.settings);
      if(slot==="priority")mobileApi.focus16?.decorate(edit,row,key);
      if (row.eventKind || row.repeat && row.repeat !== "Never" || row.seriesId) {
        const caption = document.createElement("small");
        caption.className = "q5-caption";
        caption.textContent = [row.eventKind,row.seriesId ? "Repeating" : row.repeat].filter(Boolean).join(" · ");
        edit.append(caption);
      }
      edit.onclick = () => editor(...row.key.split("/"), row);
      const next = li.querySelector(".carry-one");
      if (next) {
        next.setAttribute("aria-label", "Carry " + row.text + " forward to next week");
        next.onclick = () => ui.carryOne(row);
      }
      list.append(li);
    }
    // Reorder original Focus entries without reordering another list or time.
    ui.planning.list(list,includesLinks?rows.filter(r=>r.key===key):rows,key,()=>itemList(id,slot,sheet.scrollTop));
    sheet.querySelector("[data-action=addItem]").onclick = () => editor(id, slot, null);
    sheet.scrollTop = scroll;
  }

  function editor(id, slot, listRow) {
    const annual = slot === "month", note = slot.startsWith("note");
    if (native && !annual && !note) state.selectedDate = id;
    let key = id + "/" + slot;
    const protectedRow = listRow || (native && slot.includes(":") && ui.rows(key)[0]);
    if (protectedRow?.locked) return folio.openRow(protectedRow);
    if (native && DiaryRefill.isArchived(ui.settings, id)) {
      const rows = listRow ? [listRow] : slot==="priority"?state.priorityItems(key):ui.rows(key);
      const label = note ? globalThis.Organise14?.name(state,+slot[4])||P.categories[Number(slot[4])] : annual || slot === "priority" ? "Focus" : slot;
      const body = rows.map(row=>{
        const detail=row.detail||{};
        const lines=[row.eventKind,Planning6.contactValue(row),detail.location,detail.notes,row.duration ? row.duration+" min" : "",
          row.done ? "Completed" : row.carried ? "Carried forward" : ""].filter(Boolean);
        return '<div class="yr6-read"><b>'+P.escape(row.text)+'</b>'+
          lines.map(text=>'<p>'+P.escape(text)+'</p>').join("")+'</div>';
      }).join("");
      openSheet("Archive · "+P.escape(id.slice(0,4)),
        '<div class="q-inner yr6"><h3>'+P.escape(id+" · "+label)+'</h3>'+
        (body||"<p>No entries on this line.</p>")+
        '<p>This diary is read-only. You can reopen it in Year-end refill.</p>'+
        button("refill/year/"+id.slice(0,4),"Year-end refill","Year-end refill",'class="q-secondary"')+
        button("dismiss","Done","Done",'class="q-primary"')+"</div>",null,"panel");
      return;
    }
    const hasList = native && (note || annual || slot === "priority") &&
      (slot==="priority"?state.priorityItems(key):ui.rows(key)).length > 0;
    if (hasList && listRow === undefined) return itemList(id, slot);
    if (native && note && listRow?.key) key = listRow.key;
    const day = annual ? null : pageDate(id);
    const title = annual ? P.months[Number(id.slice(5))-1] + " Focus" :
      note ? P.escape(globalThis.Organise14?.name(state,+slot[4])||P.categories[Number(slot[4])]) + " · Week " + D.week(day) :
      hasList ? "Focus · " + P.label(day) : P.label(day);
    // If the weekly block ran out of room, opening it should reveal the
    // complete title without requiring horizontal scrolling in the editor.
    const longTitle=native && slot.includes(":") && state.read(key).length>26;
    const contact=native && Planning6.contactFor(slot);
    const fields = contact ? '<label class="contact-entry13">Entry<textarea aria-label="Note" placeholder="Write a reminder" rows="2" maxlength="240"></textarea></label>'+
      Planning6.contactField(slot,listRow)+'<label class="contact-done13"><input type="checkbox" id="contact-completed" '+(listRow?.done?'checked':'')+'>Completed</label>' :
      note ? '<textarea aria-label="Note" placeholder="Write a note" rows="3" maxlength="240"></textarea>' :
      longTitle ? '<textarea aria-label="Entry" class="appointment-entry" rows="3" maxlength="80" autocomplete="off"></textarea>' :
      '<input aria-label="Entry" type="text" placeholder="Write an entry" maxlength="80" autocomplete="off">';
    let selector = "";
    if (!annual && !note && !hasList) {
      const slots = ["priority", ...(native ? slot !== "priority" ? [slot] : Planning6.times() : Array.from({length:38}, (_,i) => P.time(10+i)))];
      selector = '<select aria-label="Time or Focus">' + slots.map(k => {
        const target = id + "/" + k;
        const count = k === "priority" && (native?state.priorityItems(target).length:items.get(target)?.length);
        const label = count ? "Focus items (" + count + ")" : k === "priority" ? "Focus" : slots.length === 2 ? "Timed appointment" : k;
        const preview = !count && state.read(target) ? "  ·  " + P.escape(state.read(target).slice(0,25)) : "";
        return `<option value="${k}" ${k === slot ? "selected" : ""}>${label}${preview}</option>`;
      }).join("") + "</select>";
    }
    const del = native ? button("delete", "Delete", "Delete", 'class="delete" hidden') : "";
    const flag = native && selector ? '<label class="flag"><input id="priority-flag" type="checkbox">Show in Focus</label>' : "";
    openSheet(title, '<form>' + selector + fields + flag + (native && selector ? ui.appointmentFields() : "") +
      '<div class="actions">' + del + button("dismiss", "Cancel", "Cancel") +
      '<button class="save" type="submit">Save</button></div></form>', hasList ? () => itemList(id,slot) : null);
    const field = sheet.querySelector("input,textarea");
    const times = sheet.querySelector("select");
    if (native) {
      const priority = sheet.querySelector("#priority-flag");
      const remove = sheet.querySelector("[data-action=delete]");
      const save = sheet.querySelector(".save");
      let row;
      function slotChanged() {
        // Only a timed slot identifies a single item. List edits always use the selected row ID.
        row = times && times.value !== "priority" ? ui.rows(key)[0] : listRow;
        if (times) {
          times.hidden = times.value !== "priority" && (row || slot === "priority");
          ui.setTimeFields(row,day,times.value);
        }
        field.value = row?.text || "";
        five.fields(row, key);
        plan8?.fields(row,key);
        organise9?.fields(row,key);
        folio?.fields(row,key);
        diary9?.fields(row,key);
        mobileApi.appointments14?.fields(row,key,field);
        mobileApi.diary15?.fields(row,key,field);
        mobileApi.focus16?.fields(row,key);
        day12?.history(row,field);
        DiaryWriting.edit(sheet,row,ui.settings);
        if (priority) {
          priority.parentElement.hidden = times.value === "priority";
          priority.checked = !!row?.priority;
        }
        remove.hidden = !row;
        remove.textContent = "Delete";
        save.disabled = !field.value.trim();
      }
      slotChanged();
      tools?.enhance(field);
      field.oninput = () => {
        if(longTitle)field.value=field.value.replace(/[\r\n]+/g," ");
        save.disabled = !field.value.trim();
        remove.textContent = "Delete";
      };
      if (times) times.onchange = () => {
        const newKey = id + "/" + times.value;
        if (ui.rows(newKey).some(r=>r.locked) && times.value!=="priority") {
          times.value=key.split("/")[1];return showError("Open this private entry from the week first.");
        }
        const dirty = field.value !== (row?.text || "") || priority.checked !== !!row?.priority;
        if (dirty && (row || ui.rows(newKey).length)) {
          times.value = key.split("/")[1];
          showError("Save or cancel your changes before switching to another entry.");
          return;
        }
        if (times.value === "priority" && state.priorityItems(newKey).length) return itemList(id, "priority");
        const draft = field.value, marked = priority.checked;
        key = newKey;
        slotChanged();
        if (dirty) {
          field.value = draft;
          priority.checked = marked;
          save.disabled = !draft.trim();
        }
      };
      remove.onclick = async () => {
        if (!row || pending) return;
        if (remove.textContent === "Delete") {
          remove.textContent = row.repeat ? "Delete entire series" : "Confirm delete";
          return;
        }
        if (await request({op:"delete", key, id:row.id, seriesId:row.seriesId})) {
          books.clearEditor();
          draw();
          dismiss();
          day12?.cancelled(row);
        }
      };
      sheet.querySelector("form").onsubmit = async event => {
        event.preventDefault();
        const text = field.value.trim();
        if (!text || pending) return;
        let command = {op:"save", key, id:row?.id, text, done:!!row?.done,
          priority:annual || key.endsWith("/priority") || !!priority?.checked};
        if (times && times.value !== "priority") {
          command = ui.appointmentCommand(command,row);
          if (!command) return;
        }
        command = await five.values({...command, ...DiaryWriting.values(sheet), seriesId:row?.seriesId}, row, event.submitter);
        if (!command) return;
        if (plan8 && !plan8.update(command)) return;
        if (organise9 && !organise9.update(command)) return;
        if (diary9 && !diary9.update(command)) return;
        if (mobileApi.appointments14 && !mobileApi.appointments14.update(command)) return;
        if (mobileApi.diary15 && !mobileApi.diary15.update(command)) return;
        mobileApi.focus16?.update(command);
        if (folio && !await folio.update(command)) return;
        if (await request(command)) {
          books.clearEditor();
          if (note && !row) revealAddedList = key;
          if (command.dest) {
            const [date,time] = command.dest.split("/");
            const target = pageDate(date);
            state.start = D.monday(target);
            state.side = Number([0,5,6].includes(target.getUTCDay()));
            if (time.includes(":")) revealTime(time);
            else if (time.startsWith("note")) {
              state.listsCollapsed=false;
              revealAddedList=command.dest;
            }
          }
          closeSheet();
          render();
          if(!row?.done)mobileApi.diary15?.afterSave(command);
        }
      };
      books.watchEntry(field, () => ({key, original:row || null}));
      field.focus({preventScroll:true});
      return;
    }
    field.value = state.read(key);
    if (times) times.onchange = () => {
      const previous = state.read(key);
      key = id + "/" + times.value;
      if (field.value === previous || state.read(key)) field.value = state.read(key);
    };
    sheet.querySelector("form").onsubmit = event => {
      event.preventDefault();
      edits.set(key, field.value.trim());
      closeSheet();
      draw();
    };
    field.focus({preventScroll:true});
  }

  function revealTime(slot) {
    const t = Number(slot.slice(0,2)) + Number(slot.slice(3))/60;
    const hours = DiaryDecor.visibleHours(state);
    const start = DiaryDecor.hourOffset(state, hours);
    if (t < start || t >= start + hours) {
      DiaryDecor.scrollHours(state,Math.floor(t*2)/2 - start);
    }
  }

  function pressRow(el) {
    const [command,id,slot,ident] = el.dataset.action?.split("/") || [];
    if (!native || !slot || !["edit","openNote"].includes(command)) return;
    const list=ui.rows(id+"/"+slot);
    if (ident) return list.find(r=>String(r.id??"s"+r.seriesId)===ident);
    return list[0];
  }
  function pressMenu(el,row) {
    if (!row || pending || !overlay.hidden) return;
    const [day,slot]=row.key.split("/");
    const group=ui.rows(row.key);
    if (DiaryRefill.isArchived(ui.settings,day)) return editor(day,slot,row);
    if (group.length>1 && el.dataset.action.startsWith("edit/") && !el.dataset.task) {
      openSheet("Choose an item",'<div class="q-inner pm-entry-actions">'+
        group.map((r,i)=>ui.entryRow("pickPress/"+i,"pen",r.text)).join("")+'</div>',null,"panel");
      sheet.querySelectorAll('[data-action^="pickPress/"]').forEach((b,i)=>b.onclick=()=>show(group[i]));
    } else show(row);
    function show(selected) {
      row=selected;
      if (row.locked) return folio.openRow(row);
      const category=row.detail?.category;
      const label=slot==="priority"?"Focus":slot.startsWith("note")?P.categories[+slot[4]]:slot;
      const lines=[
        ["edit","pen",slot.includes(":")?"Edit or reschedule":"Edit entry"],
        ...(mobileApi.focus16&&slot.startsWith("note")&&!row.carried?[["focus16","today",Focus16.shown(row)?"Change Focus day":"Show in Focus"]]:[]),
        ...(schedule9?.movable(row)?[["schedule9","today",slot==="note2"?"Schedule To do":"Move & resize"]]:[]),
        ...(!row.carried?[["done","done",row.done?"Mark unfinished":"Mark complete"]]:[]),
        ...(!row.seriesId?[["pin","bookmark",row.pinned?"Unpin":"Pin to favourites"]]:[]),
        ...(slot.startsWith("note")?[["copy","archive","Duplicate"]]:[]),
        ...(slot.includes(":")?[["contacts","pen","Link a contact"],["invite","year","Share calendar invitation"]]:[]),
        ["day","today","Open Day view"]
      ];
      openSheet("Entry actions",'<div class="q-inner pm-entry-actions"><h3 class="pm-entry-title">'+P.escape(row.text)+
        '</h3><div class="pm-entry-text">'+P.escape([day,label,category].filter(Boolean).join(" · "))+'</div>'+
        lines.map(([a,g,t])=>ui.entryRow("hold/"+a,g,t)).join("")+'</div>',null,"panel");
      for(const button of sheet.querySelectorAll('[data-action^="hold/"]'))button.onclick=async()=>{
        const a=button.dataset.action.slice(5);
        if(a==="focus16")return mobileApi.focus16.choose(row);
        if(a==="schedule9")return schedule9.open(row);
        if(a==="contacts"||a==="invite")return android8.handle("a8/"+a+"/"+(row.id||row.seriesId)+"/"+day);
        if(a==="edit")return editor(day,slot,row);
        if(a==="day")return five.handle("dayView",day);
        const done=a==="done"?await toggleDone(row):await request({
          op:a==="pin"?"pin":"duplicate",key:row.key,id:row.id,seriesId:row.seriesId,
          ...(a==="pin"?{pinned:!row.pinned}:{})
        });
        if(done){closeSheet();draw();}
      };
    }
  }

  function act(action) {
    if (pending || folio?.writing() || (!ready && action !== "retry")) return;
    const [kind, arg, slot, rowId] = action.split("/");
    const oldPage = [+state.start,state.side,state.year,state.half].join("/");
    if (kind === "quickAdd" || kind === "voiceAdd") return tools?.quick(kind === "voiceAdd" ? "voice" : "quick");
    if (kind==="p8") return plan8?.handle(action);
    if (kind==="o14") return organise14?.handle(action);
    if (kind==="s15") return mobileApi.schedule15?.handle(action);
    if (kind==="d15") return mobileApi.diary15?.handle(action);
    if (kind==="focus16") {
      if(arg==="review")return mobileApi.focus16?.review();
      const entry=ui.rows(arg+"/"+slot).find(r=>String(r.id??"s"+r.seriesId)===rowId);
      if(entry)return mobileApi.focus16?.choose(entry);
      return;
    }
    if (kind==="week14") return week14?.handle(action);
    if (kind==="o9") return organise9?.handle(action);
    if (schedule9?.handle(kind)) return;
    if (kind==="j8") return journal8?.handle(action);
    if (kind==="desktop10") return desktop10?.handle(arg);
    if (kind==="day12") return day12?.handle(arg,slot,rowId);
    if (kind==="s10") return sync10?.handle(action);
    if (kind==="d9") return diary9?.handle(action);
    if (kind==="a8") return android8?.handle(action);
    if (kind==="folio") return folio?.handle(action);
    if(kind==="t13")return tools13?.handle(action);
    if(kind==="w13")return plan13?.handle(action);
    if(collection13?.handle(action))return;
    if (library?.handle(kind,arg,slot)) return;
    if (books?.handle(kind,arg,slot)) return;
    if (five?.handle(kind,arg,slot)) return;
    if (ui?.handle(kind,arg,slot)) return;
    switch (kind) {
      case "edit": return editor(arg, slot);
      case "addNote": case "newNote": return editor(arg, slot, null);
      case "contact13": case "openNote": case "checkNote": {
        if (!native) return editor(arg, slot);
        const row = state.noteItems(arg + "/" + slot).find(r => String(r.id ?? "s"+r.seriesId) === rowId);
        if (!row) return;
        if(kind==="contact13"){
          const value=Planning6.contactValue(row);
          if(!value)return;
          const {action}=Planning6.contactFor(slot);
          // Hand off only the selected destination. Do not mark the item done.
          return request({op:"contact13",action,value},false);
        }
        if (kind === "openNote") return editor(arg, slot, row);
        return toggleDone(row);
      }
      case "menu": return menu();
      case "reminders": return reminders();
      case "dismiss": return dismiss();
      case "retry": return load();
      case "now66":
      case "today":
        Object.assign(state, currentPage(), {annual:false,today:D.localDate()});
        state.selectedDate = D.key(state.today);
        DiaryDecor.resetHours(state);
        if (kind === "now66") state.hourStart = Math.max(5, new Date().getHours());
        break;
      case "earlierHours": case "laterHours":
        if (DiaryDecor.scrollHours(state,kind === "earlierHours" ? -3 : 3)) draw();
        return;
      case "toggleSection": {
        const id=Number(arg);
        if (!DiaryDecor.sectionOrder.includes(id)) return;
        const focused = document.activeElement?.matches("[data-week-icon]:focus-visible");
        const closed=state.collapsedSections;
        if(closed.has(id))closed.delete(id); else closed.add(id);
        draw();
        const button=paper.querySelector('[data-week-icon="'+id+'"]');
        if(focused) button?.focus({preventScroll:true});
        button?.closest(".week-list")?.scrollIntoView({block:"nearest"});
        return;
      }
      case "toggleLists": {
        const focused = document.activeElement?.matches(".lists-toggle:focus-visible");
        state.listsCollapsed = !state.listsCollapsed;
        draw();
        if (focused) paper.querySelector(".lists-toggle")?.focus({preventScroll:true});
        return;
      }
      case "samples":
        state.samples = !state.samples;
        if (state.samples && !state.annual) state.start = D.date(2027,10,8);
        break;
      case "portrait": case "landscape": landscapePreference = kind === "landscape"; break;
      case "year": {
        const d = arg ? pageDate(arg) : D.add(state.start,3);
        state.year = Math.min(2099,Math.max(arg ? 2026 : 2027,d.getUTCFullYear()));
        state.half = Number(d.getUTCFullYear() === state.year && d.getUTCMonth() >= 6);
        state.annual = true;
        break;
      }
      case "week": state.annual = false; break;
      case "tab": state[state.annual ? "half" : "side"] = Number(arg); break;
      case "prev": case "next": turn(kind === "next" ? 1 : -1); break;
      case "prevWeek": case "nextWeek": {
        if (state.annual) {
          state.year = Math.min(2099,Math.max(2026,state.year+(kind === "nextWeek" ? 1 : -1)));
          break;
        }
        const d = D.add(state.start, kind === "nextWeek" ? 7 : -7);
        if (d >= first && d <= last) state.start = d;
        break;
      }
      case "date": {
        const d = pageDate(arg);
        if (d < first || d > D.date(2099,11,31)) return;
        state.selectedDate = arg;
        state.start = D.monday(d);
        state.side = Number([0,5,6].includes(d.getUTCDay()));
        state.annual = false;
        break;
      }
      default: return;
    }
    closeSheet();
    render();
    if (native && ["prev","next","prevWeek","nextWeek","tab"].includes(kind) &&
        oldPage !== [+state.start,state.side,state.year,state.half].join("/")) {
      haptic("page");
      DiaryWriting.turn(kind.startsWith("prev") || (kind === "tab" && arg === "0") ? -1 : 1);
    }
  }

  let origin, suppress = 0;
  paper.addEventListener("contextmenu",e=>{
    const el=e.target.closest("[data-action]");
    const row=el && pressRow(el);
    if (!row) return;
    e.preventDefault();
    if (e.pointerType==="touch") return;
    five.cancel();
    origin=null;
    pressMenu(el,row);
  });
  paper.addEventListener("pointerdown", e => {
    if (state.glasses || folio?.writing()) { origin = null; return; }
    const bounds=paper.getBoundingClientRect();
    if (native&&!state.annual&&ui.settings.paper8?.corners&&e.isPrimary&&bounds.bottom-e.clientY<36&&
        (e.clientX-bounds.left<36||bounds.right-e.clientX<36)){
      origin=[e.clientX,e.clientY];origin.corner=e.clientX-bounds.left<36?-1:1;
      paper.setPointerCapture(e.pointerId);return;
    }
    if (e.target.closest(".list-scroll")) {
      origin = null;
      five?.hold(e,()=>{suppress=performance.now()+400;});
      return;
    }
    if (e.isPrimary) {
      five?.hold(e, () => { origin = null; suppress = performance.now() + 400; });
      origin = [e.clientX, e.clientY];
      origin.timed = !!e.target.closest(".hour-slot,.sunday-slot");
      origin.top = DiaryDecor.hourOffset(state);
      origin.height = 25;
      if (origin.timed) {
        const slot = paper.querySelector(".grid-slot");
        if (slot) origin.height = Math.max(17,2*slot.getBoundingClientRect().height);
      }
    }
    else origin = null;
  });
  // A vertical swipe moves the shared time ruler. Horizontal swipes turn pages.
  document.addEventListener("pointermove", e => {
    if (five?.drag(e)) return;
    if (!e.isPrimary || !origin?.timed) return;
    const dy = origin[1] - e.clientY;
    if (!origin.dragging && Math.abs(dy) < Math.max(9,Math.abs(e.clientX - origin[0]))) return;
    if (!origin.dragging) paper.setPointerCapture(e.pointerId);
    origin.dragging = true;
    const target = origin.top + dy / origin.height;
    if (DiaryDecor.scrollHours(state,target - DiaryDecor.hourOffset(state))) draw();
    // Discard excess drag at either edge so reversing direction responds
    // immediately, even without lifting the finger.
    const edge = Math.max(5, Math.min(24 - DiaryDecor.visibleHours(state), target));
    if (target !== edge) {
      origin.top = edge;
      origin[1] = e.clientY;
    }
  });
  paper.addEventListener("wheel", e => {
    if(state.glasses||folio?.writing()) return;
    if (state.annual || !overlay.hidden || e.ctrlKey || !e.deltaY || e.target.closest(".weekly-stack")) return;
    e.preventDefault();
    if (DiaryDecor.scrollHours(state,Math.sign(e.deltaY))) draw();
  }, {passive:false});
  document.addEventListener("pointercancel", () => { origin = null; five?.cancel(); });
  document.addEventListener("pointerup", e => {
    if (five?.drop(e)) { suppress = performance.now() + 250; origin = null; return; }
    if (!origin || !e.isPrimary) return;
    if (origin.dragging) {
      suppress = performance.now() + 250;
      origin = null;
      return;
    }
    const dx = e.clientX-origin[0], dy = e.clientY-origin[1];
    if (origin.corner && dx*origin.corner < -36){suppress=performance.now()+300;act(origin.corner>0?"nextWeek":"prevWeek");origin=null;return;}
    origin = null;
    if (Math.abs(dx) > Math.max(38, paper.clientWidth*.08) && Math.abs(dy) < Math.abs(dx)*.7) {
      suppress = performance.now() + 250;
      act(dx < 0 ? "next" : "prev");
    }
  });
  document.addEventListener("click", e => {
    if (performance.now() < suppress && e.detail) return;
    if (e.target === overlay) return dismiss();
    const el = e.target.closest("[data-action]");
    if (el && week14?.tapFocus(el,e)) return;
    if (el && !el.disabled) act(el.dataset.action);
  });
  document.addEventListener("keydown", e => {
    if (folio?.writing()) {if(e.key==="Escape")folio.finish();return;}
    if (e.key === "Escape") return dismiss();
    if (overlay.hidden && (e.key==="ContextMenu" || (e.shiftKey && e.key==="F10"))) {
      const el=e.target.closest("[data-action]");
      const row=el && pressRow(el);
      if (row) {e.preventDefault();pressMenu(el,row);}
      return;
    }
    if (!overlay.hidden || e.ctrlKey || e.altKey || e.metaKey || e.target.closest(".list-scroll")) return;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (DiaryDecor.scrollHours(state,e.key === "ArrowUp" ? -1 : 1)) draw();
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") act(e.key === "ArrowLeft" ? "prev" : "next");
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".hit")) {
      e.preventDefault();
      act(e.target.dataset.action);
    }
  });
  addEventListener("resize", render);
  document.addEventListener("visibilitychange", refreshDate);
  let coverHandled = false;
  if (native) {
    // A private widget action can finish a To do while the diary is in
    // the background. Refresh the underlying rows without replacing an
    // open editor or discarding typed text. Defer while a save is pending.
    let seenWidgetChange = 0, widgetTimer;
    async function checkWidget(change) {
      if (!change || change === seenWidgetChange) return;
      clearTimeout(widgetTimer);
      if (pending || !ready) {
        widgetTimer = setTimeout(() => checkWidget(change), 250);
        return;
      }
      seenWidgetChange = change;
      if (!await request({op:"load"})) return;
      render();
      if (queuedReminder) followReminder();
    }
    window.diaryResume = change => {
      checkWidget(change);
      sync10?.resume(false);
      refreshDate();
      five.refresh();
      $("#reminders")?.refreshPermissions();
    };
    // Android owns the install marker and signals only after unlocking and
    // handling launch intents. Never replace an open draft or another panel.
    let welcomed = false;
    window.diaryWelcome = () => {
      coverHandled = true;
      if (welcomed || !ready || pending || queuedReminder || !overlay.hidden || items.size) return false;
      welcomed = true;
      ui.recovery.dispatch("welcome");
      return true;
    };
    window.diaryCover = () => {
      if (!ready || coverHandled) return;
      coverHandled = true;
      if (!pending && !queuedReminder && overlay.hidden) ui.everyday.opening();
    };
    window.openReminder = key => {
      coverHandled = true;
      if (sheet.querySelector(".pm-opening")) closeSheet();
      if (typeof key !== "string") return;
      queuedReminder = key;
      followReminder();
    };
    window.diaryBack = () => {
      const warning = document.querySelector(".q6-dialog[open]");
      if (warning) { warning.close("cancel"); return true; }
      if (folio?.writing()) { folio.finish(); return true; }
      if (!overlay.hidden && ready) dismiss();
      else if (state.annual) act("week");
      else return false;
      return true;
    };
    load();
  }
  render();
  refreshDate();
})();
