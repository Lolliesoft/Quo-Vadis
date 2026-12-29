// Run with playwright-core and Chrome: node tests/ui.cjs [Planner-2027.html]
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

async function check(browser, mobile) {
  const viewport = mobile ? {width:390, height:844} : {width:1440, height:900};
  const page = await browser.newPage({ viewport, isMobile:mobile, hasTouch:mobile });
  page.setDefaultTimeout(4000);
  page.setDefaultNavigationTimeout(30000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("requestfailed", req => errors.push(req.url()));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  const target = id => page.locator(`[data-action="${id}"]:visible`).first();
  const press = el => mobile ? el.tap() : el.click();
  const act = id => press(target(id));
  const paper = page.locator("#paper");
  const checkInk = async text => assert.ok((await paper.textContent()).includes(text), text);
  const save = async (field, value) => {
    await page.locator("#sheet " + field).fill(value);
    await press(page.locator("#sheet .save"));
    await checkInk(value);
  };
  const file = process.argv[2] ? resolve(process.argv[2]) : resolve(__dirname, "../index.html");
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  const setToday = day => page.evaluate(day => {
    DiaryDates.localDate = () => DiaryDates.date(2027, 10, day);
    window.dispatchEvent(new Event("resize"));
  }, day);
  const corners = async (type, count) =>
    assert.equal(await paper.locator(".corner." + type).count(), count);
  await setToday(14); // Sunday of the displayed week.
  await corners("torn", 1);
  await corners("intact", mobile ? 0 : 1);
  await setToday(15); // The same spread is now in the past.
  await corners("torn", mobile ? 1 : 2);
  if (mobile) {
    await act("tab/1");
    await target("edit/2027-11-08/note2").waitFor();
    await target("edit/2027-11-08/note0").waitFor();
    await target("edit/2027-11-08/note1").waitFor();
    await corners("torn", 1);
    await act("tab/0");
  } else {
    assert.equal(await paper.locator(".page").count(), 2);
    await act("portrait");
  }
  assert.equal(await paper.locator(".page").count(), 1);
  await target("edit/2027-11-08/note3").waitFor();
  if (!await target("edit/2027-11-08/10:30").count()) await act("laterHours");
  await act("edit/2027-11-08/10:30");
  assert.equal(await page.locator("#sheet select").inputValue(), "10:30");
  await save("input", "Art class");
  await act("tab/1");
  await act("edit/2027-11-08/note3");
  await save("textarea", "Buy paper");
  if (mobile) await page.setViewportSize({width:844, height:390});
  else await act("landscape");
  await paper.locator(".page").nth(1).waitFor();
  if (!await target("edit/2027-11-08/10:30").count()) await act("laterHours");
  await checkInk("Art class");
  await checkInk("Buy paper");
  await corners("torn", 2);
  await act("next"); // The corner shortcuts still turn the pages.
  assert.equal(await paper.locator(".page").first().locator(".corner.torn").count(),1);
  assert.equal(await paper.locator(".page").last().locator(".corner.intact").count(),1);
  await act("next");
  await corners("intact", 2);
  await act("prev");
  await act("prev");
  await corners("torn", 2);
  for (const enabled of [true, false]) {
    if (mobile) await act("menu");
    await act("samples");
    assert.equal((await paper.textContent()).includes("Team meeting"), enabled);
    await checkInk("Buy paper");
  }
  assert.equal(await paper.locator(".wf-calendar").count(),2);
  await act("year/2027-11-11"); // Thursday anchors the current month for a past week.
  assert.equal(await paper.locator(".day-link").count(), 365);
  await corners("intact", 2);
  await act("date/2027-01-01");
  await target("edit/2026-12-28/priority").waitFor();
  if (mobile) {
    await page.setViewportSize(viewport);
    await target("tab/1").waitFor();
  }
  await act("prevWeek");
  await target("edit/2026-12-25/priority").waitFor();
  assert.ok(await target("prevWeek").isDisabled());
  await corners("torn", mobile ? 1 : 2);
  await act("year");
  if (mobile) await act("tab/1");
  await act("date/2027-12-31");
  await target("edit/2027-12-31/priority").waitFor();
  await act("nextWeek");
  await target("edit/2028-01-07/priority").waitFor();
  await corners("intact", mobile ? 1 : 2);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`${mobile ? "Phone" : "Desktop"} passed (${file})`);
}

(async () => {
  const browser = await chromium.launch({ channel:process.env.BROWSER_CHANNEL || "chrome" });
  try {
    await check(browser, true);
    await check(browser, false);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
