// Exercise the first and last item in each list using a disposable diary.
const assert = require("node:assert/strict");
const {chromium} = require("playwright-core");
const {resolve} = require("node:path");
const {pathToFileURL} = require("node:url");

async function check(browser, viewport) {
  const page = await browser.newPage({viewport,isMobile:true,hasTouch:true});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    const now = +new Date(2026,11,29,12);
    window.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
    const entries = new Map();
    window.DiaryNative = {async request(c) {
      if (c.op === "save") entries.set(c.key,{...c,id:c.key.at(-1)+"1"});
      if (c.op === "delete" && entries.get(c.key)?.id === c.id) entries.delete(c.key);
      return {ok:true,entries:structuredClone([...entries.values()]),prefs:"{}"};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const closed = () => page.locator("#overlay").waitFor({state:"hidden"});
  for (const [i,name] of ["Phone","Email","To do","Notes"].entries()) {
    const list = page.locator('#paper .week-list[data-list="'+i+'"]');
    const add = list.getByRole("button",{name:"Add to "+name});
    const toggle = list.locator('[data-action="toggleSection/'+i+'"]');
    const height = async () => (await list.boundingBox()).height;
    const empty = async () => {
      await add.waitFor();
      assert.equal(await list.locator(".list-count").textContent(),"0");
      assert.equal(await list.locator(".list-chevron, [aria-expanded]").count(),0);
      assert.equal(await toggle.count(),0);
      assert.ok(await list.locator(".list-scroll").isHidden());
    };
    await empty();
    const compact = await height();
    await add.tap();
    await page.locator('#sheet textarea[aria-label="Note"]').fill("First "+name);
    await page.locator("#sheet .save").tap();
    await closed();
    assert.equal(await list.locator(".list-count").textContent(),"1");
    assert.ok(await toggle.locator(".list-chevron").isVisible());
    assert.equal(await toggle.getAttribute("aria-expanded"),"true");
    assert.ok(await height() > compact);
    await toggle.tap();
    assert.equal(await toggle.getAttribute("aria-expanded"),"false");
    assert.equal(await height(),compact);
    assert.ok(await list.locator(".list-text").isHidden());
    await toggle.tap();
    assert.equal(await list.locator(".list-text").innerText(),"First "+name);
    await list.locator(".list-text").tap();
    const remove = page.locator("#sheet .delete");
    await remove.tap();
    await remove.tap();
    await closed();
    await empty();
    assert.equal(await height(),compact);
  }
  assert.deepEqual(errors,[]);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try {
    for (const viewport of [{width:390,height:844},{width:844,height:390}]) await check(browser,viewport);
    console.log("Verified compact empty headers, first addition, folding and final deletion in all four lists in portrait and landscape.");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
