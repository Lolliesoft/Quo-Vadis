// Palette indices are stable in both SQLite entries and portable archives.
// Zero on an entry means inherited ink / no marker. A favourite marker is
// only applied when the writer asks for it, never to the whole diary.
globalThis.DiaryWriting = (() => {
  const inks = [null,
    ["Fountain blue", "#133e83", "#b6d3ff"], ["Black", "#262934", "#faf8ed"],
    ["Burgundy", "#832245", "#ffbed3"], ["Forest", "#12583f", "#96f0cb"],
    ["Violet", "#69398c", "#ddc3ff"], ["Copper", "#923908", "#ffc59e"]
  ];
  const markers = [null,
    ["None", "transparent", "transparent"], ["Yellow", "#fff095", "#524310"],
    ["Green", "#b4efc5", "#174531"], ["Pink", "#ffc9de", "#532b41"],
    ["Blue", "#c2e2ff", "#1c3a54"], ["Lilac", "#e3c9ff", "#3e2d5b"]
  ];
  const defaults = { letterSize: 19, ink: 1, highlight: 2, strikethrough: true };
  const bounded = (n, min, max, fallback) => Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  const colour = ([, day, night]) => {
    const classic=document.documentElement.dataset.classic;
    return classic ? (classic==="night"?night:day) : "light-dark(" + day + "," + night + ")";
  };
  const pin = '<svg class="q-icon qw-pin" viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M7 3h10v2l-2 1v5l3 3v2H6v-2l3-3V6L7 5ZM12 16v6"/></svg>';
  function load(s, value) {
    s.letterSize = bounded(value.letterSize, 15, 23, defaults.letterSize);
    s.ink = bounded(value.ink, 1, 6, defaults.ink);
    s.highlight = bounded(value.highlight, 1, 6, defaults.highlight);
    s.strikethrough = value.strikethrough !== false;
    s.texture = bounded(value.texture, 0, 2, 0);
    s.pageTurn = value.pageTurn !== false;
  }
  function apply(s, faceScale) {
    const root = document.documentElement;
    root.dataset.texture = bounded(s.texture, 0, 2, 0);
    root.dataset.strike = s.strikethrough !== false;
    root.dataset.pageTurn = s.pageTurn !== false;
    root.style.setProperty("--qw-scale", faceScale);
    root.style.setProperty("--q-letter", faceScale * (s.letterSize || 19) / 19);
    root.style.setProperty("--q-writing", colour(inks[s.ink] || inks[1]));
  }
  function colours(row, s) {
    return "--qw-ink:" + colour(inks[row?.ink] || inks[s?.ink] || inks[1]) +
      ";--qw-marker:" + colour(markers[row?.highlight] || markers[1]);
  }
  function attr(row, s) {
    return 'data-writing style="' + colours(row, s) + '"';
  }
  function decorate(el, row, s) {
    el.setAttribute("data-writing", "");
    for (const style of colours(row, s).split(";")) {
      const [name, value] = style.split(":");
      el.style.setProperty(name, value);
    }
  }

  // Retain the original paper's fitting, truncation and font metrics.
  // The marker is refined to the actual glyph width by DiaryDecor.fit.
  function svg(st, row, x, y, width, size = 24, tilt = -2, writing) {
    if (!row?.text || width <= 0) return "";
    const text = row.text.replace(/\s+/g, " ");
    if (!st.settings) return writing(st, x, y, text, width, size, tilt);
    // Leave space between baselines when a box has several lines.
    const actual = size * (1 + ((st.settings.letterSize || 19) - 19) * .035);
    const ink = writing(st, x, y, text, width, actual, tilt);
    const marker = row.highlight > 1 ?
      `<rect class="qw-mark" x="${x - 1}" y="${y - actual * .74}" width="${Math.min(width, actual * .45 * text.length)}" height="${actual * .85}" rx="2"/>` : "";
    return '<g class="qw-text" ' + attr(row, st.settings) + '>' + marker + ink + "</g>";
  }

  function palette(field, index, icon, editing = false) {
    const pen = field === "ink", choices = pen ? inks : markers;
    const caption = pen ? "Ink colour" : "Highlighter";
    const swatches = choices.slice(1).map((entry, n) => {
      const i = n + 1, selected = i === index;
      const action = editing ? 'data-paint="' + field + '" data-index="' + i + '"' :
        'data-action="ink/' + field + '/' + i + '"';
      return `<button type="button" aria-label="${caption} · ${entry[0]}" ${action} aria-pressed="${selected}">
        <span class="qw-swatch${!pen && i === 1 ? " qw-none" : ""}" style="--qw-paint:${colour(entry)}">${selected ? icon : ""}</span></button>`;
    }).join("");
    return `<div class="qw-palette ${pen ? "qw-pens" : "qw-markers"}">
      <div class="q-line"><strong>${caption}</strong><span>${choices[index]?.[0] || "Diary default"}</span></div>
      <div class="qw-colours" role="group" aria-label="${caption}">${swatches}</div></div>`;
  }
  function toggle(command, label, checked) {
    return `<button type="button" class="qw-toggle" data-action="ink/${command}" role="switch"
      aria-checked="${checked}">${label}<i></i></button>`;
  }
  function controls(s, btn, icon) {
    const n = s.letterSize;
    return `<div class="q-group qw-controls">
      <div class="qw-specimen" style="${colours(s, s)}">
        <div><small>9:00</small><span>Studio meeting</span></div>
        <div><small>10:30</small><span class="qw-picked">Pick up prints</span></div>
        <div>${icon("done")}<span class="qw-complete">Return books</span></div>
      </div>
      <div class="q-line"><label for="qw-size"><strong>Writing size</strong></label><output for="qw-size">${n} pt</output></div>
      <div class="qw-size">${btn("ink/size/-1", "A−", "", "Smaller writing")}
      <input id="qw-size" type="range" min="15" max="23" step="1" value="${n}">
      ${btn("ink/size/1", "A+", "", "Larger writing")}</div>
      ${palette("ink", s.ink, icon("check"))}
      ${palette("highlight", s.highlight, icon("check"))}
      <span class="q-caption">Choose a favourite highlighter, then tap Highlight when writing an entry.</span>
      ${toggle("strike", "Cross out completed items", s.strikethrough)}
      ${btn("ink/reset", icon("undo") + "Restore writing defaults", "q-secondary")}</div>`;
  }
  function cover(s, btn) {
    return `<div class="q-group qw-controls"><h3>Leather texture</h3>
      <div class="q-segments">${["Smooth", "Crosshatch", "Pebbled"].map((name, i) =>
        btn("ink/texture/" + i, name, "", "", s.texture === i)).join("")}</div>
      ${toggle("turn", "Page turn animation", s.pageTurn)}
      ${s.pageTurn ? btn("ink/preview", "Preview page turn", "q-secondary") : ""}
      </div>`;
  }
  function turn(dir, el = document.getElementById("paper")) {
    globalThis.Notebook6?.sound("flip");
    if (!el?.animate || document.documentElement.dataset.pageTurn !== "true" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Turn a lightweight paper leaf above the already positioned page.
    // The writing, scroll offsets and hit boxes stay stationary underneath.
    el.querySelector(".qw-leaf")?.remove();
    const leaf = document.createElement("i");
    leaf.className = "qw-leaf" + (dir < 0 ? " qw-reverse" : "");
    leaf.setAttribute("aria-hidden", "true");
    el.append(leaf);
    // The leading edge curls first. Sweep a thin highlight across the moving
    // leaf instead of animating a second copy of the diary with live inputs.
    const sign=dir<0?1:-1;
    const pose=(angle,bend)=>"perspective(1350px) rotateY("+sign*angle+"deg) skewY("+sign*bend+"deg)";
    const duration=({Fine:215,Heavy:335})[document.documentElement.dataset.thickness]||270;
    const timing={duration,easing:"cubic-bezier(.22,.34,.26,1)"};
    const crease=document.createElement("span");
    leaf.append(crease);
    crease.animate([{transform:"translateX("+(-sign*45)+"%)",opacity:.16},
      {transform:"translateX(0)",opacity:1,offset:.48},
      {transform:"translateX("+(sign*45)+"%)",opacity:0}],timing);
    const anim = leaf.animate([
      { transform: pose(0,0), opacity:.98 },
      { transform: pose(24,1.6), opacity:.95, offset:.17 },
      { transform: pose(68,1.1), opacity:.82, offset:.62 },
      { transform: pose(90,0), opacity:0 }
    ],timing);
    anim.onfinish = anim.oncancel = () => leaf.remove();
  }
  function change(el, s, persist) {
    if (el.id !== "qw-size") return false;
    s.letterSize = bounded(el.valueAsNumber, 15, 23, 19);
    persist();
    return true;
  }
  globalThis.document?.addEventListener("input", e => {
    if (e.target.id !== "qw-size") return;
    const box = e.target.closest(".qw-controls");
    box.querySelector("output").textContent = e.target.value + " pt";
    box.style.setProperty("--qw-size", "calc(" + e.target.value + "px * var(--qw-scale))");
  });
  function preview(dir, settings) {
    const book = document.querySelector("#sheet .q-book");
    const button = document.querySelector('#sheet [data-action="ink/preview"]');
    if (!book || !button) return;
    let stage = document.querySelector(".qw-preview");
    if (!dir && stage) {
      stage.remove();
      book.hidden = false;
      button.textContent = "Preview page turn";
      book.scrollIntoView({ block: "center" });
      return;
    }
    if (!stage) {
      stage = document.createElement("div");
      stage.className = "qw-preview";
      book.after(stage);
      book.hidden = true;
      button.textContent = "Close preview";
    }
    const second = dir === "next";
    stage.innerHTML = `<div class="qw-specimen" style="${colours(settings, settings)}">
      <h3>${second ? "Thursday 11" : "Wednesday 10"} <small>November 2027</small></h3>
      <div><small>9:00</small><span>${second ? "Collect tickets" : "Studio meeting"}</span></div>
      <div><small>10:30</small><span class="qw-picked">${second ? "Call Anna" : "Pick up prints"}</span></div>
      <div><small>✓</small><span class="qw-complete">${second ? "Buy stamps" : "Return books"}</span></div>
      <button type="button" class="q-textact" data-action="ink/preview/${second ? "prev" : "next"}">${second ? "Previous page" : "Next page"}</button>
      <button type="button" class="q-textact" data-action="ink/preview">Close</button></div>`;
    stage.scrollIntoView({ block:"center" });
    turn(second ? 1 : -1, stage.firstElementChild);
  }
  function dispatch(cmd, value, s, persist) {
    if (cmd === "preview") return preview(value, s);
    switch (cmd) {
      case "size": s.letterSize = Math.max(15, Math.min(23, s.letterSize + Number(value))); break;
      case "turn": s.pageTurn = !s.pageTurn; break;
      case "strike": s.strikethrough = !s.strikethrough; break;
      case "texture": s.texture = bounded(+value, 0, 2, 0); break;
      case "ink": case "highlight": s[cmd] = bounded(+value, 1, 6, 1); break;
      case "reset": Object.assign(s, defaults, { pen: 3 }); break;
      default: return;
    }
    return persist();
  }

  function edit(sheet, row, s) {
    const previous = sheet.querySelector(".qw-edit");
    const pending = previous?.dataset.fresh && !row ? previous.writing : null;
    previous?.remove();
    const actions = sheet.querySelector("form .actions");
    if (!actions) return;
    const el = document.createElement("div");
    el.className = "qw-edit";
    actions.before(el);
    const entryField = sheet.querySelector('input[type="text"], textarea');
    if (!row) el.dataset.fresh = "true";
    const values = pending || { ink: row?.ink || 0, highlight: row?.highlight || 0, pinned: !!row?.pinned };
    let open = false;
    const draw = () => {
      const high = values.highlight > 1, favourite = s.highlight > 1 ? s.highlight : 2;
      const marker = markers[high ? values.highlight : favourite];
      const check = '<svg class="q-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 5L19 7"/></svg>';
      el.innerHTML = `<div class="qw-tools">
        <button type="button" data-paint="more" aria-expanded="${open}">
        <i class="qw-dot" style="background:${colour(inks[values.ink || s.ink])}"></i>Ink</button>
        <button type="button" data-paint="mark" aria-pressed="${high}">
        <i class="qw-sample" style="background:${colour(marker)}"></i>Highlight</button>
        <button type="button" data-paint="pinned" aria-pressed="${values.pinned}">${pin}${values.pinned ? "Pinned" : "Pin"}</button>
      </div>` + (open ? palette("ink", values.ink, check, true) +
        palette("highlight", high ? values.highlight : 1, check, true) +
        '<button type="button" data-paint="default" class="qw-default">Use diary ink</button>' : "");
      if (entryField) decorate(entryField, values, s);
    };
    el.onclick = e => {
      const target = e.target.closest("[data-paint]");
      if (!target) return;
      const { paint, index } = target.dataset;
      if (paint === "more") open = !open;
      if (paint === "default") values.ink = 0;
      if (paint === "pinned") values.pinned = !values.pinned;
      if (paint === "mark") values.highlight = values.highlight > 1 ? 0 : (s.highlight > 1 ? s.highlight : 2);
      if (paint === "ink" || paint === "highlight") values[paint] = Number(index);
      draw();
      const key = '[data-paint="' + paint + '"]' + (index ? '[data-index="' + index + '"]' : "");
      el.querySelector(key)?.focus({ preventScroll: true });
    };
    el.writing = values;
    draw();
  }
  const values = sheet => ({ ...sheet.querySelector(".qw-edit")?.writing });
  return { load, apply, attr, decorate, controls, cover, dispatch, change, turn, edit, values, svg, pin };
})();
