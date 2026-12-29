// Local bridge simulation. No contacts are called, shared or added to a real diary.
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

async function check(browser) {
  const page = await browser.newPage({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true });
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e); });
  page.setDefaultTimeout(4500);
  page.setDefaultNavigationTimeout(20000);
  await page.addInitScript(() => {
    const now = +new Date(2027,10,10,10,20);
    window.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
    const rows = [
      ["2027-11-10/10:30","Pick up prints"],
      ["2027-11-10/priority","Return books"],
      ["2027-11-10/priority","Call Jo"]
    ].map(([key,text],i) => ({id:String(1+i),key,text,priority:true,done:false,carried:false}));
    window.toolsSent = [];
    window.mobilePrefs = {};
    window.entries = rows;
    window.DiaryNative = { async request(cmd) {
      if (cmd.op === "prefs") window.mobilePrefs = JSON.parse(cmd.prefs);
      if (cmd.op === "androidTool") {
        window.toolsSent.push(cmd);
        if (cmd.tool === "voice") return {ok:true,text:"Order a frame"};
        if (cmd.tool === "shared")
          return {ok:true,text:'<img src=x> +1 (613) 555-0148 · hello@studio.example · 24 Willow Lane, Ottawa'};
        return {ok:true};
      }
      if (cmd.op === "save") {
        if (!cmd.id) rows.push({...cmd,id:String(rows.length+1)});
        else Object.assign(rows.find(r => r.id === cmd.id),cmd);
      }
      return {ok:true,entries:rows,prefs:JSON.stringify(window.mobilePrefs)};
    }};
  });
  const act = a => page.locator('[data-action="' + a + '"]:visible').first().tap();
  const open = k => page.evaluate(key => window.openReminder(key),k);
  const tool = t => page.locator('#sheet [data-tool="' + t + '"]:visible').first().tap();
  const field = page.locator("#qa-add textarea");
  const save = () => page.locator("#qa-add .save").tap();
  const last = () => page.evaluate(() => window.toolsSent.at(-1));
  const entries = () => page.evaluate(() => window.entries);
  const back = () => page.evaluate(() => window.diaryBack());
  const shot = async name => {
    if (process.env.DIARY_CAPTURES)
      await page.screenshot({path:resolve(process.env.DIARY_CAPTURES, "android-tools-" + name + ".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.locator("#paper .hour-slot").first().waitFor();
  await act("menu");
  await act("tools");
  await act("widgets");
  await act("widget/Upcoming");
  assert.match(await page.locator(".qa-widget-open").innerText(), /Pick up prints/);
  await act("widget/To do");
  assert.equal(await page.evaluate(() => window.mobilePrefs.haptics),false);
  assert.equal(await page.evaluate(() => window.mobilePrefs.dominantBadge),false);
  await act("alert6/haptics");
  await act("alert6/dominantBadge");
  await act("alert6/alertsPrivate");
  assert.match(await page.locator('[data-action="alert6/dominantBadge"]').innerText(),/Paused/);
  await act("alert6/alertsPrivate");
  await act("alert6/ongoingAlert");
  await act("alert6/quietHours");
  await page.locator('[data-mobile6="alertSound"]').selectOption("fountain_pen");
  await page.waitForFunction(() => window.mobilePrefs.alertSound === "fountain_pen");
  const saved = await page.evaluate(() => window.mobilePrefs);
  assert.equal(saved.widget,"To do");
  assert.equal(saved.ongoingAlert,true);
  assert.equal(saved.haptics,true);
  assert.equal(saved.dominantBadge,true);
  assert.equal(saved.alertsPrivate,false);
  assert.equal(saved.quietHours,true);
  await act("widget/Today");
  await shot("widget");
  await act("voiceAdd");
  assert.equal(await field.inputValue(),"Order a frame");
  assert.equal((await entries()).length,3);
  await save();
  assert.equal((await entries()).at(-1).key,"2027-11-08/note2");
  await open("shared");
  assert.equal(await page.locator("#sheet img").count(),0);
  await shot("shared");
  for (const [t,value] of [["phone","+16135550148"],["email","hello@studio.example"],["map","24 Willow Lane, Ottawa"]]) {
    await tool(t);
    assert.equal((await last()).value,value);
  }
  await tool("share");
  assert.equal((await last()).value,await field.inputValue());
  assert.equal((await entries()).length,4);
  await save();
  assert.equal((await entries()).at(-1).key,"2027-11-08/note3");
  await open("quick");
  await page.locator("#qa-type").selectOption("time");
  await page.locator("#qa-time").selectOption("10:30");
  await field.fill("Draft");
  await save();
  assert.match(await page.locator("#sheet [role=alert]").textContent(),/occupied/);
  assert.equal((await entries())[0].text,"Pick up prints");
  await page.locator("#qa-time").selectOption("23:30");
  await save();
  assert.equal((await entries()).at(-1).key,"2027-11-10/23:30");
  await open("2027-11-10/10:30");
  await tool("share");
  assert.match((await last()).value,/2027-11-10 · 10:30\nPick up prints/);
  await tool("voice");
  assert.equal(await page.locator('input[aria-label="Entry"]').inputValue(),"Pick up prints Order a frame");
  await back();
  await open("snooze.2027-11-10/priority");
  await tool("15");
  assert.equal((await last()).minutes,15);
  await back();
  await open("tomorrow.2027-11-10/10:30");
  await tool("-1");
  assert.equal((await last()).minutes,-1);
  await back();
  await open("done.2027-11-10/priority");
  await shot("done");
  await tool("0");
  assert.equal((await entries())[1].done,true);
  assert.equal((await entries())[2].done,false);
  await tool("0");
  assert.equal((await entries())[2].done,true);
  await open("dominant");
  assert.equal(await page.locator("#qa-type").inputValue(),"priority");
  assert.equal(await page.locator("#qa-time option").count(),76);
  assert.deepEqual(await page.locator("#qa-type option").allTextContents(),["To do","Notes","Phone","Email","Focus","Appointment"]);
  await back();
  await open("todo");
  assert.equal(await page.locator("#qa-type").inputValue(),"note2");
  await back();
  await open("upcoming");
  assert.match(await page.locator(".q6-upcoming").innerText(),/Pick up prints/);
  await back();
  await open("snooze.2027-11-10/alert1-1030-15");
  await tool("10");
  assert.equal((await last()).value,"2027-11-10/alert1-1030-15");
  await back();
  await open("done.2027-11-10/10:30");
  await tool("0");
  assert.equal((await entries())[0].done,true);
  assert.equal((await last()).tool,"dismissReminder");
  await page.setViewportSize({width:320,height:630});
  await open("shared");
  await page.emulateMedia({colorScheme:"dark"});
  await shot("narrow");
  assert.ok(await page.locator("#sheet").evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.setViewportSize({width:740,height:345});
  await shot("landscape");
  assert.ok(await page.locator("#sheet").evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.deepEqual(errors, []);
  console.log("Passed widget, draft protection, speech, shares, contact actions and reminder choices.");
}
(async () => {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
