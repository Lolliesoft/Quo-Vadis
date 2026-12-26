// The spread uses the same 750-unit page width in both orientations.
// All lettering and rules stay vector-sharp when zooming or changing phones.
globalThis.Paper = (() => {
  const D = DiaryDates;
  const months = "January February March April May June July August September October November December".split(" ");
  const weekdays = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
  const categories = ["Phone", "Email", "To do", "Notes"];
  const pad = n => String(n).padStart(2, "0");
  const name = d => weekdays[d.getUTCDay()];
  const month = d => months[d.getUTCMonth()];
  const label = d => name(d) + " " + d.getUTCDate() + " " + month(d);
  const escape = s => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const text = (x, y, s, size, cls = "", anchor = "start", extra = "") =>
    `<text x="${x}" y="${y}" font-size="${size}" class="${cls}" text-anchor="${anchor}" ${extra}>${escape(s)}</text>`;
  const line = (x, y, x2, y2, cls = "rule") =>
    `<path class="${cls}" d="M${x} ${y}L${x2} ${y2}"/>`;
  const rect = (x, y, w, h, fill, r = 0) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${r}"/>`;
  const hit = (x, y, w, h, action, title, focus = true, cls = "") =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="hit ${cls}" data-action="${action}" ` +
    (focus ? `role="button" tabindex="0" aria-label="${escape(title)}"` : 'aria-hidden="true"') + '/>';
  const counter = d => String(D.ordinal(d)).padStart(3, "0") + "•" + pad(D.remaining(d));
  const time = half => pad(Math.floor(half / 2)) + (half % 2 ? ":30" : ":00");
  const civil = h => (h % 12 || 12) + (h >= 12 ? " pm" : " am");
  const pageBox = side => {
    const left = side ? 29 : 39, right = side ? 711 : 721;
    return {left, right, col:(right - left) / 4};
  };

  function writing(x, y, s, w, size = 24, tilt = -2) {
    if (!s) return "";
    const max = Math.floor(w / (size * .31));
    const trimmed = s.length > max ? s.slice(0, max - 1) + "…" : s;
    const fit = `data-width="${w}" lengthAdjust="spacingAndGlyphs"`;
    return text(x, y, trimmed, size, "hand", "start", `transform="rotate(${tilt} ${x} ${y})" ${fit}`);
  }

  function appointment(st, slot, x, y, w, size, tilt) {
    const mark = st.isPriority(slot);
    const star = mark ? `<path transform="translate(${x} ${y-12})" fill="#b34321" d="M6 0 7.6 4.1 12 4.6 8.6 7.5 9.7 12 6 9.4 2.3 12 3.4 7.5 0 4.6 4.4 4.1Z"/>` : "";
    const gap = mark ? 15 : 0;
    return star + writing(x + gap, y, st.read(slot), w - gap, size, tilt);
  }

  function priority(x, y, w) {
    return text(x, y, "Priority", 13) + line(x + 42, y - 2, x + w - 4, y - 2, "light-rule");
  }

  // The editor supplies open priorities first. Reserve room for the count on
  // the last visible line so the handwriting never runs under it.
  function priorityLines(st, key, x, y, w, size, capacity, firstY = y) {
    const rows = st.priorityItems?.(key);
    if (!rows) return writing(x, y, st.read(key), w, size);
    const overflow = rows.length - capacity;
    const top = rows.length > 1 ? firstY : y;
    return rows.slice(0, capacity).map((row, i) => {
      const more = i === capacity - 1 && overflow > 0 ? "+" + overflow : "";
      const width = more ? w - 6 - 9 * more.length : w;
      const baseline = top + i * (size + 1);
      const ink = writing(x, baseline, row.text.replace(/\s+/g, " "), width, size, i % 2 ? -1 : -2);
      return (row.done ? '<g class="crossed">' + ink + '</g>' : ink) +
        (more ? text(x + w, baseline, more, 15, "mark", "end") : "");
    }).join("");
  }

  function heading(d, x, top, w) {
    return text(x + 5, top + 26, name(d), 25) +
      text(x + 6, top + 48, `(${pad(d.getUTCMonth()+1)}) ${month(d)}`, 17, "blue") +
      text(x + w - 5, top + 29, d.getUTCDate(), 37, "number", "end");
  }

  function daily(st, d, x, col, bottom, endCol) {
    const key = D.key(d), first = st.portrait ? 206 : 180;
    const step = (bottom - first - 16) / 13;
    const headerY = first - 25;
    const holiday = key === "2027-11-11";
    const lines = (st.portrait ? 3 : 2) - (holiday ? 1 : 0);
    let s = heading(d, x, 25, col) + priority(x + 6, 92, col - 9) +
      line(x, 27, x, headerY) + line(x, headerY, x + col - 49, headerY) +
      text(x + col - 6, headerY, counter(d), 12, "blue", "end");
    if (holiday) {
      s += text(x + col - 6, headerY - 25, "VETERANS DAY (USA)", 10, "mark", "end") +
        text(x + col - 6, headerY - 13, "REMEMBRANCE DAY (CAN)", 10, "mark", "end");
    }
    s += priorityLines(st, key + "/priority", x + 9, 116, col - 17, 23, lines, 114);
    s += hit(x, 14, col, headerY - 8, "edit/" + key + "/priority", label(d) + " · Priority or appointment");
    for (let hour = 8; hour <= 21; hour++) {
      const y = first + (hour - 8) * step;
      s += line(x + 18, y + 2, x + col - (endCol ? 33 : 6), y + 2, "dot") +
        text(x + 6, y + 3, hour, st.portrait ? 19 : 15, "", "middle");
      if (hour < 21) s += text(x + 6, y + step / 2 + 3, "30", st.portrait ? 13 : 10, "", "middle");
      if (endCol) s += text(x + col - 1, y + 3, civil(hour), st.portrait ? 13 : 11, "", "end");
      for (let half = 0; half < (hour === 21 ? 1 : 2); half++) {
        const slot = time(hour * 2 + half), slotKey = key + "/" + slot;
        const baseline = y + half * step / 2;
        const entry = st.read(slotKey);
        const paired = st.read(key + "/" + time(hour * 2 + 1 - half));
        if (entry) {
          s += appointment(st, slotKey, x + 21, baseline, col - (endCol && !half ? 55 : 31),
            paired ? Math.min(step / 2 + 1, 24) : Math.min(step * .72, 26), half ? 1 : -1.5);
        } else if (holiday && slot === "08:30" && !paired) {
          s += text(x + 22, baseline + 3, "Holiday   (USA)", 16, "blue", "start", 'opacity=".76"');
        }
        s += hit(x, baseline - .3 * step, col, step / 2, "edit/" + slotKey, slot, false);
      }
    }
    return s;
  }

  function miniMonth(d, x, top, w, start) {
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    const rows = D.monthGrid(y,m), cw = (w - 5) / 8;
    let s = `<rect x="${x}" y="${top}" width="${w}" height="89" rx="2.5" class="rule"/>` +
      text(x + w/2, top + 11, months[m].toUpperCase(), 9, "mark", "middle") +
      text(x + 9, top + 22, "W", 8, "", "middle");
    [..."MTWTFSS"].forEach((day, i) => {
      s += text(x + cw * (i + 1.5) + 3, top + 22, day, 8, "", "middle");
    });
    s += line(x + 3, top + 25, x + w - 3, top + 25, "light-rule");
    rows.forEach((row, i) => {
      const first = row.find(Boolean);
      if (!first) return;
      const yy = top + 34 + i * 10;
      if (+D.monday(first) === +start) s += rect(x + 1, yy - 8, w - 2, 10, "#ccdeec");
      s += text(x + 9, yy, D.week(first), 8.6, "mark", "middle");
      row.forEach((date, j) => {
        if (date) s += text(x + cw * (j + 1.5) + 3, yy, date.getUTCDate(), 8.7, "mini", "middle");
      });
    });
    return s + hit(x, top, w, 90, "year/" + (m < 6 ? 0 : 1), "Open Anno-Planning");
  }

  function indexBlock(st, x, w, first) {
    const d = D.add(st.start, 3), y = d.getUTCFullYear(), m = d.getUTCMonth(), wk = D.week(d);
    const boxX = x + w - 104;
    let s = text(x + (w-104)/2, 43, month(d).toUpperCase() + " " + y, 19, "mark", "middle", 'letter-spacing="1"') +
      text(x + (w-104)/2, 62, "(" + pad(m+1) + ")", 16, "blue", "middle") +
      `<rect class="rule" x="${boxX}" y="25" width="104" height="39" rx="2"/>` +
      text(boxX + 10, 52, "Week", 19, "blue") + text(x + w - 9, 53, wk, 27, "mark", "end") +
      hit(x, 6, w, 61, "menu", "Week " + wk + " · Planner menu");
    for (let i = 0; i < 3; i++) s += miniMonth(D.date(y,m+i-1,1), x + (w+4)/3*i, first-114, (w-8)/3, st.start);
    return s;
  }

  function noteMark(i, x, y) {
    const paths = [
      '<rect x="3" y="1" width="12" height="20" rx="1.5"/><path d="M3 17h12M8 19h2M8 3h2"/>',
      '<text x="0" y="17" font-family="Figure" font-weight="700" font-size="21" fill="currentColor" stroke="none">@</text>',
      '<path d="M2 4h15l1 16H1zM5 2v4M9 2v4M13 2v4M5 11l2.5 3 5-5"/>',
      '<path d="M3 20l1-5L14 1l3 2L7 17zM12 4l3 2M4 15l3 2"/>'
    ];
    return `<g transform="translate(${x} ${y})" color="#006494" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">${paths[i]}</g>`;
  }

  function notes(st, x, w, h) {
    const top = st.portrait ? 206 : 180;
    let s = indexBlock(st, x + 1, w - 1, top) + line(x, top, x, h-31);
    const cuts = [0,.194,.389,.648,1].map(n => top + n * (h - top - 29));
    categories.forEach((cat, i) => {
      const y = cuts[i], slot = D.key(st.start) + "/note" + i;
      if (i) s += line(x, y, x + w, y);
      s += noteMark(i, x + 4, y + 6);
      const rows = st.noteItems(slot) ?? st.read(slot).split("\n").map(text => ({text}));
      const capacity = Math.floor((cuts[i+1]-y-6)/26);
      rows.slice(0, capacity).forEach((row,j) => {
        const yy = y + 26 + j*26, more = j === capacity-1 && rows.length > capacity;
        const msg = row.text.replace(/\s+/g, " ");
        const entry = writing(x + 32, yy, msg, w - (more ? 88 : 54), 24, j % 2 ? 0 : -1.3);
        if (row.done) s += '<g class="crossed">' + entry + '</g>';
        else if (row.carried) {
          s += '<g class="carried">' + entry + '</g>' +
            `<path d="M${x+w-23} ${yy-7}h16l-6-5m6 5-6 5" stroke="#006494" stroke-width="2" fill="none"/>`;
        } else s += entry;
        if (more) s += text(x+w-30, yy, "+" + (rows.length-capacity), 15, "blue", "end");
      });
      s += hit(x, y, w, cuts[i+1]-y, "edit/" + slot, "Weekly " + cat.toLowerCase());
    });
    const tabY = h * .78;
    return s + rect(709, tabY, 50, 17, "#006494", 8) +
      text(728, tabY + 13, D.week(st.start), 13, "mark", "middle", 'style="fill:white"') +
      hit(690, tabY - 26, 60, 72, "menu", "Planner menu");
  }

  function sunday(st, side, bottom) {
    const {left, col} = pageBox(side), d = D.add(st.start, 6), key = D.key(d);
    const continuation = side && st.portrait ? 39 : 0;
    const row = (st.h - bottom - 54 - continuation) / 2;
    let s = "";
    if (!side) {
      s += line(left, bottom, left + col * 2 - 6, bottom) +
        line(left, bottom, left, st.h - 26) +
        heading(d, left, bottom + 7, col) + priority(left + col + 5, bottom + 21, col - 12) +
        priorityLines(st, key + "/priority", left + col + 8, bottom + 49, col - 18, 23, st.portrait ? 4 : 2, bottom + 46) +
        line(left + col + 4, st.h - 25, left + col*2 - 53, st.h - 25, "light-rule") +
        text(left + col*2 - 9, st.h - 23, counter(d), 12, "blue", "end") +
        hit(left, bottom, col*2 - 8, st.h-bottom-18, "edit/" + key + "/priority", label(d) + " · Priority or appointment");
    } else if (continuation) {
      s += line(left, bottom, left+col*2-5, bottom) +
        text(left+5, bottom+25, "Sunday " + d.getUTCDate(), 20, "blue") +
        hit(left, bottom, col*2, 30, "edit/" + key + "/priority", label(d) + " · Priority or appointment");
    }
    for (let j = 0; j < 6; j++) {
      const hour = 8 + side*6 + j, x = left + (side ? 0 : 2) * col + Math.floor(j / 3) * col;
      const y = bottom + 21 + continuation + row * (j % 3);
      const slot = key + "/" + time(hour*2);
      s += text(x + 6, y + 2, hour, st.portrait ? 18 : 14, "", "middle") +
        line(x + 17, y+1, x+col-42, y+1, "dot") +
        text(x+col-10, y+3, civil(hour), st.portrait ? 12 : 11, "", "end") +
        appointment(st, slot, x + 19, y, col-62, 21) +
        hit(x-3, y-19, col, row, "edit/" + slot, label(d) + " " + time(hour*2), j === 0);
    }
    return s;
  }

  function weekPage(st, side) {
    const {left, right, col} = pageBox(side), bottom = st.h - (st.portrait ? 177 : 112);
    let s = "";
    for (let i = 0; i < (side ? 2 : 4); i++) {
      s += daily(st, D.add(st.start, side*4+i), left + col*i, col, bottom, i === (side ? 1 : 3));
    }
    if (side) s += notes(st, left + 2 * col, right - left - 2 * col, st.h);
    return s + sunday(st, side, bottom);
  }

  // The date of each phase is taken at the offset printed on the insert.
  function moon(x, y, phase) {
    const fill = "#616c73";
    if (phase === 0 || phase === 2)
      return `<circle cx="${x}" cy="${y}" r="5.2" fill="${phase === 0 ? fill : 'none'}" stroke="${fill}" stroke-width="1.15"/>`;
    const sweep = phase === 1 ? 1 : 0;
    return `<path d="M${x} ${y-6}a6 6 0 0 ${sweep} 0 12a4 6 0 0 ${1-sweep} 0 -12Z" stroke="${fill}" stroke-width="1.1" fill="none"/>`;
  }

  function yearPage(st, side) {
    const {left, right} = pageBox(side);
    const top = st.portrait ? 252 : 191;
    const w = (right - left - 29) / 6, row = (st.h-top-47)/31;
    const mid = (left+right)/2;
    const gray = "#e6e9ea", shade = "#d7e1f1";
    const size = Math.min(19,row * .77);
    let s = rect(left, 25, right-left, 30, "#006297", 15) +
      text(side ? right-15 : left+15, 46, "ANNO-PLANNING", 19, "mark", side ? "end" : "start", 'style="fill:white" letter-spacing="3.4"') +
      text(side ? left+15 : right-15, 46, "2027", 18, "mark", side ? "start" : "end", 'style="fill:white" letter-spacing="1.8"') +
      text(side ? right : left, 82, "The organization of your year at a single glance", 14, "", side ? "end" : "start") +
      hit(left, 5, right-left, 82, "week", "Back to weekly planner") +
      rect(left + 3, 98, 21, 60, gray, 10) +
      text(left + 19, 128, "2027", 13, "", "middle", `letter-spacing="1" transform="rotate(-90 ${left + 19} 128)"`) +
      rect(left, top, 27, row*31, gray, 13);
    for (let i = 0; i < 31; i++) {
      const y = top + row * i;
      s += text(left + 13, y + row/2 + size*.35, i+1, size*.91, "", "middle");
      if (i) s += line(left, y, left+29, y, "light-rule");
    }
    for (let i = 0; i < 6; i++) {
      const m = side*6 + i, x = left + 29 + w*i, days = D.monthDays(2027,m);
      const priorityKey = "2027-" + pad(m+1) + "/month";
      s += rect(x+6, 98, w-12, 40, shade, 9) +
        text(x+w/2, 124, months[m], 18, "", "middle") +
        text(x+w/2, 154, "(" + pad(m+1) + ")", 13, "", "middle") +
        text(x+w/2, 169, "Priority", 12, "", "middle") +
        priorityLines(st, priorityKey, x+5, top-4, w-11, 18, st.portrait ? 4 : 1, 186) +
        hit(x, 91, w, top-91, "edit/" + priorityKey, months[m] + " priority");
      for (let day = 1; day <= days; day++) {
        const d = D.date(2027, m, day), wd = d.getUTCDay(), id = D.key(d), y = top + row * (day-1);
        const base = y + row/2 + size*.34;
        if (!wd) s += rect(x, y, w, row, shade);
        s += text(x+5, base, name(d).slice(0,3), size, "", "start", wd === 0 ? 'font-weight="bold"' : "") +
          line(x, y+row, x+w, y+row);
        if (wd === 1 || id === "2027-01-01") s += text(x+w-6, base, D.week(d), size, "mark", "end", 'style="fill:#586369;font-style:italic"');
        const phase = DiaryMoons[id];
        if (phase !== undefined) s += moon(x+w-(wd === 1 ? 37 : 12), y+row/2, phase);
        if (st.hasDay(id)) s += `<circle cx="${x+44}" cy="${y+row/2}" r="3.5" fill="#084482"/>`;
        s += hit(x, y, w, row, "date/" + id, label(d), true, "day-link");
      }
      if (i) s += line(x, 97, x, top + row * Math.max(days, D.monthDays(2027,m-1)));
    }
    return s + text(mid, st.h - 18, "Moon data for New York (UTC−5)", 13, "", "middle", 'font-style="italic"');
  }

  function corner(st, side) {
    const torn = !st.annual && D.add(st.start, 7) <= (st.today ?? D.localDate());
    // Mirror the same 48-unit perforation at the two outer edges. The uneven
    // paper fibres and a sliver of sheets below it reveal the blue binding.
    const edge = torn
      ? '<path fill="#a8a79e" d="M0 49L5 45 6 42 9 41 15 34 18 34 20 29 25 26 26 22 30 21 33 15 36 14 42 7 44 7 49 0H0Z"/>' +
        '<path fill="#e8e4d9" d="M0 47L7 38 12 36 16 30 22 26 24 22 30 17 39 7 42 6 47 0H0Z"/>' +
        '<path fill="#132b3c" d="M0 43L6 38 8 34 13 31 15 27 21 23 24 18 28 17 34 9 37 8 43 0H0Z"/>' +
        '<path fill="#203d52" d="M0 37L37 0H0Z"/>'
      : '<path class="dot" d="M0 48L48 0" style="stroke-dasharray:2 4;stroke-width:1.6"/>';
    return `<g class="corner ${torn ? "torn" : "intact"}" aria-hidden="true" transform="translate(${side ? 750 : 0} ${st.h}) scale(${side ? -1 : 1} -1)">${edge}</g>`;
  }

  function page(st, side) {
    const {h, annual} = st;
    const title = annual ? (side ? "July – December" : "January – June") : (side ? "Friday, Saturday & notes" : "Monday – Thursday");
    return `<svg xmlns="http://www.w3.org/2000/svg" class="page" role="group" aria-label="${title}" viewBox="0 0 750 ${h}" preserveAspectRatio="none">` +
      (annual ? yearPage(st, side) : weekPage(st, side)) +
      corner(st, side) + hit(side ? 696 : 0, h-54, 54, 54, side ? "next" : "prev", side ? "Next page" : "Previous page") +
      "</svg>";
  }
  return { page, months, categories, time, name, month, label, escape };
})();
