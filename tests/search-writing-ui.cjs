// Exercise the actual UI with deterministic dates. No device or user data.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const fs = require("node:fs");

async function check(browser) {
  const page = await browser.newPage({ viewport:{width:365,height:780}, hasTouch:true, isMobile:true });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  await page.addInitScript(() => {
    const now = +new Date(2027,10,10,9,4);
    window.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
    const entries = [
      { key:"2027-11-08/note2",text:"Stamps",done:true },
      { key:"2027-11-08/note3",text:"Paint <samples>",pinned:true },
      { key:"2027-11-08/09:30",text:"Studio session",duration:90 },
      { key:"2027-11-15/10:30",text:"Booked" },
      { key:"2027-11-09/priority",text:"Dentist",carried:true },
      { key:"2027-11-01/note2",text:"Supplies",repeat:"Weekly" },
      { key:"2027-11-09/priority",text:"Meet Jo" },
      { key:"2027-11-19/priority",text:"Concert" },
      { key:"2027-11-20/priority",text:"Holiday",eventKind:"Event",span:3 }
    ].map((r,i)=>({done:false, carried:false, id:String(i+1), ...r}));
    window.commands = [];
    window.DiaryNative = {async request(c) {
      window.commands.push(c);
      if (c.op === "prefs") window.prefs = JSON.parse(c.prefs);
      if (c.op === "pin") entries.find(r => r.id === (c.id || c.seriesId)).pinned = c.pinned;
      if (c.op === "save") Object.assign(entries.find(r=>r.id===c.id),c);
      return { ok:true, prefs:JSON.stringify(window.prefs || {}), entries,
        changed:c.op === "routine" ? c.selection.length : 1 };
    }};
  });
  const tap = action => page.locator('[data-action="' + action + '"]:visible').first().tap();
  const back = () => page.evaluate(()=>window.diaryBack());
  const text = async needle => page.fill("#find-entry",needle);
  const results = () => page.locator("#hits .qf-row strong").allTextContents();
  const command = op => page.evaluate(op=>window.commands.filter(c=>c.op===op).at(-1),op);
  const inspect = async name => {
    assert.ok(await page.locator("#sheet").evaluate(el=>el.scrollWidth <= el.clientWidth + 1),name);
    assert.equal(await page.locator('#sheet path[d="undefined"]').count(),0,name);
    if (process.env.DIARY_CAPTURES) {
      fs.mkdirSync(process.env.DIARY_CAPTURES,{recursive:true});
      await page.screenshot({path:resolve(process.env.DIARY_CAPTURES, "writing-"+name+".png")});
    }
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await tap("search");
  await inspect("search");
  assert.equal((await results())[0],"Paint <samples>");
  await tap("find/status/open");
  assert.ok(!(await results()).some(t=>t==="Stamps" || t==="Dentist"));
  await page.selectOption("#qf-type","To do");
  await page.selectOption("#qf-range","week");
  assert.deepEqual(await results(),["Supplies"]);
  await tap("find/pin/0");
  assert.deepEqual(await command("pin"),{op:"pin", key:"2027-11-08/note2", seriesId:"6", pinned:true});
  await tap("find/status/pins");
  assert.deepEqual(await results(),["Supplies"]);
  await tap("find/reset");
  await page.selectOption("#qf-range","custom");
  await page.fill("#qf-to","2027-11-22");
  await page.fill("#qf-from","2027-11-22");
  await page.selectOption("#qf-type","Event");
  assert.deepEqual(await results(),["Holiday"]);
  await tap("find/reset");
  await text("remembrance");
  assert.ok((await results()).some(t=>t.includes("Remembrance")));
  await text("studio session");
  await tap("found/0");
  assert.equal(await page.locator('#sheet input[type="text"]').first().inputValue(),"Studio session");
  await back();
  await tap("menu");
  await tap("routine");
  await inspect("routine");
  assert.equal(await page.locator(".qf-blocked").count(),2);
  assert.match(await page.locator("#qf-selection").innerText(),/Booked/);
  await tap("find/select");
  assert.ok(await page.locator("#qf-copy button").isDisabled());
  await page.locator(".qf-pick").filter({hasText:"Paint <samples>"}).tap();
  await tap("find/copy");
  const copied = await command("routine");
  assert.equal(copied.dest,"2027-11-15");
  assert.equal(copied.start,"2027-11-08");
  assert.equal(copied.selection.length,1);
  assert.equal(copied.selection[0].id,"2");
  await tap("today");
  await tap("menu");
  await tap("themes");
  await tap("tab/Writing");
  await tap("ink/size/1");
  await tap("ink/ink/3");
  await tap("ink/highlight/5");
  await tap("ink/strike");
  assert.equal(await page.evaluate(()=>window.prefs.letterSize),20);
  assert.equal(await page.evaluate(()=>window.prefs.strikethrough),false);
  await page.locator(".qw-specimen").scrollIntoViewIfNeeded();
  await inspect("palette");
  await tap("tab/Cover");
  await tap("ink/texture/1");
  await tap("ink/preview");
  await page.waitForTimeout(350);
  await inspect("texture");
  assert.equal(await page.evaluate(()=>window.prefs.texture),1);
  await tap("ink/turn");
  assert.equal(await page.evaluate(()=>window.prefs.pageTurn),false);
  await tap("mode/Dark");
  await tap("tab/Writing");
  await page.setViewportSize({width:320,height:640});
  await inspect("narrow");
  await tap("return");
  await tap("search");
  await text("meet jo");
  await tap("found/0");
  await page.locator('[data-paint="pinned"]').tap();
  await page.locator('[data-paint="mark"]').tap();
  await page.locator('[data-paint="more"]').tap();
  await page.locator('[data-paint="ink"][data-index="4"]').tap();
  await inspect("editor");
  await page.locator("#sheet .save").tap();
  const entry = await command("save");
  assert.equal(entry.pinned,true);
  assert.equal(entry.ink,4);
  assert.equal(entry.highlight,5);
  assert.equal(entry.id,"7");
  assert.ok(await page.locator("#paper .qw-mark").count());
  await tap("search");
  await tap("find/status/pins");
  await inspect("pins");
  assert.ok((await results()).includes("Meet Jo"));
  assert.deepEqual(errors,[]);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({channel:"chrome",headless:true});
  try { await check(browser); console.log("Search, pins, weekly copying, covers and writing passed."); }
  finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode = 1; });
