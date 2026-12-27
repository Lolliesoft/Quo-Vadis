// Sample data lives in this page only. No storage, payment or network APIs.
(() => {
  const api = StoreSimulation;
  const $ = s => document.querySelector(s);
  const app = $("#app"), notice = $("#notice");
  const entries = {
    appointment: ["Appointment · 10:30 am","Coffee with Alex"],
    dominant: ["Dominant","Send the proposal"],
    todo: ["To do","Return library books"],
    notes: ["Notes","Meet by the fountain"],
    year: ["Year Planner","Cottage week in August"],
    journal: ["Daily journal","Went for a walk by the lake."],
    scratchpad: ["Weekly scratchpad","Ideas for the garden"],
    notebook: ["Notebook","Places to visit"]
  };
  const access = {trial:"Full access", limited:"Limited editing", readOnly:"Read-only", subscriber:"Subscribed"};
  const esc = s => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const button = (id,label,cls="") => '<button data-act="'+id+'" class="'+cls+'">'+label+'</button>';
  const date = day => api.date(day).toLocaleDateString("en-CA",{timeZone:"UTC",year:"numeric",month:"long",day:"numeric"});
  const plan = '<strong class="price">$4.99 <small>per year</small></strong>';
  const renewal = '<small>Annual subscription. Renews automatically each year at $4.99 until cancelled. Payment starts only after confirmation.</small>';
  const branding = '<img src="../mockups/iteration6/weekfold-deep-teal.svg" alt="">';
  const messages = {
    trial:"You can use every feature through day 4.",
    limited:"Appointments and writing stay editable through day 34. You can still read and export everything.",
    readOnly:"Your diary is read-only. All your entries are here. You can read and export them at any time."
  };
  let s, page, key, resume;
  function controls() {
    const active = api.valid(s), linked = s.linked && active, p = s.purchase;
    $("#market").disabled = active || s.pending;
    for (const b of document.querySelectorAll("[data-day]"))
      b.setAttribute("aria-pressed", String(!p && s.day === +b.dataset.day));
    $("#status").textContent = "Day "+s.day+" · "+access[api.mode(s)];
    $("#summary").textContent = date(s.day)+" · "+(linked ?
      (p.renewing ? "Renews " : "Expires ")+date(p.end)+" · "+p.renewals+" renewals" :
      active ? "Purchase disconnected. Restore to reconnect." :
      p ? "Subscription expired." : s.pending ? "Awaiting confirmation." : "No subscription.");
    const boundary = $('[data-act="boundary"]');
    boundary.hidden = !active;
    boundary.textContent = p?.renewing ? "Next renewal" : "Go to expiry";
    $('[data-act="forget"]').hidden = !linked;
  }
  function preview(view, message="") {
    page = view;
    const mode = api.mode(s);
    const p = s.purchase;
    const manage = mode === "subscriber";
    const disconnected = api.valid(s) && !s.linked;
    const heading = text => '<h2 tabindex="-1">'+esc(text)+'</h2>';
    const tip = '<span class="access">'+esc(messages[mode] || "Your annual plan includes every feature.")+'</span>';
    let body;
    if (view === "offer") {
      const title = mode === "readOnly" ? "Keep editing your diary" : "Keep your whole week open";
      body = '<div class="offer">'+branding+heading(title)+'</div>'+tip+
        '<ul><li>Set daily Dominants</li><li>Edit weekly To do and Notes lists</li><li>Plan ahead with the Year Planner</li></ul>'+
        plan+renewal+
        (disconnected ? button("restore","Restore purchase","primary") :
          button("subscribe","Subscribe · $4.99 per year","primary"))+
        '<div class="actions">'+button("diary",mode==="readOnly"?"Read my diary":"Continue without subscribing")+
        (disconnected ? "" : button("restore","Restore purchase","link"))+'</div>'+
        button("export","Export my entries","link");
    } else if (view === "confirm") {
      body = heading("Confirm your subscription")+
        '<p>Simulated order · '+(s.market==="CA" ? "Canada" : "United States")+'</p>'+
        plan+renewal+'<div class="access">First renewal on '+date(api.anniversary(s.day))+'</div>'+
        '<p>No charge will be made in this preview.</p>'+
        button("confirm","Confirm simulated purchase","primary")+button("cancelPurchase","Cancel purchase");
    } else if (view === "manage" && manage) {
      body = '<div class="offer">'+branding+heading("Your annual plan")+'</div>'+plan+
        '<p class="access">'+(p.renewing ? "Renews automatically on " : "Cancelled. Full access continues until ")+date(p.end)+'.</p>'+
        '<p>'+(p.renewing ? "You can cancel renewal at any time and keep access for the rest of this paid year." :
          "You won’t be charged again. Your entries will still be available when the plan expires.")+'</p>'+
        button("renewal",p.renewing?"Cancel renewal":"Turn automatic renewal back on")+
        button("diary","Back to diary","primary");
    } else if (view === "editor" && entries[key] && api.can(s,"edit",key)) {
      body = heading(entries[key][0])+
        '<form><label>Sample entry<textarea rows="4" maxlength="320" required>'+esc(entries[key][1])+'</textarea></label></form>'+
        button("save","Save entry","primary")+button("diary","Cancel");
    } else {
      page = "diary";
      body = '<span class="status">DAY '+s.day+' · '+access[mode].toUpperCase()+'</span>'+
        heading("My diary")+(manage?"":tip)+'<div class="entries">'+
        Object.entries(entries).map(([id,[label,text]]) => {
          const open = api.can(s,"edit",id);
          return '<button data-entry="'+id+'" class="row"><strong>'+esc(label)+'</strong><span>'+esc(text)+
            '</span><small class="'+(open?'':'locked')+'">'+(open?"Edit":"Unlock")+'</small></button>';
        }).join("")+'</div>'+button(manage?"manage":"offer",manage?"Manage subscription":"See annual plan","primary")+
        '<div class="actions">'+button("export","Export entries")+(manage?"":button("restore","Restore purchase","link"))+'</div>';
    }
    app.innerHTML = body;
    notice.textContent = message;
    controls();
    app.querySelector("h2").focus({preventScroll:true});
  }
  function launch(day) {
    resume = null;
    const wasActive = api.valid(s), before = s.purchase?.renewals;
    const offer = api.open(s, day);
    if (s.purchase && !api.valid(s)) s.linked = false;
    preview(offer ? "offer" : "diary", wasActive && !api.valid(s) ? "Subscription expired. Entries preserved." :
      s.purchase?.renewals !== before ? "Subscription renewed for one year." : "");
  }
  function reset(day) {
    s = api.start($("#market").value);
    // Day 34 represents a returning user who dismissed the initial offer.
    if (day === 34) api.open(s,5);
    launch(day);
  }
  function exportEntries() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({sample:true,entries},null,2)],{type:"application/json"}));
    const a = document.createElement("a");
    a.download = "PlanMyWeek-sample.json";
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
    notice.textContent = "Your sample entries are ready to download.";
  }
  $("#market").onchange = () => { if (!api.valid(s) && !s.pending) s.market = $("#market").value; };
  document.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.dataset.day) return reset(+b.dataset.day);
    if (b.dataset.entry) {
      key = b.dataset.entry;
      if (api.can(s,"edit",key)) return preview("editor");
      resume = key;
      return preview("offer");
    }
    switch (b.dataset.act) {
      case "reopen": return launch(s.day);
      case "advance": return launch(s.day+1);
      case "boundary": return launch(s.purchase.end);
      case "forget":
        s.linked = false;
        return preview("diary","Purchase disconnected in this preview. Restore it to resume full access.");
      case "subscribe": if (api.begin(s)) return preview("confirm"); break;
      case "confirm":
        if (api.confirm(s,true)) {
          key = resume;
          resume = null;
          return preview(key ? "editor" : "diary","Simulated purchase confirmed. All features are available.");
        }
        break;
      case "cancelPurchase":
        api.confirm(s,false);
        return preview("offer","Purchase cancelled. No subscription started.");
      case "save": {
        const field = app.querySelector("textarea");
        if (!api.can(s,"edit",key)) return preview("offer");
        if (!field.reportValidity()) return;
        entries[key][1] = field.value;
        return preview("diary","Sample entry saved.");
      }
      case "restore":
        if (api.restore(s)) {
          key = resume;
          resume = null;
          return preview(key ? "editor" : "diary","Subscription restored.");
        }
        return preview(page,"No active purchase was found.");
      case "renewal":
        api.renewal(s,!s.purchase.renewing);
        return preview("manage");
      case "export": if (api.can(s,"export")) return exportEntries(); break;
      case "diary": resume = null; return preview("diary");
      case "manage": return preview("manage");
      case "offer": resume = null; return preview("offer");
    }
  });
  reset(5);
})();
