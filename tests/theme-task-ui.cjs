// Simulate the native hand-off with the real diary and isolated sample data.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");

async function check(browser) {
  const page = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5500);
  page.setDefaultNavigationTimeout(20000);
  await page.addInitScript(() => {
    window.DiaryBuild = {themedTasks:true,year:2026,version:"0.6.5",build:"13"};
    window.DiaryPosition = sessionStorage.getItem("position");
    sessionStorage.removeItem("position");
    window.commands = [];
    window.DiaryNative = {async request(c) {
      window.commands.push(c);
      if (c.op === "prefs") {
        if (window.failNext) { window.failNext=false; return {ok:false,error:"Test save failure"}; }
        sessionStorage.prefs = c.prefs;
      }
      if (c.op === "refreshRecents") sessionStorage.position = c.view;
      return {ok:true, entries:[], prefs:sessionStorage.prefs || "{}"};
    }};
  });
  const action = id => page.locator('[data-action="'+id+'"]:visible').first();
  const tap = id => action(id).tap();
  const firstSlot = () => page.locator("#paper .hour-slot").first().getAttribute("data-action");
  const position = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("position")));
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await tap("next");
  await tap("tab/1");
  await tap("toggleLists");
  await page.keyboard.press("ArrowDown");
  const slot = await firstSlot();
  await tap("menu");
  await tap("themes");
  await tap("scheme/2");
  await tap("scheme/11");
  assert.equal(await position(),null);
  await tap("return");
  const snapshot = await position();
  assert.equal(snapshot.toMenu,false);
  assert.equal(snapshot.side,1);
  assert.equal(snapshot.listsCollapsed,true);
  assert.ok(Object.keys(snapshot).every(k =>
    ["week","side","year","half","listsCollapsed","annual","hourStart","toMenu"].includes(k)));
  assert.equal(await page.evaluate(() => window.commands.filter(c=>c.op==="refreshRecents").length),1);
  await page.reload();
  await action("menu").waitFor();
  assert.equal(await firstSlot(),slot);
  assert.equal(await action("tab/1").getAttribute("aria-pressed"),"true");
  assert.equal(await action("toggleLists").getAttribute("aria-expanded"),"false");
  assert.equal(await position(),null);
  await tap("menu");
  await tap("themes");
  await tap("mode/Dark");
  await tap("scheme/0");
  await tap("scheme/11");
  await tap("return");
  assert.equal(await position(),null,"Switching back to the original palette should keep the same task");
  await tap("menu");
  await tap("themes");
  await page.evaluate(() => window.failNext=true);
  await tap("scheme/2");
  await tap("return");
  assert.equal(await position(),null,"Failed saves must never trigger a task change");
  await tap("menu");
  await tap("themes");
  await tap("scheme/0");
  await page.evaluate(() => window.diaryBack());
  assert.equal((await position()).toMenu,true);
  await page.reload();
  await action("themes").waitFor();
  assert.deepEqual(errors,[]);
  console.log("Passed theme change, position recovery, back navigation, cancelled changes and failed saves.");
}
(async () => {
  const browser = await chromium.launch({channel:"chrome",headless:true});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
