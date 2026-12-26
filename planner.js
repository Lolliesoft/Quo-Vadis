(() => {
  const D = DiaryDates, P = Paper;
  const root = document.documentElement, $ = selector => document.querySelector(selector);
  const paper = $("#paper"), overlay = $("#overlay"), sheet = $("#sheet");
  const first = D.monday(D.date(2027,0,1)), last = D.monday(D.date(2027,11,31));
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
  let pending = false, ready = !native;
  function currentPage() {
    const now = new Date();
    // Turn local calendar fields into the UTC-based dates used for drawing the pages.
    const today = D.date(now.getFullYear(), now.getMonth(), now.getDate());
    const monday = D.monday(today);
    if (monday < first) return {start:first, side:0};
    if (monday > last) return {start:last, side:1};
    return {start:monday, side:Number([5,6,0].includes(today.getUTCDay()))};
  }
  let landscapePreference = !initial.has("portrait");
  let mobile = false;
  const state = {
    portrait:false, side:initial.has("right") ? 1 : 0, half:initial.has("second") ? 1 : 0,
    annual:initial.has("year"), samples:initial.has("ink"),
    start:D.date(2027,10,8), h:740,
    read(k) { return edits.get(k) ?? (this.samples ? samples[k] : "") ?? ""; },
    hasDay(id) { return this.days.has(id); },
    isPriority(k) { return items.get(k)?.[0]?.priority; },
    noteItems(k) { return native ? items.get(k) || [] : null; }
  };
  if (native) {
    Object.assign(state, currentPage());
    root.classList.add("native");
  }

  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const button = (id, content, title, extra = "") =>
    `<button type="button" data-action="${id}" aria-label="${title}" ${extra}>${content}</button>`;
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
    const title = annual ? "Anno-Planning 2027" : dateRange();
    const prev = button("prevWeek", icon("prev"), "Previous week", +start <= +first ? "disabled" : "");
    const next = button("nextWeek", icon("next"), "Next week", +start >= +last ? "disabled" : "");
    const more = button("menu", icon("dots"), "Planner menu");
    const active = on => `aria-pressed="${on}"`;
    const jump = annual ? ["week", icon("book") + "Week", "Weekly planner"] :
      ["year", icon("calendar") + "Year", "Anno-Planning 2027"];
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

  function draw() {
    const {width, height} = paper.getBoundingClientRect();
    const {portrait, annual, side, half} = state;
    state.h = Math.max(portrait ? 925 : 660, Math.min(portrait ? 1750 : 910,
      Math.round(height / width * (portrait ? 750 : 1500))));
    state.days = new Set([...(state.samples ? Object.keys(samples) : []), ...edits.keys()]
      .filter(k => state.read(k) && !k.includes("/note")).map(k => k.split("/")[0]));
    paper.innerHTML = (portrait ? [annual ? half : side] : [0,1]).map(n => P.page(state, n)).join("");
    // Preserve natural spacing in short notes and keep long ones inside the column.
    if (paper.querySelector(".hand")) document.fonts.load("24px Pen").then(() => {
      for (const t of paper.querySelectorAll(".hand")) {
        if (t.getComputedTextLength() > Number(t.dataset.width)) t.setAttribute("textLength", t.dataset.width);
      }
    });
  }

  function render() {
    mobile = !!native || matchMedia("(pointer:coarse), (max-width:620px), (max-height:540px)").matches;
    state.portrait = mobile ? innerHeight > innerWidth : !landscapePreference;
    root.classList.toggle("handset", mobile);
    root.classList.toggle("portrait", state.portrait);
    if (!ready) return;
    controls();
    draw();
  }

  function turn(dir) {
    if (state.annual) {
      if (state.portrait) state.half = Math.max(0, Math.min(1, state.half + dir));
      else state.annual = false;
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
  function openSheet(title, body, back) {
    if (overlay.hidden) lastFocus = document.activeElement;
    onDismiss = back;
    overlay.hidden = false;
    sheet.innerHTML = '<h2 id="sheet-title">' + title + button("dismiss", icon("close"), "Close") + "</h2>" + body;
    sheet.scrollTop = 0;
    document.querySelectorAll(".viewer, #paper, #phone-header, #phone-footer").forEach(el => el.inert = true);
    sheet.querySelector("input,textarea,.option,button:last-child")?.focus({preventScroll:true});
  }
  function closeSheet() {
    if (overlay.hidden || pending) return;
    onDismiss = null;
    overlay.hidden = true;
    sheet.replaceChildren();
    document.querySelectorAll("[inert]").forEach(el => el.inert = false);
    if (lastFocus?.isConnected) lastFocus.focus({preventScroll:true});
  }

  function dismiss() {
    if (pending || !ready) return;
    if (onDismiss) onDismiss();
    else closeSheet();
  }

  function showError(message) {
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
  async function request(command) {
    if (pending) return false;
    pending = true;
    sheet.inert = true;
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
    if (!response?.ok || !Array.isArray(response.entries)) {
      showError(response?.error || "The diary didn't respond. Please try again.");
      return false;
    }
    items.clear();
    edits.clear();
    for (const row of response.entries) {
      if (!items.has(row.key)) items.set(row.key, []);
      items.get(row.key).push(row);
      edits.set(row.key, row.text);
    }
    return true;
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
    ready = true;
    closeSheet();
    render();
  }

  const mondayKey = () => D.key(state.start);
  const openItems = () => P.categories.flatMap((_,i) => state.noteItems(mondayKey() + "/note" + i))
    .filter(row => !row.done && !row.carried);
  const nextMonday = () => P.label(D.add(state.start,7));

  async function carry(row) {
    if (state.start >= last) return;
    const change = row ? {op:"carry", key:row.key, id:row.id} : {op:"carryWeek", monday:mondayKey()};
    if (!await request(change)) return;
    state.start = D.add(state.start,7);
    state.side = 1;
    state.annual = false;
    closeSheet();
    render();
  }

  function confirmCarry() {
    const n = openItems().length;
    openSheet("Carry forward", "<p>Copy " + n + (n === 1 ? " unfinished item" : " unfinished items") +
      " into the same sections for the week of " + nextMonday() +
      "? The originals stay on this page.</p>" +
      '<div class="actions">' + button("dismiss", "Cancel", "Cancel") +
      button("confirmCarry", "Carry forward", "Carry forward", 'class="save"') + "</div>", menu);
  }

  function menu() {
    const submenu = state.annual ? button("week", icon("book") + "Weekly planner", "Weekly planner", 'class="option"') :
      button("year", icon("calendar") + "Anno-Planning 2027", "Year planner", 'class="option"');
    if (native) {
      const count = openItems().length;
      let forward = "";
      if (!state.annual) {
        forward = state.start >= last ? "<p>This is the final week of the 2027 diary.</p>" :
          button("carryWeek", icon("next") + "Carry unfinished items forward (" + count + ")",
            "Carry unfinished items forward", 'class="option"' + (count ? "" : " disabled"));
      }
      openSheet(state.annual ? "Anno-Planning 2027" : dateRange(),
        button("today", icon("calendar") + "This week", "This week", 'class="option"') + submenu + forward +
        "<p>Swipe to turn pages. Tap a time to write, or a weekly note to add and check off items.</p>");
      return;
    }
    openSheet(state.annual ? "Anno-Planning 2027" : "Week " + D.week(state.start) + " · " + dateRange(),
      submenu + sampleButton() +
      '<p>Swipe to turn pages. Tap a time, priority or note to write. Tap a mini calendar for the year.</p>' +
      '<p>Sample entries appear on 8–14 November. Changes last until you reload this preview.</p>');
  }

  function noteList(id, slot, scroll = 0) {
    const key = id + "/" + slot;
    const rows = state.noteItems(key);
    if (!rows.length) return closeSheet();
    const title = P.categories[Number(slot[4])] + " · Week " + D.week(pageDate(id));
    openSheet(title, '<div class="item-list"></div>' +
      button("addItem", icon("edit") + "Add item", "Add item", 'class="option"') +
      (state.start >= last ? "<p>This is the final week of the 2027 diary.</p>" :
       "<p>Tap an item to edit it. Next week copies it to " + nextMonday() + " and keeps the original here.</p>"));
    const list = sheet.querySelector(".item-list");
    for (const row of rows) {
      const li = document.createElement("div");
      li.className = "note-item" + (row.done ? " completed" : "");
      const forward = row.carried ? '<span class="forwarded">Carried</span>' :
        row.done || state.start >= last ? "" : '<button class="carry-one">Next week' + icon("next") + '</button>';
      li.innerHTML = '<button class="check-item" role="checkbox" aria-checked="' + row.done +
        '"><span></span></button><button class="edit-item"></button>' + forward;
      const check = li.querySelector(".check-item");
      check.setAttribute("aria-label", (row.done ? "Reopen " : "Complete ") + row.text);
      check.onclick = async () => {
        const saved = await request({op:"save", key, id:row.id, text:row.text, done:!row.done, priority:row.priority});
        if (saved) {
          draw();
          noteList(id, slot, sheet.scrollTop);
        }
      };
      const edit = li.querySelector(".edit-item");
      edit.textContent = row.text;
      edit.onclick = () => editor(id, slot, row);
      const next = li.querySelector(".carry-one");
      if (next) {
        next.setAttribute("aria-label", "Carry " + row.text + " forward to next week");
        next.onclick = () => carry(row);
      }
      list.append(li);
    }
    sheet.querySelector("[data-action=addItem]").onclick = () => editor(id, slot, null);
    sheet.scrollTop = scroll;
  }

  function editor(id, slot, noteRow) {
    const annual = slot === "month", note = slot.startsWith("note");
    let key = id + "/" + slot;
    const hasList = note && native && state.noteItems(key).length > 0;
    if (hasList && noteRow === undefined) return noteList(id, slot);
    const day = annual ? null : pageDate(id);
    const title = annual ? P.months[Number(id.slice(5))-1] + " priority" :
      note ? P.categories[Number(slot[4])] + " · Week " + D.week(day) : P.label(day);
    const fields = note ? '<textarea aria-label="Note" placeholder="Write a note" rows="3" maxlength="240"></textarea>' :
      '<input aria-label="Entry" type="text" placeholder="Write an entry" maxlength="80" autocomplete="off">';
    let selector = "";
    if (!annual && !note) {
      const sunday = day.getUTCDay() === 0;
      const slots = ["priority", ...Array.from({length:sunday ? 12 : 27}, (_,i) => P.time(16+i*(sunday ? 2 : 1)))];
      selector = '<select aria-label="Time or priority">' + slots.map(k =>
        `<option value="${k}" ${k === slot ? "selected" : ""}>${k === "priority" ? "Priority" : k}${state.read(id + "/" + k) ? "  ·  " + P.escape(state.read(id + "/" + k).slice(0,25)) : ""}</option>`
      ).join("") + "</select>";
    }
    const del = native ? button("delete", "Delete", "Delete", 'class="delete" hidden') : "";
    const flag = native && selector ? '<label class="flag"><input id="priority-flag" type="checkbox">Priority</label>' : "";
    openSheet(title, '<form>' + selector + fields + flag +
      '<div class="actions">' + del + button("dismiss", "Cancel", "Cancel") +
      '<button class="save" type="submit">Save</button></div></form>', hasList ? () => noteList(id,slot) : null);
    const field = sheet.querySelector("input,textarea");
    const times = sheet.querySelector("select");
    if (native) {
      const priority = sheet.querySelector("#priority-flag");
      const remove = sheet.querySelector("[data-action=delete]");
      const save = sheet.querySelector(".save");
      let row;
      function slotChanged() {
        row = note ? noteRow : items.get(key)?.[0];
        field.value = row?.text || "";
        if (priority) {
          priority.parentElement.hidden = times.value === "priority";
          priority.checked = !!row?.priority;
        }
        remove.hidden = !row;
        remove.textContent = "Delete";
        save.disabled = !field.value.trim();
      }
      slotChanged();
      field.oninput = () => {
        save.disabled = !field.value.trim();
        remove.textContent = "Delete";
      };
      if (times) times.onchange = () => {
        const newKey = id + "/" + times.value;
        const dirty = field.value !== (row?.text || "") || priority.checked !== !!row?.priority;
        if (dirty && (row || items.has(newKey))) {
          times.value = key.split("/")[1];
          showError("Save or cancel your changes before switching to another entry.");
          return;
        }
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
          remove.textContent = "Confirm delete";
          return;
        }
        if (await request({op:"delete", key, id:row.id})) {
          draw();
          dismiss();
        }
      };
      sheet.querySelector("form").onsubmit = async event => {
        event.preventDefault();
        const text = field.value.trim();
        if (!text || pending) return;
        const command = {op:"save", key, id:row?.id, text, done:!!row?.done,
          priority:annual || times?.value === "priority" || !!priority?.checked};
        if (await request(command)) {
          draw();
          closeSheet();
        }
      };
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

  function act(action) {
    if (pending || (!ready && action !== "retry")) return;
    const [kind, arg, slot] = action.split("/");
    switch (kind) {
      case "edit": return editor(arg, slot);
      case "menu": return menu();
      case "dismiss": return dismiss();
      case "retry": return load();
      case "today": Object.assign(state, currentPage(), {annual:false}); break;
      case "carryWeek": return confirmCarry();
      case "confirmCarry": return carry();
      case "samples":
        state.samples = !state.samples;
        if (state.samples && !state.annual) state.start = D.date(2027,10,8);
        break;
      case "portrait": case "landscape": landscapePreference = kind === "landscape"; break;
      case "year":
        state.annual = true;
        state.half = arg === undefined ? Number(D.add(state.start,3) >= D.date(2027,6,1)) : Number(arg);
        break;
      case "week": state.annual = false; break;
      case "tab": state[state.annual ? "half" : "side"] = Number(arg); break;
      case "prev": case "next": turn(kind === "next" ? 1 : -1); break;
      case "prevWeek": case "nextWeek": {
        const d = D.add(state.start, kind === "nextWeek" ? 7 : -7);
        if (d >= first && d <= last) state.start = d;
        break;
      }
      case "date": {
        const d = pageDate(arg);
        state.start = D.monday(d);
        state.side = Number([0,5,6].includes(d.getUTCDay()));
        state.annual = false;
        break;
      }
      default: return;
    }
    closeSheet();
    render();
  }

  let origin, suppress = 0;
  paper.addEventListener("pointerdown", e => {
    if (e.isPrimary) origin = [e.clientX, e.clientY];
    else origin = null;
  });
  document.addEventListener("pointercancel", () => origin = null);
  document.addEventListener("pointerup", e => {
    if (!origin || !e.isPrimary) return;
    const dx = e.clientX-origin[0], dy = e.clientY-origin[1];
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
    if (el && !el.disabled) act(el.dataset.action);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") return dismiss();
    if (!overlay.hidden || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") act(e.key === "ArrowLeft" ? "prev" : "next");
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".hit")) {
      e.preventDefault();
      act(e.target.dataset.action);
    }
  });
  addEventListener("resize", render);
  if (native) {
    window.diaryBack = () => {
      if (!overlay.hidden && ready) dismiss();
      else if (state.annual) act("week");
      else return false;
      return true;
    };
    load();
  }
  render();
})();
