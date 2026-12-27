// Open the standalone simulation with no Android bridge or network access.
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

async function check(browser) {
  const page = await browser.newPage({viewport:{width:1080,height:900}});
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(45000);
  await page.goto(pathToFileURL(resolve(__dirname,"../store-preview/index.html")).href);
  const tap = id => page.locator('[data-act="'+id+'"]').click();
  const item = key => page.locator('[data-entry="'+key+'"]');
  const preset = n => page.locator('[data-day="'+n+'"]').click();
  const app = () => page.locator("#app").innerText();
  const note = () => page.locator("#notice").innerText();
  const checkSize = async name => {
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
    if (process.env.DIARY_CAPTURES) await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,name+".png"),fullPage:true});
  };
  await checkSize("store-offer");
  assert.match(await app(),/\$4.99 per year/);
  await tap("diary");
  await item("notes").click();
  await tap("subscribe");
  await tap("cancelPurchase");
  assert.match(await note(),/cancelled/);
  await tap("diary");
  await item("appointment").click();
  await page.locator("textarea").fill("Preserve this entry <no HTML>");
  await tap("save");
  await preset(34);
  assert.match(await app(),/Preserve this entry <no HTML>/);
  await tap("advance");
  assert.match(await app(),/read-only/);
  await tap("diary");
  await item("appointment").click();
  assert.match(await app(),/read-only/);
  const downloaded = page.waitForEvent("download");
  await tap("export");
  const data = JSON.parse(require("node:fs").readFileSync(await (await downloaded).path(),"utf8"));
  assert.equal(data.entries.appointment[1],"Preserve this entry <no HTML>");
  await tap("subscribe");
  await tap("confirm");
  assert.equal(await page.locator("textarea").inputValue(),"Preserve this entry <no HTML>");
  await tap("diary");
  await tap("boundary");
  assert.match(await note(),/renewed/);
  await tap("forget");
  await tap("restore");
  assert.match(await note(),/restored/);
  await tap("manage");
  await tap("renewal");
  assert.match(await app(),/Cancelled/);
  await tap("boundary");
  assert.match(await note(),/expired/);
  await tap("restore");
  assert.match(await note(),/No active/);
  await page.setViewportSize({width:320,height:720});
  await page.emulateMedia({colorScheme:"dark"});
  await preset(35);
  await checkSize("store-readonly");
  await tap("diary");
  await checkSize("store-diary");
  await preset(1);
  await item("year").click();
  assert.equal(await page.locator("textarea").count(),1);
  assert.deepEqual(errors,[]);
  console.log("Passed store preview editing restrictions, export, renewal, cancellation, restore and narrow dark layout.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {await check(browser);} finally {await browser.close();}
})().catch(e=>{console.error(e); process.exitCode=1;});
