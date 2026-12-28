// Android home-screen choices travel with the diary. Native lock settings
// remain device-only and always take precedence over these preferences.
globalThis.Mobile6 = (() => {
  const modes = ["Today", "This week", "Dominant", "To do", "Upcoming", "Notebook", "Shopping", "Countdown"];
  const topics = [["appointment","Appointments"],["dominant","Focus items & follow-ups"],["event","Special dates"],
    ["monday","Monday lists"],["weekly","Weekly review"],["briefing","Morning briefing"],
    ["evening","Evening review"],["journal","Daily journal"]];
  const daily = [["briefing","Morning briefing",450],["evening","Evening review",1140],["journal","Daily journal",1260]];
  const targets = {Notebook:"widgetNotebook", Shopping:"widgetShopping", Countdown:"widgetCount"};
  const safeId = id => typeof id === "string" && /^[\w-]{1,90}$/.test(id);
  const sounds = [["system","System default"], ["soft_chime","Soft chime"], ["fountain_pen","Fountain pen"],
    ["morning_bells","Morning bells"], ["silent","Silent"]];
  const flags = ["quietHours", "vibrate", "ongoingAlert", "alertsPrivate", "dominantBadge", "haptics"];
  const defaults = { quietHours:false, vibrate:true, ongoingAlert:false, alertsPrivate:false,
    dominantBadge:false, haptics:false, quietFrom:1320, quietUntil:420, alertSound:"system" };

  function load(settings, prefs) {
    for (const name of flags)
      settings[name] = typeof prefs[name] === "boolean" ? prefs[name] : defaults[name];
    for (const name of ["quietFrom","quietUntil"])
      settings[name] = Number.isInteger(prefs[name]) && prefs[name] >= 0 && prefs[name] < 1440 ?
        prefs[name] : defaults[name];
    settings.alertSound = sounds.some(([id]) => id === prefs.alertSound) ? prefs.alertSound : "system";
    settings.widget = modes.includes(prefs.widget) ? prefs.widget : "Today";
    if (typeof prefs.widgetRevision==="string" && prefs.widgetRevision.length===32)
      settings.widgetRevision=prefs.widgetRevision;
    else delete settings.widgetRevision;
    for (const prop of Object.values(targets))
      settings[prop] = safeId(prefs[prop]) ? prefs[prop] : "";
    const a = prefs.alerts7 || {}, out = {sounds:{},mute:[]};
    for (const [id] of topics) {
      if (sounds.some(([v])=>v===a.sounds?.[id])) out.sounds[id]=a.sounds[id];
      if (Array.isArray(a.mute) && a.mute.includes(id)) out.mute.push(id);
    }
    for (const [id,,fallback] of daily) {
      out[id] = a[id]===true;
      const minutes = a[id+"At"];
      out[id+"At"] = Number.isInteger(minutes) && minutes>=0 && minutes<1440 ? minutes : fallback;
    }
    settings.alerts7=out;
  }

  function candidates(s,items,mode=s.widget) {
    if (mode === "Countdown") {
      return Array.from(items.values()).flat()
        .filter(r => !r.locked && !r.detail?.private && safeId(r.id) && (r.detail?.countdown ?? !!r.eventKind) && !r.key.endsWith("/month") &&
          !r.key.includes("/note") && (r.repeat || !(r.done || r.carried)) && (r.repeat || r.key.slice(0,10)>=DiaryDates.key(DiaryDates.localDate())))
        .map(r => ({id:r.id,title:r.text,body:r.key.slice(0,10)+(r.repeat?" · Repeats":"")}));
    }
    return (s.pages||[]).filter(p=>p && !p.deleted && !p.private && p.kind===(mode==="Shopping"?"list":"notebook") &&
      safeId(p.id) && typeof p.body==="string" && !DiaryRefill.isArchived(s, Number((p.day || p.week || "").slice(0,4))));
  }
  function widgetPreview(s,items) {
    const mode=s.widget, prop=targets[mode];
    if(!prop)return null;
    const page=candidates(s,items).find(p=>p.id===s[prop]);
    let line="", label=page?.title||"Untitled";
    if(!page){
      label=mode==="Shopping"?"Choose a shopping list":mode==="Notebook"?"Choose a page":"Next countdown";
      line=mode==="Countdown"?"Next marked date or vacation":"Select below to pin a preview.";
    }else if(mode==="Shopping"){
      const open=page.body.split("\n").filter((t,i)=>t.trim()&&!page.checks?.[i]);
      line=open.length ? "☐ "+open.slice(0,2).join("  ·  ☐ ") : "All done";
    }else line=page.body;
    return {label:s.widgetPrivate?mode:label, line:s.widgetPrivate?"Details hidden":line.slice(0,120)};
  }
  function widgetRoute(mode) {
    return mode==="Notebook"?"widgetNotebook":mode==="Shopping"?"widgetShopping":mode==="Countdown"?"widgetCount":"";
  }
  function route(key,api,books){
    const {ui,items,showError,editor}=api;
    const mode=Object.keys(targets).find(x=>targets[x]===key);
    if(mode==="Countdown")return ui.planning.handle("countdowns");
    if(mode) {
      const id=ui.settings[key];
      const page=candidates(ui.settings,items,mode).find(p=>p.id===id);
      if(page) books.handle("openPage",page.id);
      else books.handle("notebook");
      return true;
    }
    const visit=/^(\d{4}-\d{2}-\d{2})\/(briefing|journal|evening|widgetWeek)$/.exec(key);
    if(visit){
      const d=new Date(visit[1]+"T00:00:00Z");
      if(!Number.isFinite(+d)||DiaryDates.key(d)!==visit[1]||visit[1]<"2026-12-21"||visit[1]>"2099-12-31")return true;
      ui.navigate(d);
      if(visit[2]==="journal")books.handle("journal",visit[1]);
      return true;
    }
    const move=/^move\.(\d{4}-\d{2}-\d{2})\/(?:(\d\d):(\d\d)|alert(\d+)-(\d\d)(\d\d)-\d+)$/.exec(key);
    if(!move)return false;
    const day=move[1], slot=(move[2]||move[5])+":"+(move[3]||move[6]);
    const time=new Date(day+"T00:00:00Z");
    if(!Number.isFinite(+time)||DiaryDates.key(time)!==day||day<"2026-12-21"||day>"2099-12-31"||!Planning6.times().includes(slot))return true;
    const row=ui.rows(day+"/"+slot).find(r=>!r.locked && !r.detail?.private && !r.done && !r.carried &&
      (move[4] ? String(r.id||r.seriesId)===move[4] : r.priority));
    ui.navigate(time);
    if(row){
      editor(day,slot,row);
      const date=document.getElementById("appointment-date");
      date?.scrollIntoView({block:"center"});
      date?.focus({preventScroll:true});
    }else showError("That appointment has already changed. Check its current time in the diary.");
    return true;
  }
  function picker(s,items) {
    const name=targets[s.widget];
    if(!name)return "";
    const pages=candidates(s,items);
    const type=s.widget==="Countdown"?"event":s.widget==="Shopping"?"checklist":"notebook page";
    const label=s.widget==="Countdown"?"Next marked date or vacation":("Choose a "+type);
    return `<label class="q7-pick">Pinned ${type}<select data-mobile6="${name}"><option value="">${label}</option>`+
      pages.map(p=>`<option value="${p.id}" ${p.id===s[name]?"selected":""}>${Paper.escape(p.title||"Untitled")}</option>`).join("")+
      '</select></label>'+(pages.length?"":`<p>Create a ${type} in the diary to pin it here.</p>`);
  }
  function controls(settings, btn, subtitle) {
    const toggle = (name,label,hint) => btn("alert6/" + name,
      "<span>" + label + (hint ? subtitle(hint) : "") +
      '</span><span class="q-aw-switch" aria-hidden="true"></span>', "q-aw-privacy", label, settings[name]);
    const two = n => String(n).padStart(2,"0");
    const clock = (name,label) => '<label>' + label + '<input type="time" data-mobile6="' + name +
      '" value="' + two(Math.floor(settings[name]/60)) + ":" + two(settings[name]%60) + '"></label>';
    return '<section class="q6-alert"><h3>Notifications</h3>' +
      toggle("ongoingAlert","Keep next appointment visible","Silent notification for the next 30 days.") +
      toggle("dominantBadge","Focus app badge",settings.alertsPrivate
        ? "Paused while notification details are hidden."
        : "A silent notification counts today’s open Focus items. Supported launchers display a count or a dot. Hiding reminder details pauses the badge.") +
      toggle("alertsPrivate","Hide notification details","Show a generic reminder instead of entry text.") +
      '<h3>Daily reminders</h3>'+daily.map(([id,label],i)=>
        btn("alert6/"+id,"<span>"+label+subtitle(["Today's appointments, open Focus items and weekly tasks.",
          "Review unfinished Focus items and To dos.","A private nudge to write. Journal text stays in the diary."][i])+
          '</span><span class="q-aw-switch" aria-hidden="true"></span>',"q-aw-privacy",label,settings.alerts7[id])+
        (settings.alerts7[id]?`<label>${label} time<input type="time" data-mobile6="${id}At" value="${two(Math.floor(settings.alerts7[id+"At"]/60))}:${two(settings.alerts7[id+"At"]%60)}"></label>`:"")).join("")+
      '<details class="q7-topics"><summary>Pause during vacations</summary><p>Choose which reminders to skip on vacation dates. They resume automatically afterwards.</p>'+
      topics.map(([id,label])=>`<label>${label}<input type="checkbox" data-mobile6="mute.${id}" ${settings.alerts7.mute.includes(id)?"checked":""}></label>`).join("")+"</details>"+
      '<h3>Touch feedback</h3>' +
      toggle("haptics","Haptic feedback","Feel page turns, week swipes and completed items. Uses Android’s touch feedback setting.") +
      '<h3>Sound &amp; vibration</h3><label>Reminder sound<select data-mobile6="alertSound">' +
      sounds.map(([id,label]) => '<option value="' + id + '"' + (settings.alertSound === id ? " selected" : "") +
        ">" + label + "</option>").join("") + "</select></label>" +
      '<details class="q7-topics"><summary>Sounds by reminder</summary>'+topics.map(([id,label])=>
        `<label>${label}<select data-mobile6="sound.${id}"><option value="">Use main sound</option>`+
        sounds.map(([value,name])=>`<option value="${value}" ${settings.alerts7.sounds[id]===value?"selected":""}>${name}</option>`).join("")+"</select></label>").join("")+"</details>"+
      toggle("vibrate","Vibrate") + toggle("quietHours","Quiet hours","Show reminders without sound or vibration.") +
      (settings.quietHours ? '<div class="q6-times">' + clock("quietFrom","From") + clock("quietUntil","Until") +
        "</div>" : "") +
      btn("alert6/test","Send a test reminder","q-secondary") +
      btn("alert6/settings","Android notification settings","q-textact") +
      '<div class="q-aw-tip"><span>In Android Quick Settings, tap Edit and add PlanMyWeek to start an appointment or note. Long-press the app icon for more shortcuts.</span></div></section>';
  }

  function listen(sheet, settings, persist, showError) {
    sheet.addEventListener("change", e => {
      const name = e.target.dataset.mobile6;
      if (!name) return;
      const value = e.target.value;
      if (name === "alertSound" && sounds.some(([id]) => id === value))
        settings[name] = value;
      else if(Object.values(targets).includes(name) && (!value||safeId(value))){
        settings[name]=value;
        return persist().catch(()=>showError("Couldn’t save this widget."));
      } else if(daily.some(([id])=>id+"At"===name)) {
        const [h,m]=value.split(":").map(Number);
        if(!Number.isInteger(h*60+m)||h<0||h>23||m<0||m>59) {
          e.target.value=e.target.defaultValue;
          return showError("Choose a valid reminder time.");
        }
        settings.alerts7[name]=h*60+m;
      } else if(name.startsWith("sound.") && topics.some(([id])=>id===name.slice(6))) {
        if (value && !sounds.some(([id])=>id===value))return;
        settings.alerts7.sounds[name.slice(6)]=value;
      } else if(name.startsWith("mute.") && topics.some(([id])=>id===name.slice(5))) {
        const flags=new Set(settings.alerts7.mute);
        if(e.target.checked)flags.add(name.slice(5));else flags.delete(name.slice(5));
        settings.alerts7.mute=Array.from(flags);
      }
      else if (name === "quietFrom" || name === "quietUntil") {
        const [h,m] = value.split(":").map(Number);
        const other = name === "quietFrom" ? "quietUntil" : "quietFrom";
        if (!value || !Number.isInteger(h*60+m) || h*60+m === settings[other]) {
          e.target.value = e.target.defaultValue;
          return showError("Choose two different times for quiet hours.");
        }
        settings[name] = h*60 + m;
      } else return;
      persist(name.includes(".")?null:undefined).catch(() => showError("Couldn’t save notification settings."));
    });
  }

  async function change(name, settings, request, persist) {
    if(daily.some(([id])=>id===name)){
      settings.alerts7[name]=!settings.alerts7[name];
      return persist();
    }
    if (flags.includes(name)) {
      settings[name] = !settings[name];
      return persist();
    }
    if (name === "settings" || name === "test")
      return request({op:name === "test" ? "testReminder" : "notifications"}, false);
  }

  function upcoming(rows, settings) {
    const result = [], d = DiaryDates, today = d.localDate(), now = new Date();
    const time = String(now.getHours()).padStart(2,"0") + ":" + String(now.getMinutes()).padStart(2,"0");
    const slots = Planning6.times();
    for (let i = 0; i <= 30; i++) {
      const date = d.add(today,i), day = d.key(date);
      if (day > "2099-12-31" || settings.archives?.[Math.max(2027,date.getUTCFullYear())] != null) continue;
      for (const t of slots) {
        if (!i && t <= time) continue;
        const key = day + "/" + t;
        for (const entry of rows(key))
          if (!entry.locked && !entry.detail?.private && !entry.done && !entry.carried)
            result.push({key, entry, time:t, date:date.getUTCDate()+" "+Paper.month(date).slice(0,3)});
      }
    }
    return result;
  }

  function showUpcoming(ui, openSheet, closeSheet) {
    const next = upcoming(ui.rows, ui.settings);
    const html = next.map((x,i) => '<button type="button" data-visit6="' + i + '"><small>' + x.date +
      '<br>' + x.time + '</small><span>' + Paper.escape(x.entry.text) + '</span></button>').join("");
    openSheet("Upcoming appointments", '<p>Next 30 days</p><div class="q6-upcoming">' +
      (html || "<p>No upcoming appointments.</p>") + "</div>");
    document.querySelector(".q6-upcoming").onclick = e => {
      const b = e.target.closest("[data-visit6]");
      if (!b) return;
      closeSheet();
      window.openReminder(next[Number(b.dataset.visit6)].key);
    };
  }

  return { load, modes, controls, listen, change, upcoming, showUpcoming, route, picker, widgetRoute, widgetPreview };
})();
