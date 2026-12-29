// Exercise real diary panels against synthetic health metadata. This test never
// opens a device backup, submits a restore or touches the Android file picker.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");

async function check(browser) {
  const page = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true});
  page.setDefaultTimeout(4500);
  page.setDefaultNavigationTimeout(20000);
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  await page.addInitScript(() => {
    const day = 86400000, now = Date.now();
    const b = {
      enabled:true, weekly:false, weekday:0, minutes:1260, keep:7, folder:"Backups", password:true,
      history:[{id:"copy/a",when:now-day,count:5,manual:false}], next:now+day, notifyFailure:true,
      remindAfter:3, allowed:true, warning:"Backup failed. Check folder access.",
      attempts:Array.from({length:7}, (_,i) => ({when:now-i*day, saved:i>0}))
    };
    window.commands = [];
    window.DiaryNative = {async request(c) {
      window.commands.push(c);
      if (c.op === "load" && sessionStorage.existing)
        return {ok:true, prefs:"{}", entries:[{id:"1",key:"2027-11-10/10:30",text:"Haircut",done:false}]};
      if (c.op !== "autoBackup") return {ok:true, prefs:"{}", entries:[]};
      if (c.action === "status" && window.manualOnly)
        Object.assign(b,{enabled:false,attempts:[],history:[],lastSaved:0,warning:"",overdue:true,remindAfter:1});
      if (c.action === "alerts") Object.assign(b,c);
      if (c.action === "verifyOpen") return {ok:false,error:"Couldn’t verify this copy."};
      if (c.action === "verify") return {...b,ok:true, verification:{id:c.id, count:5, when:now}};
      if (c.action === "now") {
        b.history.unshift({id:"copy/b",count:6,manual:true,when:now,verified:now});
        b.attempts[0].saved = true;
        b.warning = "";
      }
      return {...b,ok:true};
    }};
  });
  const tap = action => page.locator('[data-action="' + action + '"]:visible').first().tap();
  const last = () => page.evaluate(() => window.commands.at(-1));
  const back = () => page.evaluate(() => window.diaryBack());
  const title = expected => page.locator("#sheet-title").filter({hasText:expected}).waitFor();
  const shot = async name => {
    assert.ok(await page.locator("#sheet").evaluate(el => el.scrollWidth <= el.clientWidth+2),name);
    assert.equal(await page.locator('#sheet path[d="undefined"]').count(),0);
    if (process.env.DIARY_CAPTURES)
      await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"help-"+name+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const welcome = () => page.evaluate(() => window.diaryWelcome());
  const closed = () => page.locator("#overlay").waitFor({state:"hidden"});
  // Android signals first install only on a normal, unlocked launch. A panel
  // opened by a pending reminder takes precedence over the tour.
  await closed();
  await page.evaluate(() => window.openReminder("backupHealth"));
  await title("Backup health");
  assert.equal(await welcome(),false);
  await title("Backup health");
  await back();
  await back();
  await closed();
  assert.equal(await welcome(),true);
  await title("Guided tour");
  await shot("first-install");
  assert.equal(await page.locator(".qh-guide h3").innerText(),"Welcome to PlanMyWeek");
  await page.locator(".qh-sketch").tap();
  await back();
  await page.getByRole("button",{name:"Skip tour"}).tap();
  await closed();
  assert.equal(await welcome(),false);
  await page.reload();
  await closed();
  assert.equal(await page.locator(".qh-guide").count(),0);
  await tap("menu");
  await tap("safe/health");
  await title("Backup health");
  await shot("failed");
  assert.equal(await page.locator(".qh-missed").count(),1);
  await tap("safe/alerts");
  await tap("safe/overdue");
  await shot("alerts");
  await page.locator('[data-feature="safe/notifyFailure"]').tap();
  assert.deepEqual(await last(),{op:"autoBackup",action:"alerts",notifyFailure:false});
  await page.locator('[data-safe="remindAfter"]').selectOption("7");
  assert.equal((await last()).remindAfter,7);
  await back();
  await tap("safe/verify");
  await title("Verification result");
  await shot("verified");
  assert.deepEqual(await last(),{op:"autoBackup",action:"verify",id:"copy/a"});
  assert.match(await page.locator("#sheet").innerText(),/5 entries/);
  await back();
  await tap("safe/retry");
  assert.equal((await last()).action,"now");
  await tap("safe/history");
  await tap("safe/checkFile/1");
  await title("Verification result");
  assert.equal((await last()).id,"copy/a");
  await back();
  await tap("safe/verifyOpen");
  await page.locator("#sheet [role=alert]").waitFor();
  await back();
  await back();
  const tour = [
    "Day view", "drag", "To do, Notes, Phone or Email", "My Diaries", "Review finished items", "Notebook", "Weekly scratchpad", "Daily journal",
    "Waiting for", "Home screen & alerts", "Themes & writing", "Fingerprint lock",
    "Backup health", "Compare two weeks", "Projects", "Write on this week", "Habits", "Make private", "Quick capture", "Move & resize", "Money planner", "Daily digest", "Print a refill", "Sync Centre", "Year-end refill"
  ];
  const checkStep = async (i, name) => {
    await title("Guided tour");
    const guide = page.locator(".qh-guide");
    assert.equal(await guide.locator(".qr-title").innerText(), "PlanMyWeek · Step " + (i+1) + " of " + tour.length);
    assert.ok((await guide.locator("p").first().innerText()).includes(tour[i]),tour[i]);
    assert.doesNotMatch(await page.locator("#sheet").innerText(),/quo\s*vadis/i);
    assert.equal(await guide.locator("h3:focus").count(),1);
    await shot(name);
  };
  const walkTour = async (action, prefix) => {
    await tap(action);
    for (let i = 0; i < tour.length; ++i) {
      const last = i === tour.length - 1;
      await checkStep(i,prefix + "-" + i);
      const advance = page.locator(".qh-nav").getByRole("button",{name:last ? "Finish tour" : "Next",exact:true});
      await advance.tap();
    }
    await page.locator("#overlay").waitFor({state:"hidden"});
  };
  await walkTour("safe/tour", "menu");
  await tap("menu");
  await tap("safe/tour");
  await tap("safe/topics/0");
  await title("Tour topics");
  await shot("topics");
  assert.equal(await page.locator('#sheet .q-row').count(),tour.length);
  await tap("safe/tip/3");
  await tap("safe/tip/2");
  await page.emulateMedia({colorScheme:"dark"});
  await page.setViewportSize({width:320,height:633});
  await checkStep(2,"review");
  await tap("safe/topics/2");
  await back();
  await checkStep(2,"return");
  await tap("safe/releases/2");
  await tap("safe/edition/1");
  await shot("releases");
  await back();
  await tap("safe/close");
  await tap("menu");
  await tap("about");
  await tap("safe/historyAbout");
  await title("Version history");
  await back();
  await walkTour("safe/replay","about");
  await tap("menu");
  await tap("about");
  await tap("safe/replay");
  await back();
  await title("About");
  await page.setViewportSize({width:826,height:390});
  await tap("safe/replay");
  await checkStep(0, "spread");
  await tap("safe/topics/0");
  await tap("safe/tip/5");
  await checkStep(5,"journal");
  await page.getByRole("button",{name:"Skip tour"}).tap();
  await page.setViewportSize({width:320,height:633});
  await page.evaluate(() => window.openReminder("backupHealth"));
  await title("Backup health");
  await shot("small");
  await page.setViewportSize({width:826,height:390});
  await shot("landscape");
  assert.ok(await page.evaluate(() => window.commands.every(c =>
    c.op !== "restore" && !["restore","open"].includes(c.action))));
  await page.evaluate(() => sessionStorage.existing = "yes");
  await page.reload();
  await closed();
  assert.equal(await welcome(),false);
  await page.evaluate(() => {window.manualOnly=true; window.openReminder("backupHealth");});
  await title("Backup health");
  assert.match(await page.locator("#sheet").innerText(),/First backup overdue/);
  assert.match(await page.locator("#sheet").innerText(),/automatic backups are off/);
  await tap("safe/alerts");
  await tap("safe/overdue");
  assert.match(await page.locator(".qh-preview").innerText(),/Time for your first backup/);
  await page.locator('[data-safe="remindAfter"]').selectOption("0");
  assert.equal((await last()).remindAfter,0);
  assert.deepEqual(errors,[]);
  console.log("Passed backup health, verification, first install, all tour steps from both menus and release history.");
}
(async () => {
  const browser = await chromium.launch({channel:"chrome",headless:true});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
