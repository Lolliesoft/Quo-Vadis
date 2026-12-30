// Mobile controls for the real diary. All persistent changes go through DiaryStore.
globalThis.DiaryUI = function createDiaryUI(api) {
  const { state, items, request, openSheet, closeSheet, render, sheet, showError, first, last } = api;
  const D = DiaryDates,
    P = Paper,
    decor = DiaryDecor,
    esc = P.escape;
  const date = (k) => new Date(k + "T00:00:00Z"),
    key = D.key,
    short = (d) => P.month(d).slice(0, 3);
  const phone = document.documentElement;
  const $ = (s) => sheet.querySelector(s);
  const glyph = decor.glyph,
    sectionIcons = decor.sectionIcons;
  const visibleMask = (start) => decor.visibleMask(start, settings, state.portrait);
  // A notification can temporarily reveal a hidden list. The switches always
  // reflect the saved visibility, even while reviewing that notification.
  function setVisibleMask(mask) {
    const id = key(state.start);
    state.reviewWeek = null;
    if (state.portrait) settings.portraitWeeks[id] = mask;
    else if (mask === 15) delete settings.weeks[id];
    else settings.weeks[id] = mask;
  }
  const isVacation = (day) => decor.isVacation(day, settings);
  let focus = state.start,
    today = D.localDate(),
    tab = "Colours",
    studioLarge = false;
  let active = "",
    enteredScheme = null,
    review = null,
    receipt = null;
  let indexed = new Map(),
    series = [],
    confirmed = "";

  const palettes = [
    ["Ocean Blue", "#104C69", "#6EDDD7", "#FFFFFF"],
    ["Dark Plum", "#590632", "#FFB4C1", "#FFF7E6"],
    ["Soft Blush", "#F9CED3", "#792347", "#590632"],
    ["Deep Teal", "#064C48", "#95DFC9", "#FFF7E6"],
    ["Midnight Blue", "#17345C", "#88C8EF", "#FFFFFF"],
    ["Royal Purple", "#493267", "#D0B6EE", "#FFF7E6"],
    ["Forest Green", "#294936", "#BAD5A5", "#FFF9ED"],
    ["Sage Cream", "#FFF5DE", "#81996D", "#38553C"],
    ["Charcoal Gold", "#25272C", "#D8B471", "#FFF5E2"],
    ["Terracotta", "#984D3E", "#F4BE9F", "#FFF4DF"],
    ["Cyber Yellow", "#1C090F", "#F3E600", "#FFF5F8"],
    ["Neon Synth", "#23183F", "#00FFFF", "#F8F4FF"],
  ];
  const covers = [
    ["Navy", "#18374f"],
    ["Burgundy", "#79253c"],
    ["Cognac", "#96512e"],
    ["Forest", "#264b3a"],
    ["Black", "#28282d"],
    ["Plum", "#583859"],
    ["Red", "#a81e1b"],
    ["Raspberry", "#c65979"],
    ["Steel Blue", "#184e6d"],
    ["Ocean", "#087d83"],
  ];
  const fonts = [
    ["Caveat", "Pen", 1],
    ["Patrick Hand", "QVPatrick", 0.95],
    ["Dancing Script", "QVDance", 0.92],
    ["Sans serif", "Arial, sans-serif", 0.76],
    ["Serif", "Georgia, serif", 0.8],
    ["Kalam", "Kalam", 0.9],
    ["Architects Daughter", "ArchitectsDaughter", 0.88],
  ];
  const settings = { mode: "System", scheme: 0, pen: 3, cover: 5, open: true, glyphs: [1, 2, 0, 0], weeks: {} };
  Object.assign(settings, {
    plan7:{}, taskTemplates: [], weekendShade: false, openingCover: false, startHour: 5, followClock: true, visibleHours: 0,
    widget: "Today",
    widgetPrivate: false,
    forward: false,
    forwardGroups: [true, true, true, true, true],
    colorHolidays: true,
    holidayTint: 1,
    portraitHolidayTint: 1,
    portraitWeeks: {}, listCategories: 4,
    vacationTint: 1,
    breaks: [], reviewTime: "off", showNow: true, bookmark: "", overlapWarning: true, countdowns: true,
  });
  DiaryWriting.load(settings, {});
  globalThis.Writing16?.load(settings, {});
  DiaryRefill.load(settings, {});
  Notebook6.load(settings, {});
  function loadPrefs(s) {
    const v = s;
    if (!v) return;
    DiaryWriting.load(settings, v);
    globalThis.Writing16?.load(settings, v);
    DiaryRefill.load(settings, v);
    Notebook6.load(settings, v);
    settings.plan7 = globalThis.Plan7?.clean(v.plan7) || {};
    Library7.load(settings,v);
    settings.planning8 = globalThis.Plan8?.clean(v.planning8) || v.planning8 || {};
    globalThis.Journal8?.load(settings,v);
    globalThis.Android8?.load(settings,v);
    globalThis.Paper8?.load(settings,v);
    globalThis.Organise9?.load(settings,v);
    globalThis.Organise14?.load(settings,v);
    globalThis.Diary9?.load(settings,v);
    globalThis.Tools13?.load(settings,v);
    globalThis.Plan13?.load(settings,v);
    settings.taskTemplates = DiaryFive.templates?.(v.taskTemplates) ?? [];
    for (const k of ["weekendShade", "openingCover", "followClock"])
      if (typeof v[k] === "boolean") settings[k] = v[k];
    if (Number.isInteger(v.startHour) && v.startHour >= 5 && v.startHour <= 23) settings.startHour = v.startHour;
    if ([0,3,4,5,6,7,8].includes(v.visibleHours)) settings.visibleHours = v.visibleHours;
    if (["off", "sun18", "sun20", "mon07"].includes(v.reviewTime)) settings.reviewTime = v.reviewTime;
    if (typeof v.showNow === "boolean") settings.showNow = v.showNow;
    if (typeof v.bookmark === "string" && /^\d{4}-\d\d-\d\d\/[01]$/.test(v.bookmark) &&
        validDate(v.bookmark.slice(0,10))) settings.bookmark = v.bookmark;
    for (const k of ["forward", "widgetPrivate", "colorHolidays", "overlapWarning", "countdowns"])
      if (typeof v[k] === "boolean") settings[k] = v[k];
    Mobile6.load(settings, v);
    for (const k of ["holidayTint", "portraitHolidayTint", "vacationTint"])
      if ([0, 1, 2, 3].includes(v[k])) settings[k] = v[k];
    if (
      Array.isArray(v.forwardGroups) &&
      v.forwardGroups.length === 5 &&
      v.forwardGroups.every((b) => typeof b === "boolean")
    )
      settings.forwardGroups = [...v.forwardGroups];
    if (Array.isArray(v.breaks))
      settings.breaks = v.breaks
        .filter((b) => Array.isArray(b) && validDate(b[0]) && validDate(b[1]) && b[0] <= b[1])
        .map((b) => b.slice(0, 2));
    if (Array.isArray(v.glyphs) && v.glyphs.length === 4 && v.glyphs.every((n) => [0, 1, 2].includes(n)))
      settings.glyphs = v.glyphs.slice();
    for (const group of ["weeks", "portraitWeeks"]) {
      if (!v[group] || typeof v[group] !== "object") continue;
      settings[group] = Object.fromEntries(
        Object.entries(v[group])
          .filter(([k, n]) => validDate(k) && Number.isInteger(n) && n >= 0 && n <= 15)
          // The two-list edition could set only the To do and Notes bits.
          // Keep a fully hidden week hidden. Otherwise offer both restored headers.
          .map(([k, n]) => [k, v.listCategories === 4 || n === 0 || (n & 3) ? n : n | 3])
      );
    }
    if (["System", "Light", "Dark"].includes(v.mode)) settings.mode = v.mode;
    for (const [k, items] of [
      ["scheme", palettes],
      ["pen", fonts],
      ["cover", covers],
    ])
      if (Number.isInteger(v[k]) && items[v[k]]) settings[k] = v[k];
    if (typeof v.open === "boolean") settings.open = v.open;
  }
  // The WebView bundled with Android 13 predates CSS light-dark and color-mix.
  // Give it concrete colours so panels never become transparent on first launch.
  const classic = !CSS.supports("color","light-dark(black,white)") ||
    !CSS.supports("color","color-mix(in srgb,black,white)");
  const systemDark = matchMedia("(prefers-color-scheme:dark)");
  if(classic) systemDark.addEventListener("change",()=>{
    if(settings.mode==="System"){style();render();}
  });
  function style() {
    const i = settings.scheme,
      [, base, ring, fg] = palettes[i],
      pale = i === 2 || i === 7;
    const light = i === 10 ? "#880425" : i === 11 ? "#001EFF" : pale ? fg : base,
      dark = pale ? base : ring;
    const lpage = i === 10 ? "#FFFBEA" : i === 11 ? "#F3EEFF" : "color-mix(in srgb," + light + " 2.5%,white)";
    const dpage = i === 10 ? "#000000" : i === 11 ? "#21183E" : "color-mix(in srgb," + dark + " 3.5%,#1B181C)";
    const pen = globalThis.Writing16?.selected(settings,render) || fonts[settings.pen];
    phone.style.colorScheme = settings.mode === "System" ? "light dark" : settings.mode.toLowerCase();
    const vars = {
      base,
      basefg: fg,
      topsub: pale ? fg : ring,
      ink: "light-dark(" + light + "," + dark + ")",
      paper: "light-dark(" + lpage + "," + dpage + ")",
      font: pen[1],
      letter: pen[2],
      leather: covers[settings.cover][1],
      today: "light-dark(#af3e15,#ffad7b)",
      writing:
        "light-dark(color-mix(in srgb,#143777 82%," + light + "),color-mix(in srgb,#d4dcfc 70%," + dark + "))",
    };
    if(classic) {
      const night=settings.mode==="Dark" || settings.mode==="System"&&systemDark.matches;
      phone.dataset.classic=night?"night":"day";
      vars.ink=night?dark:light;
      vars.today=night?"#ffad7b":"#af3e15";
      vars.paper=night?"#211e25":"#fffefa";
    }
    for (const [k, v] of Object.entries(vars)) phone.style.setProperty("--q-" + k, v);
    applyTints();
    DiaryWriting.apply(settings, pen[2]);
    Notebook6.style(settings,phone);
    Library7.style(settings,phone);
  }
  const paths = {
    sections:
      "M3 6h3M10 6h11M3 12h11m4 0h3M3 18h3m4 0h11M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
    menu: "M3 6h18M3 12h18M3 18h18",
    send: "M21.5 2.5 15 21.2 10.8 13 2.6 8.9ZM10.8 13 21.5 2.5",
    bookmark: "M6 3h12v18l-6-4-6 4z",
    search: "M17 10.5a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0ZM15.3 15.3 21 21",
    prev: "m15 5-7 7 7 7",
    next: "m9 5 7 7-7 7",
    back: "M20 12H4m7-7-7 7 7 7",
    close: "M6 6l12 12M18 6 6 18",
    week: "M2 5q5-2 10 1 5-3 10-1v15q-5-2-10 1-5-3-10-1ZM12 6v15",
    today: "M5 4.5h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2v-13q0-2 2-2ZM7.5 2v5m9-5v5M3 9h18",
    year: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    style:
      "M12 21.5a9.5 9.5 0 1 1 9.5-9.5c0 4-4 4-6.5 3.5-4-.7 1.8 6-3 6ZM6.5 10a.9.9 0 1 0 1.8 0a.9.9 0 1 0-1.8 0M11 6.7a.9.9 0 1 0 1.8 0a.9.9 0 1 0-1.8 0M15.8 9.5a.9.9 0 1 0 1.8 0a.9.9 0 1 0-1.8 0",
    info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v6m0-10v.5",
    bell: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 3 4 0",
    archive: "M4 8v12h16V8M2 4h20v4H2zM10 12h4",
    devices10: "M3 16V4h17v4M1 19h10m3-9h8v12h-8zM17 19h2",
    backup: "M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5",
    bin: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
    lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM12 14v3",
    finger: "M2 12a10 10 0 0 1 17-7M5 17c1-2 0-5 1-8a7 7 0 0 1 13 3v3M9 20c1-3 0-7 1-9a2.5 2.5 0 0 1 5 1c0 4-1 8-2 10m5-3 1-2M22 12q0-2-1-4",
    clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2",
    folder: "M3 5h6l2 2h10v12H3z",
    undo: "M4 4v6h6M4 10a9 9 0 1 1 2 9",
    redo: "M20 4v6h-6M20 10a9 9 0 1 0-2 9",
    check: "m5 12 4.5 5L19 7",
    todo: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z",
    done: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM7.5 12l3 3 6-6",
    light:
      "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5",
    dark: "M21 14A9.2 9.2 0 0 1 10 3 9.2 9.2 0 1 0 21 14Z",
    system: "M7 2.5h10q1.5 0 1.5 1.5v16q0 1.5-1.5 1.5H7q-1.5 0-1.5-1.5V4q0-1.5 1.5-1.5ZM11 18.5h2",
    people: "M3 21v-2a6 6 0 0 1 12 0v2M9 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8M16 4q6 3 0 7M17 14q5 1 5 7",
    pen: "M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM15 5l4 4",
    plus: "M5 12h14M12 5v14",
    carry: "M4 6h8a5 5 0 0 1 5 5v8m-5-5 5 5 5-5",
  };
  const icon = (n) =>
    '<svg aria-hidden="true" class="q-icon" viewBox="0 0 24 24"><path d="' +
    paths[n] +
    '"/>' +
    (n === "today"
      ? '<text x="12" y="18.4" fill="currentColor" stroke="none" font-family="Arial" font-size="9.5" font-weight="bold" text-anchor="middle">' +
        today.getUTCDate() +
        "</text>"
      : "") +
    "</svg>";
  const btn = (a, content, cls = "", label = "", pressed) =>
    '<button type="button" class="' +
    cls +
    '" data-action="' +
    esc(a) +
    '"' +
    (label ? ' aria-label="' + esc(label) + '"' : "") +
    (pressed === undefined ? "" : ' aria-pressed="' + pressed + '"') +
    ">" +
    content +
    "</button>";
  const tool = (a, n, label, extra = "") => btn(a, icon(n), "q-tool " + extra, label);
  const subtitle = (s) => '<span class="q-caption">' + s + "</span>";
  const primary = (a, t, c = "") => btn(a, t, "q-primary " + c);
  const entryRow = (a, n, t, sub = "") =>
    btn(a, icon(n) + "<span>" + esc(t) + (sub ? subtitle(esc(sub)) : "") + "</span>" + icon("next"), "q-row");
  const book = () => Notebook6.book(settings,state.year);
  function range(start) {
    const end = D.add(start, 6);
    return (
      start.getUTCDate() +
      (start.getUTCMonth() !== end.getUTCMonth() ? " " + short(start) : "") +
      " – " +
      end.getUTCDate() +
      " " +
      short(end)
    );
  }
  function choices(theme) {
    const items = theme ? palettes : covers,
      index = theme ? settings.scheme : settings.cover;
    return (
      '<div class="q-grid">' +
      items
        .map(([name, bg, ring, fg], i) => {
          const mark =
            '<span class="q-chip" style="background:' +
            bg +
            ";color:" +
            (fg || "#fff") +
            ";box-shadow:inset 0 0 0 3px " +
            (ring || "#fff2") +
            '">' +
            (i === index ? icon("check") : "") +
            "</span>";
          return btn((theme ? "scheme/" : "leather/") + i, mark + name, "", "", i === index);
        })
        .join("") +
      "</div>"
    );
  }
  function themes() {
    const samples = ["Meet at the lake", "Call Mum", "Lunch with Anna", "Return books", "Book train", "Tennis at six", "Take a walk"];
    const personal = settings.writing16?.active;
    const penRows = fonts
      .map(
        ([n, f, size], i) =>
          (i === 3 ? "<h3>Typing</h3>" : i === 5 ? "<h3>More handwriting</h3>" : "") +
          btn(
            "pen/" + i,
            "<span>" +
              n +
              '</span><span class="q-written" style="font-family:' +
              f +
              ";font-size:" +
              22 * size +
              'px">' +
              samples[i] +
              "</span>" +
              (!personal && i === settings.pen ? icon("check") : '<span style="width:17px"></span>'),
            "q-choice",
            "",
            !personal && i === settings.pen
          )
      )
      .join("");
    return (
      '<div class="q-inner">' +
      '<section class="q-group"><h3>Appearance</h3><div class="q-segments">' +
      ["System", "Light", "Dark"]
        .map((m) => btn("mode/" + m, icon(m.toLowerCase()) + m, "", "", settings.mode === m))
        .join("") +
      "</div></section>" +
      (tab !== "Cover"
        ? '<div class="q-sample"><div class="q-day">' +
          today.getUTCDate() +
          "</div><div><h3>" +
          P.name(today) +
          ' · Today</h3><div class="q-written">Brunch at 10:30</div></div></div>'
        : "") +
      '<div class="q-tabs">' +
      ["Colours", "Writing", "Cover"].map((n) => btn("tab/" + n, n, "", "", tab === n)).join("") +
      "</div>" +
      (tab === "Colours"
        ? choices(true) + entryRow("diaryLayout", "sections", "Diary layout", "Opening cover, hours and weekend shading") +
          entryRow("paperOptions", "style", "Paper & sound", "Finish, colour and sound effects")
        : tab === "Writing"
        ? (writing16?.summary() || "") + DiaryWriting.controls(settings,btn,icon) + '<div class="q-group"><h3>Handwriting</h3>' +
          penRows +
          "</div>" +
          subtitle("Only your entries change. The printed dates and hours stay the same.")
        : book() + entryRow("paperOptions", "style", "Embossing & ribbons", "Personalise this cover") + choices(false) + DiaryWriting.cover(settings,btn)) +
      primary("return", "Back to diary", "q-end") +
      "</div>"
    );
  }
  function about() {
    const {
      year: buildYear,
      version,
      build,
    } = window.DiaryBuild || { year: 2026, version: "0.16.3", build: "28" };
    const studioPath=document.querySelector('script[src="bridge.js"]')?"":"src/QuoVadis/Resources/Raw/wwwroot/";
    const logo = '<img class="q-studio-logo" alt="Chunky Corduroy Studios" src="'+studioPath+'studio.webp">';
    return (
      '<div class="q-inner q-about">' +
      '<div class="q-product"><span class="q-applogo s6-logo">' +
      Notebook6.mark(settings) +
      "</span><div><h1>PlanMyWeek</h1>" +
      subtitle((window.DiaryDesktop?"Windows":"Android") + " · v" + version + " · Build " + build) +
      "</div></div>" +
      '<div class="q-bookarea">' +
      btn("previewCover", book(), "s6-zoom", "Enlarge this cover") +
      "</div>" +
      entryRow("personalInfo", "info", "Personal edition", "Permanently unlocked · Privacy & credits") +
      entryRow("aboutHelp", "info", "Help & support", "Common questions and troubleshooting") +
      entryRow("aboutPrivacy", "finger", "Privacy", "Storage, permissions and sharing") +
      entryRow("aboutTerms", "archive", "Terms of use", "Personal edition and important limitations") +
      entryRow("safe/historyAbout", "archive", "Version history", "What’s new") +
      entryRow("safe/replay", "week", "Replay guided tour") +
      '<div class="q-studio">' +
      btn(
        "studio",
        logo,
        "q-studio-toggle",
        studioLarge ? "Shrink studio logo" : "Enlarge studio logo",
        studioLarge
      ) +
      "<div>© " +
      buildYear +
      " Chunky Corduroy Studios Inc.</div></div>" +
      primary("return", "Back to diary", "q-end") +
      "</div>"
    );
  }
  function recordTitle(k) {
    const [day, slot] = k.split("/");
    if (slot === "month") return P.month(date(day + "-01")) + " " + day.slice(0, 4) + " · Monthly Focus";
    const d = date(day);
    const label =
      slot === "priority"
        ? "Focus"
        : slot.startsWith("note")
        ? P.categories[+slot.at(-1)] + " · Week " + D.week(d)
        : slot;
    return short(d) + " " + d.getUTCDate() + ", " + d.getUTCFullYear() + " · " + label;
  }
  const field = (text, id, value = "", type = "text", attrs = "") =>
    '<label class="q-field">' +
    text +
    '<input id="qv-' +
    id +
    '" type="' +
    type +
    '" value="' +
    esc(value) +
    '" ' +
    attrs +
    "></label>";
  function validDate(d) {
    return /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(+date(d)) && key(date(d)) === d;
  }
  function sectionEditor() {
    const start = D.monday(focus), mask = visibleMask(start);
    const count = decor.sectionOrder.filter(i => mask & (1 << i)).length;
    const rowsHtml = decor.sectionOrder
      .map(i => {
        const title = esc(globalThis.Organise14?.name(state,i) || P.categories[i]), visible = mask & (1 << i),
          n = rows(key(start) + "/note" + i).length;
        const saved = n + " " + (n === 1 ? "item" : "items");
        const detail = visible ? saved : saved + " saved";
        const header =
          '<label class="q-showline"><span class="q-label">' +
          title +
          '</span><span class="q-count">' +
          detail +
          "</span>" +
          '<input type="checkbox" role="switch" aria-label="Show ' +
          title +
          ' this week" data-section="' +
          i +
          '" ' +
          (visible ? "checked" : "") +
          "></label>";
        const buttons = sectionIcons[i]
          .map(([label], n) =>
            btn(
              "glyph/" + i + "/" + n,
              glyph(i, n) + "<span>" + label + "</span>",
              "q-symbol",
              title + " · " + label,
              n === settings.glyphs[i]
            )
          )
          .join("");
        return (
          '<section class="q-section-setting' +
          (visible ? "" : " q-off") +
          '">' +
          header +
          '<div class="q-symbols" role="group" aria-label="' +
          title +
          ' icons">' +
          buttons +
          "</div></section>"
        );
      })
      .join("");
    const sub = "Week " + D.week(start) + " · " + range(start) + " " + D.add(start, 3).getUTCFullYear();
    return (
      '<div class="q-settings-pane"><h3>' +
      sub +
      "</h3>" +
      '<div class="q-summary"><h3 aria-live="polite">' +
      (count === 4 ? "All sections visible" : count + " of 4 visible") +
      "</h3>" +
      (count === 4 ? "" : btn("showAll", "Show all", "q-textact")) +
      "</div>" +
      '<div class="q-setting-rows">' +
      rowsHtml +
      "</div>" +
      entryRow("o14/lists","todo","Name & add lists","Customise your weekly sections") +
      entryRow("o14/start","archive","Lists & projects","Filter and sort weekly entries") +
      entryRow("week14/options","week","Weekly layout","List space, progress and Focus") +
      '<div class="q-settings-foot"><div class="q-info">' +
      icon("info") +
      (state.portrait
        ? "<span>These lists appear on both portrait pages this week. Hidden entries stay saved. Icons apply to every week.</span></div>"
        : "<span>Hide a section for this week only. Its entries stay saved. Icon choices apply to every week.</span></div>") +
      primary("closeSections", "Done") +
      "</div></div>"
    );
  }
  Object.assign(paths, {
    toolbox:
      "M4 6h16a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 4 6Zm4 0V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 12h18m-14-2v4m10-4v4",
    importCal: "M4 5h16v9M4 5v15h8M8 3v4m8-4v4M4 10h16m-1 5v7m-3-3 3 3 3-3",
    moveNext: "M3 18v-3a7 7 0 0 1 7-7h9m-5-5 5 5-5 5M8 20h13",
    pdf: "M5 2h9l5 5v14H5zM13 2v6h6M9 12h6m-6 4h4",
    widgets: "M3 3h8v8H3zm11 11h7v7h-7zM3 14h8v7H3zm14-12 5 5-5 5-5-5z",
    vacation: "M2 12a10 10 0 0 1 20 0H2Zm5.5 0Q8 6 12 2q4 4 4.5 10M12 12v9M6 21h12M12 1v1",
    bin: "M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7",
  });
  const toolTitles = {
    tools: "Diary tools",
    holiday: "Holidays & vacation",
    calendar: "Calendar import",
    pdf: "Export to PDF",
    widgets: "Home screen & alerts",
    forward: "Carry forward",
    review: "Review items",
    carried: "Carry forward",
  };
  const tints = [
    ["Amber", "#9b4609", "#ffc185"],
    ["Teal", "#00675d", "#80e1c7"],
    ["Violet", "#684192", "#d6b2ff"],
    ["Rose", "#9c2756", "#ffafcd"],
  ];
  const toolDate = (d) => d.getUTCDate() + " " + short(d) + " " + d.getUTCFullYear();
  const toolSwitch = (a, label, on, sub = "", off = false) =>
    '<label class="q-row q-tog' +
    (off ? " q-inactive" : "") +
    '"><span>' +
    esc(label) +
    (sub ? subtitle(esc(sub)) : "") +
    '</span><input type="checkbox" role="switch" aria-label="' +
    esc(label) +
    '" data-feature="' +
    a +
    '" ' +
    (on ? "checked " : "") +
    (off ? "disabled" : "") +
    "></label>";
  const toolButton = (cmd, label, enable = true) =>
    enable ? primary(cmd, label) : '<button type="button" class="q-primary" disabled>' + label + "</button>";

  function toolHome() {
    const n = allCandidates().length;
    return (
      '<div class="qt-home"><div class="q-line"><h3>Android home screen</h3>' +
      btn("widgets", "Choose widget", "q-textact") +
      "</div>" +
      homeWidget() +
      '<div class="qt-homelist">' +
      entryRow(
        "forward",
        "moveNext",
        "Carry forward",
        settings.forward ? n + " unfinished · Review first" : "Off · Manual review only"
      ) +
      entryRow("holiday", "vacation", "Holidays & vacation", "Choose colours and mark time off") +
      entryRow("calendar", "importCal", "Calendar import", "Phone calendar or .ics file") +
      entryRow("pdf", "pdf", "Export to PDF", "One week, Year in View or the full year") +
      entryRow("refill/calendar", "year", "Export appointments", state.year+" calendar file (.ics)") +
      "</div>" +
      primary("hideTools", "Back to diary", "q-end") +
      "</div>"
    );
  }
  function applyTints() {
    for (const [name, idx] of [
      ["hol", settings.holidayTint],
      ["portrait-hol", settings.portraitHolidayTint],
      ["vac", settings.vacationTint],
    ]) {
      const [, l, d] = tints[idx];
        if(classic) {
          const colour=phone.dataset.classic==="night"?d:l;
          phone.style.setProperty("--qt-"+name,colour);
          phone.style.setProperty("--qt-"+name+"wash",colour+"25");
          continue;
        }
        phone.style.setProperty("--qt-" + name, "light-dark(" + l + "," + d + ")");
      phone.style.setProperty(
        "--qt-" + name + "wash",
        "color-mix(in srgb,var(--qt-" + name + ") 14%,var(--q-paper))"
      );
    }
  }
  let draftBreak = null,
    breakError = "";
  function vacationSwatches(label, prop) {
    return (
      '<div class="qt-tints"><span>' +
      label +
      '</span><div role="group" aria-label="' +
      label +
      '">' +
      tints
        .map(([n, c, d], i) =>
          btn(
            "tint/" + prop + "/" + i,
            '<span style="background:light-dark(' +
              c +
              "," +
              d +
              ')">' +
              (settings[prop] === i ? icon("check") : "") +
              "</span>",
            "qt-dot",
            label + " · " + n,
            settings[prop] === i
          )
        )
        .join("") +
      "</div></div>"
    );
  }
  function holidayPage() {
    const list = settings.breaks
      .map(([a, b], i) => {
        const text =
          a === b
            ? toolDate(date(a))
            : a.slice(0, 4) === b.slice(0, 4)
            ? a.slice(0, 7) === b.slice(0, 7)
              ? date(a).getUTCDate() + " – " + toolDate(date(b))
              : date(a).getUTCDate() + " " + short(date(a)) + " – " + toolDate(date(b))
            : toolDate(date(a)) + " – " + toolDate(date(b));
        return (
          '<div class="qt-range">' +
          btn(
            "jumpBreak/" + i,
            icon("vacation") + "<span>" + text + "</span>",
            "qt-range-open",
            "View vacation " + text
          ) +
          tool("dropBreak/" + i, "bin", "Remove vacation " + text) +
          "</div>"
        );
      })
      .join("");
    const draft = draftBreak || {};
    const rangeForm = draftBreak
      ? '<div class="qt-break-form">' +
        field("First day", "first", draft.first, "date") +
        field("Last day, inclusive", "last", draft.last, "date") +
        (breakError ? '<div class="q-error" role="alert">' + esc(breakError) + "</div>" : "") +
        '<div class="q-line">' +
        btn("cancelBreak", "Cancel", "q-secondary") +
        primary("saveBreak", "Mark vacation") +
        "</div></div>"
      : "";
    return (
      '<div class="q-inner qt-page">' +
      (draftBreak
        ? "<h2>Mark vacation</h2>" + rangeForm
        : "<div>" +
          toolSwitch(
            "colorHolidays",
            "Colour public holidays",
            settings.colorHolidays,
            "Canada and the United States"
          ) +
          (settings.colorHolidays ? (state.portrait
            ? vacationSwatches("Holidays in portrait", "portraitHolidayTint")
            : vacationSwatches("Public holidays", "holidayTint")) : "") +
          vacationSwatches("Vacation", "vacationTint") +
          '</div><div class="qt-legend">' +
          (settings.colorHolidays ? "<span>Christmas Day</span>" : "") +
          "<span>" +
          icon("vacation") +
          " Vacation</span></div>" +
          '<section class="q-group"><h3>Vacation dates</h3>' +
          (list || subtitle("No time off marked.")) +
          btn("addBreak", icon("plus") + "Add vacation", "q-secondary") +
          "</section>" +
          subtitle("Vacation appears in the week and year views. Appointments and reminders stay in place.") +
          primary("tools", "Done", "q-end")) +
      "</div>"
    );
  }
  function newBreak(first, last) {
    const merged = [];
    const spans = [...settings.breaks, [first, last]].sort((a, b) => a[0].localeCompare(b[0]));
    for (const [a, b] of spans) {
      const prev = merged.at(-1);
      if (prev && prev[1] >= a) {
        if (b > prev[1]) prev[1] = b;
      } else merged.push([a, b]);
    }
    settings.breaks = merged;
  }
  const groupNames = ["Focus", ...P.categories];
  const groupOrder = [0, ...decor.sectionOrder.map(i => i + 1)];
  function forwardPage() {
    const start = D.monday(focus),
      items = allCandidates(),
      on = settings.forward;
    const choices = groupOrder.map(i => {
      const title = groupNames[i];
      const n = items.filter((r) => r.cat === i).length;
      const hidden = i && !(visibleMask(start) & (1 << (i - 1)));
      const caption = n + " open" + (hidden ? " · Section hidden" : "");
      return toolSwitch("group/" + i, title, !!(on && n && settings.forwardGroups[i]), caption, !on || !n);
    });
    const count = plannedItems().length;
    return (
      '<div class="q-inner qt-page qt-forward"><div class="qt-forward-head"><h3>' +
      range(start) +
      " → " +
      range(D.add(start, 7)) +
      "</h3>" +
      toolSwitch("forward", "Enable carry-forward", on, "You choose what moves each time.") +
      '</div><div class="qt-groups">' +
      choices.join("") +
      "</div>" +
      subtitle("Only unfinished items are listed. Timed appointments stay on their original dates.") +
      toolButton(
        "beginReview",
        !items.length
          ? "No unfinished items"
          : !on
          ? "Carry-forward is off"
          : !count
          ? "Choose a section"
          : "Review " + count + " " + (count === 1 ? "item" : "items"),
        on && count > 0
      ) +
      "</div>"
    );
  }
  function reviewPage() {
    if (!review) return forwardPage();
    const all = plannedItems(),
      selected = all.filter((r) => review.selected.has(r.uid)),
      page = review.page,
      perPage = 5,
      n = selected.length;
    const cards = all
      .slice(page * perPage, (page + 1) * perPage)
      .map((r) => {
        const tel =
          groupNames[r.cat] + (r.cat === 0 ? " · " + P.name(r.d).slice(0, 3) + " " + r.d.getUTCDate() : "");
        return btn(
          "pickItem/" + all.indexOf(r),
          icon(review.selected.has(r.uid) ? "done" : "todo") +
            "<span>" +
            esc(r.text) +
            subtitle(tel) +
            "</span>",
          "q-row qt-pick",
          "",
          review.selected.has(r.uid)
        );
      })
      .join("");
    const pages = Math.ceil(all.length / perPage);
    return (
      '<div class="q-inner qt-page qt-review"><div class="q-line"><h3>' +
      n +
      " of " +
      all.length +
      " selected</h3>" +
      btn("selectBatch", n === all.length ? "Clear all" : "Select all", "q-textact") +
      "</div>" +
      '<div class="q-list">' +
      cards +
      "</div>" +
      (pages > 1
        ? '<div class="q-line qt-pages">' +
          (page ? tool("prevItems", "prev", "Previous items") : "<span></span>") +
          "<span>" +
          (page + 1) +
          " of " +
          pages +
          "</span>" +
          (page < pages - 1 ? tool("nextItems", "next", "Next items") : "<span></span>") +
          "</div>"
        : "") +
      (all.some((r) => r.cat === 0)
        ? '<div class="q-group"><h3>Focus items go to</h3><div class="q-segments">' +
          btn("weekday", "Same weekday", "", "", !review.monday) +
          btn("monday", "Monday", "", "", review.monday) +
          "</div></div>"
        : "") +
      subtitle("The originals will be marked with an arrow. Existing entries in the next week stay in place.") +
      toolButton("moveItems", "Carry " + n + (n === 1 ? " item" : " items") + " forward", n > 0) +
      "</div>"
    );
  }
  function carriedPage() {
    const { next, count, firstDominant, hasWeekly } = receipt;
    return (
      '<div class="q-inner qt-page"><div class="qt-success">' +
      icon("done") +
      "<h2>" +
      count +
      " " +
      (count === 1 ? "item" : "items") +
      " carried forward</h2><p>" +
      range(next) +
      "</p></div>" +
      subtitle(
        "The arrow on the previous page shows which items were carried. You can review the rest later."
      ) +
      (hasWeekly ? primary("nextLists", "View next week’s lists") : "") +
      (firstDominant
        ? btn("nextDominant", "View next Focus items", hasWeekly ? "q-secondary" : "q-primary")
        : "") +
      btn("tools", "Done", "q-textact") +
      "</div>"
    );
  }
  function homeWidget() {
    return diaryWidgetPreview(false);
  }

  // Android stores the original widget mode name, including on pinned widgets.
  const widgetLabel = mode => mode === "Dominant" ? "Focus" : mode;

  function diaryWidgetPreview(large) {
    const mode = Mobile6.modes.includes(settings.widget) ? settings.widget : "Today";
    const hidden = !!settings.widgetPrivate,
      mon = D.monday(today),
      day = key(today);
    const appointments = (id) => Planning6.appointments(id,rows)
      .filter((entry) => !entry.locked && !entry.detail?.private && !entry.done && !entry.carried)
      .map((entry) => ({ time:entry.key.slice(11), entry }));
    const dominant = (id) => rows(id + "/priority").filter((entry) => !entry.locked && !entry.detail?.private && !entry.done && !entry.carried);
    const active = appointments(day),
      priorities = dominant(day);
    const starred = active.filter((a) => a.entry.priority);
    const count = (n, s) => n + " " + s + (n === 1 ? "" : "s");
    const label =
      mode === "This week" || mode === "To do" || mode === "Weekly lists"
        ? range(mon)
        : P.name(today).slice(0, 3) + " " + today.getUTCDate() + " " + short(today);
    const status =
      !hidden && isVacation(day) && mode !== "This week" ? '<span class="q-aw-away">Vacation</span>' : "";
    const head =
      '<span class="q-aw-head">' +
      icon("week") +
      "<strong>" +
      widgetLabel(mode) +
      "</strong>" +
      status +
      '<span class="q-aw-date">' +
      label +
      "</span></span>";
    const timed = ({ time, entry }) =>
      '<span class="q-aw-event"><span class="q-aw-time">' +
      time +
      '</span><span class="q-aw-entry">' +
      esc(entry.text) +
      "</span></span>";
    const line = (item) =>
      '<span class="q-aw-event">' +
      icon("todo") +
      '<span class="q-aw-entry">' +
      esc(item.text) +
      "</span></span>";
    const open = priorities.length + starred.length;
    let body = "",
      foot = "";
    const preview7 = Mobile6.widgetPreview(settings, items);
    if (preview7) {
      body = '<span class="q-aw-agenda"><strong class="q6-next">' + esc(preview7.label) +
        '</strong><span class="q6-next">' + esc(preview7.line) + '</span></span>';
      foot = mode === "Shopping" ? "Tap an item to finish" : mode;
    } else if (mode === "Weekly lists") {
      const groups=DiaryDecor.sectionOrder.map(i=>rows(key(mon)+"/note"+i)
        .filter(r=>!r.locked&&!r.detail?.private&&!r.done&&!r.carried));
      const names=groups.map((list,n)=>P.categories[DiaryDecor.sectionOrder[n]]+" "+list.length);
      body='<span class="q-aw-agenda"><strong class="q6-next">'+names.join(" · ")+'</strong><span class="q6-next">'+
        esc(hidden?"Details hidden":groups[0][0]?.text||"No open tasks")+'</span></span>';
      foot="Tap a list to expand or fold";
    } else if (mode === "To do" || mode === "Upcoming") {
      const todo = mode === "To do";
      const visible = todo ? rows(key(mon) + "/note2").filter(r => !r.locked && !r.detail?.private && !r.done && !r.carried) :
        Mobile6.upcoming(rows, settings);
      const lines = visible.slice(0, large ? 2 : 1).map(r =>
        todo ? line(r) : '<span class="q6-next">' + r.date + ' · ' + r.time + '  ' + esc(r.entry.text) + '</span>');
      body = '<span class="q-aw-agenda">' + (hidden ? "Details hidden" : lines.join("") ||
        (todo ? "No open To do items" : "No upcoming appointments")) + '</span>';
      foot = todo ? count(visible.length, "open item") : count(visible.length, "appointment");
    } else if (mode === "This week") {
      const days = Array.from({ length: 7 }, (_, i) => D.add(mon, i));
      let events = 0,
        items = 0;
      body =
        '<span class="q-aw-week">' +
        days
          .map((d) => {
            const id = key(d),
              a = appointments(id),
              p = dominant(id);
            events += a.length;
            items += p.length + a.filter((v) => v.entry.priority).length;
            const has = !hidden && (a.length || p.length);
            return (
              '<span class="q-aw-cell' +
              (id === day ? " q-aw-present" : "") +
              '">' +
              P.name(d).slice(0, 1) +
              "<strong>" +
              d.getUTCDate() +
              '</strong><span class="q-aw-dot' +
              (has ? " q-aw-busy" : "") +
              '"></span></span>'
            );
          })
          .join("") +
        "</span>";
      foot = count(events, "appointment") + " · " + count(items, "Focus item");
    } else if (hidden) {
      const n = mode === "Today" ? active.length : open;
      body =
        '<span class="q-aw-total"><strong>' +
        n +
        "</strong> " +
        (mode === "Today" ? "appointment" : "open item") +
        (n === 1 ? "" : "s") +
        "</span>";
      foot = mode === "Today" ? count(open, "Focus item") : "Details hidden";
    } else {
      const lines = mode === "Today" ? active.map(timed) : priorities.map(line).concat(starred.map(timed));
      const max = large ? 3 : 2;
      body =
        '<span class="q-aw-agenda">' +
        (lines.length
          ? lines.slice(0, max).join("")
          : '<span class="q-aw-none">' +
            (mode === "Today" ? "No appointments today" : "No open Focus items") +
            "</span>") +
        "</span>";
      foot =
        (lines.length > max ? "+" + (lines.length - max) + " more · " : "") +
        (mode === "Today" ? count(open, "Focus item") : count(open, "open item"));
    }
    if (large) {
      const mic = '<svg class="q-icon" aria-hidden="true" viewBox="0 0 24 24">' +
        '<path d="M9 5a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 10a7 7 0 0 0 14 0M12 17v5M9 22h6"/></svg>';
      return '<div class="q-aw-wall q-aw-large"><div class="q-aw-sheet">' +
        btn("widgetOpen", head + body, "qa-widget-open", preview7 ? "Open " + widgetLabel(mode) : "Open the diary for " + P.label(today)) +
        '<div class="q-aw-foot"><span>' + foot + '</span>' +
        btn("quickAdd", "+ Quick add", "qa-widget-add") +
        btn("voiceAdd", mic, "qa-widget-voice", "Dictate a diary entry") + '</div></div></div>';
    }
    const sheet =
      '<span class="q-aw-sheet">' +
      head +
      body +
      '<span class="q-aw-foot"><span>' +
      foot +
      '</span><span class="q-aw-brand">PlanMyWeek</span></span></span>';
    return btn(
      "widgets", sheet, "q-aw-wall", "Choose an Android widget, currently " + widgetLabel(mode)
    );
  }

  function widgetsPage() {
    const mode = settings.widget || "Today";
    const choices = Mobile6.modes
      .map((n) => btn("widget/" + n, widgetLabel(n), "", "", mode === n))
      .join("");
    const privacy = btn(
      "widgetPrivate",
      "<span>Hide entry details" +
        subtitle("Show counts only on the home screen.") +
        '</span><span class="q-aw-switch" aria-hidden="true"></span>',
      "q-aw-privacy",
      "Hide entry details",
      !!settings.widgetPrivate
    );
    return (
      '<div class="q-aw-settings"><div class="q-segments q6-widget-modes" role="group" aria-label="Widget style">' +
      choices +
      "</div>" +
      '<div class="q-aw-demo">' +
      diaryWidgetPreview(true) +
      "</div>" +
      Mobile6.picker(settings, items) +
      '<div class="q-aw-tip">' +
      icon("info") +
      (mode === "To do" || mode === "Shopping" ? "<span>Tap a task on the home screen to check it off. With fingerprint lock on, open the diary to finish it.</span>" :
        mode === "This week" ? "<span>Use the widget arrows to browse weeks. Tap the date to return to this week.</span>" :
        mode === "Notebook" || mode === "Countdown" ? "<span>All widgets of this type share your selection. Journal pages stay private.</span>" :
        "<span>Use Quick add or the microphone to draft an entry. Add separate To do, Focus and Upcoming widgets to keep them side by side.</span>") + "</div>" +
      privacy +
      primary("pinWidget", "Add to home screen", "q-end") +
      Mobile6.controls(settings, btn, subtitle) +
      btn("tools", "Done", "q-textact") +
      "</div>"
    );
  }

  const seriesBySlot = new Map();
  // These indexes hold only time strings and offsets into the current series
  // list. A restore, edit, sync, lock or unlock replaces the entire generation.
  const slotsByDay=new Map(), byMonth=new Map();
  const misses=new Set();
  let generation=0;
  function rebuild() {
    // The repeat order is significant. When several series share an hour the
    // oldest one wins, and a real appointment always has precedence.
    series = [];
    slotsByDay.clear();
    byMonth.clear();
    misses.clear();
    indexed.clear();
    rows.generation=++generation;
    rows.eventSpan=0;
    for (const [k,bucket] of items) {
      const slot=k.slice(11);
      if(Planning6.validTime(slot)){
        const id=k.slice(0,10);
        if(!slotsByDay.has(id))slotsByDay.set(id,[]);
        slotsByDay.get(id).push(slot);
      }
      for(const row of bucket){
        if(row.repeat && row.repeat!=="Never")series.push(row);
        if(row.eventKind)rows.eventSpan=Math.max(rows.eventSpan,row.span||1);
      }
    }
    rows.timed=timedRows;
    if(state.rows)state.rows.timed=timedRows;
    rows.clearEvents?.();
    series.sort((a, b) => Number(a.id) - Number(b.id));
    seriesBySlot.clear();
    for (const row of series) {
      const slot = row.key.slice(11);
      if (!seriesBySlot.has(slot)) seriesBySlot.set(slot, []);
      seriesBySlot.get(slot).push(row);
    }
  }
  // The reference order is preserved even for two repeating appointments
  // at the same hour. Narrow the search before evaluating skips and ordinals.
  function monthIndex(month) {
    let bucket=byMonth.get(month);
    if(bucket)return bucket;
    const candidates=new Map(),times=[];
    for(const [slot,templates] of seriesBySlot){
      const active=[];
      for(let i=0;i<templates.length;i++){
        const r=templates[i];
        if(r.key.slice(0,7)>month||r.detail?.until&&r.detail.until.slice(0,7)<month)continue;
        active.push(i);
      }
      if(!active.length)continue;
      candidates.set(slot,active);
      if(Planning6.validTime(slot))times.push(slot);
    }
    bucket={candidates,times};
    if(byMonth.size>=12)byMonth.delete(byMonth.keys().next().value);
    byMonth.set(month,bucket);
    return bucket;
  }
  function timedRows(id){
    const booked=slotsByDay.get(id)||[];
    const recurring=series.length?monthIndex(id.slice(0,7)).times:[];
    if(!booked.length&&!recurring.length)return [];
    const slots=recurring.length?[...new Set([...booked,...recurring])]:booked.slice();
    return slots.sort().flatMap(t=>rows(id+"/"+t));
  }
  // Keep original IDs, source keys and repeat histories intact, including old backups.
  function rows(k) {
    return Planning6.ordered(sourceRows(k));
  }
  function sourceRows(k) {
    const actual = items.get(k) || [];
    if (!series.length || (actual.length && k.includes(":"))) return actual;
    if (indexed.has(k)) return indexed.get(k);
    const slot = k.slice(11);
    const candidates = seriesBySlot.get(slot);
    if (!candidates || misses.has(k)) return actual;
    const active=monthIndex(k.slice(0,7)).candidates.get(slot);
    if(!active)return actual;
    const day = k.slice(0, 10);
    const d = date(day);
    const found = [];
    for (const i of active) {
      const r=candidates[i];
      if (!Planning6.occurs(r, day, d)) continue;
      found.push(r);
      if (slot.includes(":")) break;
    }
    // Repeated reads of an empty interval in the same drawing should not
    // run every recurrence rule again. Retain a bounded set of keys only.
    if (!found.length) {
      if(misses.size>=1024)misses.clear();
      misses.add(k);
      return actual;
    }
    const result = actual.concat(found.map(r => ({
      ...r, key:k, seriesId:r.id, id:undefined, repeat:null, skip:null, done:false, carried:false, carriedTo:null,
        detail:r.detail && {...r.detail, until:null, waiting:null, waitingFor:null, follow:null, trail:null,...(globalThis.Plan8?.occurrence(r,day)||{})}
    })));
    indexed.set(k, result);
    return result;
  }
  function markRepeats(days, year) {
    for (const slot of seriesBySlot.keys()) {
      if (slot.startsWith("note")) continue;
      for (let d = D.date(year, 0, 1); d.getUTCFullYear() === year; d = D.add(d, 1)) {
        const id = key(d);
        if (!days.has(id) && rows(id + "/" + slot).length) days.add(id);
      }
    }
  }
  const initialSettings = JSON.stringify(settings);
  function hydrate(prefs) {
    Object.assign(settings, JSON.parse(initialSettings));
    try {
      loadPrefs(JSON.parse(prefs || "{}"));
    } catch {}
    confirmed = JSON.stringify(settings);
    style();
  }
  function updatePage() {
    today = D.localDate();
    focus = state.start;
    state.settings = settings;
    if (state.reviewWeek !== key(state.start) || state.annual) state.reviewWeek = null;
  }
  function navigate(d, which) {
    if (!Number.isFinite(+d) || D.monday(d) < first || D.monday(d) > last) return;
    if (which == null) state.selectedDate = key(d);
    state.start = D.monday(d);
    state.side = which ?? Number([0, 5, 6].includes(d.getUTCDay()));
    // Explicit right-page destinations are weekly list actions, including
    // carry-forward receipts and searches for a note on its Monday key.
    if (which === 1) state.listsCollapsed = false;
    state.year = state.start < D.date(2027, 0, 1) ? 2027 : d.getUTCFullYear();
    state.annual = false;
    closeSheet();
    render();
  }
  const recovery = DiaryRecovery({
    ...api, menu, settings, recordTitle, icon, btn, book, primary, entryRow, toolButton, toolSwitch, about: () => show("about"),
  });
  const find = DiarySearch({...api,settings,recordTitle,rows,icon,btn,navigate,openYear,menu,range,entryRow,primary});
  const refill = DiaryRefill.attach({...api,settings,menu,entryRow,covers,primary,btn,show,persist,hydrate,navigate,openYear});
  const menuGroups = [
    ["Plan", ["day12/today","s15/start","s15/templates","d15/batch","d15/reflect","w13/start","shelf7","day12/capture","day12/morning","day12/evening","focus16/review","day12/report","quickAdd","o9/inbox","glance7","p8/tomorrow","p8/compare","schedule9","balance9","lastyear9","p8/tasks","free7","weeklyReview","dayView","jumpDate","bookmark"]],
    ["Write", ["notebook","scratch","journal","sticky7","folio/ink","folio/signs","j8/index","j8/reflection","drafts"]],
    ["Organise", ["d15/people","d15/saved","o14/start","p8/someday","p8/projects","p8/history","waiting","o9/tags","o9/shopping","o9/packing","d9/money","t13/countdowns","countdowns","events","t13/routines","taskTemplates","routine","tools","folio/refill9","years","yearLayers7","refill"]],
    ["Goals & habits", ["j8/habits","j8/goals","j8/annual","j8/keepsake"]],
    ["Android", ["a8/centre","d9/digest","a8/links","a8/style","a8/lock"]],
    ["Personalise", ["d15/quiet","s15/hours","week14/options","w13/read","w13/weather","themes","custom7","reading7","diaryLayout","folio/shortcuts","folio/dates","paperOptions","cover","folio/cover","folio/inside","sections","reminders","widgets"]],
    ["Protect & recover", ["s10/home","safe/history15","d9/health","safe/lock","privacy7","folio/private","folio/storage","transfer7","safe/bin","safe/auto","safe/health","backup"]],
    ["Help", ["safe/tour","about"]]
  ];
  let collapsed = [];
  try {
    const saved = JSON.parse(localStorage.getItem("collapsedGroups") || "[]");
    if (Array.isArray(saved)) collapsed = saved;
  } catch {}
  function menu() {
    updatePage();
    const { version, build } = window.DiaryBuild || { version: "0.16.3", build: "28" };
    const rowsByName = new Map([
      ["w13/start","week","Plan next week","Review, carry forward and choose your Focus"],
      ["s15/start","clock","Plan my time","Find openings and balance the week"],
      ["s15/hours","clock","Working hours","Set a schedule for each weekday"],
      ["s15/templates","week","Week templates","Save and reuse a weekly plan"],
      ["d15/people","people","People & follow-ups","History, calls and unanswered email"],
      ["d15/batch","todo","Select multiple entries","Move, copy, group or complete"],
      ["d15/reflect","pen","Weekly reflection","Accomplishments, open tasks and highlights"],
      ["d15/saved","search","Saved searches","Run your favourite filters"],
      ["d15/quiet","pen","Distraction-free mode","Hide controls and weekly lists while you write"],
      ["safe/history15","archive","Activity & recovery","Compare a week or restore one entry"],
      ["o14/start","todo","Lists & projects","Sort, filter and organise your week"],
      ["week14/options","week","Weekly layout","List space, progress and Focus"],
      ["w13/weather","today","Weather strip","Forecasts in day headings · optional"],
      ["w13/read","style","Reading & motion","Larger controls, contrast and quieter transitions"],
      ["t13/routines","todo","Flexible routines","Repeat Focus items and weekly tasks"],
      ["t13/countdowns","clock","Weekly countdowns","Choose dates to watch on the spread"],
      ["day12/today","today","My Day","Hold Today for calls, deadlines and available time"],
      ["day12/capture","pen","Add in plain English","Preview an appointment offline"],
      ["day12/morning","bell","Morning briefing","Personal summary and notification time"],
      ["day12/evening","clock","Evening wrap-up","Reflect and choose what moves to tomorrow"],
      ["focus16/review","today","Unfinished Focus","Review today’s appointments and linked items"],
      ["day12/report","year","Insights","Week, month and year in numbers"],
      ["d9/money","archive","Money planner","Bills, paydays, expenses and subscriptions"],
      ["d9/digest","bell","Daily digest","Combine alerts and follow up on open items"],
      ["s10/home","devices10","Sync Centre","OneDrive, Google Drive and My Devices"],
      ["d9/health","done","Diary health check","Copies, storage, reminders and duplicates"],
      ["folio/inside","week","Inside cover","If found, please contact…"],
      ["folio/signs","pen","Signatures & stamps","Save handwriting for your week"],
      ["folio/refill9","week","Print a refill","Cut to fit your paper planner"],
      ["schedule9","clock","Move & resize","Drag appointments and To do items"],
      ["balance9","week","Weekly balance","Busy days and hours by category"],
      ["lastyear9","year","This time last year","Compare the same weekdays"],
      ["o9/tags","archive","Tags & projects","Filter your diary by tag or project"],
      ["o9/shopping","todo","Shopping lists","Items by category and reusable lists"],
      ["o9/packing","week","Packing lists","Holidays, work trips and templates"],
      ["o9/inbox","pen","Quick capture","An inbox for ideas to sort later"],
      ["p8/compare","week","Compare two weeks","Availability, moves and time blocks"],
      ["p8/tomorrow","today","Tomorrow’s page","Prepare and plan tomorrow"],
      ["p8/tasks","todo","Tasks & deadlines","Subtasks and upcoming work"],
      ["p8/someday","pen","Someday","Undated ideas and tasks"],
      ["p8/projects","archive","Projects","Costs, packing and linked pages"],
      ["p8/history","clock","Appointment history","Previous and next visits"],
      ["j8/habits","done","Habits","Track the week and set reminders"],
      ["j8/annual","year","Annual progress","Milestones, projects and habits"],
      ["j8/goals","todo","Goals & milestones","Personal plans and achievements"],
      ["j8/reflection","today","Daily reflection","Mood and highlights"],
      ["j8/index","week","A–Z index","Organise personal references"],
      ["j8/keepsake","archive","Year in Review","Create a personal keepsake PDF"],
      ["a8/centre","bell","Notification centre","Upcoming, snoozed and missed"],
      ["a8/style","widgets","Widget appearance","Background and lettering"],
      ["a8/lock","finger","Lock screen shortcut","Quick capture on Android"],
      ["a8/links","clock","Appointment connections","Contacts and invitations"],
      ["folio/ink","pen","Write on this week","Handwriting and margin notes"],
      ["folio/shortcuts","sections","Writing shortcuts","Choose three buttons"],
      ["folio/dates","year","Holidays & observances","Regions, special dates and moon phases"],
      ["folio/cover","style","Cover photograph","Personalise your diary"],
      ["folio/storage","backup","Storage & attachments","View space and review unused clips"],
      ["folio/private","finger","Private entries","Protect individual appointments, notes and pages"],
      ["glance7","week","My Week at a Glance","Weekly goals and totals"],
      ["free7","clock","Find free time","Preparation, travel and appointment"],
      ["yearLayers7","year","Year in View layers","Dates, milestones and colour"],
      ["shelf7","week","My Diaries","Covers, archived years and new refills"],
      ["sticky7","pen","Sticky notes & stickers","Attach a note or mark this week"],
      ["privacy7","finger","Journal & screen privacy","Journal lock and Recent apps"],
      ["transfer7","backup","Transfer to a new phone","Verified copies and available space"],
      ["custom7","style","My colours & ribbons","Save colours and mark several weeks"],
      ["reading7","search","Reading glasses",state.glasses?"Return to normal size":"Temporarily enlarge the paper"],
      ["jumpDate", "year", "Go to date", "Jump to a week or the current time"],
      ["taskTemplates", "todo", "Task templates", "Preview daily and weekly routines"],
      ["diaryLayout", "sections", "Diary layout", "Opening cover, hours and weekend shading"],
      ["about", "info", "About", "Version " + version + " · Build " + build],
      ["quickAdd", "pen", "Quick add", "Type or dictate an entry"],
      ["weeklyReview", "done", "Weekly review", "Carry, complete or leave unfinished items"],
      ["dayView", "today", "Day view", "Appointments and Focus items"],
      ["drafts", "pen", "Unfinished drafts", "Resume a draft after an interruption"],
      ["notebook", "week", "Notebook", "Pages, sketches, shopping lists and templates"],
      ["scratch", "pen", "Weekly scratchpad", "A page for this week"],
      ["journal", "today", "Daily journal", "Memories, accomplishments and reflections"],
      ["waiting", "clock", "Waiting for", "Follow-ups and elapsed days"],
      ["countdowns", "year", "Countdowns", "Important dates"],
      ["events", "year", "Dates & events", "Birthdays, anniversaries and multi-day plans"],
      ["bookmark", "week", "Weekly bookmarks", "Mark important weeks with coloured ribbons"],
      ["routine", "archive", "Copy weekly routine", "Choose entries and a destination week"],
      ["tools", "toolbox", "Diary tools", "Import, PDF, widgets and planning"],
      ["sections", "sections", "Weekly sections", "Visibility and icons"],
      ["themes", "style", "Themes & writing", palettes[settings.scheme][0] + " · " + (writing16?.name() || fonts[settings.pen][0])],
      ["paperOptions", "style", "Paper, embossing & sound"],
      ["cover", "week", "Leather cover", covers[settings.cover][0]],
      ["reminders", "bell", "Reminders", "Focus and Monday review"],
      ["widgets", "widgets", "Home screen & alerts", "Widgets, sound and quiet hours"],
      ["years", "archive", "Diary years", "Year in View and archives"],
      ["refill", "moveNext", "Year-end refill", "Preview a new diary or reopen an archive"],
      ["safe/auto", "backup", "Automatic backups", "Schedule and backup history"],
      ["safe/health", "done", "Backup health", "Alerts and verification"],
      ["safe/tour", "week", "Guided tour"],
      ["safe/bin", "bin", "Recently deleted", "Recover items for 30 days"],
      ["safe/lock", "finger", "Fingerprint lock"],
      ["backup", "archive", "Backup & restore", "Manual files and recovery"],
    ].map(([a,i,t,s])=>[a,entryRow(a,i,t,s)]));
    const rowsHtml = menuGroups.map(([label, names]) =>
      '<details class="pm-group"'+(collapsed.includes(label)?"":" open")+'><summary>'+label+icon("next")+
      '</summary>'+names.map(a=>rowsByName.get(a)).join("")+
      (label==="Personalise"?toolSwitch("open","Open on Today",settings.open,"On the first visit each morning"):"")+
      '</details>').join("");
    panel(
      "menu",
      "PlanMyWeek",
      '<div class="q-diary-menu">' +
        (!state.portrait
          ? entryRow("today", "today", "Today") + entryRow("search", "search", "Search diary")
          : "") +
        '<div class="menu9"></div>'+recovery.menuAction() + rowsHtml +
        "</div>",
      null
    );
    const sections = [...sheet.querySelectorAll(".pm-group")];
    const filtering=globalThis.Diary9?.tools(sheet,sections,settings,rowsByName,persist,showError);
    for (const group of sections) group.ontoggle = () => {
      if (filtering?.()) return;
      if (!group.isConnected) return;
      collapsed = sections.flatMap((el,i) => el.open ? [] : [menuGroups[i][0]]);
      try { localStorage.setItem("collapsedGroups", JSON.stringify(collapsed)); } catch {}
    };
  }
  function panel(name, title, content, parent) {
    active = name;
    openSheet(
      title,
      content,
      name === "themes" ? () => leaveThemes(true) : parent ? () => show(parent) : null,
      "panel " + (name === "menu" ? "navigation" : "")
    );
  }
  function leaveThemes(toMenu) {
    const refresh = window.DiaryBuild?.themedTasks && enteredScheme !== null && enteredScheme !== settings.scheme;
    enteredScheme = null;
    if (toMenu) menu();
    else closeSheet();
    if (!refresh) return;
    // Only navigation state travels to the replacement Android task. All
    // changes have already been confirmed by the store before we get here.
    const {start,side,annual,year,half,listsCollapsed,hourStart} = state;
    const view = JSON.stringify({week:key(start),side,annual,year,half,listsCollapsed,hourStart,toMenu});
    return request({op:"refreshRecents",view},false);
  }
  function show(name = active, preserve = false) {
    if (name === "menu") return menu();
    updatePage();
    const pos = preserve ? sheet.scrollTop : 0;
    const names = {
      ...toolTitles,
      themes: "Themes & writing",
      sections: "Weekly sections",
      backup: "Backup & restore",
      years: "Diary years",
      about: "About",
      pickCal: "Calendar import",
    };
    const builders = {
      tools: toolHome,
      widgets: widgetsPage,
      sections: sectionEditor,
      themes,
      years,
      about,
      holiday: holidayPage,
      backup: backupPage,
      calendar: calendarPage,
      pickCal: calendarPage,
      forward: forwardPage,
      review: reviewPage,
      carried: carriedPage,
      pdf: printOptions,
    };
    const parents = {
      tools: "menu",
      widgets: "tools",
      calendar: "tools",
      pickCal: "tools",
      pdf: "tools",
      holiday: "tools",
      forward: "tools",
      review: "forward",
      carried: "tools",
      sections: "menu",
      themes: "menu",
      about: "menu",
      years: "menu",
      backup: "menu",
    };
    panel(name, names[name], builders[name](), parents[name]);
    if (name === "pdf") {
      if (printing.period==="Keepsake") keepsake.bind(sheet);
      else drawPrint($("#pdf-preview"));
      if(printing.refill)Paper9.bindPrint(sheet,printing);
    }
    sheet.scrollTop = pos;
  }
  async function persist(next = active, quiet = false) {
    const encoded = JSON.stringify(settings);
    if (encoded !== confirmed) {
      const result = await request({ op: "prefs", prefs: encoded },true,quiet);
      if (!result) {
        hydrate(confirmed);
        render();
        return;
      }
      confirmed = encoded;
    }
    if (quiet) return true;
    style();
    render();
    if (next) show(next, true);
    return true;
  }
  function years() {
    const yr = state.year;
    let list = "";
    for (let i = Math.max(2026, Math.min(yr - 2, 2095)); i <= Math.min(2099, Math.max(2030, yr + 2)); i++) {
      list += entryRow(
        "annual/" + i,
        "year",
        String(i),
        DiaryRefill.isArchived(settings,i) ? "Archived · Read-only" : i === 2026
          ? "From 21 December"
          : i < today.getUTCFullYear()
          ? "Previous diary"
          : i === today.getUTCFullYear()
          ? "Current year"
          : ""
      );
    }
    return (
      '<div class="q-inner"><form id="choose-year"><label>Go to year<input id="year-choice" type="number" min="2026" max="2099" required value="' +
      yr +
      '"></label><button class="q-primary">Open Year in View</button></form><div class="q-list">' +
      list +
      "</div></div>"
    );
  }
  function openYear(y) {
    if (!Number.isInteger(y) || y < 2026 || y > 2099) return;
    state.year = y;
    state.annual = true;
    state.half = y === 2026 ? 1 : 0;
    closeSheet();
    render();
  }
  function allCandidates() {
    const items = [];
    for (const i of groupOrder)
      for (let n = 0; n < (i === 0 ? 7 : 1); n++) {
        const d = D.add(state.start, n);
        const k = key(d) + "/" + (i === 0 ? "priority" : "note" + (i - 1));
        for (const r of rows(k)) if (!r.locked && !r.carried && !r.done && !r.eventKind)
          items.push({ ...r, cat: i, d, uid: r.id ?? ("s" + r.seriesId + ":" + k) });
      }
    return items;
  }
  function plannedItems() {
    return allCandidates().filter((r) => settings.forwardGroups[r.cat]);
  }
  async function commitItems() {
    if (!settings.forward || !review || review.week !== key(state.start)) return;
    const chosen = plannedItems().filter((r) => review.selected.has(r.uid));
    if (!chosen.length) return;
    const result = await request({
      op: "carryBatch",
      start: key(state.start),
      selection: chosen.map(r=>({key:r.key,id:r.id,seriesId:r.seriesId,action:"carry"})),
      monday: key(state.start),
      ids: chosen.map((r) => r.id).filter(Boolean),
      toMonday: review.monday,
    });
    if (!result) return;
    const next = D.add(state.start, 7),
      dominant = chosen.find((r) => !r.cat);
    receipt = {
      next,
      count: result.changed ?? chosen.length,
      hasWeekly: chosen.some((r) => r.cat !== 0),
      firstDominant: dominant ? (review.monday ? next : D.add(dominant.d, 7)) : null,
    };
    review = null;
    render();
    show("carried");
  }
  function backupPage() {
    const note = api.verifiedCount();
    return (
      '<div class="q-inner">' +
      entryRow("safe/history15", "archive", "Activity & recovery", "Compare a week or restore one entry") +
      entryRow("safe/auto", "lock", "Automatic backups", "Encrypted copies and backup history") +
      entryRow("refill/cloud", "backup", "Encrypted cloud copy", "Google Drive, OneDrive or local storage") +
      entryRow("safe/open", "folder", "Open encrypted backup", "Compare, merge or replace from a .qvb file") +
      entryRow("safe/bin", "bin", "Recently deleted", "Restore individual items") +
      "<h3>Manual JSON file</h3>" +
      "<p>Includes all years, appointments, lists, reminders, carried items, repeats, imported events, vacations, appearance and widget preferences.</p>" +
      "<p>This JSON file contains readable diary entries. Save it in a private location you trust.</p>" +
      (note != null
          ? "<p>The original database migration verified " +
          Number(note) +
          " original entries. A recovery copy stays in the app.</p>"
        : "") +
      primary("exportData", "Save backup") +
      btn("restoreData", "Compare & restore JSON", "q-secondary") +
      "<p>Merge adds missing entries and notebook pages. Conflicts stay as they are on this phone. Replace all requires a second confirmation. A private safety copy is saved before either change.</p>" +
      '<p class="result" role="status"></p></div>'
    );
  }
  let calendarRows = null,
    calendarStatus = "",
    calendarStart = "",
    calendarEnd = "",
    calSource = "phone";
  function calendarPage() {
    if (!calendarStart) {
      calendarStart = key(state.start);
      calendarEnd = key(D.add(state.start, 6));
    }
    if (!calendarRows)
      return (
        '<div class="q-inner"><div class="q-segments">' +
        btn("calSource/phone", icon("system") + "Phone calendar", "", "", calSource === "phone") +
        btn("calSource/ics", icon("archive") + ".ics file", "", "", calSource === "ics") +
        "</div>" +
        (calSource === "phone" ? entryRow("calendar7","importCal","Check phone calendar","Preview changes to imported entries") : "") +
        '<form id="calendar-range">' +
        field("From", "calstart", calendarStart, "date", 'required min="2026-12-21" max="2099-12-31"') +
        field("Through", "calend", calendarEnd, "date", 'required min="2026-12-21" max="2099-12-31"') +
        '<button class="q-primary">' +
        (calSource === "phone" ? "Read calendar" : "Choose .ics file") +
        "</button></form>" +
        "<p>Choose up to 12 months. Review events before adding a copy. Changes in your diary will not update the source calendar.</p>" +
        "<p>All-day events become Focus items. Timed events must start on a printed time in the diary.</p></div>"
      );
    const chosen = calendarRows.filter((r) => r.chosen).length;
    return (
      '<div class="q-inner"><div class="q-line"><h3>' +
      chosen +
      " selected</h3>" +
      btn("toggleImport", chosen ? "Clear all" : "Select all", "q-textact") +
      "</div>" +
      (calendarStatus ? '<p role="status">' + esc(calendarStatus) + "</p>" : "") +
      '<div class="q-list">' +
      calendarRows
        .map((r, i) => {
            const detail = [recordTitle(r.key), r.duration && r.duration + " min", r.location, r.reason].filter(Boolean).join(" · ");
          const html =
            icon(r.reason ? "info" : r.chosen ? "done" : "todo") +
            "<span>" +
            esc(r.text) +
            subtitle(esc(detail)) +
            "</span>";
          return r.reason
            ? '<div class="q-row unavailable">' + html + "</div>"
            : btn("impPick/" + i, html, "q-row", "", r.chosen);
        })
        .join("") +
      "</div>" +
      (chosen ? primary("importData", "Import " + chosen + (chosen === 1 ? " event" : " events")) : "") +
      btn("chooseCalendar", "Change source or dates", "q-secondary") +
      btn("return", "Back to diary", "q-textact") +
      "</div>"
    );
  }
  async function readCalendar() {
    calendarStart = $("#qv-calstart").value;
    calendarEnd = $("#qv-calend").value;
    if (
      !validDate(calendarStart) ||
      !validDate(calendarEnd) ||
      calendarEnd < calendarStart ||
      date(calendarEnd) - date(calendarStart) > 365 * 86400000
    )
      return showError("Choose a range of up to 12 months.");
    const response = await request(
      { op: "calendar", source: calSource, start: calendarStart, end: calendarEnd },
      false
    );
    if (!response) return;
    const uids = new Set(
        Array.from(items.values())
          .flat()
          .map((r) => r.calendarUid)
          .filter(Boolean)
      ),
        claimed = new Map();
    calendarRows = [];
    for (const e of response.events || []) {
      const [day, slot] = e.key.split("/");
      if (!validDate(day) || day < calendarStart || day > calendarEnd || !slot) continue;
      const all = slot === "priority";
      let reason = "";
      if (!all && !Planning6.validTime(slot)) reason = "Outside printed times";
      else if (
        uids.has(e.uid) ||
        rows(e.key).some((r) => r.text.trim().toLowerCase() === e.text.trim().toLowerCase())
      )
        reason = "Already in diary";
        else if (DiaryRefill.isArchived(settings, day)) reason = "Archived";
        else if (!all && !Plan7.calendarFits(e, rows, claimed)) reason = "Time occupied";
      else if (!e.text.trim() || e.text.length > 80) reason = "Title must have 1–80 characters";
      if (!reason) {
          if (!all) claimed.get(day).push(e);
        uids.add(e.uid);
      }
      calendarRows.push({ ...e, reason, chosen: !reason });
    }
    calendarStatus =
      (calendarRows.length
        ? "Existing entries and occupied times are protected."
        : "No events found for these dates.") +
      (response.skipped ? " Unsupported events skipped: " + Number(response.skipped) + "." : "");
    show("calendar");
  }
  async function importData() {
    const selected = calendarRows.filter((e) => e.chosen && !e.reason);
    if (!selected.length) return;
    const payload = selected.map((e) => ({
      key: e.key,
      text: e.text,
      calendarUid: e.uid,
      calendarId: e.calendarId || undefined,
        duration: e.duration ?? undefined,
        location: e.location ?? undefined,
      priority: e.key.endsWith("/priority"),
    }));
    if (JSON.stringify(payload).length > 1600000) return showError("Choose fewer events in one import.");
    const result = await request({ op: "import", items: payload });
    if (!result) return;
    for (const r of selected) {
      r.chosen = false;
      r.reason = "In diary";
    }
    const d = date(selected[0].key.slice(0, 10));
    state.start = D.monday(d);
    state.side = Number([0, 5, 6].includes(d.getUTCDay()));
    state.annual = false;
    calendarStatus = (result.changed ?? selected.length) + " events added. Existing appointments were kept.";
    render();
    show("calendar");
  }

  const printing = { period:"Week",size:"Letter",entries:true,ink:true,refill:false,
    trim:"4 × 6 in",width:101.6,height:152.4 };
  let keepsake;
  function printOptions() {
    const book=printing.period==="Keepsake";
    if(book)keepsake??=Keepsake12.create(settings,state.year,covers);
    else keepsake=null;
    const opts = (prop, v, label = v) =>
      btn("pdfoption/" + prop + "/" + v, label, "", "", printing[prop] === v);
    return (
      '<div class="q-inner qt-print"><div class="q-segments">' +
      opts("period", "Week", "This week") +
      opts("period", "Year", "Year in View") +
      opts("period", "Full", "Full year") +
      "</div>" +
      '<div class="q-segments k12-choice">'+opts("period","Keepsake","Diary keepsake")+'</div>'+
      (printing.period==="Full" ? "<p>"+state.year+" · Year in View followed by each weekly spread. The first and last spreads include adjacent diary days. The preview shows the opening page.</p>" : "")+
      (book?keepsake.options():'<div id="pdf-preview"></div>')+'<div class="q-segments">' +
      opts("size", "Letter") +
      opts("size", "A4") +
      "</div>" +
      (book ? "" : toolSwitch(
        "printEntries",
        "Include personal entries",
        printing.entries,
        "Clear to print blank writing space."
      ) +
      (printing.entries && printing.period!=="Year" ? toolSwitch("printInk","Include weekly ink",printing.ink,"Includes marks you placed on the page.") : "") +
      toolSwitch("printRefill","Trim to fit a paper planner",printing.refill,"Print two facing pages on one sheet."))+
      (printing.refill ? Paper9.printOptions(printing) :
        (window.DiaryDesktop ? "<p>Choose landscape orientation and print at actual size. Select Save as PDF for a file.</p>" :
        "<p>Uses the landscape sections and a light paper background. In Android’s print screen, choose Save as PDF and landscape orientation.</p>")) +
      primary("print", "Print or save PDF") +
      '<p class="yr6-progress" role="status"></p>'+
      "</div>"
    );
  }
  async function drawPrint(host, start = state.start, annual = printing.period !== "Week") {
    const year = state.year;
    const book=printing.period==="Keepsake"?keepsake:null;
    let printState = { ...state, start, h: 1170, pdf: true, portrait: true, annual, year };
    if (book) printState=book.spread(printState);
    if (!book && annual && printing.entries) {
      printState.days = new Set(state.days);
      markRepeats(printState.days,year);
    }
    if (!book && !printing.entries) {
      Object.assign(printState, {
        rows: () => [], eventsFor: () => [], markDates7:()=>"",
        noteItems: () => [],
        priorityItems: () => [],
        isPriority: () => false,
        hasDay: () => false,
        read: () => "",
        settings: { ...settings, breaks: [] },
      });
    }
    const end = D.add(start, 6);
    const dates = start.getUTCFullYear()===end.getUTCFullYear()
      ? range(start)+" "+end.getUTCFullYear()
      : toolDate(start)+" – "+toolDate(end);
    const caption = annual
      ? "Year in View · " + year
      : "Week " + D.week(start) + " · " + dates;
    const spread=()=>P.page(printState,0)+P.page(printState,1);
    host.insertAdjacentHTML("beforeend",
      '<div class="print-page ' +
      printing.size +
      '"><div class="print-caption"><strong>PlanMyWeek</strong><span>' +
      caption +
      "</span></div>" +
      '<div class="spread">' +
      ((book?book.choices.entries:printing.entries) ? spread() : decor.blankSpread(spread)) +
      "</div></div>");
    const page=host.lastElementChild;
    if(!annual && (book?book.choices.ink:printing.entries && printing.ink))Paper9.printInk(page,printState);
    page.querySelectorAll(".hit,.corner").forEach((e) => e.remove());
    Paper9.trim(page,printing);
    if (host.id !== "print-pages") await decor.fit(page);
  }
  async function printDiary() {
    if (document.getElementById("print-pages")) return;
    const book=printing.period==="Keepsake"?keepsake:null;
    const ready=()=>{
      if(!book || book.allowed())return true;
      showError("The journal changed or locked. Open Diary keepsake again to review your selection.");
      return false;
    };
    if(!ready())return;
    const host = document.createElement("div");
    host.id = "print-pages";
    document.body.appendChild(host);
    const format = document.createElement("style");
    format.textContent = "@media print{@page{size:" + printing.size + " landscape;margin:0}}";
    document.head.appendChild(format);
    const progress=$(".yr6-progress");
    sheet.inert=true;
    try {
      if(book)host.innerHTML=book.cover();
      await drawPrint(host);
      if (printing.period==="Full" || book) {
        const begin=D.monday(D.date(state.year,0,1)), end=D.date(state.year+1,0,1);
        for(let d=begin<first?first:begin;d<end;d=D.add(d,7)){
          if(!progress?.isConnected)return;
          if(host.childElementCount%4===1) {
            progress.textContent="Preparing week "+D.week(d)+"…";
            await new Promise(resolve=>setTimeout(resolve,0));
          }
          state.indexEvents?.(d);
          await drawPrint(host,d,false);
        }
      }
      if(book){
        if(!progress?.isConnected||!ready())return;
        book.append(host);
        await Promise.all([...host.querySelectorAll("img")].map(img=>img.decode()));
      }
      if(progress)progress.textContent=book?"Ready to print your diary keepsake":"Ready to print · "+host.childElementCount+" pages";
      await decor.fit(host);
      await document.fonts.ready;
      if(!progress?.isConnected||!ready())return;
      await request({ op: "print", size: printing.size }, false);
    } catch {
      showError("The PDF could not be prepared. Review the selected pages and photographs, then try again.");
    } finally {
      sheet.inert=false;
      if(progress)progress.textContent="";
      state.indexEvents?.();
      host.remove();
      format.remove();
    }
  }
  const actions = new Set([
    "tools",
    "widgets",
    "widget",
    "widgetOpen",
    "widgetPrivate",
    "alert6",
    "pinWidget",
    "calendar",
    "calSource",
    "chooseCalendar",
    "impPick",
    "toggleImport",
    "importData",
    "pdf",
    "print",
    "pdfoption",
    "backup",
    "restoreData",
    "exportData",
    "forward",
    "review",
    "beginReview",
    "moveItems",
    "selectBatch",
    "pickItem",
    "prevItems",
    "nextItems",
    "monday",
    "weekday",
    "nextDominant",
    "nextLists",
    "holiday",
    "tint",
    "jumpBreak",
    "dropBreak",
    "addBreak",
    "cancelBreak",
    "saveBreak",
    "sections",
    "closeSections",
    "showAll",
    "glyph",
    "mode",
    "scheme",
    "pen",
    "leather",
    "tab",
    "themes",
    "cover",
    "years",
    "annual",
    "about",
    "studio",
    "search",
    "found",
    "less",
    "more",
    "return",
    "hideTools",
  ]);
  async function dispatch(cmd, v, w) {
    if (cmd === "return" && active === "themes") return leaveThemes(false);
    if (cmd === "return" || cmd === "closeSections" || cmd === "hideTools") return closeSheet();
    if (cmd === "themes" || cmd === "cover") {
      enteredScheme = settings.scheme;
      tab = cmd === "cover" ? "Cover" : "Colours";
      return show("themes");
    }
    if (cmd === "tab") {
      tab = v;
      return show("themes", true);
    }
    if (["mode", "scheme", "pen", "leather"].includes(cmd)) {
      if (cmd === "pen" && settings.writing16) settings.writing16.active="";
      if (cmd === "scheme" && settings.paper7) settings.paper7.active = "";
      settings[cmd === "leather" ? "cover" : cmd] = cmd === "mode" ? v : +v;
      return persist();
    }
    if (cmd === "studio") {
      studioLarge = !studioLarge;
      return show("about", true);
    }
    if (cmd === "annual") return openYear(+v);
    if (cmd === "glyph") {
      settings.glyphs[+v] = +w;
      return persist();
    }
    if (cmd === "showAll") {
      setVisibleMask(15);
      state.listsCollapsed = false;
      return persist("sections");
    }
    if (cmd === "holiday") {
      draftBreak = null;
      return show("holiday");
    }
    if (cmd === "tint") {
      settings[v] = +w;
      return persist();
    }
    if (cmd === "jumpBreak") return navigate(date(settings.breaks[+v][0]));
    if (cmd === "dropBreak") {
      settings.breaks.splice(+v, 1);
      return persist();
    }
    if (cmd === "addBreak") {
      draftBreak = { first: key(state.start), last: key(D.add(state.start, 6)) };
      breakError = "";
      return show();
    }
    if (cmd === "cancelBreak") {
      draftBreak = null;
      return show();
    }
    if (cmd === "saveBreak") {
      const from = $("#qv-first").value,
        to = $("#qv-last").value;
      if (!validDate(from) || !validDate(to) || to < from || date(from) < first || to > "2099-12-31")
        return showError("Choose valid dates from 21 December 2026 through 2099.");
      newBreak(from, to);
      draftBreak = null;
      return persist();
    }
    if (cmd === "alert6") return Mobile6.change(v, settings, request, persist);
    if (cmd === "widget") {
      settings.widget = v;
      return persist();
    }
    if (cmd === "widgetPrivate") {
      settings.widgetPrivate = !settings.widgetPrivate;
      return persist();
    }
    if (cmd === "widgetOpen") {
      const route = Mobile6.widgetRoute(settings.widget);
      if(route) { closeSheet(); return window.openReminder(route); }
      if (settings.widget === "Upcoming") return Mobile6.showUpcoming({rows, settings}, openSheet, closeSheet);
      state.hourDate = null;
      return navigate(D.localDate());
    }
    if (cmd === "pinWidget") {
      const r = await request({ op: "pinWidget", style: settings.widget }, false);
      if (r) closeSheet();
      return;
    }
    if (cmd === "exportData" || cmd === "restoreData") {
      const result = await request({ op: cmd === "exportData" ? "backup" : "restore" }, false);
      if (!result) return;
      if (cmd === "restoreData") {
        const reload = await request({ op: "load" });
        if (!reload) return;
        hydrate(reload.prefs);
        render();
        show("backup");
      }
      $(".result").textContent =
        cmd === "exportData"
          ? "Backup saved."
          : "Diary restored. Future reminder times have been recalculated.";
      return;
    }
    if (cmd === "calendar" || cmd === "chooseCalendar") {
      calendarRows = null;
      calendarStart = "";
      return show("calendar");
    }
    if (cmd === "calSource") {
      calendarStart = $("#qv-calstart").value;
      calendarEnd = $("#qv-calend").value;
      calSource = v;
      return show();
    }
    if (cmd === "impPick") {
      calendarRows[+v].chosen = !calendarRows[+v].chosen;
      return show(active, true);
    }
    if (cmd === "toggleImport") {
      const select = !calendarRows.some((r) => r.chosen);
      for (const r of calendarRows) r.chosen = !r.reason && select;
      return show();
    }
    if (cmd === "importData") return importData();
    if (cmd === "pdf") {
      printing.refill=false;
      printing.period = state.annual ? "Year" : "Week";
      return show("pdf");
    }
    if (cmd === "pdfoption") {
      if(v==="period" && w==="Keepsake")printing.refill=false;
      printing[v] = w;
      return show();
    }
    if (cmd === "print") return printDiary();
    if (cmd === "beginReview") {
      if (!settings.forward) return;
      review = {
        week: key(state.start),
        page: 0,
        monday: false,
        selected: new Set(plannedItems().map((r) => r.uid)),
      };
      return show("review");
    }
    if (cmd === "moveItems") return commitItems();
    if (cmd === "selectBatch") {
      const all = plannedItems();
      review.selected = review.selected.size === all.length ? new Set() : new Set(all.map((r) => r.uid));
      return show();
    }
    if (cmd === "pickItem") {
      const id = plannedItems()[+v].uid;
      if (review.selected.has(id)) review.selected.delete(id);
      else review.selected.add(id);
      return show(active, true);
    }
    if (cmd === "prevItems" || cmd === "nextItems") {
      review.page += cmd === "nextItems" ? 1 : -1;
      return show();
    }
    if ((cmd === "monday" || cmd === "weekday") && active === "review") {
      review.monday = cmd === "monday";
      return show();
    }
    if (cmd === "nextLists") return navigate(receipt.next, 1);
    if (cmd === "nextDominant") return navigate(receipt.firstDominant);
    return show(cmd);
  }
  sheet.addEventListener("submit", (e) => {
    if (e.target.id === "choose-year") {
      e.preventDefault();
      openYear(+$("#year-choice").value);
    }
    if (e.target.id === "calendar-range") {
      e.preventDefault();
      readCalendar();
    }
  });
  sheet.addEventListener("change", (e) => {
    const el = e.target;
    if (recovery.change(el) || DiaryWriting.change(el,settings,persist)) return;
    if (el.hasAttribute("data-section")) {
      const bit = 1 << Number(el.dataset.section);
      const mask = visibleMask(state.start);
      setVisibleMask(el.checked ? mask | bit : mask & ~bit);
      if (el.checked) state.listsCollapsed = false;
      persist();
      return;
    }
    if (!el.dataset.feature) return;
    const [a, i] = el.dataset.feature.split("/");
    if (a === "printEntries"||a==="printInk"||a==="printRefill") {
      printing[{printEntries:"entries",printInk:"ink",printRefill:"refill"}[a]] = el.checked;
      return show();
    }
    if (a === "group") settings.forwardGroups[+i] = el.checked;
    else settings[a] = el.checked;
    persist();
  });
  function controls() {
    const { annual, start, side, half, year } = state;
    const title = annual ? String(year) : range(start);
    const archived=DiaryRefill.isArchived(settings,annual?year:key(start));
    const kicker = archived ? "Archive · "+(annual ? "Year in View" : "Week "+D.week(start)) : annual
      ? "Year in View"
      : "Week " + D.week(start) + " · " + D.add(start, 3).getUTCFullYear();
    const unit = annual ? "year" : "week";
    const arrow = (n, back) => btn(n + "Week", icon(n), "q-move", (back ? "Previous " : "Next ") + unit);
    document.querySelector("#phone-header").innerHTML =
      btn("menu", icon("menu"), "", "Diary menu") +
      arrow("prev", true) +
      '<button type="button" data-action="jumpDate" class="heading" aria-label="Go to date · '+esc(kicker+" · "+title)+'"><small>' +
      kicker +
      "</small><strong>" +
      title +
      "</strong></button>" +
      arrow("next", false) +
      btn("search", icon("search"), "", "Search diary");
    const tabs = annual ? ["Jan – Jun", "Jul – Dec"] : ["Mon – Thu", "Fri – Sun"];
    document.querySelector("#phone-footer").innerHTML =
      btn("today", icon("today") + "Today", "shortcut present", "Today") +
      '<div class="q-segments">' +
      tabs.map((label, i) => btn("tab/" + i, label, "", "", i === (annual ? half : side))).join("") +
      "</div>" +
      btn(annual ? "week" : "year", icon(annual ? "week" : "year") + (annual ? "Week" : "Year"), "shortcut");
  }
  Mobile6.listen(sheet, settings, persist, showError);
  function handle(cmd, v, w) {
    if ($("#reminders")) return false;
    if (everyday.handle(cmd)) return true;
    if (cmd === "refill") {
      refill.dispatch(v,w).catch(() => showError("Couldn’t complete this diary action. Please try again."));
      return true;
    }
    if (["search","routine","find","found"].includes(cmd)) return find.dispatch(cmd,v,w);
    if (cmd === "w16") { writing16?.open(); return true; }
    if (cmd === "ink") { if(v==="reset"&&settings.writing16) settings.writing16.active=""; DiaryWriting.dispatch(v,w,settings,persist); return true; }
    if (cmd === "safe") {
      recovery.dispatch(v, w).catch(() => showError("That action could not be completed. Please try again."));
      return true;
    }
    if ((cmd === "tab" && /^[01]$/.test(v)) || (cmd === "monday" && active !== "review") || !actions.has(cmd))
      return false;
    dispatch(cmd, v, w).catch(() => showError("Unable to complete this action. Please try again."));
    return true;
  }
  function setTimeFields(row, day, slot) {
    const dest = $("#appointment-dest");
    if (!dest) return;
    dest.hidden = slot === "priority";
    if (dest.hidden) return;
    const initial = key(day);
    const dateField = $("#appointment-date"),
      time = $("#appointment-time"),
      repeat = $("#appointment-repeat");
    dateField.value = initial;
    Planning6.bindClock(time,slot);
    repeat.value = row?.repeat || "Never";
    repeat.disabled = !!row?.seriesId;
    $("#series-note").textContent = row?.seriesId
      ? "Edits apply to this occurrence only."
      : row?.repeat
      ? "Changes affect the repeating series."
      : "";
  }
  function appointmentFields() {
    return (
      '<div id="appointment-dest" hidden>'+Planning6.clockPanel("appointment-time")+
      '<div class="date-time"><label>Date<input type="date" id="appointment-date" min="2026-12-21" max="2099-12-31"></label>' +
      '<label>Repeat<select id="appointment-repeat">' +
      ["Never", "Daily", "Weekly", "Fortnightly", "Monthly", "Yearly", ...Planning6.ordinals].map((v) => '<option value="'+v+'">' + v + "</option>").join("") +
      '</select></label></div><p id="series-note"></p></div>'
    );
  }
  function appointmentCommand(cmd, row) {
    const dest = $("#appointment-date")?.value,
      t = $("#appointment-time")?.value;
    if (!validDate(dest) || !Planning6.validTime(t)) return showError("Choose a date and a time between 5 am and midnight.");
    const k = dest + "/" + t;
      if (!globalThis.Schedule9 && k !== cmd.key && rows(k).length) return showError("That time is occupied. Choose another slot.");
    return { ...cmd, dest: k, repeat: $("#appointment-repeat").value, seriesId: row?.seriesId };
  }
  function carryOne(row) {
    const [day, slot] = row.key.split("/"),
      isNote = slot.startsWith("note");
    const dest = key(D.add(date(day), 7));
    openSheet(
      "Carry forward",
      '<p class="item-copy">' +
        esc(row.text) +
        '</p><form id="single-carry">' +
        (isNote
          ? "<p>Keep the original and add this to the week of " + esc(P.label(date(dest))) + "?</p>"
          : field(
              "Move to",
              "carry-day",
              dest,
              "date",
              'required min="' + key(D.add(date(day), 1)) + '" max="2099-12-31"'
            )) +
        '<div class="actions">' +
        api.button("dismiss", "Cancel", "Cancel") +
        '<button class="save">Carry forward</button></div></form>',
      () => api.editor(day, slot)
    );
    $("#single-carry").onsubmit = async (e) => {
      e.preventDefault();
      const target = isNote ? dest : $("#qv-carry-day").value;
      if (await request({ op: "carry", key: row.key, id: row.id, seriesId: row.seriesId, dest: target }))
        navigate(date(target), isNote ? 1 : undefined);
    };
  }
  const writing16 = globalThis.Writing16?.attach({...api,ui:{settings,btn,icon,menu,primary,persist,show,entryRow,fonts,style},back:()=>{tab="Writing";show("themes");}});
  const everyday = Everyday6.attach({ ...api, settings, menu, btn, icon, primary, toolSwitch, navigate,
    persist, book, show, entryRow, validDate, panel });
  return {
    recovery, everyday, covers, openYear, show, style,
    confirmSettings(encoded){confirmed=encoded;},
    keepsake13(year){ if(Number.isInteger(year)&&year>=2026&&year<=2099)state.year=year; printing.period="Keepsake"; printing.refill=false;keepsake=null;show("pdf"); },
    fullPdf(){ printing.period="Full"; printing.refill=false; printing.entries=true; show("pdf"); },
    printRefill(){ printing.period=state.annual?"Full":"Week";printing.entries=false;printing.refill=true;show("pdf"); },
    about: () => show("about"),
    menu,
    handle,
    controls,
    settings,
    hydrate,
    updatePage,
    rebuild,
    rows,
    markRepeats,
    appointmentFields,
    appointmentCommand,
    setTimeFields,
    carryOne, navigate, range, recordTitle, btn, icon, entryRow, primary, persist,
  };
};
