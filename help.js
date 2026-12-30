// The diary never receives the backup bytes, folder URI or password. Results
// on these pages are drawn only from the native backup plan and inspected file.
globalThis.DiaryHelp = function createHelp(api) {
  const { panel, group, info, heading, link, count, dateTime, select, historyLabel,
    backupRequest, historyPage, getBackup, menu, about, closeSheet, btn, primary, toolSwitch,
    entryRow, icon, request, showError } = api;
  const esc = Paper.escape;
  let preview = "failed", guideBack = menu, releaseBack = about;

  function activity(b) {
    const records = [
      ...(b.attempts || []),
      ...b.history.map(file => ({when:file.when, saved:true}))
    ].sort((a, z) => z.when - a.when);
    const seen = new Set(), cells = [];
    for (const item of records) {
      const date = new Date(item.when);
      if (seen.has(date.toDateString())) continue;
      seen.add(date.toDateString());
      const day = date.toLocaleDateString("en-CA", {day:"numeric", month:"short"});
      cells.unshift('<span role="listitem" aria-label="' + esc(dateTime(item.when)) +
        (item.saved ? ' saved' : ' failed') + '">' + esc(day) +
        '<i class="' + (item.saved ? "" : "qh-missed") + '">' +
        icon(item.saved ? "check" : "close") + '</i></span>');
      if (cells.length === 7) break;
    }
    if (!cells.length) return "";
    return '<div class="qh-dates" role="list" aria-label="Last result on each recent backup day">' +
      cells.join("") + '</div>';
  }
  function alertFields(b) {
    return group(toolSwitch("safe/notifyFailure", "Notify on failure", b.notifyFailure) +
      select("remindAfter", "clock", "Remind me after",
        [[1, "1 day"], [3, "3 days"], [7, "7 days"], [0, "Off"]], b.remindAfter)) +
      (!b.enabled ? info("bell", "Overdue reminders work even when automatic backups are off. Failure alerts apply to scheduled copies.") : "") +
      (b.reminderAt && !b.overdue ? info("clock", "Next reminder around " + dateTime(b.reminderAt) + " unless you save a backup first.") : "") +
      (b.enabled && b.weekly && b.remindAfter && b.remindAfter < 7
        ? info("clock", "This reminder comes before the next weekly backup.") : "") +
      (b.allowed === false ? group(entryRow("safe/permit", "bell", "Allow Android notifications",
        "Check the Backup health channel in Settings")) : "");
  }
  function healthPage(preserve = false) {
    const b = getBackup(), latest = b.history[0], last = b.attempts?.[0];
    const failed = last?.saved === false, saved = b.lastSaved || latest?.when;
    const title = failed ? "Last backup failed" : b.overdue ? (saved ? "Backup overdue" : "First backup overdue") :
      saved ? "Last backup saved" : b.enabled ? "Waiting for first backup" : "No saved backups yet";
    const detail = failed ? dateTime(last.when) : saved && saved !== latest?.when ? dateTime(saved) :
      latest ? historyLabel(latest) :
      "Set up a backup folder and password to protect your diary.";
    const schedule = b.enabled && b.next ? "Next around " + dateTime(b.next) :
      b.enabled ? "Waiting for the next backup" : "Schedule is off";
    panel("Backup health",
      '<div class="' + (failed || b.overdue ? "qh-attention" : "qh-status") + '">' +
      heading(failed ? "close" : b.overdue ? "clock" : latest ? "done" : "backup", title, detail) + '</div>' +
      (b.warning ? '<div class="qr-warning" role="status">' + esc(b.warning) + '</div>' : "") +
      activity(b) +
      group((latest ? entryRow("safe/history", "lock", "Saved copies", latest.verified
        ? "Last checked " + dateTime(latest.verified) : "See backup history") : "") +
        entryRow("safe/alerts", "bell", "Backup alerts", "Preview notifications") +
        entryRow("safe/auto", "clock", "Automatic backups", schedule)) +
      alertFields(b) + (latest ? link("verify", icon("done") + "Verify saved copy")
        : link("verifyOpen", "Verify an encrypted file")) +
      primary("safe/retry", icon("backup") + (failed ? "Retry backup" : "Back up now")),
      menu, preserve);
  }
  function alertsPage(preserve = false) {
    const b = getBackup();
    const failed = preview === "failed";
    panel("Backup alerts",
      '<div class="q-segments">' +
      btn("safe/failed", "Failed backup", "", "", failed) +
      btn("safe/overdue", "Overdue backup", "", "", !failed) + '</div>' +
      '<div class="qr-title">Notification preview</div>' +
      '<div class="qr-group qh-preview"><div>' + icon("week") + ' PlanMyWeek · now</div><strong>' +
      (failed ? "Backup interrupted" : b.lastSaved || b.history.length ? "Your backup is overdue" : "Time for your first backup") +
      '</strong><span>Open Backup health to check your diary and try again.</span></div>' +
      alertFields(b) +
      info("clock", "PlanMyWeek reminds you once after the selected delay, plus two hours for a late backup. The timer starts with your last saved copy or when you turn reminders on. Sharing a file alone does not reset it.") +
      primary("safe/health", "Done"), () => healthPage(), preserve);
  }
  function checked(b, fromHistory) {
    const result = b.verification;
    if (!result) return showError("No verification result was returned. Try again.");
    const source = b.history.find(x => x.id === result.id);
    const line = (symbol, title, description) => '<div class="q-row">' + icon(symbol) +
      '<span>' + title + '<span class="q-caption">' + esc(description) + '</span></span>' +
      icon("check") + '</div>';
    panel("Verification result",
      '<div class="qh-status">' + heading("done", "Backup verified", dateTime(result.when)) + '</div>' +
      '<div class="qr-title">' + (source ? "Saved " + esc(dateTime(source.when)) : "Selected encrypted copy") + '</div>' +
      group(line("lock", "Encryption", "Copy opened successfully") +
        line("done", "File integrity", "All checks passed") +
        line("week", "Diary data", count(result.count) + " and settings readable")) +
      info("info", "Verification leaves your diary unchanged.") +
      primary(fromHistory ? "safe/history" : "safe/health", "Done"),
      fromHistory ? historyPage : () => healthPage());
  }

  const tips = [
    ["Open a day", "Tap a date for Day view. Write priorities under Focus. Tap the week heading to jump to a date or return to the current time.", "today"],
    ["Move an appointment", "Hold an entry and release it for quick actions. To move an appointment, hold and drag it to a free time. Tap Undo to move it back.", "moveNext"],
    ["Review your lists", "Tap a heading to expand or collapse To do, Notes, Phone or Email. Each list belongs to the whole week. Use Weekly review to choose what to carry.", "done"],
    ["Your bookshelf", "Open My Diaries to name each year and choose a cover. Revisit your memories and photos, see your progress or make a keepsake.", "week",
      ["My Diaries", "2027  ·  Summer trips", "Memories & photos"]],
    ["Plan next week", "Review finished items, choose what to carry and check next week’s appointments. Add a Focus to any day. Nothing changes until you save the plan.", "week",
      ["Plan next week", "1 item to carry", "Monday  ·  Book train"]],
    ["Notebook", "Tap Notebook above the weekly lists to resume your last page. Use All pages to find another page, start a sketch or create a checklist.", "week",
      ["Shopping list", "✓  Coffee", "□  Bread"]],
    ["Weekly scratchpad", "Tap Scratchpad on either portrait tab. Both open the same Weekly scratchpad. Still working on it? Move it to next week.", "pen",
      ["This week", "Ideas for the garden", "Try herbs by the window"]],
    ["Daily journal", "Open Journal above the lists or in Day view. Choose a date along the top of Daily journal to write about another day.", "today",
      ["Journal", "First walk by the lake", "Spotted two herons"]],
    ["Follow up", "Open Waiting for in the menu to track a reply or delivery. Check how long you’ve waited and set a reminder to follow up.", "clock",
      ["Waiting for", "Repair estimate", "3 days"]],
    ["Widgets and reminders", "In the menu, open Home screen & alerts to choose a widget and set quiet hours. Open Reminders to set Focus and Monday alerts.", "widgets",
      ["Today", "9 am    Studio", "1 pm    Lunch"]],
    ["Make it yours", "Choose colours and handwriting in Themes & writing. In Diary layout, set your starting hour, shade weekends or show your cover on opening.", "style",
      ["Themes & writing", "A fresh page", "A new week"]],
    ["Protect your diary", "Turn on Fingerprint lock in the menu. If you delete an entry by mistake, tap Undo or open Recently deleted to recover it within 30 days.", "finger",
      ["Recently deleted", "Studio appointment", "Restore"]],
    ["Back up your work", "Choose a folder and schedule in Automatic backups. Use Backup health to verify a copy. In Backup & restore, compare the contents before restoring.", "backup",
      ["Automatic backups", "Every evening", "9 pm"]],
    ["Compare two weeks", "In Plan, open Compare two weeks to see open hours. Choose a day to move a booking or reserve a time block. Tomorrow’s page lets you choose what to carry.", "week",
      ["This week and next", "Tuesday · 9 am", "Reserve 45 minutes"]],
    ["Projects and tasks", "Under Organise, open Projects to bring related tasks, appointments and pages together. Use Someday for ideas without dates.", "todo",
      ["Weekend trip", "Train tickets", "Pack a camera"]],
    ["Write on the week", "Choose Write on this week to draw on the time grid. Add notes in the margin or attach a photo or PDF in the appointment editor.", "pen",
      ["Thursday", "Bring the tickets", "Confirmed"]],
    ["Track what matters", "In Goals & habits, choose Habits. Tick dates in your weekly review. At year end, choose which memories to include in Year in Review.", "done",
      ["Reading", "Mon   Tue   Wed", "✓       ✓        ✓"]],
    ["Keep an entry private", "In the editor, open Privacy, stamps & paper clips and select Make private. You can also lock an individual page in Notebook. Use an encrypted backup for private writing.", "finger",
      ["Private entries", "Unlock with Android", "Hide when finished"]],
    ["Find your tools", "Search the menu for a tool or use Favourites to pin it. Quick capture saves an idea in your inbox until you choose where it belongs.", "search",
      ["Favourites", "Quick capture", "Notebook"]],
    ["Shape the week", "Choose Move & resize to rearrange appointments and schedule a To do. Weekly balance helps you see which days have room.", "week",
      ["Weekly balance", "Work · 12 hours", "Family · 4 hours"]],
    ["Plan payments", "Use Money planner to record a bill, payday or renewal. Mark each payment separately. No bank connection is needed.", "archive",
      ["Money planner", "Friday · Payday", "Insurance · Paid"]],
    ["Travel and reminders", "Open an appointment to add a city and enter your travel time for a Leave now reminder. Choose Daily digest to group follow-ups and Focus items.", "clock",
      ["Remind me", "Leave at 9 am", "Train at 9:30"]],
    ["Print a refill", "Choose Print a refill for paper diary inserts. Review dates, ink and page size in the print preview before printing.", "pen",
      ["Paper diary", "Week 12", "4 × 6 inches"]],
    ["Take your diary with you", "In Sync Centre, choose Google Drive, OneDrive or a shared folder. Keep the recovery code safe. Use it to join the same diary on your next device. Check My Devices to see when changes arrived.", "devices10",
      ["Sync Centre", "My Devices", "Review changes"]],
    ["Plan the next year", "Open Diary years for Year in View. When you’re ready, use Year-end refill to preview the new year and choose what to carry forward. You can still read the old year.", "archive",
      ["Year-end refill", "2027  →  2028", "Carry selected items"]]
  ];
  function sketch(step) {
    const [, , symbol, sample] = tips[step];
    if (sample) {
      const [heading, line, detail] = sample;
      return '<span class="qh-sample" aria-hidden="true"><strong>' + icon(symbol) + esc(heading) +
        '</strong><span>' + esc(line) + '</span><span>' + esc(detail) + '</span></span>';
    }
    const marks = [
      "M135 44C127 20 202 14 206 37S148 68 135 47C127 30 171 23 195 27",
      "M80 97C73 81 133 77 145 91S94 115 81 103Q73 95 89 89",
      "M21 161C36 143 177 144 220 156S180 190 110 191S7 181 24 160"
    ];
    return `<svg viewBox="0 0 300 215" aria-hidden="true">
      <g transform="rotate(-3 150 105)" stroke-linejoin="round" stroke-linecap="round">
        <rect x="10" y="13" width="278" height="187" rx="12" fill="var(--q-base)"/>
        <rect x="14" y="17" width="270" height="179" rx="9" fill="none" stroke="var(--q-basefg)" opacity=".55" stroke-dasharray="2 4"/>
        <path d="M20 21Q87 17 149 23Q220 16 278 21L278 186Q210 181 149 190Q78 183 20 188Z" fill="var(--q-card)" stroke="var(--q-line)"/>
        <path d="M149 23V190" stroke="var(--q-line)"/>
        <path d="M143 21L152 22V58L147 53L143 58Z" fill="var(--qr-good)"/>
        <g transform="translate(26 28)">
        ${["Mon","Tue","Wed","Thu"].map((name,n)=>`<g transform="translate(${n*62+(n>1?6:0)} 0)">
          <text y="14">${name}</text>
          <text class="qh-num" x="31" y="15" fill="${n===2?'var(--q-today)':'var(--q-ink)'}">${8+n}</text>
          ${[26,49,72,95,118].map(y=>`<path d="M0 ${y}h52" stroke="var(--q-line)"/>`).join('')}
        </g>`).join('')}
        <text x="1" y="47" class="qh-pen">Swim</text><text x="62" y="70" class="qh-pen">Lunch</text>
        <text x="132" y="92" class="qh-pen">Studio</text>
        <path d="M1 128H242" stroke="var(--q-ink)" opacity=".4"/>
        <path d="M1 138h11v11H1z" fill="none" stroke="var(--q-ink)"/>
        <text x="18" y="148" class="qh-pen">Post cards</text>
        <path d="M131 140l4 5 9-12" fill="none" stroke="var(--qr-good)" stroke-width="2"/>
        <text x="147" y="148" class="qh-pen">Buy ink</text>
        </g>
        <path d="${marks[step]}" fill="none" stroke="var(--q-today)" stroke-width="2.4"/>
        ${step===1?'<path d="M143 94q28-5 36 23m-12-6 12 6 3-13" stroke="var(--q-today)" fill="none" stroke-width="2"/>':""}
      </g>
      <g transform="translate(260 83) rotate(20)">
        <path d="M0 0Q7-8 14 0V84L7 102L0 84Z" fill="var(--q-ink)" stroke="var(--q-paper)" stroke-width="2"/>
        <path d="M1 85H13L7 100Z" fill="#edc791"/><path d="M4 95H10L7 101Z" fill="var(--q-ink)"/>
        <path d="M1 10H13M1 14H13M5 18V80" stroke="var(--q-paper)" opacity=".65" stroke-width="2"/>
      </g></svg>`;
  }
  function guide(step) {
    const [title, text] = tips[step], last = step === tips.length - 1;
    const welcome = !step && guideBack === closeSheet;
    const heading = welcome ? "Welcome to PlanMyWeek" : title;
    const advance = last ? "safe/close" : "safe/tip/" + (step+1);
    const label = last ? "Finish tour" : "Next";
    const position = "Step " + (step + 1) + " of " + tips.length;
    panel("Guided tour",
      '<div class="qr-title">' + btn("safe/topics/" + step, icon("week") + "All topics", "q-textact") +
      (last ? "" : btn("safe/close", "Skip tour", "q-textact")) + '</div>' +
      '<div class="qh-guide"><div class="qr-title">PlanMyWeek · ' + position + '</div>' +
      '<progress aria-hidden="true" value="' + (step + 1) + '" max="' + tips.length + '"></progress>' +
      btn(advance, sketch(step), "qh-sketch", label) +
      '<h3 tabindex="-1" aria-label="' + position + ', ' + esc(heading) + '">' + esc(heading) + '</h3><p>' + esc(text) + '</p>' +
      (welcome ? '<p>Replay this tour anytime from About.</p>' : '') +
      '</div><div class="qh-nav">' + (step ? link("tip/" + (step-1), "Previous") : "") +
      primary(advance, label + (last ? "" : icon("next"))) + '</div>' +
      btn("safe/releases/" + step, icon("info") + "Version history", "q-textact"),
      step ? () => guide(step-1) : guideBack);
    document.querySelector(".qh-guide h3").focus({preventScroll:true});
  }
  function topics(step) {
    panel("Tour topics", group(tips.map(([name, , symbol], i) =>
      entryRow("safe/tip/" + i, symbol, (i+1) + ". " + name, i === step ? "Current step" : "")
    ).join("")) + link("tip/" + step, "Return to tour"), () => guide(step));
    document.querySelector('#sheet [data-action="safe/tip/' + step + '"]').focus();
  }
  function releases(index = 0) {
    const { version, build } = window.DiaryBuild || { version:"0.16.3", build:28 };
    const notes = [
      [version + " · Build " + build, "Link appointments and weekly lists to Focus, choose weather locations and alerts, import fonts or turn your handwriting into a typeface."],
      ["0.15.4 · Build 27", "Hold Today for My Day. Plan tasks around working hours, link contacts, check in, reuse weeks and review activity. Explore the new sync safeguards and recovery controls."],
      ["0.14.5 · Build 26", "Adjust the weekly lists, check progress, compare devices and organise projects. Add travel time and preparation steps to appointments. Find the new controls in Weekly layout and Lists & projects."],
      ["0.13.8 · Build 25", "Longer Focus entries wrap onto the next line. Empty weekly lists take up just one row. Tap + to add your first item."],
      ["0.13.7 · Build 24", "Add a number to Phone or an address to Email. Tap the handset or paper plane to open your calling or email app. Only the destination is shared. In landscape, Sunday has Focus and four time columns. Scroll the week for earlier or later hours, or tap Sunday for the full day."],
      ["0.13.6 · Build 23", "Set an appointment to any minute. Titles wrap beside a single time column. Tap each weekly heading to fold or open To do, Notes, Phone and Email. Tap the count to see the whole list. In landscape, find Sunday below the other days and two calendars above the lists."],
      ["0.13.5 · Build 22", "Open My Diaries for your personal bookshelf. Plan next week brings together your open items, appointments and Focus. Try coloured weekly bookmarks, sticky notes, countdowns, flexible repeats, search phrases, weather and Reading & motion."],
      ["0.12.5 · Build 21", "Look for Focus above each day and Year in View on the year page. Try My Day, check Sync Centre and manage connected devices. On Windows, keep a mini planner and sticky notes beside your work."],
      ["0.11.5 · Build 19", "Connect Google Drive for automatic encrypted sync. Pause on one device, review competing edits and check which device received your changes. Choose where to get reminders."],
      ["0.10.5 · Build 18", "Link your computer or tablet in Sync Centre, choose which pages travel with you and print a recovery kit. Try the wider writing space on a tablet."],
      ["0.9.5 · Build 17", "Rearrange bookings, compare weekly balance, use tags and reusable lists, print a refill, plan bills and combine reminders. Search or pin tools and check diary health."],
      ["0.8.5 · Build 16", "Compare two weeks, plan tomorrow and track projects, subtasks and habits. Write on the weekly page, protect individual entries and choose what to recover from a backup."],
      ["0.7.5 · Build 15", "Plan the week with free-time suggestions and Quick add. Browse My Diaries, revisit journal memories and recover pages. Try sticky notes, the pencil case, Year in View layers, new widgets and phone transfer."],
      ["0.6.6 · Build 14", "Writing shortcuts, week and time jumps, task templates, weekly totals, layout choices and categories. A refreshed guided tour, themed Recent apps, optional vibration, Focus badge and overdue backup reminders."],
      ["0.6.5 · Build 13", "PlanMyWeek personal edition. A notebook and daily journal, 15-minute scheduling, follow-ups, custom paper, new widgets and year-end refill. Former Phone and Email entries appear in Notes."],
      ["0.5.5 · Build 12", "Weekly review, day view, repeating tasks and reminder actions. New writing tools, dates and bookmarks, search, weekly routines, Android shortcuts, backup checks and this tour."],
      ["0.4.0 · Build 11", "Encrypted backups, Recently deleted, Undo and fingerprint lock."],
      ["0.3.3 · Build 10", "The schedule stops at midnight in portrait and landscape."],
      ["0.3.2 · Build 9", "Shared weekly lists, side by side in portrait, with a separate colour for holidays."],
      ["0.3.1 · Build 8", "Sunday has its own column on the Fri–Sun page."],
      ["0.3.0 · Build 7", "Themes, handwriting, calendar import, PDF export and widgets."],
      ["0.2.3 · Build 6", "Multiple items in daily and monthly Focus boxes."],
      ["0.2.2 · Build 5", "Focus reminders, Monday notifications and torn corners on past weeks."],
      ["0.1.1 · Build 2", "Weekly diary, Year in View, appointments and lists."]
    ];
    panel("Version history", group(notes.map(([title, body], i) =>
      btn("safe/edition/" + (i === index ? -1 : i), icon("archive") + "<span>" + esc(title) +
        (i === index ? '<span class="q-caption">' + esc(body) + '</span>' : "") +
        '</span>' + icon(i === index ? "check" : "next"), "q-row", "", i === index)).join("")) +
      link("replay", icon("week") + "Replay guided tour") + primary("safe/close", "Back to diary"),
      releaseBack, index !== 0);
  }

  function result(target, b, action) {
    if (target === "health") return healthPage(action === "alerts");
    if (target === "alerts") return alertsPage(true);
    checked(b, target === "historyChecked");
  }
  function dispatch(action, index) {
    switch (action) {
      case "welcome": guideBack = closeSheet; return guide(0);
      case "tour": guideBack = menu; return guide(0);
      case "replay": guideBack = about; return guide(0);
      case "tip": return guide(+index);
      case "topics": return topics(+index);
      case "historyAbout": releaseBack = about; return releases();
      case "releases": releaseBack = () => guide(+index); return releases();
      case "edition": return releases(+index);
      case "health": return backupRequest("status", {}, "health");
      case "retry": return backupRequest("now", {}, "health");
      case "verify": return backupRequest("verify", {id:getBackup().history[0].id}, "checked");
      case "verifyOpen": return backupRequest("verifyOpen", {}, "checked");
      case "checkFile": return backupRequest("verify", {id:getBackup().history[+index].id}, "historyChecked");
      case "alerts": preview = "failed"; return alertsPage();
      case "failed": case "overdue": preview = action; return alertsPage();
      case "permit": return request({op:"notifications"}, false);
    }
  }
  return { dispatch, result };
};
