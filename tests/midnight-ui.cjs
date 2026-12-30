// Run with playwright-core and Chrome. An optional argument selects another
// index.html, for example the assets extracted from a signed Android build.
const { chromium } = require("playwright-core");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");

const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };
const path = process.argv[2] || resolve(__dirname, "../index.html");
const slots = Array.from({length: 38}, (_, i) =>
  String(5 + Math.floor(i / 2)).padStart(2, "0") + (i % 2 ? ":30" : ":00"));

async function check(browser) {
  const page = await browser.newPage({ viewport: portrait, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(25000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(/\/(hybridwebview|bridge)\.js$/, r => r.fulfill({ body: "" }));
  await page.addInitScript(() => {
    const Clock = Date;
    window.hour = 23;
    window.Date = class extends Clock {
      constructor(...args) { super(...(args.length ? args : [2026, 11, 26, window.hour, 45])); }
      static now() { return +new Date(); }
    };
    window.commands = [];
    window.DiaryNative = {
      async request({op}) {
        window.commands.push(op);
        return {ok: true, entries: [], prefs: "{}"};
      }
    };
  });
  const action = name => page.locator(`[data-action="${name}"]:visible`).first();
  const tap = name => action(name).tap();
  const resize = async size => {
    await page.setViewportSize(size);
    await page.locator("#paper .page").nth(1).waitFor({
      state: size.width > size.height ? "visible" : "detached"
    });
  };
  const columns = () => page.locator("#paper .hour-slot[data-action]").evaluateAll(nodes => {
    const result = {};
    for (const node of nodes) {
      const [,day,time] = node.dataset.action.split("/");
      (result[day] ??= []).push(time);
    }
    return Object.values(result);
  });
  const first = async () => (await columns())[0][0];
  const atEnd = async (dayCount, hours) => {
    const days = await columns();
    assert.equal(days.length, dayCount);
    // All visible weekdays must match each other right up to 23:30.
    for (const day of days) assert.deepEqual(day, slots.slice(-2 * hours));
    assert.equal(await action("laterHours").count(), 0);
    const gaps = await page.locator("#paper .page").evaluateAll(pages => {
      const limit = document.querySelector("#paper .writing-shortcuts");
      return pages.slice(0,1).map(svg => {
        const midnight = svg.querySelector('.time-label[aria-label="Midnight"]');
        // In portrait the new HTML toolbar is outside the printed SVG.
        // Compare its actual top edge in the same units as the printed line.
        const top = pages.length === 1 ? new DOMPoint(0,limit.getBoundingClientRect().top)
          .matrixTransform(svg.getScreenCTM().inverse()).y : svg.querySelector(".sunday-strip > rect").y.baseVal.value;
        return top - Number(midnight.getAttribute("y"));
      });
    });
    for (const gap of gaps) assert(gap >= 0 && gap <= 32, "Blank paper below midnight: " + gap);
  };
  const sweep = async (dayCount, hours) => {
    for (let n = 0; n < 7 && await action("earlierHours").count(); n++) await tap("earlierHours");
    assert.equal(await first(), "05:00");
    const seen = new Set();
    for (let n = 0; n < 8; n++) {
      const days = await columns();
      assert.equal(days.length, dayCount);
      for (const day of days) assert.deepEqual(day, days[0]);
      days[0].forEach(t => seen.add(t));
      if (!await action("laterHours").count()) break;
      await tap("laterHours");
    }
    assert.deepEqual([...seen], slots);
    await atEnd(dayCount, hours);
  };
  const drag = async delta => {
    const rows = page.locator("#paper .hour-slot[data-action]");
    const { x, y, width, height } = await rows.nth(delta < 0 ? 5 : 1).boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2, y + height / 2 + delta, { steps: 5 });
    await page.mouse.up();
  };
  const reverseTouch = async hours => {
    const session = await page.context().newCDPSession(page);
    const { x, y, width, height } = await page.locator("#paper .hour-slot[data-action]").nth(5).boundingBox();
    const touch = (type, dy = 0) => session.send("Input.dispatchTouchEvent", {
      type, touchPoints: type === "touchEnd" ? [] : [{ x: x + width / 2, y: y + height / 2 + dy }]
    });
    try {
      await touch("touchStart");
      for (const dy of [-22, -44, -66, -88]) await touch("touchMove", dy);
      assert.equal(await first(), slots.at(-2 * hours));
      // Reverse just a fraction of the excess drag, without lifting.
      await touch("touchMove", -58);
      await action("laterHours").waitFor();
      assert((await first()) < slots.at(-2 * hours), "Reverse within the same gesture");
      await touch("touchEnd");
    } finally {
      await session.detach();
    }
  };
  const overscroll = async (dayCount, hours) => {
    for (let n = 0; n < 2; n++) {
      await drag(-48);
      await page.mouse.wheel(0, 100);
      await page.keyboard.press("ArrowDown");
    }
    await atEnd(dayCount, hours);
    await page.keyboard.press("ArrowUp");
    assert.equal(await first(), slots.at(-2 * hours - 2), "One upward step must work immediately");
    await page.keyboard.press("ArrowDown");
    await reverseTouch(hours);
    await drag(-80);
    await atEnd(dayCount, hours);
    await page.waitForTimeout(260); // page-turn taps are suppressed just after a drag
  };

  await page.goto(pathToFileURL(resolve(path)).href);
  await action("tab/1").waitFor();
  const portraitHours=(await columns())[0].length/2;
  // Empty headers now return the unused writing area to the hour ruler.
  assert(portraitHours>=7 && portraitHours<=10);
  await atEnd(3, portraitHours); // Current week, Saturday at 23:45 with weekly lists open.
  await overscroll(3, portraitHours);
  await tap("tab/0");
  await atEnd(4, portraitHours);
  await sweep(4, portraitHours);
  await tap("toggleLists");
  await atEnd(4, 10);
  await overscroll(4, 10);
  await tap("tab/1");
  await atEnd(3, 10);
  await tap("toggleLists");
  await atEnd(3, portraitHours);
  await sweep(3, portraitHours);
  await resize(landscape);
  const landscapeHours=(await columns())[0].length / 2;
  assert(landscapeHours>=5 && landscapeHours<=8);
  await atEnd(6, landscapeHours);
  await overscroll(6, landscapeHours);
  await sweep(6, landscapeHours);
  await resize(portrait);
  await atEnd(3, portraitHours);
  await tap("nextWeek");
  assert.equal(await first(), "05:00");
  await sweep(3, portraitHours);
  await overscroll(3, portraitHours);
  // At 15:45 both layouts can start at the same time. Returning
  // to portrait restores 15:00 without forcing the user to scroll again.
  await page.evaluate(() => { window.hour = 15; });
  await tap("today");
  assert.equal(await first(), "15:00");
  await resize(landscape);
  assert.equal(await first(), "15:00");
  await resize(portrait);
  assert.equal(await first(), "15:00");
  assert.deepEqual(await page.evaluate(() => window.commands), ["load"]);
  assert.deepEqual(errors, []);
  console.log("Midnight cutoff, late starts, repeated drags, all half-hours and rotation passed.");
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
  try { await check(browser); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
