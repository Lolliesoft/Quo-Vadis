// Deliberately isolated from MAUI, Google Play and the personal build.
// This clock starts on 1 Jan 2027. A day number includes the first launch.
(function (root) {
  const first = Date.UTC(2027, 0, 1), ms = 86400000;
  const sections = ["appointment", "dominant", "todo", "notes", "year", "journal", "scratchpad", "notebook"];
  const plans = Object.freeze({
    annual:Object.freeze({name:"PlanMyWeek",price:"$7.99"}),
    plus:Object.freeze({name:"PlanMyWeek Plus",price:"$10.99"})
  });
  function date(day) { return new Date(first + (day - 1) * ms); }
  function anniversary(day) {
    const d = date(day), month = d.getUTCMonth();
    d.setUTCFullYear(d.getUTCFullYear() + 1);
    if (month !== d.getUTCMonth()) d.setUTCDate(0);
    return (d.getTime() - first) / ms + 1;
  }
  function start(market = "CA") {
    if (!["CA", "US"].includes(market)) throw new RangeError("Unknown market");
    return {day:1, market, prompted:0, purchase:null, linked:false, pending:false, choice:"annual"};
  }
  function valid(s) { return !!s.purchase && s.day < s.purchase.end; }
  function mode(s) {
    if (s.linked && valid(s)) return "subscriber";
    return s.day < 5 ? "trial" : s.day < 35 ? "limited" : "readOnly";
  }
  function can(s, action, section) {
    if (action === "read" || action === "export") return true;
    const access = mode(s);
    if (action === "sync" || action === "devices")
      return access === "trial" || (access === "subscriber" && s.purchase.plan === "plus");
    if (action === "windows") return access === "trial" || access === "subscriber";
    if (action !== "edit" || !sections.includes(section)) return false;
    return access === "trial" || access === "subscriber" || (access === "limited" &&
      !["dominant","todo","notes","year"].includes(section));
  }
  // Simulated time advances only. The preview can create a fresh scenario to
  // replay an earlier day. Missed launches show the relevant prompt only once.
  function open(s, day = s.day) {
    if (!Number.isInteger(day) || day < s.day || day > 100000) throw new RangeError("Invalid preview day");
    s.day = day;
    s.pending = false;
    const p = s.purchase;
    while (p && p.renewing && s.day >= p.end) {
      p.end = anniversary(p.end);
      p.renewals++;
    }
    const tier = mode(s);
    const threshold = tier === "readOnly" ? 35 : tier === "limited" ? 5 : 0;
    if (s.prompted >= threshold) return false;
    s.prompted = threshold;
    return true;
  }
  function begin(s, choice=s.choice) {
    if (!Object.hasOwn(plans,choice) || valid(s) || s.pending) return false;
    s.choice = choice;
    s.pending = true;
    return true;
  }
  function confirm(s, accepted) {
    if (!s.pending) return false;
    s.pending = false;
    if (accepted !== true || valid(s)) return false;
    s.purchase = {market:s.market, plan:s.choice, start:s.day, end:anniversary(s.day), renewing:true, renewals:0};
    s.linked = true;
    return true;
  }
  function renewal(s, renew) {
    if (!valid(s) || !s.linked || typeof renew !== "boolean") return false;
    s.purchase.renewing = renew;
    return true;
  }
  function restore(s) {
    s.pending = false;
    s.linked = valid(s);
    return s.linked;
  }
  const api = {plans, date, anniversary, start, open, valid, mode, can, begin, confirm, renewal, restore};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StoreSimulation = api;
})(globalThis);
