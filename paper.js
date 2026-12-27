// The spread uses the same 750-unit page width in both orientations.
// All lettering and rules stay vector-sharp when zooming or changing phones.
globalThis.Paper = (() => {
  const D = DiaryDates, A = DiaryDecor;
  const months = "January February March April May June July August September October November December".split(" ");
  const weekdays = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
  const categories = ["Notes", "Notes", "To do", "Notes"];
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
  const time = half => pad(Math.floor(half / 2)) + ":" + pad((half%2)*30);
  const civil = h => (h % 12 || 12) + (h >= 12 ? " pm" : " am");
  const pageBox = side => {
    const left = side ? 29 : 39, right = side ? 711 : 721;
    return {left, right, col:(right - left) / 4};
  };

  const isToday = (st, d) => !st.pdf && +d === +st.today;
  const holidayEnabled = st => st.settings?.colorHolidays !== false;
  const todayFill = "var(--q-todaywash,#fff2ec)";
  const weekendFill = "var(--pm-weekend,#eff0f4)";
  const shadeWeekend = (st,d) => !st.pdf && st.settings?.weekendShade && [0,6].includes(d.getUTCDay());
  function appointmentLabel(st,slot,caption) {
    const row=st.rows?.(slot)?.[0];
    return row ? [caption,row.detail?.category,row.text].filter(Boolean).join(" · ") : caption;
  }
  const vacationFill = "var(--qt-vacwash,#dbf1ee)";
  const holidayFill = "var(--qt-holwash,#f8e6d5)";
  const blue = "var(--q-ink,#006494)";
  const todayInk = "var(--q-today,#bc422c)";
  const vacationInk = "var(--qt-vac,#00675d)";
  const highlight = "var(--q-wash,#d7e1f1)";

  function writing(st, x, y, s, w, size = 24, tilt = -2) {
    if (!s || w <= 0) return "";
    const face = st.settings?.pen ?? 0;
    const adjusted = size * ([1,.95,.92,.76,.80][face] ?? 1);
    const max = Math.max(2, Math.floor(w / (size * .31)));
    const letters = Array.from(s);
    const trimmed = letters.length > max ? letters.slice(0, max - 1).join("") + "…" : s;
    const fit = 'data-width="' + w + '" lengthAdjust="spacingAndGlyphs"';
    const rotation = face >= 3 ? "" : ' transform="rotate(' + tilt + " " + x + " " + y + ')"';
    return text(x, y, trimmed, adjusted, "hand", "start", fit + rotation);
  }

  function appointment(st, slot, x, y, w, size, tilt, lanes) {
    const lane=lanes?.get(slot);
    if(lane?.width>1){
      w/=lane.width;
      x+=w*lane.lane;
      w-=3;
      size=Math.min(size,21);
    }
    const mark = st.isPriority(slot);
    const star = mark ? '<path transform="translate(' + x + " " + (y-12) + ')" fill="' + todayInk +
      '" d="M6 0 7.6 4.1 12 4.6 8.6 7.5 9.7 12 6 9.4 2.3 12 3.4 7.5 0 4.6 4.4 4.1Z"/>' : "";
    const source = st.rows?.(slot)?.[0] ?? {text:st.read(slot)};
    const row = globalThis.Paper8?.label(source)??source;
    const color = globalThis.Planning6?.palette[row.detail?.category];
    const height=Math.min(25,size*.9);
    const tag = color ? '<g class="pm-category"><title>'+escape(row.detail.category)+'</title>'+
      '<g opacity=".15">'+rect(x,y-height*.82,w,height,color,3)+'</g>'+
      rect(x+(mark?14:0),y-height*.82,5,height,color,2)+'</g>' : "";
    const quarter = slot.endsWith("15")||slot.endsWith("45");
    const indent=(mark?15:0)+(color?8:0);
    const prefix=quarter?text(x+indent,y,":"+slot.slice(-2),Math.min(size,14),"blue"):"";
    const gap=indent+(quarter?19:0);
    let ink = w<=gap ? "" : globalThis.DiaryWriting ? DiaryWriting.svg(st,row,x+gap,y,w-gap,size,tilt,writing)
      : writing(st, x + gap, y, row.text, w - gap, size, tilt);
    if (row.done) ink = '<g class="crossed">'+ink+'</g>';
    return star + tag + prefix + ink;
  }

  function dominant(st, x, y, w) {
    return text(x, y, "Dominant", st.portrait ? 18 : 15, "blue") +
      line(x + (st.portrait ? 76 : 65), y - 2, x + w - 4, y - 2, "light-rule");
  }

  function item(st, row, x, y, w, size, tilt, overflow = 0) {
    row=globalThis.Paper8?.label(row)??row;
    const more = overflow > 0 ? "+" + overflow : "";
    const countWidth = more ? 7 + 10 * more.length : 0;
    const carried = row.carried && !row.done;
    const width = w - countWidth - (carried ? 22 : 0);
    let ink = globalThis.DiaryWriting ? DiaryWriting.svg(st,row,x,y,width,size,tilt,writing) :
      writing(st, x, y, row.text.replace(/\s+/g, " "), width, size, tilt);
    if (row.done || carried) ink = '<g class="' + (row.done ? "crossed" : "carried") + '">' + ink + "</g>";
    if (carried) {
      ink += '<path d="M' + (x + w - countWidth - 18) + ' ' + (y - size*.3) +
        'h16l-6-5m6 5-6 5" stroke="' + blue + '" stroke-width="2" fill="none"/>';
    }
    if (more) ink += rect(x+w-countWidth, y-17, countWidth, 21, highlight, 5) +
      text(x+w-countWidth/2, y-1, more, 15, "mark", "middle");
    return ink;
  }

  // Keep the original /priority key so existing diary entries stay attached to their dates.
  function priorityLines(st, key, x, y, w, size, capacity, firstY = y) {
    let rows = st.priorityItems?.(key);
    if (rows && st.eventsFor && key.endsWith("/priority")) {
      const events = st.eventsFor(key.slice(0,10)).map(r=>({...r,
        text:(r.key===key ? r.eventKind==="Birthday"?"☆ ":r.eventKind==="Anniversary"?"♡ ":"◆ ":"↳ ")+r.text}));
      rows = [...events,...rows.filter(r=>!r.eventKind)];
    }
    if (!rows) return writing(st, x, y, st.read(key), w, size);
    const top = rows.length > 1 ? firstY : y;
    return rows.slice(0, capacity).map((row, i) =>
      item(st, row, x, top + i * (size + 1), w, size, i % 2 ? -1 : -2,
        i === capacity-1 ? rows.length-capacity : 0)).join("");
  }

  function dayLabel(st, d) {
    return [label(d), isToday(st,d) ? "Today" : "", A.holidayLabel(d),
      A.isVacation(d, st.settings) ? "Vacation" : ""].filter(Boolean).join(" · ");
  }

  function heading(st, d, x, top, w) {
    const current = isToday(st, d);
    const away = A.isVacation(d, st.settings);
    const small = name(d).length > 8;
    const weekday = text(x + 5, top + 26, name(d), small ? 24 : 26, current ? "current-day" : "",
      "start", small ? 'textLength="109" lengthAdjust="spacingAndGlyphs"' : "");
    const monthLine = away ?
      rect(x + 5, top + 32, w - 10, 21, vacationFill, 4) +
      '<path d="M2 12a10 10 0 0 1 20 0H2Zm5.5 0Q8 6 12 2q4 4 4.5 10M12 12v9M6 21h12M12 1v1" transform="translate(' +
      (x+11) + ' ' + (top+33) + ') scale(.8)" fill="none" stroke="' + vacationInk + '" stroke-width="2"/>' +
      text(x+38, top+49, "VACATION", 17, "vacation", "start", 'letter-spacing="1.2"') :
      text(x+6, top+48, "(" + pad(d.getUTCMonth()+1) + ") " + month(d), 17, current ? "current-day" : "blue");
    const number = current ?
      '<circle cx="' + (x+w-26) + '" cy="' + (top+10) + '" r="22" fill="' + todayInk + '"/>' +
      text(x+w-26, top+21, d.getUTCDate(), 32, "number today-number", "middle") :
      text(x+w-5, top+29, d.getUTCDate(), 37, "number", "end");
    return weekday + monthLine + number;
  }

  function annotation(st, labels, right, bottom, compact = false) {
    // Boxing Day and the first day of Kwanzaa can share their date with
    // the U.S. observance of Christmas. Keep the same space for entries.
    const size = labels.length > 2 ? (compact ? 9 : 11) : (compact ? 13 : 17);
    const step = size + (compact ? 1 : 2);
    return labels.map(({label,publicDay}, i) => {
      const value = label.toUpperCase();
      const y = bottom - (labels.length - 1 - i) * step;
      const coloured = holidayEnabled(st) && (publicDay || (st.portrait && !st.pdf));
      const fit = value.length * size * .61 > 154 ? 'textLength="152" lengthAdjust="spacingAndGlyphs"' : "";
      return (coloured ? rect(right-156, y-step+4, 159, step, holidayFill, 2) : "") +
        text(right, y, value, size, coloured ? "holiday public" : "holiday blue", "end", fit);
    }).join("");
  }

  // A shared half-hour position keeps all the columns on the same baseline.
  function timetable(st, bottom, hours = A.visibleHours(st)) {
    const start = A.hourOffset(st, hours) * 2;
    const count = hours * 2;
    const pad = st.pdf ? 0 : st.portrait ? 60 : 31;
    const first = A.firstHour(st) + (start > 10 ? pad : 0);
    // At the last window replace the Later hours control with just the
    // midnight label. The printed spread keeps its original full-day scale.
    const footer = start + count < 48 ? pad : st.portrait ? 20 : 14;
    const step = st.pdf ? (bottom - first) / (count + 1) : (bottom - first - footer) / count;
    return {bottom, start, count, pad, first, step, end:first + count*step};
  }

  function scheduleControls(st, x, width, grid) {
    if (st.pdf) return "";
    const {bottom,start,count,pad,first,step} = grid;
    const size = st.portrait ? 21 : 15;
    const center = x+width/2;
    function jump(up, y) {
      const caption = up ? "Earlier hours" : "Later hours";
      const arrow = up ? -1 : 1;
      const height = up ? pad + 4 - Math.min(17,step*.6) : pad;
      const mid = y+height/2-4;
      const path = '<path d="M-7 -3 0 4 7 -3" transform="translate(' + (center-size*3.36) +
        ' ' + mid + ') scale(1 ' + arrow + ')" fill="none" stroke="' + blue +
        '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
      return path + text(center+10, mid+size*.35, caption, size, "mark", "middle") +
        hit(x, y-4, width, height, up ? "earlierHours" : "laterHours", caption);
    }
    return (start > 10 ? jump(true,first-pad) : "") +
      (start+count < 48 ? jump(false,bottom-pad) : "");
  }

  function daily(st, d, x, col, grid, endCol) {
    const key = D.key(d), {bottom,start,count,first,step,end} = grid;
    const stats=st.settings&&!st.pdf&&st.rows ? globalThis.Schedule9?.dayLayout(key,st.rows) : null;
    const handset = st.portrait && !st.pdf;
    const endWidth = handset ? 44 : 33;
    const headerY = A.firstHour(st) - 25;
    const labels = A.holidayLines(d);
    const lines = (st.tablet && !st.pdf ? 4 : st.portrait ? 3 : 2) - (labels.length ? 1 : 0);
    const shade = isToday(st,d) ? todayFill : shadeWeekend(st,d) ? weekendFill : null;
    let s = shade ? rect(x+1, 10, col-2, bottom-10, shade, 8) : "";
    s += heading(st, d, x, 25, col) + dominant(st, x + 6, 95, col - 9) +
      line(x, 27, x, headerY) + line(x, headerY, x + col - 49, headerY) +
      text(x + col - 6, headerY, counter(d), 12, "blue", "end") +
      annotation(st, labels, x+col-6, headerY-(st.portrait?15:11), !st.portrait) +
      priorityLines(st, key + "/priority", x + 9, st.portrait ? 119 : 116, col - 17, st.portrait ? 26 : 21, lines);
    const top = st.settings && !st.pdf ? 79 : 9;
    if (stats?.busy) s+='<g class="s9-busy-day"><title>Six or more hours booked</title>'+
      rect(x+col-28,65,22,6,todayInk,3)+'</g>';
    if (top>9) s += hit(x,9,col,top-9,"dayView/"+key,"Open "+label(d)+(stats?.busy?" · Busy day":""));
    s += hit(x, top, col, A.firstHour(st)-6-top, "edit/" + key + "/priority", dayLabel(st,d) + " · Dominant or appointment");
    if (st.rows) {
      for (let h=10;h<start+count;h+=.5) {
        const slot=key+"/"+time(h), lane=stats?.lanes.get(slot);
        const length=(stats?lane?.row:st.rows(slot)[0])?.duration||(lane?.width>1?30:0);
        if (!length || length<=30 && !(lane?.width>1) || h+length/30<=start) continue;
        const y=first+Math.max(h-start,0)*step;
        const height=step*(Math.min(h+length/30,start+count)-Math.max(h,start));
        const colour=globalThis.Planning6?.palette[(stats?lane?.row:st.rows(slot)[0])?.detail?.category] || blue;
        const w=(col-24)/(lane?.width||1);
        s+='<g class="q5-duration" pointer-events="none" opacity=".13">'+rect(x+18+(lane?.lane||0)*w,y-step*.52,w-(lane?.width>1?3:0),height,colour,5)+'</g>';
      }
    }
    for (let i = 0; i < count; i++) {
      const half = start+i, slot = time(half), slotKey = key+"/"+slot;
      const hour = Math.floor(half/2), full = half%2 === 0;
      const y = first + step*i;
      const size = Math.min(handset ? 21 : st.portrait ? 19 : 15, step*1.04);
      if (full) {
        s += line(x+(handset ? 21 : 18), y+2, x+col-(endCol ? endWidth : 6), y+2, "dot") +
          text(x+6, y+3, hour, size, "", "middle");
        if (endCol) s += text(x+col-1, y+3, civil(hour), size*(handset ? .8 : .71), "", "end");
      } else {
        s += text(x+6, y+3, i ? "30" : slot, i && !handset ? size*.7 : size*.76, "", i ? "middle" : "start");
      }
      const later=key+"/"+time(half+.5), hasLater=!!st.read(later), both=hasLater && !!st.read(slotKey);
      if (st.read(slotKey) || hasLater) {
        const crowded = (i+1 < count && (st.read(key+"/"+time(half+1)) || st.read(key+"/"+time(half+1.5)))) ||
          (i && (st.read(key+"/"+time(half-1)) || st.read(key+"/"+time(half-.5))));
        const left = !i && !full ? 48 : handset ? 24 : 21;
        const inkSize = Math.min(28, step*(crowded ? .88 : 1.18), i ? 28 : 23);
          const width=col-left-(endCol && full ? endWidth+1 : 10);
        if (st.read(slotKey)) s += appointment(st,slotKey,x+left,y-(both?step*.25:0),width,
            both?Math.min(24,step*.46):inkSize, both?0:full ? -1.1 : .6,stats?.lanes);
          if (hasLater) s += appointment(st,later,x+left,y+(both?step*.25:0),width,both?Math.min(24,step*.46):inkSize,both?0:.6,stats?.lanes);
      }
      const hitTop=y-Math.min(17,.6*step);
      if (!hasLater || both) s += hit(x, hitTop, col, both?step/2:step, "edit/"+slotKey, appointmentLabel(st,slotKey,label(d)+" "+slot), true, "hour-slot");
      if (hasLater) s += hit(x, hitTop+(both?step/2:0), col, both?step/2:step, "edit/"+later, appointmentLabel(st,later,label(d)+" "+time(half+.5)), true, "hour-slot");
    }
    if (st.settings && st.settings.showNow!==false && isToday(st,d)) {
      s+='<g class="q5-now" data-start="'+start+'" data-count="'+count+'" data-top="'+first+'" data-step="'+step+
         '" style="display:none"><path d="M'+x+' 0h'+(col-3)+'" stroke="currentColor" stroke-width="2"/>'+
         '<circle cx="'+(x+4)+'" cy="0" r="5" fill="currentColor"/></g>';
    }
    if (start + count === 48) {
      s += text(x+6, end+3, "24", st.portrait ? 17 : 13, "blue", "middle");
      if (endCol) s += text(x+col-1, end+3, "Midnight · 12 am", st.portrait ? 13 : 11, "blue", "end");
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
      if (+D.monday(first) === +start) s += rect(x + 1, yy - 8, w - 2, 10, highlight);
      s += text(x + 9, yy, D.week(first), 8.6, "mark", "middle");
      row.forEach((date, j) => {
        if (date) s += text(x + cw * (j + 1.5) + 3, yy, date.getUTCDate(), 8.7, "mini", "middle");
      });
    });
    return s + hit(x, top, w, 90, "year/" + D.key(d), "Open Anno-Planning for " + months[m] + " " + y);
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

  function noteRows(st, slot) {
    return st.noteItems?.(slot) ?? (st.read(slot) || "").split("\n").filter(Boolean).map(text => ({text}));
  }

  function notes(st, x, w, h) {
    const blocks = A.sectionSizes(st);
    const top = A.sectionTop(st), miniTop = st.portrait ? 77 : 68;
    let s = indexBlock(st, x + 1, w - 1, miniTop + 114) + line(x, top, x, h-31);
    if (!st.pdf) {
      const start = miniTop + 90, center = (top + start) / 2;
      const size = st.portrait ? 22 : 18;
      s += '<path d="M3 6h3M10 6h11M3 12h11m4 0h3M3 18h3m4 0h11M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z" transform="translate(' +
        (x + 7) + ' ' + (center-12) + ')" fill="none" stroke="' + blue + '" stroke-width="2"/>' +
        text(x+40, center+size*.35, "Sections", size, "mark") +
        text(x+w-6, center+size*.35, blocks.length + "/2", size-1, "mark", "end") +
        hit(x, start, w, top-start, "sections", "Weekly sections and icons");
    }
    for (const block of blocks) {
      const {i,y,height,lines,step} = block;
      const slot = D.key(st.start) + "/note" + i;
      const rows = noteRows(st, slot);
      const iconSize = st.portrait ? 32 : 23;
      const size = st.portrait ? (st.pdf ? 26 : 29) : 23;
      const left = x+iconSize+11;
      const right = x+w-11;
      s += line(x, y, x+w, y, y === top ? "light-rule" : "rule") +
        '<g data-week-icon="' + i + '" transform="translate(' + (x+6) + ' ' + (y+6) + ') scale(' + (iconSize/24) +
        ')" color="' + blue + '" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round">' +
        A.iconPath(i, st.settings?.glyphs?.[i]) + "</g>";
      rows.slice(0, lines).forEach((row,j) => {
        const yy = y + step * (j+.86);
        s += item(st, row, left, yy, right-left, size, j % 2 ? 0 : -1.2, j === lines-1 ? rows.length-lines : 0);
      });
      s += hit(x, y, w, height, "edit/" + slot, "Weekly " + categories[i] + " · " + rows.length + " items");
      if(i===2 && !st.pdf) rows.slice(0,lines).forEach((r,j)=>{
        if(r.done||r.carried||!(r.id||r.seriesId))return;
        s+=`<rect x="${left}" y="${y+j*step}" width="${right-left}" height="${step}" class="hit" data-task="${escape(r.id??"s"+r.seriesId)}" data-action="edit/${slot}"/>`;
      });
    }
    if (!blocks.length && !st.pdf) {
      const center = (h+top-30)/2;
      s += text(x+w/2, center-20, "All sections hidden", 24, "blue", "middle") +
        rect(x+w/2-91, center+5, 182, 70, highlight, 24) +
        text(x+w/2, center+49, "Show all", 23, "mark", "middle") +
        hit(x+12, center-5, w-24, 90, "showAll", "Show all weekly sections");
    }
    const tabY = h * .78;
    return s + rect(709, tabY, 50, 17, blue, 8) +
      text(728, tabY + 13, D.week(st.start), 13, "mark on-ink", "middle") +
      hit(711, tabY - 26, 39, 72, "menu", "Planner menu");
  }

  // The paper spread in landscape and PDF continues Sunday across the fold.
  function sunday(st, side, grid) {
    const {bottom, start, count} = grid;
    const {left, col} = pageBox(side), d = D.add(st.start, 6), key = D.key(d);
    const labels = A.holidayLines(key);
    const title = dayLabel(st,d) + " · Dominant or appointment";
    const today = isToday(st,d);
    let s = today || shadeWeekend(st,d) ? rect(left, bottom, col * (side ? 2 : 4) - 4, st.h-bottom-20, today?todayFill:weekendFill, 8) : "";
    if (!side) {
      const limit = st.portrait ? (labels.length ? 2 : 4) : (labels.length ? 1 : 2);
      s += line(left, bottom, left + col * 2 - 6, bottom) +
        line(left, bottom, left, st.h - 26) +
        heading(st, d, left, bottom + 7, col) + dominant(st, left + col + 5, bottom + 21, col - 12) +
        priorityLines(st, key + "/priority", left + col + 8, bottom + (st.portrait ? 48 : 42),
          col - 18, st.portrait ? 23 : 20, limit) +
        annotation(st, labels, left+col*2-9, st.h-(st.portrait ? 39 : 36), !st.portrait) +
        line(left + col + 4, st.h - 25, left + col*2 - 53, st.h - 25, "light-rule") +
        text(left + col*2 - 9, st.h - 23, counter(d), 12, "blue", "end") +
        hit(left, bottom, col*2 - 8, st.h-bottom-18, "edit/" + key + "/priority", title);
      if(st.settings && !st.pdf) s+=hit(left,bottom,col,st.h-bottom-18,"dayView/"+key,"Open "+label(d));
    }
    const perColumn = Math.ceil(count/4);
    const step = (st.h - bottom - 26) / Math.max(perColumn, st.pdf ? 10 : 5);
    for (let i = 0; i < perColumn*2; i++) {
      const offset = side*perColumn*2 + i;
      if (offset >= count) break;
      const half = start+offset, hour = Math.floor(half/2);
      const x = left + ((side ? 0 : 2) + Math.floor(i / perColumn)) * col;
      const y = bottom + 7 + step*(.7 + i%perColumn);
      const slot = key+"/"+time(half);
      const full = half%2 === 0, explicit = !full && i%perColumn === 0;
      const size = Math.min(st.portrait ? 17 : 14, step*.96);
      const indent = explicit ? 45 : 19;
      if (full) {
        s += text(x+6, y+2, hour, size, "", "middle") +
          line(x+17, y+1, x+col-42, y+1, "dot") +
          text(x+col-10, y+3, civil(hour), size*.73, "", "end");
      } else {
        s += text(x+6, y+2, explicit ? time(half) : "30", size*.75, "", explicit ? "start" : "middle");
      }
      const quarter=key+"/"+time(half+.5), hasLater=!!st.read(quarter), both=hasLater && !!st.read(slot);
      const font=Math.min(22,step*(both?.55:1.03)), width=col-indent-(full ? 43 : 13);
      if(st.read(slot)) s+=appointment(st,slot,x+indent,y-(both?step*.25:0),width,font,-1);
      if(hasLater) s+=appointment(st,quarter,x+indent,y+(both?step*.25:0),width,font,-1);
      if(!hasLater||both) s+=hit(x-3, y-step*.7, col, both?step/2:step, "edit/"+slot, appointmentLabel(st,slot,label(d)+" "+time(half)), true, "hour-slot");
      if(hasLater) s+=hit(x-3, y-step*.7+(both?step/2:0), col, both?step/2:step, "edit/"+quarter, appointmentLabel(st,quarter,label(d)+" "+time(half+.5)), true, "hour-slot");
    }
    return s;
  }

  function listBar(st, x, width, layout) {
    // The app draws the settings, writing shortcuts and chevron as HTML
    // buttons. The standalone sampler has no notebook, so keep its list bar.
    if (st.settings) return "";
    const {bottom:y, bar, expanded, blocks} = layout;
    const count = blocks.length;
    const center = y + bar / 2;
    let s = rect(x, y, width, bar, highlight, 10);
    s += text(x+15,center+8,"Weekly lists",24,"mark") +
      text(x+width-60,center+8,count+"/2",23,"mark","end");
    if (!count) {
      return s + hit(x,y,width,bar,"sections","All lists hidden. Choose weekly sections");
    }
    s += '<path transform="translate(' + (x+width-30) + ' ' + center + ') scale(1 ' + (expanded?1:-1) +
      ')" d="M-10 -5L0 5 10 -5" fill="none" stroke="' + blue +
      '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>' +
      hit(x,y,width,bar,"toggleLists",(expanded?"Collapse":"Expand")+" weekly lists",true,"lists-toggle");
    return s;
  }

  function writingBar(st,{bottom,bar,blocks,expanded}) {
    if (!st.settings) return "";
    const icon = path => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
    const slider = 'M3 6h4m5 0h9M3 12h10m5 0h3M3 18h4m5 0h9M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm6 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-6 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z';
    const book = 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2Zm0 0v15';
    const pencil = 'M12 4H5a2 2 0 0 0-2 2v13q0 2 2 2h13a2 2 0 0 0 2-2v-8M9 15l1-4 9-9 3 3-9 9-4 1Zm8-11 3 3M7 18h8';
    const journal = 'M6 2h13v16H7q-4 0-3 3V5q0-3 2-3ZM4 20q0 2 3 2h13M15 2v9l-2-2-2 2V2M17 18v4';
    const controls = blocks.length
      ? 'class="lists-toggle" data-action="toggleLists" aria-label="'+(expanded?'Collapse':'Expand')+' weekly lists" aria-expanded="'+expanded+'"'
      : 'data-action="sections" aria-label="Show weekly lists"';
    return '<div class="writing-shortcuts" role="group" aria-label="Writing and weekly lists" style="left:'+100*inset/750+'%;width:'+100*portraitWidth/750+'%;top:'+100*bottom/st.h+'%;height:'+100*bar/st.h+'%">'+
      '<button type="button" data-action="sections" aria-label="Choose weekly sections and icons">'+icon(slider)+'</button>'+
      '<button type="button" data-action="writeNow/notebook">'+icon(book)+'Notebook</button>'+
      '<button type="button" data-action="writeNow/scratch" aria-label="Weekly scratchpad">'+icon(pencil)+'Scratchpad</button>'+
      '<button type="button" data-action="writeNow/journal" aria-label="Daily journal">'+icon(journal)+'Journal</button>'+
      '<button type="button" '+controls+'>'+icon(expanded?'m6 9 6 6 6-6':'m6 15 6-6 6 6')+'</button></div>';
  }

  // An HTML scroll area per section lets Android handle momentum, text
  // scaling and accessibility. The SVG still owns the shared time ruler.
  const inset = 21, portraitWidth = 750 - 2*inset;
  function portraitLists(st) {
    const layout = A.portraitLayout(st);
    const {expanded, blocks} = layout, shortcuts = writingBar(st,layout);
    if (!expanded) return shortcuts;
    return shortcuts + blocks.map(({i, col, span, y, height}) => {
      const key = D.key(st.start) + "/note" + i, rows = noteRows(st,key);
      const name = categories[i], label = "Weekly " + name;
      const left = inset + col*portraitWidth/2, width = span*portraitWidth/2;
      const placement = `left:${100*left/750}%;width:${100*width/750}%;top:${100*y/st.h}%;height:${100*height/st.h}%`;
      const contents = rows.map(row => {
        const id = escape(row.id ?? (row.seriesId?"s"+row.seriesId:""));
        const check = i === 2 && id ? `<button class="list-check" role="checkbox" aria-checked="${!!row.done}" ` +
          `aria-label="${row.done ? "Reopen" : "Complete"} ${escape(row.text)}" data-action="checkNote/${key}/${id}"><span></span></button>` : "";
        const depth = row.detail?.trail?.length || 0;
        const carried = row.carried || depth ? '<span class="list-carried" aria-label="Carried forward">↗'+(depth||"")+'</span>' : "";
        const grip=i===2 && id && !row.done && !row.carried?
          `<button class="q6-grip" data-task="${id}" data-action="openNote/${key}/${id}" aria-label="Drag ${escape(row.text)} to a time or tap to edit">⠿</button>`:"";
        return `<div class="list-row${row.done ? " completed" : ""}">${check}` +
          `<button class="list-text" ${globalThis.DiaryWriting?.attr(row,st.settings)??""} data-action="openNote/${key}/${id}"><span>${escape(globalThis.Paper8?.label(row)?.text??row.text)}</span>${carried}</button>${grip}</div>`;
      }).join("");
      return `<section class="week-list${col ? " split" : ""}${blocks.length > 2 ? " compact" : ""}" ` +
        `data-list="${i}" aria-label="${label}" style="${placement}">` +
        `<div class="list-heading"><button data-action="edit/${key}" data-week-icon="${i}" aria-label="${label} · ${rows.length} items">` +
        A.glyph(i,st.settings?.glyphs?.[i]) + name + `<small>${rows.length}</small></button>` +
        `<button class="list-add" data-action="addNote/${key}" aria-label="Add to ${name}">` +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M12 4v16"/></svg></button></div>' +
        `<div class="list-scroll" data-key="${key}" role="group" aria-label="${name} entries">` +
        (contents || `<button class="list-empty" data-action="newNote/${key}" aria-label="Write in ${name}"></button>`) +
        '</div></section>';
    }).join("");
  }

  function portraitWeek(st, side) {
    const layout = A.portraitLayout(st);
    const grid = timetable(st,layout.bottom,layout.hours);
    const left = inset, width = portraitWidth, days = side ? 3 : 4;
    const col = width / days;
    let s = "";
    for (let i = 0; i < days; i++) {
      s += daily(st,D.add(st.start,side*4+i),left+col*i,col,grid,i===days-1);
    }
    return s + scheduleControls(st,left,width,grid) + listBar(st,left,width,layout);
  }

  function weekPage(st, side) {
    if (st.portrait && !st.pdf) return portraitWeek(st,side);
    const {left, right, col} = pageBox(side);
    const grid = timetable(st,st.h - (st.pdf ? 239 : 112));
    let s = "";
    for (let i = 0; i < (side ? 2 : 4); i++) {
      s += daily(st, D.add(st.start, side*4+i), left + col*i, col, grid, i === (side ? 1 : 3));
    }
    if (side) s += notes(st, left + 2 * col, right - left - 2 * col, st.h);
    return s + scheduleControls(st, left, (side ? 2 : 4)*col, grid) + sunday(st, side, grid);
  }

  // The date of each phase is taken at the offset printed on the insert.
  function moon(x, y, phase) {
    const fill = "var(--q-muted,#616c73)";
    if (phase === 0 || phase === 2)
      return `<circle cx="${x}" cy="${y}" r="5.2" fill="${phase === 0 ? fill : 'none'}" stroke="${fill}" stroke-width="1.15"/>`;
    const sweep = phase === 1 ? 1 : 0;
    return `<path d="M${x} ${y-6}a6 6 0 0 ${sweep} 0 12a4 6 0 0 ${1-sweep} 0 -12Z" stroke="${fill}" stroke-width="1.1" fill="none"/>`;
  }

  function yearPage(st, side) {
    const {left, right} = pageBox(side), year = st.year ?? 2027;
    const top = st.portrait ? 252 : 191;
    const w = (right - left - 29) / 6, row = (st.h-top-47)/31;
    const mid = (left+right)/2;
    const gray = "var(--q-mutedwash,var(--q-wash,#e6e9ea))";
    const size = Math.min(19, row * .77);
    let s = rect(left, 25, right-left, 30, blue, 15) +
      text(side ? right-15 : left+15, 46, "ANNO-PLANNING", 19, "mark on-ink", side ? "end" : "start", 'letter-spacing="3.4"') +
      text(side ? left+15 : right-15, 46, year, 18, "mark on-ink", side ? "start" : "end", 'letter-spacing="1.8"') +
      text(side ? right : left, 82, "The organization of your year at a single glance", 14, "", side ? "end" : "start") +
      hit(left, 5, right-left, 82, "week", "Back to weekly planner") +
      rect(left + 3, 98, 21, 60, gray, 10) +
      text(left + 19, 128, year, 13, "", "middle", 'letter-spacing="1" transform="rotate(-90 ' + (left + 19) + ' 128)"') +
      rect(left, top, 27, row*31, gray, 13);
    const legend = side ? left : right-230;
    const layer = k => globalThis.Plan7?.visible(st,k)!==false;
    if (layer("holiday") && holidayEnabled(st)) s += rect(legend, 66, 122, 22, holidayFill, 4) +
      text(legend+61, 82, "Public holiday", 15, "holiday public", "middle");
    if (layer("vacation") && st.settings?.breaks?.length) s += rect(legend+128, 66, 102, 22, vacationFill, 4) +
      text(legend+179, 82, "Vacation", 15, "vacation", "middle");
    if(st.settings && !st.pdf) s += hit(legend,57,230,34,"yearLayers7","Choose annual layers");
    for (let i = 0; i < 31; i++) {
      const y = top + row*i;
      s += text(left + 13, y + row/2 + size*.35, i+1, size*.91, "", "middle");
      if (i) s += line(left, y, left+29, y, "light-rule");
    }
    for (let i = 0; i < 6; i++) {
      const m = side*6 + i, x = left + 29 + w*i, days = D.monthDays(year,m);
      const priorityKey = year + "-" + pad(m+1) + "/month";
      s += rect(x+6, 98, w-12, 40, highlight, 9) +
        text(x+w/2, 124, months[m], 18, "", "middle") +
        text(x+w/2, 154, "(" + pad(m+1) + ")", 13, "", "middle") +
        text(x+w/2, 169, "Dominant", 14, "blue", "middle") +
        priorityLines(st, priorityKey, x+5, top-6, w-11, 18, st.portrait ? 4 : 1, 189) +
        hit(x, 91, w, top-91, "edit/" + priorityKey, months[m] + " · Dominant");
      for (let day = 1; day <= days; day++) {
        const d = D.date(year, m, day), wd = d.getUTCDay(), id = D.key(d), y = top + row*(day-1);
        const base = y + row/2 + size*.34;
        const current = isToday(st,d), away = layer("vacation") && A.isVacation(id,st.settings);
        const holiday = layer("holiday") && holidayEnabled(st) && A.isPublic(id);
        const fill = current ? todayFill : away ? vacationFill : holiday ? holidayFill : !wd ? highlight : null;
        if (fill) s += rect(x, y, w, row, fill);
        if (away) s += rect(x+.5, y, 3, row, vacationInk);
        if (holiday) s += rect(x+w-3, y, 3, row, "var(--qt-hol,#9b4609)");
        s += text(x+5, base, name(d).slice(0,3), size, current ? "current-day" : "", "start", wd === 0 ? 'font-weight="bold"' : "") +
          line(x, y+row, x+w, y+row);
        const weekNumber = wd === 1 || (!m && day === 1);
        if (weekNumber) s += text(x+w-6, base, D.week(d), size, "mark week-number", "end");
        const phase = st.settings?.paper8?.dates?.moon===false?undefined:DiaryMoons[id];
        if (phase !== undefined) s += moon(x+w-(weekNumber ? 37 : 12), y+row/2, phase);
        if (st.hasDay(id)) s += '<circle cx="' + (x+44) + '" cy="' + (y+row/2) + '" r="3.5" fill="' + blue + '"/>';
        s += globalThis.Plan7?.markers(st,id,x,y,w,row) || "";
        s += hit(x, y, w, row, "date/" + id, dayLabel(st,d), true, "day-link");
      }
      if (i) s += line(x, 97, x, top + row * Math.max(days, D.monthDays(year,m-1)));
    }
    if (year === 2027 && st.settings?.paper8?.dates?.moon!==false) s += text(mid, st.h-18, "Moon data for New York (UTC−5)", 13, "", "middle", 'font-style="italic"');
    return s;
  }

  function corner(st, side) {
    const torn = !st.annual && D.add(st.start, 7) <= (st.today ?? D.localDate());
    // Mirror the same 48-unit perforation at the two outer edges. The uneven
    // paper fibres and a sliver of sheets below it reveal the blue binding.
    const edge = torn
      ? '<path fill="#a8a79e" d="M0 49L5 45 6 42 9 41 15 34 18 34 20 29 25 26 26 22 30 21 33 15 36 14 42 7 44 7 49 0H0Z"/>' +
        '<path fill="#e8e4d9" d="M0 47L7 38 12 36 16 30 22 26 24 22 30 17 39 7 42 6 47 0H0Z"/>' +
        '<path fill="var(--q-leather,#132b3c)" d="M0 43L6 38 8 34 13 31 15 27 21 23 24 18 28 17 34 9 37 8 43 0H0Z"/>' +
        '<path fill="var(--q-leather,#203d52)" d="M0 37L37 0H0Z"/>'
      : '<path class="dot" d="M0 48L48 0" style="stroke-dasharray:2 4;stroke-width:1.6"/>';
    return `<g class="corner ${torn ? "torn" : "intact"}" aria-hidden="true" transform="translate(${side ? 750 : 0} ${st.h}) scale(${side ? -1 : 1} -1)">${edge}</g>`;
  }

  function page(st, side) {
    if (!st.today) st = {...st, today:D.localDate()};
    const {h, annual} = st;
    const title = annual ? (side ? "July – December" : "January – June") : !side ?
      (st.portrait && !st.pdf ? "Monday – Thursday and weekly lists" : "Monday – Thursday") :
      st.portrait && !st.pdf ? "Friday – Sunday and weekly lists" : "Friday, Saturday & notes";
    return `<svg xmlns="http://www.w3.org/2000/svg" class="page" role="group" aria-label="${title}" viewBox="0 0 750 ${h}" preserveAspectRatio="none">` +
      (annual ? yearPage(st, side) : weekPage(st, side)) +
      (st.pdf ? "" : corner(st, side) + hit(side ? 696 : 0, h-54, 54, 54, side ? "next" : "prev", side ? "Next page" : "Previous page")) +
      "</svg>";
  }
  return { page, portraitLists, months, categories, time, name, month, label, escape };
})();
