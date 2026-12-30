// Android sends routes only. Typed, shared and dictated text all use the
// ordinary save flow so a draft is never applied until the user taps Save.
globalThis.AndroidTools = function AndroidTools(api) {
  const { state, request, openSheet, closeSheet, render, sheet, showError, first, last, ui, revealTime } = api;
  const D = DiaryDates, P = Paper;
  const $ = selector => sheet.querySelector(selector);
  const send = (tool, value, minutes) => request({op:"androidTool", tool, value, minutes}, false);
  const action = (tool, label) => '<button type="button" data-tool="' + tool + '">' + label + '</button>';
  const icon = path => '<svg class="q-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>';
  const microphone = icon("M9 5a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 10a7 7 0 0 0 14 0M12 17v5M9 22h6");
  const share = icon("M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8.5 10.5l7-4M8.5 13.5l7 4");
  const map = icon("M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0");

  // Link specific contact details, never a protocol supplied by a third party.
  function contacts(text) {
    const result = new Map();
    const add = (tool, label, value) => result.set(tool + value, {tool, label, value});
    for (const [address] of text.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g))
      add("email", address, address);
    for (const [number] of text.matchAll(/(?:\+?\d[\d. ()-]{5,23}\d)/g)) {
      const clean = number.replace(/[^+\d]/g, "");
      if (/^\+?\d{7,15}$/.test(clean) && !/^\d{4}-\d\d-\d\d$/.test(number)) add("phone", number, clean);
    }
    for (const [address] of text.matchAll(/\b\d{1,6}[A-Za-z]?(?:[- ]\d+)?\s+(?:[\p{L}0-9'’.-]+[ \t]+){1,7}(?:street|st|road|rd|avenue|ave|boulevard|blvd|drive|dr|lane|ln|way|court|ct|place|pl|terrace|terr|parkway|pkwy|circle|cir|crescent|cres|trail|trl|highway|hwy|route|square|sq)\b\.?(?:[ \t]+[NSEW]{1,2}\b)?(?:,\s*[\p{L} .'-]+){0,2}/giu))
      add("map", address, address);
    return [...result.values()];
  }

  async function dictate(field) {
    const answer = await send("voice");
    if (!field.isConnected || !answer?.text) return;
    const value = [field.value.trimEnd(), answer.text].filter(Boolean).join(" ");
    if (field.maxLength > 0 && value.length > field.maxLength)
      return showError("That phrase won’t fit. Dictate a shorter phrase or add a note.");
    field.value = value;
    field.dispatchEvent(new Event("input", {bubbles:true}));
  }

  function enhance(field) {
    if (!field || field.nextElementSibling?.classList.contains("qa-tools")) return;
    api.appointments14?.contactFields(field);
    const bar = document.createElement("div");
    bar.className = "qa-tools";
    bar.innerHTML = action("voice", microphone + "Dictate") + action("share", share + "Share") +
      '<div class="qa-contacts"></div>';
    (field.form?.querySelector(".contact-done13") || field).after(bar);
    const links = bar.lastElementChild, shareButton = bar.querySelector("[data-tool=share]");
    bar.querySelector("[data-tool=voice]").onclick = () => dictate(field);
    shareButton.onclick = () => {
      const date = $("#appointment-date")?.value, time = $("#appointment-time")?.value;
      const context = date && time && !$("#appointment-dest")?.hidden ? date + " · " + time + "\n" : "";
      send("share", context + field.value.trim());
    };
    const update = () => {
      const text = field.value.trim();
      shareButton.disabled = !text;
      links.replaceChildren();
      for (const {tool, value, label} of contacts(text.slice(0, 480))) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.tool = tool;
        button.innerHTML = tool === "map" ? map : DiaryDecor.glyph(tool === "phone" ? 0 : 1, 0);
        button.append(document.createTextNode(label));
        button.setAttribute("aria-label", ({map:"Directions to ",phone:"Dial ",email:"Email "})[tool] + label);
        button.onclick = () => send(tool, value);
        links.append(button);
      }
    };
    field.addEventListener("input", update);
    field.form?.addEventListener("change", update);
    update();
  }

  function visit(key) {
    const [id, slot] = key.split("/");
    const day = new Date((slot === "month" ? id + "-01" : id) + "T00:00:00Z");
    if (!Number.isFinite(+day) || D.monday(day) < first || D.monday(day) > last) return;
    state.start = D.monday(day);
    state.side = Number([0,5,6].includes(day.getUTCDay()));
    state.annual = slot === "month";
    state.year = day.getUTCFullYear();
    state.half = Number(day.getUTCMonth() >= 6);
    if (slot.startsWith("note")) {
      state.listsCollapsed = false;
      state.collapsedSections.delete(Number(slot[4]));
      if (!state.portrait) state.side = 1;
      // Temporarily reveal a hidden destination without changing its switch.
      const mask = DiaryDecor.visibleMask(state.start, ui.settings, state.portrait);
      if (!(mask & (1 << Number(slot[4])))) state.reviewWeek = D.key(state.start);
    }
    if (slot.includes(":")) revealTime(slot);
    render();
  }

  async function quick(from = "quick") {
    const today = D.localDate(), date = today < first || D.monday(today) > last ? state.start : today;
    const shared = from === "shared";
    const choices = [...DiaryDecor.sectionChoices(),["priority","Focus"],["time","Appointment"]];
    openSheet(shared ? "Add from Android" : "Quick add",
      '<form id="qa-add"><textarea aria-label="Entry" placeholder="Write an entry" rows="3"></textarea>' +
      '<button type="button" id="p7-interpret">Read as appointment</button>'+
      '<div id="p7-phrase" class="p7-quick" hidden><p></p><button type="button" id="p7-restore">Restore original wording</button></div>'+
      '<div class="date-time"><label>Save to<select id="qa-type">' +
      choices.map(([key,label]) => '<option value="' + key + '">' +
        P.escape(key.startsWith("note")?globalThis.Organise14?.name(state,+key[4])||label:label) + '</option>').join("") +
      '</select></label><label><span id="qa-when"></span><input id="qa-date" type="date" min="' +
      D.key(first) + '" max="2099-12-31" value="' + D.key(date) + '" required></label></div>' +
      Planning6.contactField("note0")+Planning6.contactField("note1")+
      '<div id="qa-timed" hidden>'+Planning6.clockPanel("qa-time")+
      '<label><input id="qa-urgent" type="checkbox">Focus</label></div>' +
      '<div class="date-time p7-quick" id="p7-quick-time" hidden><label>Duration<select id="p7-quick-length">' +
      Array.from({length:76},(_,i)=>'<option value="'+((i+1)*15)+'">'+((i+1)*15)+' min</option>').join("")+
      '</select></label><label>Remind me<select id="p7-quick-lead"><option value="">No extra reminder</option>'+
      [0,5,10,15,30,60,120,1440,2880,10080].map((m,i)=>'<option value="'+m+'">'+["At start","5 minutes","10 minutes","15 minutes","30 minutes","1 hour","2 hours","1 day","2 days","1 week"][i]+'</option>').join("")+
      '</select></label></div>'+
      '<p role="status"></p><div class="actions"><button type="button" data-action="dismiss">Cancel</button>' +
      '<button class="save" type="submit">Save</button></div></form>');
    const form = $("#qa-add"), field = $("textarea"), day = $("#qa-date"),
      type = $("#qa-type"), time = $("#qa-time"), save = $(".save");
    type.value = shared ? "note3" : from === "dominant" ? "priority" : "note2";
    const now = new Date();
    Planning6.bindClock(time,Planning6.times()[Math.min(75, Math.max(0, Math.ceil((now.getHours()*60 + now.getMinutes())/15)-20))]);
    const note = () => type.value.startsWith("note");
    const picked = () => new Date(day.value + "T00:00:00Z");
    const length=$("#p7-quick-length"),lead=$("#p7-quick-lead");
    let original;
    length.value="30";
    $("#p7-interpret").onclick=()=>{
      const phrase=field.value.trim();
      if(!phrase)return showError("Try Dentist tomorrow at 10 am for one hour.");
      const result=Plan7.parse(phrase,date);
      original={phrase,day:day.value,type:type.value,time:time.value,length:length.value,lead:lead.value};
      $("#p7-phrase p").textContent=phrase+" · "+(result.issue||"Check the details before saving.");
      $("#p7-phrase").hidden=false;
      $("#p7-interpret").hidden=true;
      type.value="time";
      field.value=result.title;
      day.value=result.day;
      time.setClock(result.at);
      Planning6.chooseValue(length,result.duration||"",result.duration+" min");
      if(result.lead!=null&&![...lead.options].some(o=>o.value===String(result.lead)))
        lead.add(new Option(result.lead+" minutes before",String(result.lead)));
      lead.value=result.lead??"";
      field.dispatchEvent(new Event("input",{bubbles:true}));
    };
    $("#p7-restore").onclick=()=>{
      $("#p7-phrase").hidden=true;
      $("#p7-interpret").hidden=false;
      field.value=original.phrase;day.value=original.day;time.setClock(original.time);type.value=original.type;
      length.value=original.length;lead.value=original.lead;original=null;
      field.dispatchEvent(new Event("input",{bubbles:true}));
    };
    const update = () => {
      const limit = note() ? 240 : 80;
      const size = field.value.trim().length;
      $("#qa-timed").hidden = type.value !== "time";
      for(const label of form.querySelectorAll("[data-contact-slot]")){
        label.hidden=label.dataset.contactSlot!==type.value;
        label.querySelector("input").disabled=label.hidden;
      }
      $("#p7-quick-time").hidden=type.value!=="time";
      const timed=type.value==="time";
      const start=time.value?+time.value.slice(0,2)*60+Number(time.value.slice(3)):0;
      if(timed&&start>1410&&+length.value>1440-start)Planning6.chooseValue(length,1440-start,(1440-start)+" min");
      const tooLate=timed&&start+Number(length.value)>1440;
      $("#qa-when").textContent = note() ? "Week containing" : "Date";
      const detail = note() && day.value ? "Week of " + P.label(D.monday(picked())) + " · " : "";
      form.querySelector("p[role=status]").textContent = detail + size + " / " + limit +
        (size > limit ? " · Shorten this entry to save it." : "");
      if(tooLate)form.querySelector("p[role=status]").textContent="Choose a duration ending by midnight.";
      save.disabled = !day.value || !size || size > limit || (timed&&(!time.value||!length.value||tooLate));
    };
    form.oninput = form.onchange = update;
    enhance(field);
    update();
    const draft=globalThis.Week14?.quickDraft(form,field,time,showError,{
      get:()=>original,
      restore:source=>{
        original=source;
        $("#p7-phrase p").textContent=source.phrase+" · Check the details before saving.";
        $("#p7-phrase").hidden=false;
        $("#p7-interpret").hidden=true;
      }
    });
    form.onsubmit = async e => {
      e.preventDefault();
      if (save.disabled || !day.value) return;
      const timed = type.value === "time", slot = timed ? time.value : type.value;
      const key = D.key(note() ? D.monday(picked()) : picked()) + "/" + slot;
      if (timed && ui.rows(key).length) return showError("That time is occupied. Choose another slot.");
      const text = field.value.trim();
      const contact=Planning6.contactFor(slot);
      const value=contact && $("#contact-"+contact.field).value.trim();
      const cmd={op:"save", key, text, createOnly:true,
          ...(value?{detail:{[contact.field]:value}}:{}),
          ...(timed?{duration:Number(length.value),...(lead.value!==""?{detail:{alerts:[Number(lead.value)]}}:{})}:{}),
          priority:slot === "priority" || (timed && $("#qa-urgent").checked)};
      if(timed){
        cmd.dest=key;
        if(!await ui.planning.check(cmd,null))return;
        delete cmd.dest;
      }
      if(!await request(cmd))return;
      draft?.clear();
      closeSheet();
      visit(cmd.key);
    };
    if (shared || from === "voice") {
      // An incoming shortcut starts its own draft. Don't let a late response
      // replace a different draft the user just resumed.
      form.inert=true;
      try{
        if(!shared)return await dictate(field);
        const answer = await send("shared");
        if (!field.isConnected || !answer) return;
        field.value = answer.text || "";
        field.dispatchEvent(new Event("input", {bubbles:true}));
        if (!field.value) showError("No text was shared. Type an entry or share text from another app.");
      }finally{form.inert=false;}
    } else field.focus({preventScroll:true});
  }

  function reminder(mode, source) {
    const alert = /^(\d{4}-\d\d-\d\d)\/alert(\d+)-(\d\d)(\d\d)-\d+$/.exec(source);
    const key = alert ? alert[1] + "/" + alert[3] + ":" + alert[4] : source;
    const rows = ui.rows(key).filter(r => !r.locked && !r.detail?.private && !r.done && !r.carried && !r.eventKind &&
      (alert ? String(r.id ?? r.seriesId) === alert[2] : r.priority));
    if (!rows.length) {
      openSheet("Focus", "<p>No unfinished items remain here.</p>");
      return;
    }
    const done = mode === "done";
    const choices = mode === "tomorrow" ? [[-1,"Tomorrow at the morning reminder time"]] :
      [[10,"10 minutes"],[15,"15 minutes"],[30,"30 minutes"],[60,"1 hour"]];
    openSheet(done ? "Mark done" : "Remind me later",
      '<form id="qa-alert"><p>' + P.escape(key.replace("/", " · ").replace("priority", "Focus").replace("month","Monthly Focus")) +
      '</p><div class="qa-reminders">' + rows.map((r,i) =>
        done ? action(i, '<span>' + P.escape(r.text) + '</span><b>Done</b>') :
          '<div>' + P.escape(r.text) + '</div>').join("") + '</div>' +
      (done ? "" : '<div class="qa-delays">' + choices.map(([m,t]) => action(m,t)).join("") + '</div>') +
      (mode==="snooze"?'<div class="qa-custom"><label>Custom minutes<input type="number" min="1" max="1439" step="1" id="qa-minutes" value="20" inputmode="numeric"></label>'+action("custom","Snooze")+'</div>':"") +
      '<div class="actions"><button type="button" data-action="dismiss">Cancel</button>' +
      action("open", "Open entry") + '</div></form>');
    $("#qa-alert").onsubmit = e => e.preventDefault();
    $("#qa-alert").onclick = async event => {
      const button = event.target.closest("[data-tool]");
      if (!button) return;
      let id = button.dataset.tool;
      if(id==="custom"){
        const minutes=$("#qa-minutes").valueAsNumber;
        if(!Number.isInteger(minutes)||minutes<1||minutes>1439)
          return showError("Choose a delay from 1 to 1,439 minutes.");
        id=String(minutes);
      }
      if (id === "open") {
        closeSheet();
        window.openReminder(key);
      } else if (done) {
        const row = rows[Number(id)];
        if (!await request({op:"save",key,id:row.id,seriesId:row.seriesId,text:row.text,priority:row.priority,done:true})) return;
        visit(key);
        if (rows.length > 1) return reminder(mode, key);
        await send("dismissReminder", source);
        closeSheet();
      } else if (await send("delay", source, Number(id))) {
        const text = id === "-1" ? "tomorrow morning" : "in " + id + " minutes";
        openSheet("Reminder set", '<p role="status">You’ll be reminded ' + text +
          '.</p><div class="actions"><button type="button" class="save" data-action="dismiss">Done</button></div>');
      }
    };
  }

  function handle(key) {
    if (key === "upcoming") {
      Mobile6.showUpcoming(ui, openSheet, closeSheet);
      return true;
    }
    if (["quick","voice","shared","todo","dominant"].includes(key)) {
      quick(key);
      return true;
    }
    const match = /^(done|snooze|tomorrow)\.(\d{4}-\d\d(?:\/month|-\d\d\/(?:priority|\d\d:\d\d|alert\d+-\d{4}-\d+)))$/.exec(key);
    if (!match) return false;
    reminder(match[1], match[2]);
    return true;
  }
  return {quick, enhance, handle};
};
