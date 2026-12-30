// Search and weekly reuse share the same occurrence resolver as the printed week.
// The UI proposes a selection. The store checks it again in the copy transaction.
globalThis.DiarySearch = function createSearch(api) {
  const { state, items, rows, settings, recordTitle, icon, btn, openYear, navigate, range,
    menu, openSheet, render, request, sheet, editor, revealTime, first, last, showError } = api;
  const D = DiaryDates, P = Paper, A = DiaryDecor;
  const { add, key, monday } = D;
  const date = day => new Date(day + "T00:00:00Z");
  const lastDate = key(add(last, 6));
  const valid = day => day >= key(first) && day <= lastDate && Number.isFinite(+date(day)) && key(date(day)) === day;
  const byDate = (a, b) => a.key.localeCompare(b.key);
  const $ = selector => sheet.querySelector(selector);
  const esc = P.escape;
  const plural = n => n === 1 ? "1 entry" : n + " entries";
  const identity = ({ id, key, seriesId }) => seriesId ? { key, seriesId } : { key, id };
  const slot = row => row.key.split("/")[1];
  const day = row => row.key.split("/")[0];
  const source = row => row.seriesId || row.id;
  const timed = row => slot(row).includes(":");
  const note = row => slot(row).startsWith("note");
  const repeating = row => !!row.seriesId || !!(row.repeat && row.repeat !== "Never");
  const dayLabel = d => P.name(d).slice(0, 3) + " " + d.getUTCDate() + " " + P.month(d).slice(0, 3);
  const slug = text => text.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const readable = row => row && !row.locked && (!(row.detail?.private||row.private) || !!window.DiaryPrivateOpen);
  const section = row => row.extra || (row.holiday ? "Holiday" : row.eventKind ||
    (note(row) ? P.categories[Number(slot(row).at(-1))] : timed(row) ? "Appointment" : "Focus"));
  const stamp = row => {
    if(row.extra)return icon(row.extra==="Journal"?"pen":"archive");
    if (note(row)) {
      const i = Number(slot(row).at(-1));
      return A.glyph(i, settings.glyphs[i]);
    }
    if (section(row) === "Focus") {
      return '<svg class="q-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3.1 6.6 7 1-5.1 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5.1-5 7-1Z"/></svg>';
    }
    return icon(timed(row) ? "clock" : "today");
  };
  const pageSize = 18;
  let query, matches, candidates, candidatePeriod, target, planned, chosen;
  const examples=["Dentist appointments last year","Unfinished tasks from December","Payments over $100","Journal entries mentioning vacation"];

  // Interpret only recognised phrases locally. Remaining words still use
  // the regular accent-insensitive search. A literal fallback is one tap away.
  function interpret(text) {
    const out={terms:text,labels:[]};
    if(!text||query.literal)return out;
    let rest=text;
    const now=D.localDate();
    const claim=re=>{
      const m=rest.match(re);
      if(m)rest=rest.replace(re," ");
      return m;
    };
    const fromTo=(a,b)=>{
      out.bounds=[key(a),key(b)];
      out.labels.push(key(a)+" – "+key(b));
    };
    const rel=claim(/\b(?:in |from |during )?(last|this|next|previous) (week|month|year)\b/);
    if(rel) {
      const step=rel[1]==="this"?0:rel[1]==="next"?1:-1;
      const y=now.getUTCFullYear(),m=now.getUTCMonth();
      if(rel[2]==="week")fromTo(add(monday(now),step*7),add(monday(now),step*7+6));
      else if(rel[2]==="month")fromTo(D.date(y,m+step,1),D.date(y,m+step+1,0));
      else fromTo(D.date(y+step,0,1),D.date(y+step,11,31));
    } else {
      const month=claim(/\b(?:in|from|during|for) (january|february|march|april|may|june|july|august|september|october|november|december)(?: (20\d\d))?\b/);
      const single=!month&&claim(/\b(?:from |for )?(today|tomorrow|yesterday)\b/);
      if(month) {
        const m=Array.from({length:12},(_,n)=>P.month(D.date(2027,n,1)).toLowerCase()).indexOf(month[1]);
        const y=+month[2]||now.getUTCFullYear()-(m>now.getUTCMonth()?1:0);
        fromTo(D.date(y,m,1),D.date(y,m+1,0));
      } else if(single) {
        const d=add(now,single[1]==="today"?0:single[1]==="tomorrow"?1:-1);
        fromTo(d,d);
      }
    }
    if(claim(/\bjournal(?: entries| entry| pages?)?\b/))out.type="Journal";
    else if(claim(/\b(?:payments?|bills?|subscriptions?|expenses?)\b/))out.type="Payment";
    else if(claim(/\bappointments?\b/))out.type="Appointment";
    else if(claim(/\b(?:tasks?|to[- ]?dos?)\b/))out.type="Tasks";
    if(out.type)out.labels.unshift(out.type);
    if(out.type==="Payment"||query.type==="Payment"){
      const value=claim(/\b(over|above|more than|greater than|at least|below|under|less than|at most)\s*\$?\s*(\d[\d,]*(?:\.\d{1,2})?)\b/);
      if(value){
        const cents=Math.round(Number(value[2].replaceAll(",",""))*100);
        out.amount=n=>value[1]==="at least"?n>=cents:value[1]==="at most"?n<=cents:
          ["below","under","less than"].includes(value[1])?n<cents:n>cents;
        out.labels.push(value[1]+" $"+(cents/100).toFixed(2));
      }
    }
    if(claim(/\b(?:unfinished|incomplete|outstanding|not done)\b/)){out.status="open";out.labels.push("Unfinished");}
    else if(claim(/\bcompleted\b/)){out.status="done";out.labels.push("Completed");}
    if(out.labels.length)rest=rest.replace(/\b(?:mentioning|containing|about|show me|find me)\b/g," ").replace(/[?]$/,"");
    out.terms=rest.trim();
    return out;
  }

  function extras(type,bounds){
    const inside=id=>valid(id)&&(!bounds||id>=bounds[0]&&id<=bounds[1]);
    if(type==="Journal")return window.DiaryJournalLocked?[]:(settings.pages||[])
      .filter(p=>readable(p)&&!p.deleted&&!p.deletedAt&&p.kind==="journal"&&inside(p.day))
      .map(p=>({extra:type,key:p.day+"/journal",text:p.title||"Journal",body:p.body||""}));
    const payments=(settings.money9?.rows||[]).filter(r=>r&&!r.locked&&!r.private&&r.kind!=="pay");
    const lines=bounds?Diary9.occurrences(payments,bounds[0],bounds[1]):
      payments.map(r=>({r,d:r.date,paid:r.paid.includes(r.date)}));
    return lines.map(({r,d,paid})=>({extra:type,key:d+"/payment",text:r.name,id:r.id,cents:r.cents,done:paid}));
  }

  function options(values, selected) {
    return values.map(([value, title]) => `<option value="${esc(value)}" ${value === selected ? "selected" : ""}>${esc(title)}</option>`).join("");
  }
  function interval() {
    const start = state.start;
    switch (query.range) {
      case "week": return [key(start), key(add(start, 6))];
      case "last": return [key(add(start, -7)), key(add(start, -1))];
      case "next": return [key(add(start, 7)), key(add(start, 13))];
      case "custom": return [query.from, query.to];
      case "year": return [state.year === 2026 ? key(first) : state.year + "-01-01", state.year + "-12-31"];
      default: return null;
    }
  }
  function savedFilters(){
    const bucket="pmw.savedSearches15";
    const read=()=>{
      try{
        const list=JSON.parse(localStorage.getItem(bucket)||"[]");
        return Array.isArray(list)?list.filter(f=>typeof f?.name==="string"&&typeof f.text==="string"&&
          ["all","open","pins"].includes(f.status)&&["","week","last","next","year","custom"].includes(f.range)&&
          (f.range!=="custom"||valid(f.from)&&valid(f.to))).slice(0,40):[];
      }catch{return [];}
    };
    function write(list){
      try{localStorage.setItem(bucket,JSON.stringify(list));paint();}
      catch{showError("Could not save searches on this device.");}
    }
    function paint(){
      const list=read(),host=$("#d15-search-list");
      host.innerHTML=list.map((item,i)=>'<div><button type="button" data-load15="'+i+'">'+esc(item.name)+'</button>'+
        '<button type="button" aria-label="Remove saved search '+esc(item.name)+'" data-remove15="'+i+'">Remove</button></div>').join("")||
        '<p>Save the words, dates, entry type and status to reuse on this device.</p>';
      host.onclick=e=>{
        const el=e.target.closest("button");if(!el)return;
        if(el.dataset.remove15!==undefined){
          if(el.dataset.confirm!=="yes"){el.dataset.confirm="yes";el.textContent="Confirm";return;}
          list.splice(+el.dataset.remove15,1);write(list);return;
        }
        const f=list[+el.dataset.load15];
        query={text:f.text,range:f.range,type:f.type,status:f.status,from:f.from,to:f.to,literal:!!f.literal,page:0};
        $("#find-entry").value=query.text;
        for(const key of ["range","type","from","to"])$("#qf-"+key).value=query[key];
        $("#qf-custom").hidden=query.range!=="custom";
        candidates=null;refresh();$("#d15-searches").open=false;
      };
    }
    $("#d15-save-search").onclick=()=>{
      const name=$("#d15-search-name").value.trim()||query.text.trim().slice(0,64);
      if(!name)return showError("Name this saved search.");
      if(query.range==="custom"&&(!valid(query.from)||!valid(query.to)||query.from>query.to))return showError("Choose a valid range first.");
      const list=read();
      if(list.some(r=>r.name.toLowerCase()===name.toLowerCase()))return showError("Choose a different name for the saved search.");
      if(list.length>=40)return showError("Remove an unused saved search first.");
      write([{...query,name},...list]);$("#d15-search-name").value="";
    };
    paint();
  }
  function search() {
    query = { text: "", range: "", type: "", status: "all", from: key(state.start), to: key(add(state.start, 6)), page: 0 };
    const dates = [["", "All dates"], ["week", range(state.start)], ["last", "Previous week"],
      ["next", "Next week"], ["year", String(state.year)], ["custom", "Date range…"]];
    const types = ["Focus", "Appointment", ...A.sectionOrder.map(i=>P.categories[i]), "Birthday", "Anniversary", "Event", "Holiday", "Payment", "Journal"];
    openSheet("Search diary", `<div class="q-inner qf-search">
      <label class="qf-bar">${icon("search")}<input id="find-entry" type="search" aria-label="Search diary"
        autocomplete="off" placeholder="Try “Dentist appointments last year”"></label>
      <div id="qf-meaning"></div>
      <div class="qf-filters">
        <select id="qf-range" aria-label="Dates">${options(dates, "")}</select>
        <select id="qf-type" aria-label="Entry type">${options([["", "All types"], ...types.map(t=>[t,t])], "")}</select>
      </div>
      <div class="qf-filters" id="qf-custom" hidden>
        ${["from", "to"].map((k,i) => `<label>${i ? "To" : "From"}
          <input type="date" min="${key(first)}" max="${lastDate}" id="qf-${k}" value="${query[k]}"></label>`).join("")}
      </div>
      <div id="qf-tabs" class="q-segments" role="group" aria-label="Entry status"></div>
      <details id="d15-searches"><summary>Saved searches</summary>
        <label>Shortcut name<input maxlength="64" id="d15-search-name" placeholder="Use search words"></label>
        <button type="button" class="d15-button" id="d15-save-search">Save current search</button>
        <div id="d15-search-list"></div></details>
      <div id="hits" aria-live="polite"></div>
      <div class="qf-link">${btn("routine", icon("week") + "Copy weekly routine", "q-textact")}</div>
      </div>`, null, "panel");
    $("#find-entry").oninput = e => { query.text = e.target.value; query.literal=false;refresh(); };
    for (const field of ["range", "type", "from", "to"]) {
      $("#qf-" + field).onchange = e => {
        query[field] = e.target.value;
        $("#qf-custom").hidden = query.range !== "custom";
        candidates = null;
        refresh();
      };
    }
    candidates = null;
    refresh();
    savedFilters();
    $("#find-entry").focus();
  }

  function collect(bounds) {
    const flat = Array.from(items.values()).flat().filter(readable);
    if (!bounds) return flat;
    const [from, to] = bounds;
    const result = flat.filter(row => {
      const start = day(row);
      if (slot(row) === "month") return start >= from.slice(0,7) && start <= to.slice(0,7);
      if (start > to) return false;
      const length = note(row) ? 7 : row.span || 1;
      return start >= from || (length > 1 && key(add(date(start), length - 1)) >= from);
    });
    // A short range lists every occurrence. Over longer ranges, show one
    // representative per series so daily appointments do not bury the diary.
    const sample = date(to) - date(from) > 31 * 86400000;
    const found = new Set(result.map(source));
    const series = new Map();
    for (const row of flat) {
      if (!repeating(row) || day(row) >= to || (sample && found.has(source(row)))) continue;
      const k = slot(row);
      if (!series.has(k)) series.set(k, []);
      series.get(k).push(row);
    }
    const end = date(to);
    for (const [k, roots] of series) {
      const lookback = roots.reduce((days,r) => Math.max(days, note(r) ? 7 : r.span || 1), 1);
      const start = new Date(Math.max(+first, +add(date(from), 1-lookback)));
      for (let d = start; d <= end; d = add(d, 1)) {
        if (sample && roots.every(r=>found.has(source(r)))) break;
        if (k.startsWith("note") && d.getUTCDay() !== 1) continue;
        if (!roots.some(r => day(r) < key(d) && (!sample || !found.has(source(r))))) continue;
        for (const row of rows(key(d) + "/" + k)) {
          if (!row.seriesId || (sample && found.has(source(row)))) continue;
          if (key(add(d, note(row) ? 6 : (row.span || 1)-1)) < from) continue;
          result.push(row);
          found.add(source(row));
        }
      }
    }
    return result;
  }
  function holidays(bounds) {
    const years = new Set([state.year, 2027, D.localDate().getUTCFullYear()]);
    if (bounds) {
      years.clear();
      for (let y = +bounds[0].slice(0,4); y <= +bounds[1].slice(0,4); y++) years.add(y);
    }
    const list = [];
    for (const y of years) for (const id of A.holidayKeys(y)) {
      if (id < key(first) || id > lastDate || (bounds && (id < bounds[0] || id > bounds[1]))) continue;
      list.push({ key: id + "/priority", text: A.holidayLabel(id), holiday: true });
    }
    return list;
  }
  function description(row) {
    if(row.extra)return row.extra+" · "+day(row)+(row.extra==="Payment"?" · $"+(row.cents/100).toFixed(2)+(row.done?" · Paid":""):"");
    const flags = [recordTitle(row.key)];
    if (row.holiday || row.eventKind) flags[0] = flags[0].replace(/Focus$/, section(row));
    if (row.done) flags.push("Done");
    if (row.carried) flags.push("Carried");
    if (repeating(row)) flags.push(row.seriesId ? "Repeats" : row.repeat);
    return flags.join(" · ");
  }
  function refresh(keepPage = false) {
    if (!keepPage) query.page = 0;
    const parsed=interpret(slug(query.text.trim()));
    const type=parsed.type||query.type;
    let bounds=interval();
    if(parsed.bounds){
      const [left,right]=bounds||[key(first),lastDate];
      bounds=[left>parsed.bounds[0]?left:parsed.bounds[0],right<parsed.bounds[1]?right:parsed.bounds[1]];
    }
    $("#qf-meaning").innerHTML=query.literal?btn("find/literal","Use smart search","q-textact"):
      parsed.labels.length?'<span>'+esc(parsed.labels.join(" · "))+'</span>'+btn("find/literal","Search as written","q-textact"):
      !query.text?'<details><summary>Try a search on this device</summary>'+examples.map((s,i)=>btn("find/example/"+i,esc(s),"q-textact")).join("")+"</details>":"";
    $("#qf-tabs").innerHTML = [["all", "All"], ["open", "Unfinished"], ["pins", "Pinned"]]
      .map(([k,t]) => btn("find/status/" + k, t, "", "", k === query.status)).join("");
    if (bounds && (bounds[0] > bounds[1] || !bounds.every(valid))) {
      matches = [];
      $("#hits").innerHTML = parsed.bounds?'<p role="status">This period falls outside the selected diary dates.</p>':
        '<p role="status">Choose dates within the diary, with the start before or on the end date.</p>';
      return;
    }
    if(type==="Journal"&&window.DiaryJournalLocked){
      candidates=matches=[];
      candidatePeriod=null;
      $("#hits").innerHTML='<p role="status">Journal is locked. Open Journal to unlock it before searching your writing.</p>'+
        btn("journal","Open Journal","q-secondary");
      return;
    }
    const text = parsed.terms, terms = text.split(/\s+/);
    const extra=type==="Payment"||type==="Journal";
    const period=JSON.stringify([bounds,extra?type:""]);
    if(extra||!candidates||candidatePeriod!==period){
      candidates=extra?extras(type,bounds):collect(bounds);
      candidatePeriod=period;
    }
    const includeHolidays = query.status === "all" && !parsed.status && (type === "Holiday" || (!type && text.length > 1));
    const list = includeHolidays ? candidates.concat(holidays(bounds)) : candidates;
    matches = list.filter(row => {
      if (!readable(row))return false;
      if ((query.status === "open"||parsed.status==="open") && (row.done || row.carried)) return false;
      if (parsed.status==="done"&&!row.done)return false;
      if (parsed.type==="Tasks"&&(!["priority","note2"].includes(slot(row))||row.eventKind))return false;
      if (parsed.type&&parsed.type!=="Tasks"&&section(row)!==parsed.type)return false;
      if (parsed.amount&&!parsed.amount(row.cents))return false;
      if (query.status === "pins" && !row.pinned) return false;
      if (query.type && section(row) !== query.type &&
          !(query.type === "Focus" && (row.priority || row.detail?.focusDay!=null) && !row.eventKind)) return false;
      if (!text) return true;
      const words = slug([row.text, row.body, Planning6.contactValue(row), row.detail?.notes, row.detail?.location, row.detail?.category, row.key, description(row), section(row),
        slot(row) === "month" ? "" : P.label(date(day(row)))].join(" "));
      return terms.every(term => words.includes(term));
    });
    matches.sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned) || byDate(b, a));
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    query.page = Math.min(query.page, pages - 1);
    const start = query.page * pageSize;
    const result = matches.slice(start, start + pageSize).map((row,i) => {
      const label = (row.pinned ? "Unpin " : "Pin ") + (repeating(row) ? "series " : "") + row.text;
      const title = `<span><strong ${DiaryWriting.attr(row,settings)}>${esc(row.text)}</strong>
        <span class="q-caption">${esc(description(row))}</span></span>`;
      return `<div class="qf-row${row.pinned ? " qf-pinned" : ""}${row.done ? " qf-done" : ""}">
        ${btn("found/" + (start+i), stamp(row) + title, "q-row")}
        ${row.holiday || row.extra ? "" : btn("find/pin/" + (start+i), DiaryWriting.pin, "qf-pin", label, !!row.pinned)}</div>`;
    }).join("");
    const nav = pages <= 1 ? "" : `<div class="qf-nav">${query.page ? btn("find/page/-1", icon("prev"), "", "Previous results") : "<i></i>"}
      <span>${query.page+1} of ${pages}</span>${query.page+1 < pages ? btn("find/page/1", icon("next"), "", "Next results") : "<i></i>"}</div>`;
    $("#hits").innerHTML = `<div class="q-line"><strong>${plural(matches.length)}</strong>
      ${btn("find/reset", "Clear filters", "q-textact")}</div>
      ${result ? '<div class="qf-results">' + result + '</div>' : '<p role="status">No entries match these filters.</p>'}${nav}`;
  }
  function open(row) {
    if (!readable(row)) return;
    if(row.extra==="Journal"&&!window.DiaryJournalLocked)return api.act("journal/"+day(row));
    if(row.extra==="Payment")return api.act("d9/payment13/"+row.id);
    if(row.extra)return;
    const id = day(row), type = slot(row);
    if (type === "month") {
      openYear(+id.slice(0, 4));
      state.half = Number(+id.slice(5) > 6);
      render();
    } else {
      if (note(row)) {
        state.reviewWeek = id;
        state.collapsedSections.delete(Number(type[4]));
      }
      navigate(date(id), note(row) ? 1 : undefined);
      if (timed(row)) { revealTime(type); render(); }
    }
    if (!row.holiday) editor(id, type, timed(row) ? undefined : row);
  }
  async function pin(row) {
    if (!readable(row) || row.holiday || row.extra) return;
    if (!await request({ op: "pin", ...identity(row), pinned: !row.pinned })) return;
    render();
    candidates = null;
    refresh(true);
  }

  // Include virtual repeats only for this week, without expanding them into
  // stored entries. Duplicating never deletes or checks off a source entry.
  function weekly(start) {
    const output = [];
    for (let i = 0; i < 7; i++) {
      const dayKey = key(add(start,i));
      output.push(...rows(dayKey + "/priority"));
      output.push(...Planning6.appointments(dayKey,rows));
      if (!i) for (let j = 0; j < 4; j++) output.push(...rows(dayKey + "/note" + j));
    }
    return output;
  }
  const minutes = row => Number(slot(row).slice(0,2)) * 60 + Number(slot(row).slice(3));
  function conflict(row, dest, existing) {
    if (row.span && key(add(date(dest), row.span - 1)) > lastDate) return "Outside diary";
    for (const other of existing) {
      if (dest !== day(other)) continue;
      if (source(row) === source(other)) return "Already repeats";
      if (timed(row) && timed(other)) {
        if (minutes(row) < minutes(other) + (other.duration || 30) &&
            minutes(other) < minutes(row) + (row.duration || 30)) return "Booked";
      } else if (slot(row) === slot(other) && row.text.toLowerCase() === other.text.toLowerCase()) return "Already there";
    }
    return "";
  }
  function routine() {
    const week = state.start;
    const diff = (target - week) / 86400000;
    const existing = weekly(target);
    planned = weekly(week).map(row => {
      const dest = key(add(date(day(row)), diff));
      const reason = conflict(row, dest, existing);
      if (!reason) existing.push({ ...row, key: dest + "/" + slot(row) });
      return { row, dest, reason };
    });
    chosen = new Set(planned.filter(p => !p.reason));
    const go = (dir,text) => {
      let d = add(target, dir*7);
      if (+d === +week) d = add(d, dir*7);
      if (d < first || d > last) return "<i></i>";
      return btn("find/week/" + dir, icon(dir < 0 ? "prev" : "next"), "", text);
    };
    const body = `<div class="q-inner qf-routine">
      <div class="qf-weeks"><div>From week ${D.week(week)}<strong>${range(week)}</strong></div>
        ${icon("next")}<div>To week ${D.week(target)}<strong>${range(target)}</strong></div></div>
      <div class="qf-nav">${go(-1,"Earlier destination week")}
        <label>Copy to the week of<input id="qf-target" type="date" min="${key(first)}" max="${lastDate}" value="${key(target)}"></label>
        ${go(1,"Later destination week")}</div>
      <div id="qf-selection" aria-live="polite"></div>
      <div id="qf-copy"></div>
      <div class="qf-link">${btn("taskTemplates",icon("todo")+"Task templates","q-textact")}</div></div>`;
    openSheet("Copy weekly routine", body, menu, "panel");
    $("#qf-target").onchange = e => {
      const value = e.target.value;
      if (!valid(value) || +monday(date(value)) === +week) {
        e.target.value = key(target);
        showError("Choose a different week within the diary.");
        return;
      }
      target = monday(date(value));
      routine();
    };
    selection();
  }
  function selection() {
    const choices = planned.filter(entry => !entry.reason);
    const list = planned.map(({row,dest,reason},i) => {
      const picked = chosen.has(planned[i]);
      const label = timed(row) ? slot(row) : section(row);
      const when = (note(row) ? "Week " + D.week(target) : dayLabel(date(dest))) + " · " + label;
      const meta = `<span><strong>${esc(row.text)}</strong><span class="q-caption">${esc(when + (reason ? " · " + reason : ""))}</span></span>`;
      if (reason) return `<div class="q-row qf-blocked">${stamp(row)}${meta}${icon("info")}</div>`;
      return btn("find/pick/"+i, stamp(row) + meta + '<i>' + (picked ? icon("check") : "") + "</i>", "q-row qf-pick", "", picked);
    }).join("");
    const all = choices.length === chosen.size;
    const skipped = planned.length - choices.length;
    $("#qf-selection").innerHTML = list ? `<div class="q-line"><strong>${chosen.size} selected</strong>
      ${choices.length ? btn("find/select", all ? "Clear all" : "Select all", "q-textact") : ""}</div>
      <div class="qf-results">${list}</div>
      ${skipped ? "<p>" + plural(skipped) + " will be skipped. Existing entries stay in place.</p>" : ""}
      <p>Copies are independent and start unfinished.</p>` : "<p>This week has no entries to copy.</p>";
    $("#qf-copy").innerHTML = `<button type="button" class="q-primary" data-action="find/copy" ${chosen.size ? "" : "disabled"}>
      Copy ${plural(chosen.size)}</button>`;
  }
  async function copy() {
    if (!chosen.size) return;
    const result = await request({ op: "routine", start: key(state.start), dest: key(target),
      selection: [...chosen].map(({row}) => identity(row)) });
    if (!result) return;
    if (result.changed === 0) {
      routine();
      return showError("The selected entries are already present or the times are booked.");
    }
    const firstPicked = [...chosen].find(({row}) => timed(row)) || [...chosen][0];
    if (note(firstPicked.row)) {
      state.reviewWeek = key(target);
      state.collapsedSections.delete(Number(slot(firstPicked.row)[4]));
    }
    navigate(date(firstPicked.dest), note(firstPicked.row) ? 1 : undefined);
    if (timed(firstPicked.row)) { revealTime(slot(firstPicked.row)); render(); }
  }
  async function run(cmd, action, value) {
    if (cmd === "search" || action === "reset") return search();
    if (cmd === "found") return open(matches[+action]);
    if (cmd === "routine") {
      target = add(state.start, state.start < last ? 7 : -7);
      return routine();
    }
    switch (action) {
      case "literal": query.literal=!query.literal;refresh();break;
      case "example": {
        const field=$("#find-entry");
        field.value=examples[+value];
        field.dispatchEvent(new Event("input"));
        break;
      }
      case "status": query.status = value; refresh(); break;
      case "pin": await pin(matches[+value]); break;
      case "page": query.page += Number(value); refresh(true); sheet.scrollTop = 0; break;
      case "week": {
        let dest = add(target, Number(value)*7);
        if (+dest === +state.start) dest = add(dest, Number(value)*7);
        if (dest < first || dest > last) return;
        target = dest;
        routine();
        break;
      }
      case "select": {
        const all = planned.filter(entry => !entry.reason);
        chosen = all.length === chosen.size ? new Set() : new Set(all);
        selection();
        break;
      }
      case "pick": {
        const entry = planned[+value];
        if (!entry || entry.reason) return;
        if (chosen.has(entry)) chosen.delete(entry); else chosen.add(entry);
        selection();
        break;
      }
      case "copy": await copy(); break;
    }
  }
  return {
    dispatch(cmd, v, w) {
      run(cmd, v, w).catch(() => showError("Reopen the diary and try again."));
      return true;
    }
  };
};
