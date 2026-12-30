// Android recovery controls. Only opaque change tokens and display metadata
// cross this boundary. Passwords, biometric prompts and archives stay native.
globalThis.DiaryRecovery = function createRecovery(api) {
  const { sheet, state, items, request, render, closeSheet, openSheet, menu, settings,
    icon, btn, book, primary, entryRow, toolButton, toolSwitch, recordTitle, showError } = api;
  const esc = Paper.escape;
  const overlay = document.getElementById("overlay");
  const bar = document.createElement("div");
  bar.className = "qr-bar qr-float";
  bar.setAttribute("role", "status");
  bar.hidden = true;
  overlay.before(bar);
  let last, timer, backup, privacy, deleted = [];
  const selected = new Set();
  const count = (n, word = "entry", plural = "entries") => n + " " + (n === 1 ? word : plural);
  const dateTime = ms => new Date(ms).toLocaleString("en-CA", {
    weekday:"short", day:"numeric", month:"short", year:"numeric", hour:"numeric", minute:"2-digit"
  });
  const heading = (symbol, label, note) =>
    '<div class="qr-head">' + (symbol === "book" ? book() : '<i>' + icon(symbol) + '</i>') +
    '<div><h3>' + esc(label) + '</h3><span class="q-caption">' + esc(note) + '</span></div></div>';
  const group = content => '<div class="qr-group">' + content + '</div>';
  const info = (symbol, text) => '<div class="qr-info">' + icon(symbol) + '<span>' + esc(text) + '</span></div>';
  const link = (action, label) => btn("safe/" + action, label, "q-secondary");
  function panel(title, content, parent = menu, preserve = false) {
    const scroll = preserve ? sheet.scrollTop : 0;
    openSheet(title, '<div class="q-inner qr-page">' + content + '</div>', parent, "panel");
    sheet.scrollTop = scroll;
  }

  // Only offer undo after SQLite commits. Changing view or preferences neither
  // invalidates the last entry change nor turns it into an unrelated undo.
  function dismissBar() {
    clearTimeout(timer);
    bar.hidden = true;
    bar.replaceChildren();
  }
  function actionName() { return last.op === "undo" ? "Undo" : "Redo"; }
  function menuAction() {
    if (last?.expires <= Date.now()) last = null;
    return last ? entryRow("safe/reverse", last.op, actionName() + " last change", last.message) : "";
  }
  function barContent() {
    return '<span>' + esc(last.message) + '</span>' +
      btn("safe/reverse", icon(last.op) + actionName()) +
      btn("safe/hide", icon("close"), "", "Dismiss message");
  }
  function showBar() {
    if (!last?.fresh || !overlay.hidden) return;
    last.fresh = false;
    dismissBar();
    bar.innerHTML = barContent();
    bar.hidden = false;
    timer = setTimeout(dismissBar, 8500);
  }
  function inlineBar() {
    if (!last?.fresh) return;
    last.fresh = false;
    sheet.querySelector("h2").insertAdjacentHTML("afterend",
      '<div class="qr-bar" role="status">' + barContent() + '</div>');
  }
  function slotLabel(key) {
    const [day, time] = key.split("/");
    return new Date(day + "T" + time).toLocaleString("en-CA", {
      weekday:"short", hour:"numeric", minute:+time.slice(3) ? "2-digit" : undefined
    });
  }
  function committed(c, result) {
    if (c.op === "load") {
      last = null;
      deleted = [];
      selected.clear();
      dismissBar();
      return;
    }
    if (result.deleted) deleted = result.deleted;
    const token = result.undoToken || result.redoToken;
    if (!token) return;
    const op = result.redoToken ? "redo" : "undo";
    if (c.op === "undo" || c.op === "redo") {
      last = { ...last, token, op, fresh:true,
        message: c.op === "undo" ? last.reversed : last.original };
    } else {
      const row = items.get(c.key)?.find(item => item.id === c.id);
      const title = (c.text || row?.text || "Entry").replace(/\s+/g, " ");
      const short = title.length > 30 ? title.slice(0, 29) + "…" : title;
      let message, reversed = "Change undone";
      const moved = c.dest && c.op === "save" && c.dest !== c.key && c.id &&
        /\/\d\d:\d\d$/.test(c.key) && /\/\d\d:\d\d$/.test(c.dest);
      if (c.op === "delete") {
        message = "“" + short + "” deleted";
        reversed = "Entry restored";
      } else if (moved) {
        message = short + " moved to " + slotLabel(c.dest);
        reversed = "Back on " + slotLabel(c.key);
      } else if (c.op === "save") {
        message = c.done != null && row && row.done !== c.done ? (c.done ? "Marked done" : "Reopened") :
          (c.id || c.seriesId ? "Entry updated" : "Entry added");
      } else if (c.op === "import") message = count(result.changed ?? c.items.length) + " imported";
      else if (c.op === "restoreDeleted") message = count(result.changed ?? c.ids.length) + " restored";
      else if (c.op === "applyTasks") message = count(result.changed ?? c.tasks.length) + " added from template";
      else if (c.op === "copyDates") message = "Dates copied";
      else if (c.op === "freeBooking") message = "Time reserved";
      else if (c.op === "calendarChanges") message = "Calendar changes applied";
      else if (c.op === "routine") message = count(result.changed ?? c.selection.length) + " copied";
      else if (c.op === "pin") message = c.pinned ? "Pinned to search" : "Unpinned";
      else if (c.op === "organise8") message = "Task details saved";
      else if (c.op === "tomorrow8") message = "Tomorrow planned";
      else if (c.op === "schedule15") message = "Schedule saved";
      else if (c.op === "batch15") message = "Selected entries updated";
      else if (c.op === "weekPlan13") message = "Weekly plan saved";
      else if (c.op === "review") message = "Weekly review saved";
      else if (c.op === "copy") message = "Appointment copied";
      else if (c.op === "duplicate") message = "Item duplicated";
      else if (c.op === "reorder") message = "List reordered";
      else if (c.op === "convert") message = "Item moved";
      else message = count(result.changed ?? 1) + " carried forward";
      last = { token, op, message, original:message, reversed, fresh:true,
        from:moved ? c.key : null, to:moved ? c.dest : null };
    }
    last.expires = result.undoExpiresAt;
    showBar();
  }
  async function reverse() {
    if (!last) return;
    if (last.expires <= Date.now()) {
      last = null;
      dismissBar();
      return showError("This change has expired. Deleted entries are available in Recently deleted for 30 days.");
    }
    const { op, token, from, to } = last;
    const inBin = sheet.querySelector(".qr-bin");
    const result = await request({ op, token });
    if (!result) return;
    if (from) {
      const [date, slot] = (op === "undo" ? from : to).split("/");
      const day = new Date(date + "T00:00:00Z");
      state.annual = false;
      state.start = DiaryDates.monday(day);
      state.side = Number([0,5,6].includes(day.getUTCDay()));
      api.revealTime(slot);
    }
    render();
    if (inBin) {
      selected.clear();
      binPage();
    } else closeSheet();
  }

  const available = () => deleted.filter(d => !d.conflict);
  const history15 = globalThis.Recovery15?.attach({...api,panel,heading,group,info,dateTime,openBin,binPage});
  const picked = () => available().filter(d => selected.has(d.id));
  function deletedRow(d, review) {
    const row = d.entry;
    const slot = row.key.split("/")[1];
    const symbol = slot.startsWith("note") ? DiaryDecor.glyph(+slot[4], settings.glyphs[+slot[4]])
      : icon(slot.includes(":") ? "clock" : "today");
    const detail = recordTitle(row.key) + (d.occurrence ? " · One occurrence" : row.repeat ? " · " + row.repeat + " series" : "");
    const label = symbol + '<span><strong>' + esc(row.text) + '</strong>' +
      '<span class="q-caption">' + esc(detail) + '</span>' +
      '<small class="' + (d.daysLeft <= 3 || d.conflict ? "qr-soon" : "") + '">' +
      esc(count(d.daysLeft, "day", "days") + " left" + (d.conflict ? " · " + d.conflict : "")) +
      '</small></span>';
    if (review || d.conflict) return '<div class="q-row">' + label + '</div>';
    const chosen = selected.has(d.id);
    return btn("safe/pick/" + d.id, label + '<i>' + (chosen ? icon("check") : "") + '</i>',
      "q-row qr-item", "", chosen);
  }
  function binPage(preserve = false) {
    const total = available().length, n = picked().length;
    panel("Recently deleted", '<div class="qr-bin">' +
      heading("bin", "Kept for 30 days", "Restore entries to their original dates or weekly lists.") +
      (history15?.binRows()||"") +
      (deleted.length ?
        '<div class="qr-title">' + n + ' selected' +
        (total ? btn("safe/all", n === total ? "Deselect all" : "Select all") : "") + '</div>' +
        group(deleted.map(d => deletedRow(d, false)).join("")) :
        (history15?.binRows() ? "" : info("done", "Nothing to recover. Deleted diary entries will appear here."))) + '</div>' +
      (deleted.length ? toolButton("safe/review", "Review & restore (" + n + ")", n > 0) : link("close", "Back to diary")),
      menu, preserve);
    inlineBar();
  }
  function reviewPage() {
    const rows = picked();
    if (!rows.length) return binPage();
    panel("Restore entries",
      heading("undo", rows.length === 1 ? "Restore this entry?" : "Restore " + rows.length + " entries?",
        "Only the selected items will return to your diary.") +
      group(rows.map(d => deletedRow(d, true)).join("")) +
      info("done", "Existing entries stay in place. Upcoming reminders will be recalculated.") +
      primary("safe/confirm", rows.length === 1 ? "Restore entry" : "Restore entries") +
      link("cancel", "Cancel"), () => binPage());
  }
  async function openBin() {
    if (!await request({ op:"recentlyDeleted" })) return;
    if (history15 && !await history15.readBin()) return;
    selected.clear();
    binPage();
  }
  async function restoreSelected() {
    const ids = picked().map(d => d.id);
    if (!ids.length || !await request({ op:"restoreDeleted", ids })) return;
    selected.clear();
    render();
    binPage();
  }

  const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  const select = (name, symbol, label, order, current) =>
    '<label class="q-row">' + icon(symbol) + '<span>' + label + '</span><select aria-label="' +
    label + '" data-safe="' + name + '">' + order.map(([value, text]) =>
      '<option value="' + value + '"' + (current === value ? " selected" : "") + '>' + text + '</option>'
    ).join("") + '</select></label>';
  const timeValue = minutes => String(Math.floor(minutes / 60)).padStart(2,"0") + ":" + String(minutes % 60).padStart(2,"0");
  const historyLabel = file => dateTime(file.when) + " · " + count(file.count);
  const help = DiaryHelp({ ...api, panel, group, info, heading, link, count, dateTime,
    select, historyLabel, backupRequest, autoPage, historyPage, getBackup: () => backup });
  function autoPage(message = "", preserve = false) {
    const b = backup, latest = b.history[0];
    const daily = '<div class="q-segments">' +
      btn("safe/daily", "Daily", "", "", !b.weekly) + btn("safe/weekly", "Weekly", "", "", b.weekly) + '</div>';
    const frequency = b.weekly ? select("weekday","today","Day of the week", days.map((d,i)=>[i,d]), b.weekday) : "";
    const schedule = b.enabled && b.next ? "Next around " + dateTime(b.next)
      : b.enabled ? "Waiting for the next backup" : "Turn on to schedule encrypted copies";
    panel("Automatic backups",
      heading("book", message || (latest ? "Last backup" : "Protect your diary"),
        latest ? historyLabel(latest) : "Choose a folder and password when you start.") +
      (b.warning ? '<div class="qr-warning" role="status">' + esc(b.warning) + '</div>' : "") +
      group(entryRow("safe/health", "done", "Backup health", "Verify copies and manage alerts")) +
      group(toolSwitch("safe/enabled", "Automatic backups", b.enabled, schedule)) +
      daily + group(frequency +
        '<label class="q-row">' + icon("clock") + '<span>Backup time</span>' +
        '<input aria-label="Backup time" type="time" data-safe="minutes" value="' + timeValue(b.minutes) + '"></label>' +
        entryRow("safe/folder", "folder", "Backup folder", b.folder || "Choose folder") +
        select("keep", "undo", "Keep backups", [3,7,14].map(n=>[n,"Last " + n + " copies"]), b.keep) +
        entryRow("safe/password", "lock", "Backup password", b.password ? "Change password for future copies" : "Set password")) +
      info("lock", "Includes all diary years, lists and settings. Keep your password to recover these copies.") +
      link("history", icon("undo") + "Backup history") +
      primary("safe/now", icon("archive") + "Back up now"), menu, preserve);
  }
  function historyPage() {
    const files = backup.history;
    panel("Backup history",
      info("folder", backup.folder || "No backup folder selected") +
      '<div class="qr-title">Saved copies<span>' + count(files.length, "backup", "backups") + '</span></div>' +
      (files.length ? group(files.map((x,i) => '<div class="qh-file">' +
        entryRow("safe/file/" + i, i ? "archive" : "done", dateTime(x.when),
          count(x.count) + (x.manual ? " · Manual" : " · Automatic") + (i ? "" : " · Latest")) +
        btn("safe/checkFile/" + i, "Verify", "q-textact", "Verify " + dateTime(x.when)) + '</div>').join(""))
        : info("archive","No backups yet. Use Back up now to save your first copy.")) +
      info("lock", "Verify checks a file without restoring. Tap its date to review a restore.") +
      link("verifyOpen", "Verify another encrypted file") +
      link("open", "Open encrypted backup") + link("bin", "Recover individual entries"), () => autoPage());
  }
  async function backupRequest(action, fields = {}, target = "") {
    const r = await request({ op:"autoBackup", action, ...fields }, false);
    if (!r) return false;
    backup = r;
    if (r.restored) {
      if (!await request({ op:"load" })) return false;
      render();
      panel("Diary restored", heading("done", "Diary restored", "Future reminders have been recalculated.") +
        primary("safe/close", "Back to diary"), menu);
    } else if (target) help.result(target, r, action);
    else autoPage(action === "now" ? "Backup saved" : "", action === "save");
    return true;
  }
  function lockPage(preserve = false) {
    const p = privacy;
    panel("Fingerprint lock",
      heading("finger", p.enabled ? "Diary lock is on" : "Diary lock is off",
        p.available ? "Unlock with your fingerprint or your phone’s screen lock." :
        "Set up a secure screen lock on Android 11 or newer to use this feature.") +
      group(toolSwitch("safe/fingerprint", "Use fingerprint", p.enabled, "Use Android to confirm it’s you", !p.available && !p.enabled) +
        (p.enabled ? select("delay","clock","Lock after leaving",
          [[0,"Immediately"],[60,"After 1 minute"],[300,"After 5 minutes"],[900,"After 15 minutes"]], p.delay) : "")) +
      (p.enabled ? '<div class="qr-title">Outside the diary</div>' +
        group(toolSwitch("safe/hide", "Hide reminder details", p.hide, "Show a general reminder instead of entry text") +
          toolSwitch("safe/widget", "Private widget", p.widget || settings.widgetPrivate,
            settings.widgetPrivate ? "Already hidden in Android widgets" : "Show counts only on the home screen", settings.widgetPrivate))
        : "") +
      info("lock", "Android handles authentication. The diary never receives your fingerprint.") +
      (p.enabled ? primary("safe/lockNow", icon("lock") + "Lock diary now") : link("close","Back to diary")),
      menu, preserve);
  }
  async function lockRequest(patch) {
    const { enabled, delay, hide, widget } = privacy || {};
    const r = await request(patch ? { op:"setLock", enabled, delay, hide, widget, ...patch } : { op:"lockSettings" }, false);
    if (!r) return false;
    privacy = r;
    lockPage(!!patch);
    return true;
  }
  function change(el) {
    const name = el.dataset.safe || (el.dataset.feature?.startsWith("safe/") && el.dataset.feature.slice(5));
    if (!name) return false;
    const toggle = el.type === "checkbox";
    const value = toggle ? el.checked : name === "minutes" ? el.valueAsNumber / 60000 : +el.value;
    const lock = ["fingerprint","hide","widget","delay"].includes(name);
    const field = name === "fingerprint" ? "enabled" : name;
    // Native pickers and authentication may be cancelled. Keep the last
    // confirmed value visible until the settings have actually been saved.
    const old = (lock ? privacy : backup)[field];
    if (toggle) el.checked = old;
    else el.value = name === "minutes" ? timeValue(old) : old;
    if (toggle || Number.isInteger(value)) {
      const save = field === "notifyFailure" || field === "remindAfter"
        ? backupRequest("alerts", { [field]:value }, sheet.querySelector(".qh-preview") ? "alerts" : "health")
        : lock ? lockRequest({ [field]:value }) : backupRequest("save", { [field]:value });
      save.catch(() => showError("Could not change this setting. Please try again."));
    }
    return true;
  }
  async function dispatch(action, index) {
    switch (action) {
      case "history15": return history15.home();
      case "bin15": return history15.confirmBin(index);
      case "close": return closeSheet();
      case "hide": dismissBar(); sheet.querySelector(".qr-bar")?.remove(); return;
      case "reverse": return reverse();
      case "bin": return openBin();
      case "pick":
        if (selected.has(index)) selected.delete(index);
        else selected.add(index);
        return binPage(true);
      case "all":
        if (selected.size === available().length) selected.clear();
        else for (const d of available()) selected.add(d.id);
        return binPage(true);
      case "review": return reviewPage();
      case "cancel": return binPage();
      case "confirm": return restoreSelected();
      case "auto": return backupRequest("status");
      case "weekly": case "daily": return backupRequest("save",{weekly:action === "weekly"});
      case "history": return historyPage();
      case "file": return backupRequest("restore",{id:backup.history[+index].id});
      case "now": case "folder": case "password": case "open": return backupRequest(action);
      case "lock": return lockRequest();
      case "lockNow": return request({ op:"lockNow" }, false);
      default: return help.dispatch(action, index);
    }
  }
  return { dispatch, committed, menuAction, inlineBar, showBar, dismissBar, change };
};
