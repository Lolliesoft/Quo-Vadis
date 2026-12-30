// Print annotations are independent of saved entries and scheduled reminders.
globalThis.DiaryDecor = (() => {
  const D = DiaryDates;
  // Day of month in Eastern time (EDT March–September, EST December), 2026–2100.
  // Derived from https://www.astropixels.com/ephemeris/soleq2001.html.
  const seasons = [
    [2, "Spring equinox", [
      20, 20, 19, 20, 20, 20, 19, 20, 20, 20, 19, 20, 20, 20, 19, 20, 20, 20, 19, 20, 20, 20, 19, 20, 20,
      20, 19, 19, 20, 20, 19, 19, 20, 20, 19, 19, 20, 20, 19, 19, 20, 20, 19, 19, 20, 20, 19, 19, 20, 20,
      19, 19, 20, 20, 19, 19, 20, 20, 19, 19, 19, 20, 19, 19, 19, 20, 19, 19, 19, 20, 19, 19, 19, 20, 20
    ]],
    [5, "Summer solstice", [
      21, 21, 20, 20, 21, 21, 20, 20, 21, 21, 20, 20, 21, 21, 20, 20, 21, 21, 20, 20, 21, 21, 20, 20, 20,
      21, 20, 20, 20, 21, 20, 20, 20, 21, 20, 20, 20, 21, 20, 20, 20, 21, 20, 20, 20, 21, 20, 20, 20, 21,
      20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 21
    ]],
    [8, "Autumn equinox", [
      22, 23, 22, 22, 22, 23, 22, 22, 22, 23, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22,
      22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 22, 21, 22, 22, 22,
      21, 22, 22, 22, 21, 22, 22, 22, 21, 22, 22, 22, 21, 22, 22, 22, 21, 22, 22, 22, 21, 22, 22, 22, 22
    ]],
    [11, "Winter solstice", [
      21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21,
      21, 20, 21, 21, 21, 20, 21, 21, 21, 20, 21, 21, 21, 20, 21, 21, 21, 20, 21, 21, 21, 20, 21, 21, 21,
      20, 21, 21, 21, 20, 21, 21, 21, 20, 20, 21, 21, 20, 20, 21, 21, 20, 20, 21, 21, 20, 20, 21, 21, 21
    ]]
  ];

  // Gregorian Easter, see https://aa.usno.navy.mil/faq/easter.
  function easter(year) {
    const div = (n, by) => Math.floor(n / by);
    const a = year % 19, b = div(year, 100), c = year % 100;
    const h = (19*a + b - div(b,4) - div(b - div(b+8,25) + 1,3) + 15) % 30;
    const l = (32 + 2*(b%4) + 2*div(c,4) - h - c%4) % 7;
    const value = h + l - 7*div(a + 11*h + 22*l,451) + 114;
    return D.date(year, div(value,31)-1, value%31 + 1);
  }

  // Canada-wide calendar dates and U.S. federal holidays. The latter also
  // have a separate Friday or Monday observance for the standard work week.
  // https://www.canada.ca/en/revenue-agency/services/tax/public-holidays.html
  // https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/
  function calendar(year) {
    const days = new Map();
    function mark(d, name, country = "") {
      if (d.getUTCFullYear() !== year) return;
      const day = D.key(d);
      if (!days.has(day)) days.set(day, []);
      days.get(day).push({name, country});
    }
    const day = (month, n) => D.date(year, month - 1, n);
    const monday = (month, n) => D.monday(day(month, n + 6));
    function federal(d, name, country = "USA") {
      mark(d, name, country);
      const shift = d.getUTCDay() === 6 ? -1 : d.getUTCDay() === 0 ? 1 : 0;
      if (shift) mark(D.add(d, shift), name + " (observed)", "USA");
    }
    federal(day(1, 1), "New Year’s Day", "CAN · USA");
    federal(D.date(year + 1, 0, 1), "New Year’s Day", "CAN · USA"); // May fall on December 31.
    mark(monday(1, 15), "Martin Luther King Jr. Day", "USA");
    mark(monday(2, 15), "Washington’s Birthday", "USA");
    const sunday = easter(year);
    mark(D.add(sunday, -2), "Good Friday", "CAN");
    mark(sunday, "Easter Sunday");
    mark(D.add(sunday, 1), "Easter Monday", "CAN");
    mark(D.monday(day(5, 24)), "Victoria Day", "CAN");
    mark(D.monday(day(5, 31)), "Memorial Day", "USA");
    federal(day(6, 19), "Juneteenth");
    // Canada’s Holidays Act, section 2: when July 1 is Sunday, Canada Day is July 2.
    mark(day(7, day(7, 1).getUTCDay() === 0 ? 2 : 1), "Canada Day", "CAN");
    federal(day(7, 4), "Independence Day");
    mark(monday(9, 1), "Labour Day", "CAN");
    mark(monday(9, 1), "Labor Day", "USA");
    mark(day(9, 30), "National Day for Truth and Reconciliation", "CAN");
    mark(monday(10, 8), "Thanksgiving", "CAN");
    mark(monday(10, 8), "Columbus Day", "USA");
    mark(day(11, 11), "Remembrance Day", "CAN");
    federal(day(11, 11), "Veterans Day");
    const nov1 = day(11, 1);
    mark(D.add(nov1, 21 + (11 - nov1.getUTCDay()) % 7), "Thanksgiving", "USA");
    federal(day(12, 25), "Christmas Day", "CAN · USA");
    mark(day(12, 26), "Boxing Day", "CAN");
    mark(day(12, 26), "Kwanzaa begins");
    for (const [m, name, dates] of seasons) {
      const date = dates[year - 2026];
      if (date) mark(D.date(year, m, date), name);
    }
    if(personal)globalThis.Paper8?.regional(days,year,personal,easter);
    return days;
  }
  let personal;
  let years = new Map();
  const publicYears = new Map();
  function configure(f){personal=f;years.clear();publicYears.clear();}
  // Rendering one spread is synchronous. Preserve regional options but keep
  // family dates out of blank refills, including in the year planner.
  function blankSpread(render){
    if(!personal?.custom?.length)return render();
    const saved=personal,cache=years;
    personal={...saved,custom:[]};years=publicYears;
    try{return render();}finally{personal=saved;years=cache;}
  }
  function yearData(year) {
    if (!years.has(year)) years.set(year, calendar(year));
    return years.get(year);
  }
  const dayKey = day => typeof day === "string" ? day : D.key(day);
  const events = day => {
    const id = dayKey(day);
    return yearData(+id.slice(0, 4)).get(id) ?? [];
  };
  const holidayKeys = year => [...yearData(Number(year)).keys()].sort();
  const holidayLabel = day => events(day).map(e => e.name + (e.country ? " (" + e.country + ")" : "")).join(" · ");
  const isPublic = day => events(day).some(e => e.country);
  const isVacation = (day, settings) => {
    const id = dayKey(day);
    return Array.isArray(settings?.breaks) && settings.breaks.some(span =>
      Array.isArray(span) && span[0] <= id && id <= span[1]);
  };
  function holidayLines(day) {
    const list = events(day);
    if (list.length === 1 && list[0].country) {
      const {name, country} = list[0];
      const title = name.replace("National Day for Truth and Reconciliation", "Truth & Reconciliation");
      return [title, country].map(label => ({label, publicDay:true}));
    }
    return list.map(({name, country}) => ({
      label:name + (country ? " (" + country + ")" : ""), publicDay:!!country
    }));
  }

  const sectionIcons = [
    [
      ['Receiver','<path d="M5.3 3h2.5c.7 0 1.2.5 1.4 1.1l1 3.6c.2.6-.1 1.2-.6 1.6l-1.8 1.4a16.1 16.1 0 0 0 5.5 5.5l1.4-1.8c.4-.5 1-.8 1.6-.6l3.6 1c.6.2 1.1.7 1.1 1.4v2.5c0 1.5-1.3 2.6-2.8 2.4C10 20 4 14 2.9 5.8 2.7 4.3 3.8 3 5.3 3Z"/>'],
      ['Mobile','<rect x="5.7" y="2" width="12.6" height="20" rx="2.4"/><path d="M10 4.6h4M11 19.1h2"/>'],
      ['Ringing','<path d="M4 3h3l2.5 5.5L7 11a16 16 0 0 0 6 6l2.5-2.5L21 17v3c0 1.2-.8 1.8-2 1.6C10.7 20.1 3.9 13.3 2.4 5 2.2 3.8 2.8 3 4 3ZM14 3a8 8 0 0 1 7 7M14 7a4 4 0 0 1 3 3"/>']
    ], [
      ['Envelope','<rect x="2" y="4.5" width="20" height="15" rx="2.5"/><path d="m3 6 7.5 6c.9.8 2.1.8 3 0L21 6"/>'],
      ['At sign','<circle cx="12" cy="12" r="4"/><path d="M16 8v5.2c0 4.6 6 3.8 6-1.2a10 10 0 1 0-4.6 8.4"/>'],
      ['Send','<path d="M21.5 2.5 15 21.2 10.8 13 2.6 8.9ZM10.8 13 21.5 2.5"/>']
    ], [
      ['Checklist','<path d="m2.5 6 2 2 3.5-4M12 6h9m-18.5 6 2 2 3.5-4M12 12h9M2.5 18l2 2 3.5-4M12 18h9"/>'],
      ['Tick box','<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7.2 12 3.2 3.2 6.4-6.5"/>'],
      ['Circle','<circle cx="12" cy="12" r="9.6"/><path d="m7.5 12 3 3 6-6"/>']
    ], [
      ['Notepad','<rect x="4" y="4" width="16" height="17.5" rx="2"/><path d="M8 2v4m8-4v4M8 10h8m-8 4h8m-8 4h4"/>'],
      ['Pencil','<path d="m3 21 1-5 13-13c.8-.8 1.7-.8 2.5 0L21 4.5c.8.8.8 1.7 0 2.5L8 20ZM14.5 5.5l4 4M4 16l4 4"/>'],
      ['Page','<path d="M6 3h12.5A2.5 2.5 0 0 1 21 5.5V14l-7 7H5.5A2.5 2.5 0 0 1 3 18.5v-13A2.5 2.5 0 0 1 5.5 3ZM14 21v-5a2 2 0 0 1 2-2h5M7 8h10M7 12h5"/>']
    ]
  ];
  // The stored note numbers and mask bits stay stable even when the display order changes.
  const sectionOrder = [2, 3, 0, 1];
  const sectionChoices = () => sectionOrder.map(i => ["note" + i, Paper.categories[i]]);
  const defaults = [1, 2, 0, 0];
  const iconPath = (i,n) => (sectionIcons[i][n] ?? sectionIcons[i][defaults[i]])[1];
  const glyph = (i,n) => '<svg aria-hidden="true" class="q-icon" viewBox="0 0 24 24">' + iconPath(i,n) + '</svg>';
  function visibleMask(start, settings, portrait = false) {
    const week = dayKey(start);
    // A choice made before the split still applies on both pages. New portrait
    // choices never modify the masks used for the paper spread and printing.
    const mask = (portrait ? settings?.portraitWeeks?.[week] : undefined) ?? settings?.weeks?.[week];
    return Number.isInteger(mask) && mask >= 0 && mask <= 15 ? mask : 15;
  }
  const firstHour = st => st.portrait !== false || st.tablet ? 232 : 216;
  const sectionTop = st => st.pdf ? 268 : st.layout14?.calendar || 260;
  // Scroll position is shared by the whole spread but stays out of the
  // persisted diary. Rotating, writing and turning to the other half of a
  // week should all preserve it. A new day or week gets a fresh position.
  const timeKey = st => dayKey(st.start) + "/" + dayKey(st.today ?? D.localDate());
  const visibleHours = st => st.pdf ? 19 : st.portrait ? portraitLayout(st).hours :
    Math.max(5, Math.min(8, Math.floor(((st.h || 740) - 370) / 58)));
  function resetHours(st) {
    const today = st.today ?? D.localDate();
    st.hourDate = timeKey(st);
    st.hourStart = st.settings?.followClock !== false && +D.monday(today) === +st.start ?
      Math.max(5, new Date().getHours()) : st.settings?.startHour ?? 5;
  }
  function hourOffset(st, hours = visibleHours(st)) {
    if (st.pdf) return 5;
    if (st.hourDate !== timeKey(st)) resetHours(st);
    // Keep the preferred time through a temporary change of orientation.
    // A deliberate scroll to the end pins midnight across layout changes.
    const latest = 24 - hours;
    return st.hourStart === null ? latest : Math.min(st.hourStart, latest);
  }
  function scrollHours(st, deltaHours) {
    if (st.pdf || st.annual || !Number.isFinite(deltaHours)) return false;
    const hours = visibleHours(st);
    const old = hourOffset(st, hours);
    const next = Math.max(5, Math.round((old + deltaHours) * 2) / 2);
    if (next === old) return false;
    st.hourStart = next >= 24 - hours ? null : next;
    return old !== hourOffset(st, hours);
  }
  // Coordinates are in the 750-unit paper viewBox. Use the same window for
  // drawing and for navigation to a particular half-hour from a notification.
  function portraitLayout(st) {
    const h = st.h || 1170;
    const mask = visibleMask(st.start, st.settings, true);
    const review = st.reviewWeek === dayKey(st.start);
    const visible = sectionOrder.filter(i => (mask & (1 << i)) ||
      (review && st.noteItems?.(st.reviewWeek + "/note" + i)?.length));
    if(!visible.length && st.layout14?.extra.length)visible.push(4);
    const expanded = !st.quiet15 && visible.length > 0 && !st.listsCollapsed;
    // A single row of actual buttons, including when all lists are hidden.
    // Convert the desired touch height into the drawing's 750-unit coordinates.
    const bar = st.quiet15 ? 0 : st.settings ? Math.min(118,Math.ceil(46*h/(st.paperHeight||h/2))) : 68;
    const auto=st.layout14 && globalThis.Week14?.space(st,visible,bar);
    const space = auto?.height ?? Math.round(Math.min(540, h * .34, h - bar - 575));
    const height = space / Math.max(1, visible.length);
    const bottom = h - 30 - bar - (expanded ? space : 0);
    const maxHours = expanded && !auto?.compact ? 7 : 10;
    // Reserve space for both time arrows on small screens and in split view.
    const hours = Math.min(maxHours, st.settings?.visibleHours || maxHours,
      Math.max(3, Math.floor((bottom - firstHour(st) - 120) / 72)));
    const blocks = visible.map((i, position) => ({
      i, y:bottom + bar + position * height, height
    }));
    return {bottom, bar, expanded, blocks, hours};
  }
  function sectionSizes(st) {
    if (st.portrait && !st.pdf) return portraitLayout(st).blocks;
    const mask = visibleMask(st.start, st.settings);
    const weights = [3, 3, 5, 5];
    const review = !st.pdf && st.reviewWeek === dayKey(st.start);
    const visible = sectionOrder.filter(i => mask & (1 << i) ||
      (review && st.noteItems?.(st.reviewWeek + "/note" + i)?.length));
    if(!st.pdf&&!visible.length && st.layout14?.extra.length)
      return [{i:4,y:sectionTop(st),height:(st.h||740)-30-sectionTop(st)}];
    const sum = visible.reduce((total, i) => total + weights[i], 0);
    const step = st.portrait === false ? 25 : st.pdf ? 29 : 39;
    const available = (st.h || 1170) - 30 - sectionTop(st);
    let y = sectionTop(st);
    return visible.map(i => {
      const height = available * weights[i] / sum;
      const lines = Math.max(1, Math.floor((height-2) / step));
      const section = {i, y, height, lines, step};
      y += height;
      return section;
    });
  }

  // Fit long entries after loading the selected writing face. Use a canvas
  // measurement for pages prepared offscreen by the print preview.
  async function fit(container) {
    const entries = [...container.querySelectorAll(".hand[data-width]")];
    if (!entries.length) return;
    const family = getComputedStyle(entries[0]).fontFamily;
    if (document.fonts && family) {
      await document.fonts.load("24px " + family).catch(() => {});
    }
    // Batch writes around the measurements so a full diary or a long PDF
    // does not trigger one layout pass for every appointment.
    let ctx;
    const constrained = [], markers = [];
    for (const el of entries) el.removeAttribute("textLength");
    for (const el of entries) {
      if (!el.isConnected) continue;
      let measured = el.getComputedTextLength();
      if (!measured) {
        ctx ??= document.createElement("canvas").getContext("2d");
        const css = getComputedStyle(el);
        ctx.font = css.fontSize + " " + css.fontFamily;
        measured = ctx.measureText(el.textContent).width;
      }
      if (el.previousElementSibling?.classList.contains("qw-mark"))
        markers.push([el.previousElementSibling, Math.min(measured, +el.dataset.width) + 2]);
      if (measured > Number(el.dataset.width)) constrained.push(el);
    }
    for (const [bar,w] of markers) bar.setAttribute("width",w);
    for (const el of constrained) el.setAttribute("textLength", el.dataset.width);
  }
  return { configure, blankSpread, holidayKeys, holidayLabel, holidayLines, isPublic, isVacation,
    sectionOrder, sectionChoices, sectionIcons, iconPath, glyph, visibleMask, firstHour, sectionTop, sectionSizes,
    resetHours, visibleHours, hourOffset, scrollHours, portraitLayout, fit };
})();
