// Shared portrait and landscape commands for the personal edition.
globalThis.Everyday6 = (() => {
  function attach(api) {
    const {settings:s, state, sheet, openSheet, closeSheet, first, last, showError,
      menu, btn, icon, primary, toolSwitch, navigate, persist, book, show, entryRow, validDate} = api;
    const D = DiaryDates;
    const hours = Array.from({length:19}, (_,i)=>i+5);
    const clock = h => (h%12||12)+(h<12?" am":" pm");
    const select = (label,name,values,fmt) => `<label class="pm-choice">${label}
      <select name="${name}">${values.map(n=>`<option value="${n}" ${s[name]===n?"selected":""}>${fmt(n)}</option>`).join("")}</select></label>`;
    function pane(title, body, back=menu) {
      openSheet(title,'<div class="q-inner pm-page">'+body+'</div>',back,"panel");
    }
    function layout() {
      const check = (k,label,desc) => toolSwitch("pref66/"+k,label,s[k],desc).replace("data-feature=", "data-layout=");
      pane("Diary layout",`<form id="pm-layout">
        <div class="q-group"><h3>When I open the diary</h3>
          ${check("openingCover","Show my cover","Show your leather cover and embossing after unlocking.")}
          ${btn("previewCover",icon("week")+" Preview cover","q-secondary")}
        </div>
        <div class="q-group"><h3>Appointments</h3>
          ${select("Start at","startHour",hours,clock)}
          ${check("followClock","Start at the current hour","For this week only. Other weeks use the hour above.")}
          ${select("Hours in portrait","visibleHours",[0,3,4,5,6,7,8],n=>n?n+" hours":"Fit screen")}
          <p>The week scrolls from 5 am to midnight. The page fits as many hours as space allows, without blank lines after midnight.</p>
        </div>
        <div class="q-group"><h3>Weekends</h3>
          ${check("weekendShade","Shade Saturday and Sunday","Use a subtle paper tint. Today and holidays keep their own colours.")}
        </div>
        <button class="q-primary" type="submit">Save layout</button></form>`);
      sheet.querySelector("#pm-layout").onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        s.startHour = Number(f.elements.startHour.value);
        s.visibleHours = Number(f.elements.visibleHours.value);
        for (const el of f.querySelectorAll("[data-layout]")) s[el.dataset.layout.split("/")[1]] = el.checked;
        if (await persist(null)) {
          DiaryDecor.resetHours(state);
          closeSheet();
          api.render();
        }
      };
    }
    function jump() {
      const max="2099-12-31", min=D.key(first), today=D.key(D.localDate());
      const inWeek=id=>id && D.key(D.monday(new Date(id+"T00:00:00Z")))===D.key(state.start);
      const focus = state.annual ? state.year+"-"+(state.half?"07":"01")+"-01" :
        inWeek(state.selectedDate)?state.selectedDate:inWeek(today)?today:D.key(D.add(state.start,state.side?4:0));
      pane("Go to date",`<form id="pm-jump">
        <label>Diary date<input name="date" type="date" required min="${min}" max="${max}" value="${focus<min?min:focus>max?max:focus}"></label>
        <button type="submit" class="q-primary">Show week</button>
        ${btn("now66",icon("clock")+" Current time","q-secondary")}
        ${entryRow("diaryLayout","sections","Diary layout","Choose the starting hour")}
        </form>`,null);
      sheet.querySelector("#pm-jump").onsubmit=e=>{
        e.preventDefault();
        const id=e.target.elements.date.value;
        if(!validDate(id)||id<min||id>max) return showError("Choose a date from 21 December 2026 to 31 December 2099.");
        navigate(new Date(id+"T00:00:00Z"));
      };
    }
    function opening() {
      if (!s.openingCover) return false;
      openSheet("PlanMyWeek",`<div class="pm-opening">
        ${btn("dismiss",book(),"s6-zoom","Open diary")}
        ${primary("dismiss","Open my diary")}</div>`,null,"panel pm-cover");
      const screen = sheet.querySelector(".pm-opening");
      setTimeout(()=>{if(screen.isConnected)closeSheet();},1800);
      return true;
    }
    const privacy = [
      ["Your diary","PlanMyWeek keeps saved entries, reminders, notebook pages and drafts in the app’s storage on this device. It has no account, advertising or analytics service. The personal edition has no payment service."],
      ["Sync Centre","Sync is optional. Your chosen folder, Google Drive or OneDrive receives encrypted revisions, including private items. You can choose whether to include journals, money plans, attachments, appearance and reading position. USB exchange uses a trusted PC and phone storage."],
      ["Cloud sign-in","Google sign-in allows access to Drive files used by this app. Microsoft sign-in allows access to PlanMyWeek’s OneDrive app folder. The device stores authorization for automatic checks. Your provider can see file names, sizes and activity times. You can revoke access in your provider account."],
      ["Recovery codes","Anyone with both your code and the encrypted files can read the diary. Disconnecting or creating a new pairing leaves previous copies on devices and cloud storage. Protect the old code as long as those files exist."],
      ["What others can see","Notifications, the Focus badge and widgets can reveal information. Review your phone’s lock and alert settings before sharing it. On Windows, close pinned windows and disable the tray agenda before sharing your screen. Pinned views exclude private entries and journals."],
      ["New Android tools","You choose a contact, photo or document using Android. A linked name and phone number are saved in the diary. Sharing an invitation opens the Android share sheet. Private entries and protected pages are excluded from widgets. Plain backups can include private writing."],
      ["Weather strip","Weather is optional. Canadian postal areas are looked up offline using GeoNames data. Other searches send the city or ZIP and IP address to Open-Meteo. Use current area asks for a one-time location and rounds it. MET Norway receives approximate coordinates and IP address for forecasts. Locations, favourites and weather alerts stay on this device. Clear locations to remove them. Data from MET Norway, Open-Meteo and GeoNames (CC BY 4.0)."],
      ["Personal fonts","Personal fonts are saved with the diary and included in backups. Enable Personal fonts on both devices to share them in your encrypted sync. Import only fonts you can use and share. Worksheet photos are processed on this device."],
      ["Weekly planning","Reviews and search phrases are processed on this device. Your choices are saved to the diary only when you confirm them."],
      ["Permissions","Calendar import reads the dates you select with your permission. Notifications are optional. Android handles fingerprint or device authentication. PlanMyWeek does not receive a fingerprint image."],
      ["Sharing and speech","When you choose voice input, your phone’s speech service may process audio online. Opening maps, email, dialling, printing or sharing sends the selected information to the app or service you choose."],
      ["Backups and deletion","Manual JSON, PDF and calendar exports can contain readable entries. Use a password-protected backup for sensitive information. Copies in folders or cloud services you choose are managed separately. Drafts stay on this device. Recently deleted entries can be recovered for 30 days. Delete external copies separately."]
    ];
    const terms = [
      ["Personal edition","This copy is permanently unlocked for personal use. It has no trial or subscription. You control what you write, import and share. Only import or share material you are entitled to use."],
      ["Dates and reminders","Use the diary as a planning aid. Holidays and observances can differ by region. Verify critical dates and times independently. Device permissions, battery settings and time-zone changes may affect alerts."],
      ["Keeping a copy","Back up regularly and verify a copy before changing phones. Keep the password somewhere safe. A lost password cannot be recovered by the app. Clearing app storage or uninstalling can erase your local diary."],
      ["Independent project","PlanMyWeek is an independent digital planner. No paper planner manufacturer sponsors or endorses this application."]
    ];
    const help = [
      ["How do I get back to now?","Tap the week heading, then Current time. Today returns to this week. Swipe vertically to see earlier or later hours."],
      ["Where can I write?","Use Notebook, Scratchpad or Journal above your weekly lists. The scratchpad belongs to one week. Choose a date in Journal to write about that day."],
      ["How do I repeat a task?","Open Task templates, choose a routine and preview the dates. Weekly review lets you choose which unfinished items to carry."],
      ["How do I recover a mistake?","Tap Undo just after a change or open Recently deleted. In Backup health, verify a backup before restoring it."],
      ["How do I pair a computer?","Back up both diaries. In Sync Centre, choose Google Drive or OneDrive. Start on the device with your diary. Use the same cloud account and recovery code to join from the other device. Check My Devices after syncing. You can also choose a shared folder or exchange individual files."],
      ["Why did I miss an alert?","Open Reminders and send a test alert. Check notification permission, quiet hours and your phone’s battery restrictions."],
      ["How do I report a problem?","Use Copy support details below and send them to the person who supplied this private build. Describe the steps that caused the problem. Leave out diary entries, backup files and passwords."]
    ];
    function information(title,content) {
      pane(title,content.map(([q,a])=>`<details class="pm-answer" ${q===content[0][0]?"open":""}><summary>${q}</summary><p>${a}</p></details>`).join("")+
        (content===help?btn("copyInfo66","Copy support details","q-secondary")+'<p id="pm-status" role="status"></p>':"")+
        primary("about","Back to About"),()=>show("about"));
    }
    async function copyInfo() {
      const b=window.DiaryBuild||{version:"0.16.3",build:28};
      const details=`PlanMyWeek personal edition · ${window.DiaryDesktop?"Windows":"Android"} · v${b.version} · Build ${b.build} · ${state.portrait?"Portrait":"Landscape"}`;
      const status=sheet.querySelector("#pm-status");
      try {
        await navigator.clipboard.writeText(details);
        status.textContent="Copied. "+details;
      } catch { status.textContent=details; }
    }
    function handle(action) {
      if (action==="jumpDate") jump();
      else if (action==="diaryLayout") layout();
      else if (action==="aboutHelp") information("Help & support",help);
      else if (action==="aboutPrivacy") information("Privacy",privacy);
      else if (action==="aboutTerms") information("Terms of use",terms);
      else if (action==="copyInfo66") copyInfo();
      else return false;
      return true;
    }
    return {handle,opening};
  }
  return {attach};
})();
