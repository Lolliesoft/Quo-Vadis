const { test } = require("node:test");
const assert = require("node:assert/strict");
const access = require("../store-preview/access.js");
const restricted = ["dominant","todo","notes","year"];
const editable = ["appointment","journal","scratchpad","notebook"];
test("Unsubscribed access, prompts and export through each boundary", () => {
  const s = access.start();
  for (const day of [1,4,5,6,33,34,35,36,365]) {
    assert.equal(access.open(s,day),day === 5 || day === 35);
    assert.equal(access.open(s,day),false);
    assert.equal(access.can(s,"read"),true);
    assert.equal(access.can(s,"export"),true);
    assert.equal(access.can(s,"edit","other"),false);
    for (const section of restricted) assert.equal(access.can(s,"edit",section),day < 5);
    for (const section of editable) assert.equal(access.can(s,"edit",section),day < 35);
  }
  assert.throws(() => access.open(s,1));
});
test("A missed day 5 or day 35 prompts only once when next opened", () => {
  for (const market of ["CA","US"]) {
    const s = access.start(market);
    assert.equal(access.open(s,4),false);
    assert.equal(access.open(s,12),true);
    assert.equal(access.mode(s),"limited");
    assert.equal(access.open(s,13),false);
    assert.equal(access.open(s,40),true);
    assert.equal(access.mode(s),"readOnly");
    assert.equal(access.open(s,40),false);
    const late = access.start(market);
    assert.equal(access.open(late,45),true);
    assert.equal(access.mode(late),"readOnly");
    assert.equal(access.open(late,46),false);
  }
});
for (const market of ["CA","US"]) {
  for (const tier of ["annual","plus"]) test(market+" "+tier+" keeps Windows, Plus features and restore separate",()=>{
    const s=access.start(market);
    assert.equal(access.plans[tier].price,tier==="annual"?"$7.99":"$10.99");
    assert.equal(access.can(s,"sync"),true);
    access.open(s,35);
    assert.equal(access.begin(s,"toString"),false);
    assert.equal(access.begin(s,tier),true);
    assert.equal(access.begin(s,tier==="plus"?"annual":"plus"),false);
    assert.equal(access.can(s,"windows"),false);
    access.confirm(s,true);
    assert.equal(s.purchase.plan,tier);
    assert.equal(access.can(s,"windows"),true);
    for (const action of ["sync","devices"])assert.equal(access.can(s,action),tier==="plus");
    s.linked=false;
    assert.equal(access.can(s,"sync"),false);
    access.restore(s);
    assert.equal(access.can(s,"sync"),tier==="plus");
    access.renewal(s,false);
    access.open(s,s.purchase.end);
    assert.equal(access.can(s,"sync"),false);
    assert.equal(access.can(s,"read"),true);
    assert.equal(access.can(s,"export"),true);
  });
  test(market+" requires confirmation, renews yearly, restores, cancels and expires", () => {
    const s = access.start(market);
    access.open(s,35);
    assert.equal(access.confirm(s,true),false);
    assert.equal(access.begin(s),true);
    assert.equal(access.begin(s),false);
    assert.equal(access.mode(s),"readOnly");
    assert.equal(access.confirm(s,false),false);
    assert.equal(access.restore(s),false);
    assert.equal(access.begin(s),true);
    assert.equal(access.confirm(s,true),true);
    assert.equal(s.purchase.market,market);
    assert.equal(access.begin(s),false);
    assert.equal(access.mode(s),"subscriber");
    assert.equal(s.purchase.end,400);
    access.open(s,400);
    assert.equal(s.purchase.end,766);
    assert.equal(s.purchase.renewals,1);
    s.linked = false;
    assert.equal(access.mode(s),"readOnly");
    assert.equal(access.begin(s),false);
    assert.equal(access.restore(s),true);
    assert.equal(access.can(s,"edit","year"),true);
    assert.equal(access.renewal(s,false),true);
    access.open(s,765);
    assert.equal(access.mode(s),"subscriber");
    access.open(s,766);
    assert.equal(access.restore(s),false);
    assert.equal(access.mode(s),"readOnly");
    assert.equal(access.can(s,"export"),true);
    assert.equal(access.can(s,"read"),true);
    assert.equal(access.begin(s),true);
    assert.equal(access.confirm(s,true),true);
  });
}
test("Renewal from leap day and interrupted checkout", () => {
  const s = access.start();
  access.open(s,425);
  assert.equal(access.date(s.day).toISOString().slice(0,10),"2028-02-29");
  access.begin(s);
  access.open(s);
  assert.equal(access.confirm(s,true),false);
  access.begin(s);
  access.confirm(s,true);
  assert.equal(access.date(s.purchase.end).toISOString().slice(0,10),"2029-02-28");
});
