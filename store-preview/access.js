// Used by the standalone simulator and isolated commercial rehearsal only.
// No network, Play billing dependency or personal-edition entitlement checks.
// This clock starts on 1 Jan 2027. A day number includes the first launch.
(function (root) {
  const first = Date.UTC(2027, 0, 1), ms = 86400000;
  const graceDays=7;
  const sections = ["appointment", "dominant", "focus", "todo", "notes", "phone", "email", "year", "journal", "scratchpad", "notebook","money"];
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
    return {day:1, market, prompted:0, purchase:null, linked:false, pending:false, choice:"annual",
      online:true,checked:0,verifiedEnd:0,verifiedPlan:"",upgradePending:false};
  }
  function valid(s) { return !!s.purchase && s.day < s.purchase.end; }
  // Simulate a receipt response separately from the purchase held by the
  // store. Only a current response can extend a cached offline entitlement.
  function verify(s,approved=true) {
    if (!s.online) return false;
    if (approved!==true || !s.linked || !valid(s) || s.purchase.market!==s.market ||
        !Object.hasOwn(plans,s.purchase.plan)) {
      s.checked=0;
      s.verifiedEnd=0;
      s.verifiedPlan="";
      s.linked=false;
      return false;
    }
    s.checked=s.day;
    s.verifiedPlan=s.purchase.plan;
    s.verifiedEnd=s.purchase.end;
    return true;
  }
  function entitlement(s) {
    if (!s.linked || !valid(s) || s.day>=s.verifiedEnd || s.purchase.market!==s.market ||
        s.verifiedPlan!==s.purchase.plan || !Object.hasOwn(plans,s.verifiedPlan) ||
        s.checked<1 || s.day<s.checked || s.day>=s.checked+graceDays) return null;
    return s.verifiedPlan;
  }
  function mode(s) {
    if (entitlement(s)) return "subscriber";
    return s.day < 5 ? "trial" : s.day < 35 ? "limited" : "readOnly";
  }
  function can(s, action, section) {
    if (action === "read" || action === "export") return true;
    const access = mode(s);
    if (["sync","devices","versions"].includes(action))
      return access === "trial" || (access === "subscriber" && s.purchase.plan === "plus");
    if (action === "windows") return access === "trial" || access === "subscriber";
    if (action !== "edit" || !sections.includes(section)) return false;
    return access === "trial" || access === "subscriber" || (access === "limited" &&
        !["dominant","focus","todo","notes","phone","email","year"].includes(section));
  }
  // Simulated time advances only. The preview can create a fresh scenario to
  // replay an earlier day. Missed launches show the relevant prompt only once.
  function open(s, day = s.day) {
    if (!Number.isInteger(day) || day < s.day || day > 100000) throw new RangeError("Invalid preview day");
    s.day = day;
    s.pending = s.upgradePending = false;
    const p = s.purchase;
    while (p && p.renewing && s.day >= p.end) {
      p.end = anniversary(p.end);
      p.renewals++;
    }
    if(s.linked && s.online)verify(s);
    const tier = mode(s);
    const threshold = tier === "readOnly" ? 35 : tier === "limited" ? 5 : 0;
    if (s.prompted >= threshold) return false;
    s.prompted = threshold;
    return true;
  }
  function begin(s, choice=s.choice) {
    if (!s.online || !Object.hasOwn(plans,choice) || valid(s) || s.pending) return false;
    s.choice = choice;
    s.pending = true;
    return true;
  }
  function confirm(s, accepted) {
    if (!s.pending) return false;
    s.pending = false;
    if (!s.online || accepted !== true || valid(s)) return false;
    s.purchase = {market:s.market, plan:s.choice, start:s.day, end:anniversary(s.day), renewing:true, renewals:0};
    s.linked = true;
    return verify(s);
  }
  function beginUpgrade(s) {
    if(!s.online || entitlement(s)!=="annual" || s.pending || s.upgradePending)return false;
    return s.upgradePending=true;
  }
  function upgrade(s,accepted) {
    if(!s.upgradePending)return false;
    s.upgradePending=false;
    if(!s.online || accepted!==true || entitlement(s)!=="annual")return false;
    s.choice=s.purchase.plan="plus";
    return verify(s);
  }
  function network(s,online) {
    s.online=online===true;
    if(!s.online)s.pending=s.upgradePending=false;
    if(s.online&&s.linked)verify(s);
    return entitlement(s);
  }
  function renewal(s, renew) {
    if (!s.online || !entitlement(s) || typeof renew !== "boolean") return false;
    s.purchase.renewing = renew;
    return true;
  }
  function restore(s) {
    if(!s.online)return false;
    s.pending = s.upgradePending = false;
    s.linked = valid(s);
    return verify(s);
  }
  const api = {plans, date, anniversary, start, open, valid, mode, can, begin, confirm, renewal, restore,
    beginUpgrade, upgrade, network, entitlement, verify, graceDays};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StoreSimulation = api;
})(globalThis);
