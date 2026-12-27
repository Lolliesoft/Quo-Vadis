// Android home-screen choices travel with the diary. Native lock settings
// remain device-only and always take precedence over these preferences.
globalThis.Mobile6 = (() => {
  const modes = ["Today", "This week", "Dominant", "To do", "Upcoming"];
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
      toggle("dominantBadge","Dominant app badge",settings.alertsPrivate
        ? "Paused while notification details are hidden."
        : "A silent notification counts today’s open Dominants. Supported launchers display a count or a dot. Hiding reminder details pauses the badge.") +
      toggle("alertsPrivate","Hide notification details","Show a generic reminder instead of entry text.") +
      '<h3>Touch feedback</h3>' +
      toggle("haptics","Haptic feedback","Feel page turns, week swipes and completed items. Uses Android’s touch feedback setting.") +
      '<h3>Sound &amp; vibration</h3><label>Reminder sound<select data-mobile6="alertSound">' +
      sounds.map(([id,label]) => '<option value="' + id + '"' + (settings.alertSound === id ? " selected" : "") +
        ">" + label + "</option>").join("") + "</select></label>" +
      toggle("vibrate","Vibrate") + toggle("quietHours","Quiet hours","Show reminders without sound or vibration.") +
      (settings.quietHours ? '<div class="q6-times">' + clock("quietFrom","From") + clock("quietUntil","Until") +
        "</div>" : "") +
      btn("alert6/test","Send a test reminder","q-secondary") +
      btn("alert6/settings","Android notification settings","q-textact") +
      '<div class="q-aw-tip"><span>Long-press the PlanMyWeek app icon to add a To do, add a Dominant or open upcoming appointments.</span></div></section>';
  }

  function listen(sheet, settings, persist, showError) {
    sheet.addEventListener("change", e => {
      const name = e.target.dataset.mobile6;
      if (!name) return;
      const value = e.target.value;
      if (name === "alertSound" && sounds.some(([id]) => id === value))
        settings[name] = value;
      else if (name === "quietFrom" || name === "quietUntil") {
        const [h,m] = value.split(":").map(Number);
        const other = name === "quietFrom" ? "quietUntil" : "quietFrom";
        if (!value || !Number.isInteger(h*60+m) || h*60+m === settings[other]) {
          e.target.value = e.target.defaultValue;
          return showError("Choose two different times for quiet hours.");
        }
        settings[name] = h*60 + m;
      } else return;
      persist().catch(() => showError("Couldn’t save notification settings."));
    });
  }

  async function change(name, settings, request, persist) {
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
          if (!entry.done && !entry.carried)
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

  return { load, modes, controls, listen, change, upcoming, showUpcoming };
})();
