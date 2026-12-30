// The spread uses the same 750-unit page width in both orientations.
// All lettering and rules stay vector-sharp when zooming or changing phones.
globalThis.Paper = (() => {
  const D = DiaryDates, A = DiaryDecor;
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
  const time = half => pad(Math.floor(half / 2)) + ":" + pad((half%2)*30);
  const civil = h => (h % 12 || 12) + (h >= 12 ? " pm" : " am");
  const pageBox = side => {
    const left = side ? 29 : 39, right = side ? 711 : 721;
    return {left, right, col:(right - left) / 4};
  };
  // Keep the hinge between Thursday and Friday. The right leaf shares
  // its last two columns with the lists when Sunday is in the bottom strip.
  const weekBox = (side, pdf=false) => {
    const col = 167, left = side ? 14 : 52, width = col * (side ? (pdf ? 3 : 2) : 4);
    const sidebar = left + width + 5;
    return {left, width, col, sidebar, listWidth:733-sidebar};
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

  function counter13(st,row,right,y,space,size){
    const badge=globalThis.Tools13?.badge(st,row);
    if(!badge||space<42)return {width:0,svg:""};
    const font=Math.min(16,Math.max(8,size*.8));
    const label=badge.n===0?"Today":badge.n+"d";
    const width=Math.min(space*.46,Math.ceil(label.length*font*.64)+8);
    return {width:width+3,svg:'<g class="t13-badge"><title>'+escape(badge.label)+'</title>'+
      rect(right-width,y-font,width,font*1.28,"var(--q-wash)",4)+
      text(right-width/2,y,label,font,"blue","middle",'textLength="'+(width-7)+'" lengthAdjust="spacingAndGlyphs"')+'</g>'};
  }

  // Plan the lines before drawing ink so highlights, crossed-out entries
  // and handwriting all keep their own styling and the same click target.
  function wrapTitle(value, limit, maxLines=Infinity) {
    const lines = [];
    let line = "", used = 0;
    const weight = c => /[ijlI1.,' ]/.test(c) ? .26 : /[MW@]/.test(c) ? .8 :
      /[A-Z0-9]/.test(c) ? .56 : c.charCodeAt(0)>255 ? .85 : .46;
    for (const word of value.trim().split(/\s+/)) {
      const chars = Array.from(word);
      if (line && used+.25+chars.reduce((n,c)=>n+weight(c),0)>limit) {
        lines.push(line); line=""; used=0;
      }
      if (line) { line+=" "; used+=.25; }
      for (const c of chars) {
        if (line && used+weight(c)>limit) { lines.push(line); line=""; used=0; }
        line+=c; used+=weight(c);
      }
    }
    if (line) lines.push(line);
    if (lines.length>maxLines) {
      lines.length=maxLines;
      lines[maxLines-1]=lines[maxLines-1].trimEnd()+"…";
    }
    return lines;
  }

  // A planned line has already been wrapped. Fit the selected pen to the
  // available width without applying the single-line character cutoff again.
  const drawLine=(state,x,y,title,w,pt)=>text(x,y,title,pt*([1,.95,.92,.76,.80][state.settings?.pen]??1),
    "hand","start",'data-width="'+w+'" lengthAdjust="spacingAndGlyphs"');

  function appointment(st, source, x, top, w, height, size) {
    const slot = source.key, mark = st.isPriority(slot);
    const row = globalThis.Paper8?.label(source)??source;
    const color = globalThis.Planning6?.palette[row.detail?.category];
    const exact = !/:(00|30)$/.test(slot);
    const indent=(mark?15:0)+(color?8:0);
    const y=top+Math.min(size,height)*.83;
    const badge = counter13(st,source,x+w,y,w-indent,size);
    const width = Math.max(4,w-indent-badge.width);
    const star = mark ? '<path transform="translate(' + x + " " + (y-12) + ')" fill="' + todayInk +
      '" d="M6 0 7.6 4.1 12 4.6 8.6 7.5 9.7 12 6 9.4 2.3 12 3.4 7.5 0 4.6 4.4 4.1Z"/>' : "";
    const tag=color?'<g class="pm-category"><title>'+escape(row.detail.category)+'</title>'+
      rect(x+(mark?14:0),top,4,height,color,2)+'</g>':"";
    const start=x+indent;
    const clockHeight=exact && height>=size*1.7 ? Math.min(16,height*.33) : 0;
    const stamp=clockHeight?text(start,top+clockHeight*.86,slot.slice(11),clockHeight,"mark"):"";
    const caption=(exact&&!clockHeight?slot.slice(11)+" ":"")+row.text;
    const available=height-clockHeight;
    const scale=1+((st.settings?.letterSize||19)-19)*.035;
    const maxLines=Math.max(1,Math.min(5,Math.floor(available/(size*.77*scale))));
    // A single short word can use all the space. Reduce type slightly for longer entries.
    const lines=wrapTitle(caption,width/(size*scale*1.08),maxLines);
    const lineHeight=Math.min(size*scale*1.13,available/Math.max(1,lines.length));
    const font=Math.min(size,lineHeight/scale*.93);
    let ink=lines.map((title,i)=>{
      const baseline=top+clockHeight+lineHeight*(i+.8);
      return globalThis.DiaryWriting ? DiaryWriting.svg(st,{...row,text:title},start,baseline,width,font,0,drawLine) :
        drawLine(st,start,baseline,title,width,font);
    }).join("");
    if(row.done)ink='<g class="crossed">'+ink+'</g>';
    return '<g class="appointment-title" pointer-events="none"><title>'+escape(row.text)+'</title>'+
      star+tag+stamp+ink+badge.svg+'</g>';
  }

  function dayRows(st,key) {
    if(st.rows?.timed) return st.rows.timed(key);
    // Blank exports and the browser sampler must never consult the live diary.
    const rows=[];
    for(let half=10;half<48;half+=.5){
      const slot=key+"/"+time(half), value=st.read(slot);
      if(value) rows.push(st.rows?.(slot)?.[0]??{key:slot,text:value});
    }
    return rows;
  }
  const minutes = row => +row.key.slice(-5,-3)*60 + +row.key.slice(-2);
  function focusBox(x, y, w, bottom, current) {
    // A continuous ripple, drawn from right to left below the writing area.
    const step = w/4;
    // Leave an opening for the plain label. SVG closes the fill without
    // drawing a line through the lettering or covering the paper texture.
    let path = `M${x+w-10} ${y}h2q8 0 8 8V${bottom}`;
    for (let i=0;i<4;i++) path+=`q${-step/2} ${i%2?-12:12} ${-step} 0`;
    return '<g class="wf-focus'+(current?' wf-current':'')+'">' +
      '<path class="wf-ripple" d="'+path+`V${y+8}q0 -8 8 -8H${x+w-82}"/>` +
      (current ? rect(x+w-82,y-15,73,30,"var(--wf-accent)",6) : "") +
      text(x+w-45.5,y+7,"Focus",21,"wf-label","middle") + '</g>';
  }

  function item(st, row, x, y, w, size, tilt, overflow, lines=[row.text], step=0) {
    const carried = row.carried && !row.done;
    const more = overflow > 0 ? "+" + overflow : "";
    const countWidth = more ? 7 + 10 * more.length : 0;
    const firstInset = lines.length===1 ? countWidth : 0;
    const lastY = y + (lines.length-1)*step;
    const badge=counter13(st,row.eventSource13||row,x+w-firstInset,y,w-firstInset,size);
    const pen = step ? drawLine : writing;
    let ink = lines.map((title,i) => {
      const width = w - (i===lines.length-1 ? countWidth : 0) - (i===0 ? badge.width+(carried?22:0) : 0);
      return globalThis.DiaryWriting ? DiaryWriting.svg(st,{...row,text:title},x,y+i*step,width,size,tilt,pen) :
        pen(st,x,y+i*step,title.replace(/\s+/g, " "),width,size,tilt);
    }).join("");
    if (row.done || carried) ink = '<g class="' + (row.done ? "crossed" : "carried") + '">' + ink + "</g>";
    if (carried) {
      ink += '<path d="M' + (x + w - firstInset - 18) + ' ' + (y - size*.3) +
        'h16l-6-5m6 5-6 5" stroke="' + blue + '" stroke-width="2" fill="none"/>';
    }
    const countSize = Math.min(15,size*.8);
    if (more) ink += rect(x+w-countWidth, lastY-countSize, countWidth, countSize*1.25, highlight, 4) +
      text(x+w-countWidth/2, lastY-1, more, countSize, "mark", "middle");
    return ink+badge.svg;
  }

  // Keep the original /priority key so existing diary entries stay attached to their dates.
  function priorityLines(st, key, x, top, w, height, size, capacity) {
    let rows = st.priorityItems?.(key);
    if (rows && st.eventsFor && key.endsWith("/priority")) {
      const events = st.eventsFor(key.slice(0,10)).map(r=>({...r,eventSource13:r,
        text:(r.key===key ? r.eventKind==="Birthday"?"☆ ":r.eventKind==="Anniversary"?"♡ ":"◆ ":"↳ ")+r.text}));
      rows = [...events,...rows.filter(r=>!r.eventKind)];
    }
    if (!rows) {
      const value=st.read(key);
      rows=value ? [{text:value}] : [];
    }
    // The ripple, holiday labels and the Sunday strip bound the writing area.
    // Count physical lines for layout and whole omitted entries for the badge.
    const scale = 1+((st.settings?.letterSize||19)-19)*.035;
    const visible = [];
    let used = 0;
    for (const source of rows) {
      const row=globalThis.Paper8?.label(source)??source;
      const value=(key.endsWith("/priority")&&globalThis.Focus16?Focus16.title(row):row.text).trim();
      if (!value) continue;
      const inset=row.carried && !row.done ? 22 : counter13(st,row.eventSource13||row,x+w,top,w,size).width;
      // Fit a long first entry in full, then use any leftover lines for
      // complete entries. Never show just the beginning of the next one.
      const colour=key.endsWith("/priority")&&globalThis.Planning6?.palette[row.detail?.category];
      const lineWidth = () => (w-inset-(colour?9:0))/(Math.min(size*scale,height*.94/capacity)*1.04);
      let lines=wrapTitle(value,lineWidth());
      if (!used && lines.length>capacity) {
        capacity=Math.max(capacity,Math.min(lines.length,Math.floor(height/15)));
        // Even an unbroken title can use all the lines. DiaryDecor.fit
        // adjusts the glyph width for the selected handwriting face.
        for (let limit=lineWidth(); lines.length>capacity; limit*=1.15)
          lines=wrapTitle(value,limit);
      }
      if (used+lines.length>capacity) break;
      visible.push({row,lines,start:used,colour});
      used+=lines.length;
      if (used===capacity) break;
    }
    const step = height/capacity;
    const font = Math.min(size,step*.94/scale);
    return visible.map(({row,lines,start,colour},i) => {
      const y = top+(start+.79)*step;
      const more = i===visible.length-1 ? rows.length-visible.length : 0;
      const mark=colour?'<g class="focus16-colour"><title>'+escape(row.detail.category)+'</title>'+
        rect(x,top+start*step+2,4,Math.max(2,step*lines.length-3),colour,2)+'</g>':"";
      const inset=colour?9:0;
      return '<g class="focus-entry">'+mark+item(st,row,x+inset,y,w-inset,font,0,more,lines,step)+'</g>';
    }).join("");
  }

  function dayLabel(st, d) {
    return [label(d), isToday(st,d) ? "Today" : "", A.holidayLabel(d),
      A.isVacation(d, st.settings) ? "Vacation" : ""].filter(Boolean).join(" · ");
  }

  function foldedDate(x,y,w,h,day,size) {
    const fold = Math.round(w*.31);
    return `<g class="wf-fold" transform="translate(${x},${y})">` +
      `<path fill="${todayInk}" d="M4 0H${w-fold}L${w} ${fold}V${h-4}q0 4 -4 4H4q-4 0 -4 -4V4q0 -4 4 -4Z"/>` +
      `<path fill="var(--q-paper,#fffefa)" opacity=".65" d="M${w-fold} 0v${fold-3}q0 3 3 3h${fold-3}Z"/>` +
      text(w/2,h/2+size*.38,day,size,"wf-number","middle") + "</g>";
  }

  function heading(st, d, x, top, w) {
    const current = isToday(st, d);
    const away = A.isVacation(d, st.settings);
    const vacationCount=away&&globalThis.Tools13?.badge(st,{vacation:true,key:D.key(d)+"/priority"});
    const weekday = text(x + 6, top + 25, name(d).toUpperCase(), 25, current ? "wf-weekday current-day" : "wf-weekday",
      "start", name(d).length > 8 ? 'textLength="104" lengthAdjust="spacingAndGlyphs"' : "");
    const monthLine = away ?
      rect(x + 5, top + 32, 106, 21, vacationFill, 4) +
      '<path d="M2 12a10 10 0 0 1 20 0H2Zm5.5 0Q8 6 12 2q4 4 4.5 10M12 12v9M6 21h12M12 1v1" transform="translate(' +
      (x+11) + ' ' + (top+33) + ') scale(.8)" fill="none" stroke="' + vacationInk + '" stroke-width="2"/>' +
      text(x+33, top+49, vacationCount?"VACATION "+(vacationCount.n?vacationCount.n+"d":"today"):"VACATION",
        16, "vacation", "start", vacationCount?'textLength="74" lengthAdjust="spacingAndGlyphs"':"") :
      text(x+6, top+53, "(" + pad(d.getUTCMonth()+1) + ") " + month(d), 16, "wf-month", "start",
        month(d).length>=8 ? 'textLength="103" lengthAdjust="spacingAndGlyphs"' : "");
    const number = current ?
      foldedDate(x+w-52,top+2,46,52,d.getUTCDate(),26) :
      text(x+w-6, top+40, d.getUTCDate(), 34, "wf-number", "end");
    return '<g class="wf-heading'+(current?' wf-current':'')+'">' + weekday + monthLine + number + (globalThis.Plan13?.weather(st,d,x,top,w)||'') + '</g>';
  }

  function holidayMetrics(labels, compact) {
    const normal = labels.length > 2 ? (compact ? 9 : 11) : (compact ? 13 : 17);
    const spacing = compact ? 1 : 2;
    // Also bound stacked custom holidays so there are always two Focus lines.
    const step = Math.min(normal+spacing,(compact?33:39)/Math.max(1,labels.length));
    return {step,size:Math.max(1,step-spacing),height:step*labels.length};
  }
  function annotation(st, labels, right, bottom, compact = false) {
    // Boxing Day and the first day of Kwanzaa can share their date with
    // the U.S. observance of Christmas. Keep the same space for entries.
    const {size,step} = holidayMetrics(labels,compact);
    return labels.map(({label,publicDay}, i) => {
      const value = label.toUpperCase();
      const y = bottom - (labels.length - 1 - i) * step;
      const coloured = holidayEnabled(st) && (publicDay || !st.pdf);
      const fit = value.length * size * .61 > 137 ? 'textLength="137" lengthAdjust="spacingAndGlyphs"' : "";
      return (coloured ? rect(right-140, y-step+4, 143, step, holidayFill, 2) : "") +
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

  function daily(st, d, x, col, grid, endCol, ruler) {
    const key = D.key(d), {bottom,start,count,first,step,end} = grid;
    const stats=st.settings && st.rows ? globalThis.Schedule9?.dayLayout(key,st.rows) : null;
    const handset = st.portrait && !st.pdf;
    const headerY = A.firstHour(st) - 23;
    const labels = A.holidayLines(d);
    const tablet = st.tablet && !st.pdf;
    const holidayHeight = holidayMetrics(labels,!st.portrait).height;
    const lines = labels.length ? 2 : tablet ? 4 : 3;
    const shade = isToday(st,d) ? todayFill : shadeWeekend(st,d) ? weekendFill : null;
    let s = shade ? rect(x+1, 10, col-2, bottom-10, shade, 8) : "";
    s += heading(st, d, x, 18, col) +
      (!endCol ? line(x+col, 12, x+col, 89,"wf-divider") : "") +
      focusBox(x+6, 100, col-12, headerY, isToday(st,d)) +
      annotation(st, labels, x+col-13, headerY-16, !st.portrait) +
      priorityLines(st, key + "/priority", x+12, 117, col-24, headerY-130-holidayHeight,
        tablet ? 19 : handset ? 24 : 21, lines);
    const top = st.settings || st.pdf ? 82 : 9;
    if (stats?.busy) s+='<g class="s9-busy-day"><title>Six or more hours booked</title>'+
      rect(x+col-28,75,22,5,todayInk,3)+'</g>';
    if (st.settings && !st.pdf) s += hit(x,9,col,top-9,"dayView/"+key,"Open "+label(d)+(stats?.busy?" · Busy day":""));
    s += hit(x, top, col, A.firstHour(st)-13-top, "edit/" + key + "/priority", dayLabel(st,d) + " · Focus or appointment");
    // Fixed half-hour anchors keep pen strokes and drag targets stable. Draw
    // timed entries separately, positioned to the minute within the same grid.
    const entries=stats ? [...stats.lanes.values()].map(cell=>cell.row) : dayRows(st,key);
    const gutter=x-22;
    s+=line(x,first,x,end,"light-rule");
    const from=start*30, through=(start+count)*30;
    const baseline=m=>first+(m-from)*step/30;
    const timed=entries.filter(r=>minutes(r)<through && minutes(r)+(r.duration||30)>from);
    for(let i=0;i<count;i++){
      const half=start+i, slot=time(half), slotKey=key+"/"+slot;
      const full=half%2===0,y=first+step*i,size=Math.min(handset?21:18,step*.95);
      s+=line(x+1,y,x+col-1,y,full?"light-rule":"dot");
      if(ruler)s+=text(gutter,y+size*.3,full?Math.floor(half/2):"30",full?size:size*.7,"time-label","middle");
      const filled=timed.some(r=>r.key===slotKey);
      s+=filled ? `<rect class="grid-slot" data-anchor="edit/${slotKey}" x="${x}" y="${y}" width="${col}" height="${step}" fill="transparent" pointer-events="none"/>` :
        hit(x,y,col,step,"edit/"+slotKey,label(d)+" "+slot,true,"hour-slot grid-slot");
    }
    s+=globalThis.Appointments14?.bands(st,entries,x,col,from,through,baseline,stats) || "";
    for(const [index,row] of timed.entries()){
      const at=minutes(row),lane=stats?.lanes.get(row.key), fraction=col/(lane?.width||1);
      const left=x+(lane?.lane||0)*fraction+3,width=fraction-6;
      const duration=row.duration||30;
      const until=Math.min(through,at+duration),top=baseline(Math.max(from,at));
      const height=baseline(until)-top;
      const colour=globalThis.Planning6?.palette[row.detail?.category]||blue;
      s+='<g class="q5-duration" pointer-events="none" opacity=".13">'+rect(left,top,width,height,colour,4)+'</g>';
      const next=timed.slice(index+1).find(r=>{
        const other=stats?.lanes.get(r.key);
        return !other||other.width===1||other.lane===(lane?.lane||0);
      });
      // Borrow an empty line for short appointments without changing the shaded duration.
      const room=baseline(next?minutes(next):through)-top;
      const size=st.pdf?17:handset?23:19;
      const inkHeight=Math.min(room,Math.max(height,Math.min(size*2.4,step*2)));
      const readable=Math.max(inkHeight,Math.min(size,step*.75));
      const inkTop=Math.min(top,end-readable);
      s+=appointment(st,row,left+3,inkTop+1,width-6,Math.max(4,readable-2),size);
      // A custom start must remain directly tappable, including at 23:59.
      const targetHeight=Math.min(readable,Math.max(Math.min(height,step),step*.8));
      s+=hit(left,inkTop,width,targetHeight,"edit/"+row.key,appointmentLabel(st,row.key,label(d)+" "+row.key.slice(11)),
        true,"hour-slot booked-slot");
    }
    if (st.settings && st.settings.showNow!==false && isToday(st,d)) {
      s+='<g class="q5-now" data-start="'+start+'" data-count="'+count+'" data-top="'+first+'" data-step="'+step+
         '" style="display:none;pointer-events:none"><path d="M'+(x+5)+' 0h'+(col-7)+'" stroke="currentColor" stroke-width="2"/>'+
         '<circle cx="'+(x+5)+'" cy="0" r="5" fill="currentColor"/></g>';
    }
    if (ruler && start+count===48)
      s+=text(gutter,end+4,"24",st.portrait?17:14,"blue time-label","middle",'aria-label="Midnight"');
    return s;
  }
  function miniMonth(st, d, x, top, w, bottom) {
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    const rows = D.monthGrid(y,m).filter(row=>row.some(Boolean));
    const height = bottom-top, cw = (w-8)/7, rh=(height-6)/(rows.length+1);
    let s = '<g class="wf-calendar"><rect x="'+x+'" y="'+top+'" width="'+w+'" height="'+height+'" rx="7" class="rule"/>';
    [..."MTWTFSS"].forEach((day, i) => {
      s += text(x + 4 + cw * (i+.5), top+3+rh*.76, day, 18, "wf-weekday blue", "middle");
    });
    rows.forEach((row, i) => {
      const first = row.find(Boolean), active = +D.monday(first) === +st.start;
      const yy = top + 3 + (i+1)*rh;
      if (active) s += rect(x + 4, yy, w-8, rh, highlight,4);
      row.forEach((date, j) => {
        if (!date) return;
        const xx = x + 4 + j*cw;
        if (isToday(st,date)) s += foldedDate(xx,yy,cw,rh,date.getUTCDate(),17);
        else s += text(xx+cw/2, yy+rh/2+6, date.getUTCDate(), 17, active?"wf-month blue wf-active":"wf-month", "middle");
      });
    });
    return s + '</g>' + hit(x,top,w,height,"year/" + D.key(d),"Open Year in View for " + months[m] + " " + y);
  }

  function indexBlock(st, x, w, bottom) {
    const d = !st.pdf && +D.monday(st.today)===+st.start ? st.today : D.add(st.start,3);
    const wk = D.week(st.start);
    const scale=st.pdf?1:.84;
    const book = '<g class="wf-book" transform="translate('+(x+w-94*scale)+' '+(st.pdf?20:14)+') scale('+scale+')">' +
      '<path d="M0 6Q0 4 2 3Q23 -3 47 5Q71 -3 92 3Q94 4 94 6V40Q94 42 92 41Q69 36 47 44Q25 36 2 41Q0 42 0 40Z"/>' +
      '<path d="M47 6V43" stroke="var(--q-paper,#fffefa)" stroke-width="1.6" opacity=".85"/>' +
      '<path d="M5 44Q22 40 40 45M54 45Q72 40 89 44" fill="none" stroke="var(--wf-accent)" stroke-width="1.6" stroke-linecap="round"/>' +
      text(23.5,30,"Week",18,"wf-weekday on-ink","middle") +
      text(70,31,wk,22,"wf-number on-ink","middle") + '</g>';
    const previous = D.date(d.getUTCFullYear(),d.getUTCMonth()-1,1);
    const cell=(w-8)/2;
    const calendars=st.pdf ? miniMonth(st,d,x,78,w,bottom) : [previous,d].map((date,i)=>{
      const left=x+(cell+8)*i;
      const name=month(date)+(date.getUTCFullYear()===d.getUTCFullYear()?"":" "+date.getUTCFullYear());
      return text(left+cell/2,77,name,17,"wf-weekday","middle")+miniMonth(st,date,left,84,cell,bottom);
    }).join("");
    const title=st.pdf ? text(x,40,month(d).toUpperCase(),22,"wf-weekday blue")+text(x,63,d.getUTCFullYear(),17,"wf-month") :
      text(x+w/2,41,month(d).toUpperCase()+" "+d.getUTCFullYear(),22,"wf-weekday wf-calendar-title blue","middle");
    return title+book+
      hit(x,6,w,55,"menu","Week " + wk + " · Planner menu") + calendars;
  }
  function noteRows(st, slot) {
    return st.noteItems?.(slot) ?? (st.read(slot) || "").split("\n").filter(Boolean).map(text => ({text}));
  }

  function notes(st, x, w, h) {
    const blocks = A.sectionSizes(st);
    const top = A.sectionTop(st), calendarBottom = top - (st.pdf ? 12 : 48);
    let s = indexBlock(st, x+7, w-7, calendarBottom) + line(x, 15, x, h-31,"wf-divider");
    if (!st.pdf) {
      const start = calendarBottom, center = (top + start) / 2;
      const size = st.portrait ? 22 : 18;
      s += '<path d="M3 6h3M10 6h11M3 12h11m4 0h3M3 18h3m4 0h11M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z" transform="translate(' +
        (x + 7) + ' ' + (center-12) + ')" fill="none" stroke="' + blue + '" stroke-width="2"/>' +
        text(x+40, center+size*.35, "Sections", size, "mark") +
        text(x+w-6, center+size*.35, blocks.length + "/4", size-1, "mark", "end") +
        hit(x, start, w, top-start, "sections", "Weekly sections and icons");
      // The app overlays interactive, independently scrollable lists.
      if (st.settings && blocks.length) return s;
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
        s += item(st, globalThis.Paper8?.label(row)??row, left, yy, right-left, size, j % 2 ? 0 : -1.2, j === lines-1 ? rows.length-lines : 0);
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
      text(x+width-60,center+8,count+"/4",23,"mark","end");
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
  function weeklyLists(st) {
    if(st.quiet15)return "";
    const layout = st.portrait ? A.portraitLayout(st) :
      {expanded:!!st.settings, blocks:A.sectionSizes(st)};
    const {expanded, blocks} = layout, shortcuts = st.portrait ? writingBar(st,layout) : "";
    if (!expanded || !blocks.length) return shortcuts;
    const {sidebar,listWidth} = weekBox(1);
    const horizontal = st.portrait
      ? `left:${100*inset/750}%;width:${100*portraitWidth/750}%`
      : `right:calc(var(--wf-leaf) * ${(750-sidebar-listWidth)/750});width:calc(var(--wf-leaf) * ${listWidth/750})`;
    const top=blocks[0].y, placement=`${horizontal};top:${100*top/st.h}%;bottom:${100*30/st.h}%`;
    const closed=st.collapsedSections??new Set([0,1]);
    const groups=blocks.filter(({i})=>i<4).map(({i}) => {
      const key = D.key(st.start) + "/note" + i, list=st.layout14?.lists[i];
      const all=list?.all??noteRows(st,key), rows=list?.shown??all;
      const name = escape(globalThis.Organise14?.name(st,i)||categories[i]), label = "Weekly " + name, open=rows.length>0 && !closed.has(i);
      const iconName = A.glyph(i,st.settings?.glyphs?.[i]) + name;
      const heading = rows.length
        ? `<button data-action="toggleSection/${i}" data-week-icon="${i}" aria-expanded="${open}" aria-controls="list-entries-${i}" aria-label="${label} · ${rows.length} items">` +
          '<svg class="q-icon list-chevron" aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>' + iconName + '</button>'
        : `<span data-week-icon="${i}">${iconName}</span>`;
      const contents = rows.map(row => {
        const id = escape(row.id ?? (row.seriesId?"s"+row.seriesId:""));
        const check = i === 2 && id ? `<button class="list-check" role="checkbox" aria-checked="${!!row.done}" ` +
          `aria-label="${row.done ? "Reopen" : "Complete"} ${escape(row.text)}" data-action="checkNote/${key}/${id}"><span></span></button>` : "";
        const depth = row.detail?.trail?.length || 0;
        const carried = row.carried || depth ? '<span class="list-carried" aria-label="Carried forward">↗'+(depth||"")+'</span>' : "";
        const grip=id && !row.done && !row.carried && !row.locked && !row.repeat?
          `<button class="q6-grip" data-task="${id}" data-list-key="${key}" data-action="openNote/${key}/${id}" aria-label="Drag ${escape(row.text)} to Focus, another list or a time, or tap to edit">⠿</button>`:"";
        const star=globalThis.Focus16&&id&&!row.locked&&!row.carried?
          `<button class="f16-star" data-action="focus16/${key}/${id}" aria-pressed="${Focus16.shown(row)}" aria-label="Show ${escape(row.text)} in Focus"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 6.3 7 .9-5.1 5 1.2 7L12 18l-6.1 3.2 1.2-7-5.1-5 7-.9Z"/></svg></button>`:"";
        const destination=i<2 && globalThis.Planning6?.contactValue(row);
        const address=destination?'<small class="contact-value13">'+escape(destination)+'</small>':"";
        const action=destination?Planning6.contactButton(row):"";
        return `<div class="list-row${row.done ? " completed" : ""}${destination?" with-contact13":""}">${check}` +
          `<button class="list-text" ${globalThis.DiaryWriting?.attr(row,st.settings)??""} data-action="openNote/${key}/${id}"><span>${escape(globalThis.Paper8?.label(row)?.text??row.text)}</span>${address}${carried}</button>${action}${star}${grip}</div>`;
      }).join("");
      return `<section class="week-list${open?"":" folded-list"}" data-list="${i}" data-total="${all.length}" aria-label="${label}">` +
        `<div class="list-heading">${heading}` +
        `<button class="list-count" data-action="edit/${key}" aria-label="Open all ${name} items"><small>${rows.length}</small></button>`+
        `<button class="list-add" data-action="addNote/${key}" aria-label="Add to ${name}">` +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M12 4v16"/></svg></button></div>' +
        `<div id="list-entries-${i}" class="list-scroll" data-key="${key}" role="group" aria-label="${name} entries"${open?"":" hidden"}>${contents}</div></section>`;
    }).join("");
    return shortcuts+'<div class="weekly-stack" style="'+placement+'">'+groups+'</div>';
  }
  function portraitWeek(st, side) {
    const layout = A.portraitLayout(st);
    const grid = timetable(st,layout.bottom,layout.hours);
    const left = 48, width = 750-left-inset, days = side ? 3 : 4;
    const col = width / days;
    let s = "";
    for (let i = 0; i < days; i++) {
      s += daily(st,D.add(st.start,side*4+i),left+col*i,col,grid,i===days-1,i===0);
    }
    return s + scheduleControls(st,left,width,grid) + listBar(st,left,width,layout);
  }

  function sundayStrip(st,side,box,grid) {
    const top=grid.bottom+2;
    const d=D.add(st.start,6), key=D.key(d), {left,col,width}=box;
    const current=isToday(st,d), rows=dayRows(st,key);
    const shade=current?todayFill:shadeWeekend(st,d)?weekendFill:"transparent";
    let s='<g class="sunday-strip">'+rect(left,top,width,st.h-top-12,shade,6);
    const openDay=st.settings?"dayView/"+key:"edit/"+key+"/priority";
    if(!side) {
      const labels=A.holidayLines(d);
      s+=heading(st,d,left,top+6,col)+annotation(st,labels,left+col-10,st.h-21,true)+
        hit(left,top,col,st.h-top-12,openDay,dayLabel(st,d))+
        focusBox(left+col+5,top+21,col-10,st.h-25,current)+
        priorityLines(st,key+"/priority",left+col+11,top+38,col-22,st.h-top-74,18,3)+
        hit(left+col,top,col,st.h-top-12,"edit/"+key+"/priority",dayLabel(st,d)+" · Focus");
    }
    // Two three-hour columns on each leaf. Follow the shared time ruler,
    // always beginning on a whole hour and ending no later than midnight.
    const start=Math.min(12,Math.floor(grid.start/2))*2;
    const step=(st.h-top-20)/6;
    for(let column=0;column<2;column++){
      const x=left+col*((side?0:2)+column);
      s+='<g class="sunday-column">'+line(x,top+5,x,st.h-17,"light-rule");
      for(let i=0;i<6;i++){
        const half=start+(side*2+column)*6+i, slot=key+"/"+time(half);
        const full=i%2===0, hour=half/2, y=top+4+i*step;
        const right=x+col-(full?39:5), inkX=x+25;
        const matches=rows.filter(r=>Math.floor(minutes(r)/30)===half);
        const [row]=matches;
        s+=text(x+12,y+step*.78,full?hour:"30",full?16:12,"sunday-time","middle");
        if(full)s+=text(x+col-5,y+step*.72,civil(hour),12,"sunday-civil","end");
        if(!row){
          s+=line(inkX,y+step*.62,right,y+step*.62,"dot")+
            hit(x,y,col,step,"edit/"+slot,label(d)+" "+time(half),true,"sunday-slot");
          continue;
        }
        // A compact line points to the exact saved minute. If several starts
        // share it, Day view keeps every appointment individually accessible.
        const more=matches.length-1;
        s+=appointment(st,row,inkX,y,right-inkX-(more?24:0),step,16);
        if(more)s+=text(right,y+step*.8,"+"+more,13,"mark","end");
        const title=appointmentLabel(st,row.key,label(d)+" "+row.key.slice(11));
        s+=hit(x,y,col,step,more?openDay:"edit/"+row.key,
          more?title+" · "+more+" more · Open Sunday":title,true,"sunday-slot sunday-event");
      }
      s+="</g>";
    }
    return s+"</g>";
  }

  function weekPage(st, side) {
    if (st.portrait && !st.pdf) return portraitWeek(st,side);
    // Keep seven full columns on printouts so even busy Sundays and pen marks print.
    const box=weekBox(side,st.pdf);
    if(st.quiet15 && !st.pdf && side){box.width=714;box.col=357;}
    const {left, width, col, sidebar, listWidth} = box;
    const bottom=st.h-(st.pdf?18:134);
    const grid = timetable(st,bottom);
    const days = side ? (st.pdf?3:2) : 4;
    let s = "";
    for (let i = 0; i < days; i++) {
      s += daily(st, D.add(st.start, side*4+i), left + col*i, col, grid, i === days-1, !side && !i);
    }
    if (!st.pdf) s+=sundayStrip(st,side,box,grid);
    if (side && (!st.quiet15 || st.pdf)) s += notes(st, sidebar, listWidth, st.h);
    return s + scheduleControls(st, left, width, grid);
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
    const period = side ? "JULY – DECEMBER" : "JANUARY – JUNE";
    let s = text(left, 49, "Year in View", 34, "year12-title blue") +
      text(right, 49, year, 30, "year12-number blue", "end") +
      text(left+1, 80, period, 16, "year12-month", "start", 'letter-spacing="2"') +
      hit(left, 5, right-left, 82, "week", "Back to weekly planner") +
      rect(left, top, 27, row*31, gray, 6);
    const legend = right-230;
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
      const selected = st.today?.getUTCFullYear()===year && st.today.getUTCMonth()===m;
      s += text(x+w/2, 119, months[m].toUpperCase(), 20, "year12-month blue", "middle") +
        `<path class="year12-frame" d="M${x+5} 140 h${w-10} V${top-10} q${-(w-10)/4} 7 ${-(w-10)/2} 0 t${-(w-10)/2} 0 Z"/>` +
        rect(x+w-53,129,44,20,selected?blue:highlight,5) +
        text(x+w-31,144,"Focus",15,selected?"year12-now on-ink":"blue","middle") +
        priorityLines(st,priorityKey,x+8,151,w-16,top-167,16,st.portrait?5:2) +
        hit(x, 91, w, top-91, "edit/" + priorityKey, months[m] + " · Focus");
      for (let day = 1; day <= days; day++) {
        const d = D.date(year, m, day), wd = d.getUTCDay(), id = D.key(d), y = top + row*(day-1);
        const base = y + row/2 + size*.34;
        const current = isToday(st,d), away = layer("vacation") && A.isVacation(id,st.settings);
        const holiday = layer("holiday") && holidayEnabled(st) && A.isPublic(id);
        const fill = current ? todayFill : away ? vacationFill : holiday ? holidayFill : !wd ? highlight : null;
        if (fill) s += rect(x, y, w, row, fill);
        if (current) s += `<path fill="var(--q-today,#bd491a)" d="M${x+50} ${y+2}h7l4 4v${Math.min(10,row-8)}h-11z"/><path fill="#fff" opacity=".72" d="M${x+57} ${y+2}v4h4z"/>`;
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
    // The left corner belongs to the page already turned. On the current
    // spread only the right corner is still waiting to be torn.
    const torn = !st.annual && D.add(st.start, side ? 7 : 0) <= (st.today ?? D.localDate());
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
      "Friday – Sunday and weekly lists";
    return `<svg xmlns="http://www.w3.org/2000/svg" class="page" role="group" aria-label="${title}" viewBox="0 0 750 ${h}" preserveAspectRatio="none">` +
      (annual ? yearPage(st, side) : weekPage(st, side)) +
      (st.pdf ? "" : corner(st, side) + hit(side ? 696 : 0, h-54, 54, 54, side ? "next" : "prev", side ? "Next page" : "Previous page")) +
      "</svg>";
  }
  return { page, weeklyLists, portraitLists:weeklyLists, months, categories, time, name, month, label, escape };
})();
