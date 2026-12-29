// Exercise packaged diary controls with a simulated native bridge and a fixed local clock.
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const fs = require("node:fs");

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  page.setDefaultTimeout(12000);
  const target = (a) => page.locator('[data-action="' + a + '"]:visible').first();
  const tap = (a) => target(a).tap();
  const close = async () => {
    await page.evaluate(() => window.diaryBack());
  };
  const shot = async (name) => {
    if (!process.env.DIARY_CAPTURES) return;
    fs.mkdirSync(process.env.DIARY_CAPTURES, { recursive: true });
    await page.screenshot({ path: resolve(process.env.DIARY_CAPTURES, name + ".png") });
  };
  await page.addInitScript(() => {
    const now = +new Date(2027, 10, 10, 9, 11);
    window.Date = class extends Date {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
      static now() {
        return now;
      }
    };
    const entries = [
      ["2027-11-08/note0", "Confirm reservation"],
      ["2027-11-08/note3", "Station entrance"],
      ["2027-11-10/priority", "Pick up keys"],
      ["2027-11-10/09:30", "Dentist"],
      ["2027-11-10/22:30", "Late train"],
      ["2027-11-08/note2", "Check mail"],
    ].map(([key, text], n) => ({
      key,
      text,
      id: String(n + 1),
      done: n === 5,
      priority: n === 2,
      carried: false,
    }));
    window.commands = [];
    window.DiaryNative = {
      async request(command) {
        window.commands.push(command);
        if (command.op === "prefs") window.prefs = JSON.parse(command.prefs);
        if (command.op === "print")
          window.slotsPrinted = document.querySelectorAll("#print-pages .page").length;
        if (command.op === "calendar")
          return {
            ok: true,
            events: [
              { key: "2027-11-10/09:30", uid: "1", text: "Conflict" },
              { key: "2027-11-14/23:30", uid: "2", text: "Night train" },
              { key: "2027-11-11/04:00", uid: "3", text: "Too early" },
            ],
          };
        return {
          ok: true,
          entries,
          prefs: JSON.stringify(window.prefs || {}),
          migrationVerified: true,
          migratedCount: 6,
        };
      },
    };
  });
  await page.route("**/studio.webp", (route) =>
    route.fulfill({ path: resolve(__dirname, "../src/QuoVadis/Resources/Raw/wwwroot/studio.webp") })
  );
  await page.goto(pathToFileURL(resolve(__dirname, "../index.html")).href);
  await page.evaluate(() => document.fonts.ready);
  await shot("diary");
  await target("edit/2027-11-08/09:00").waitFor();
  const first = () => page.locator("#paper .hour-slot").first().getAttribute("data-action");
  assert.match(await first(), /09:00$/);
  const slot = await target("edit/2027-11-08/09:00").boundingBox();
  const x = slot.x + slot.width / 2, y = slot.y + slot.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 9 * slot.height, { steps: 5 });
  await page.mouse.up();
  assert.match(await first(), /05:00$/);
  await page.waitForTimeout(320);
  await tap("today");
  assert.match(await first(), /09:00$/);
  await tap("edit/2027-11-10/09:30");
  await shot("editor");
  await page.locator("#appointment-time").selectOption("23:30");
  await page.locator("#appointment-repeat").selectOption("Weekly");
  await page.locator("#sheet .save").tap();
  const cmd = () => page.evaluate(() => window.commands.at(-1));
  assert.equal((await cmd()).dest, "2027-11-10/23:30");
  assert.equal((await cmd()).repeat, "Weekly");
  await target("edit/2027-11-10/23:30").waitFor();
  await shot("night");
  await tap("today");
  await tap("menu");
  await shot("menu");
  await page.locator('#sheet [data-action="sections"]').tap();
  await shot("sections");
  await page.locator('input[data-section="2"]').tap();
  const prefs = () => page.evaluate(() => window.prefs);
  assert.equal((await prefs()).portraitWeeks["2027-11-08"], 11);
  assert.equal((await prefs()).weeks["2027-11-08"], undefined);
  await tap("glyph/3/1");
  assert.equal((await prefs()).glyphs[3], 1);
  await close();
  await tap("themes");
  await tap("mode/Dark");
  await shot("theme");
  await tap("tab/Cover");
  for (const [index, name] of [[4,"Black"],[6,"Red"],[7,"Raspberry"],[8,"Steel Blue"]]) {
    const action = "leather/" + index;
    assert.equal(await target(action).textContent(), name);
    await tap(action);
    assert.equal((await prefs()).cover, index);
  }
  await shot("covers");
  await tap("tab/Writing");
  await tap("pen/1");
  await tap("return");
  await shot("dark");
  await tap("menu");
  await tap("about");
  await page.locator(".q-studio-logo").evaluate((el) => el.decode());
  await shot("about");
  await close();
  await tap("tools");
  await shot("tools");
  await tap("widgets");
  await tap("widget/Dominant");
  await tap("widgetPrivate");
  assert.equal((await prefs()).widgetPrivate, true);
  await close();
  await tap("holiday");
  await tap("addBreak");
  await tap("saveBreak");
  assert.equal((await prefs()).breaks[0][1], "2027-11-14");
  await shot("holiday");
  await close();
  await tap("forward");
  await shot("carry");
  await page.locator('input[data-feature="forward"]').tap();
  await tap("beginReview");
  await shot("review");
  await tap("monday");
  await tap("moveItems");
  assert.deepEqual((await cmd()).ids.sort(), ["1", "2", "3"]);
  assert.equal((await cmd()).toMonday, true);
  await tap("tools");
  await tap("calendar");
  await page.locator("#calendar-range button").tap();
  await shot("calendar");
  await tap("importData");
  assert.equal((await cmd()).items.length, 1);
  await close();
  await tap("pdf");
  await shot("pdf");
  await tap("print");
  assert.equal(await page.evaluate(() => window.slotsPrinted), 2);
  await close();
  await close();
  await tap("backup");
  assert.match(await page.locator("#sheet").textContent(), /6 original entries/);
  await close();
  await close();
  await tap("search");
  await page.fill("#find-entry", "Late train");
  await tap("found/0");
  assert.equal(await page.locator('#sheet input[aria-label="Entry"]').inputValue(), "Late train");
  await close();
  await tap("year");
  await tap("nextWeek");
  assert.match(await page.locator("#phone-header").textContent(), /2028/);
  await tap("today");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator("#paper .page").nth(1).waitFor();
  await shot("spread");
  assert.deepEqual(errors, []);
  console.log("Iteration 3 handset controls and native commands passed.");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
