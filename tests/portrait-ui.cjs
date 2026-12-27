// Portrait and rotation checks with a Sunday clock and an in-memory Android bridge.
// Run with playwright-core and Chrome: node tests/portrait-ui.cjs
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    const now = +new Date(2026, 11, 27, 9, 11);
    window.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
    const entries = [
      ["2026-12-27/priority", "Plan January"], ["2026-12-27/10:30", "Brunch"],
      ["2026-12-27/23:30", "Night train"], ["2026-12-27/05:00", "Early walk"],
      ["2026-12-21/note0", "Call Jo"], ["2026-12-21/note3", "Book club"]
    ].map(([key, text], i) => ({
      id: String(i + 1), key, text, priority: i === 0, done: false, carried: false
    }));
    let prefs = "{}";
    window.commands = [];
    window.DiaryNative = {
      async request(command) {
        window.commands.push(command);
        if (command.op === "prefs") prefs = command.prefs;
        if (command.op === "save") {
          const row = entries.find(e => e.id === command.id && e.key === command.key);
          if (!row) throw new Error("Save no longer targets the original entry");
          row.text = command.text;
        }
        return { ok: true, entries: entries.map(row => ({ ...row })), prefs };
      }
    };
  });
  const paper = page.locator("#paper");
  const action = id => page.locator(`[data-action="${id}"]:visible`).first();
  const tap = id => action(id).tap();
  const close = () => page.evaluate(() => window.diaryBack());
  const field = page.locator('#sheet input[aria-label="Entry"]');
  const sunday = "edit/2026-12-27/";
  const note = i => "edit/2026-12-21/note" + i;
  const times = date => paper.locator(`.hour-slot[data-action^="edit/2026-12-${date}/"]`)
    .evaluateAll(elements => elements.map(el => el.dataset.action.split("/")[2]));
  const bounds = id => action(id).boundingBox();
  const priorities = () => paper.locator('[data-action$="/priority"]').evaluateAll(elements =>
    elements.map(el => el.dataset.action.split("/")[1].slice(-2)));

  await page.goto(pathToFileURL(resolve(__dirname, "../index.html")).href);
  await action("tab/1").waitFor();
  assert.equal(await action("tab/1").getAttribute("aria-pressed"), "true");
  assert.deepEqual(await priorities(), ["25", "26", "27"]);
  assert.equal((await times(27))[0], "09:00");
  assert.match(await action(sunday + "priority").getAttribute("aria-label"), /Sunday 27 December.*Today.*Dominant/);
  assert.match(await paper.textContent(), /Plan January/);
  await tap(sunday + "priority");
  assert.equal(await page.locator("#sheet .edit-item").textContent(), "Plan January");
  await close();

  // Each tab owns its dates, and all weekend columns share the same time scale.
  await tap("tab/0");
  assert.deepEqual(await priorities(), ["21", "22", "23", "24"]);
  assert.equal(await paper.locator(`[data-action^="${sunday}"]`).count(), 0);
  assert.equal(await action("toggleLists").count(), 0);
  await tap("today");
  const expanded = await times(27);
  assert.deepEqual(expanded, await times(25));
  assert.deepEqual(expanded, await times(26));
  const columns = await Promise.all([25, 26, 27].map(date => bounds("edit/2026-12-" + date + "/10:30")));
  for (const box of columns) {
    assert(Math.abs(box.width - columns[0].width) < 1);
    assert(Math.abs(box.y - columns[0].y) < 1);
  }
  const lists = await Promise.all([0, 1, 2, 3].map(i => bounds(note(i))));
  const last = await bounds(sunday + expanded.at(-1));
  assert(lists.every(box => box.y >= last.y + last.height - 1), "Lists must be below Sunday");
  assert(lists[1].x > lists[0].x && lists[2].y > lists[0].y && lists[3].x > lists[2].x);
  assert.equal(await action("toggleLists").getAttribute("aria-expanded"), "true");
  await tap("toggleLists");
  assert.equal(await action("toggleLists").getAttribute("aria-expanded"), "false");
  assert.equal(await action(note(0)).count(), 0);
  const collapsed = await times(27);
  const slot = await bounds(sunday + "10:30");
  assert(collapsed.length > expanded.length || slot.height > columns[2].height, "Collapse must free time space");
  await tap("toggleLists");
  assert.equal(await action(note(0)).count(), 1);
  await tap("toggleLists");
  await page.evaluate(() => window.openReminder("2026-12-21/review"));
  assert.equal(await action("toggleLists").getAttribute("aria-expanded"), "true");
  await tap(note(0));
  assert.equal(await page.locator("#sheet .edit-item").textContent(), "Call Jo");
  await close();
  await tap("sections");
  await page.locator('input[data-section="0"]').tap();
  await tap("closeSections");
  assert.equal(await action(note(0)).count(), 0);
  assert.equal(await action(note(3)).count(), 1);
  assert((await bounds(note(3))).width > lists[3].width, "The unpaired list should gain the full row");
  await tap("sections");
  for (const i of [1, 2, 3]) await page.locator(`input[data-section="${i}"]`).tap();
  await tap("closeSections");
  assert.equal(await paper.locator('[data-action^="edit/2026-12-21/note"]').count(), 0);
  assert.deepEqual(await times(27), collapsed, "Hiding all lists should free the same hours as collapsing");
  await tap("sections");
  await page.locator('#sheet [data-action="showAll"]').tap();
  await tap("closeSections");
  assert.match(await paper.textContent(), /Call Jo/);

  // Every half-hour, including both boundaries, is reachable on Sunday.
  for (let i = 0; i < 3 && await action("earlierHours").count(); i++) await tap("earlierHours");
  const seen = new Set();
  for (let i = 0; i < 9; i++) {
    const sundayTimes = await times(27);
    assert.deepEqual(sundayTimes, await times(25));
    sundayTimes.forEach(t => seen.add(t));
    if (!await action("laterHours").count()) break;
    await tap("laterHours");
  }
  const expected = Array.from({ length: 38 }, (_, i) =>
    String(5 + Math.floor(i / 2)).padStart(2, "0") + (i % 2 ? ":30" : ":00"));
  assert.deepEqual([...seen].sort(), expected);
  await tap("tab/0");
  await page.evaluate(() => window.openReminder("2026-12-27/05:00"));
  assert.equal(await field.inputValue(), "Early walk");
  await close();
  await action(sunday + "05:00").waitFor();
  await tap("tab/0");
  await tap("search");
  await page.fill("#find-entry", "Night train");
  await tap("found/0");
  assert.equal(await field.inputValue(), "Night train");
  await close();
  await action(sunday + "23:30").waitFor();
  await tap("today");
  await tap(sunday + "10:30");
  assert.equal(await field.inputValue(), "Brunch");
  await field.fill("Brunch at home");
  await page.locator("#sheet .save").tap();
  const writes = await page.evaluate(() => window.commands.filter(c => !["load", "prefs"].includes(c.op)));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].id, "2");
  assert.equal(writes[0].key, "2026-12-27/10:30");
  assert.equal(writes[0].dest, writes[0].key);

  // Rotation still uses the original bottom strip split across the two pages.
  await tap("toggleLists");
  await page.setViewportSize({ width: 844, height: 390 });
  const pages = paper.locator(".page");
  await pages.nth(1).waitFor();
  assert.equal(await action("toggleLists").count(), 0);
  assert.equal(await action(note(0)).count(), 1);
  assert.equal(await pages.nth(0).locator(`[data-action="${sunday}priority"]`).count(), 1);
  assert.equal(await pages.nth(1).locator(`[data-action="${sunday}priority"]`).count(), 0);
  for (const spread of [pages.nth(0), pages.nth(1)]) {
    const sundaySlot = await spread.locator(`.hour-slot[data-action^="${sunday}"]`).first().boundingBox();
    const box = await spread.boundingBox();
    assert(sundaySlot.y > box.y + box.height * .7);
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await action("tab/1").waitFor();
  assert.deepEqual(await priorities(), ["25", "26", "27"]);
  await tap(sunday + "10:30");
  assert.equal(await field.inputValue(), "Brunch at home");
  assert.deepEqual(errors, []);
  console.log("Portrait Sunday, weekly lists, deep links and rotation passed.");
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
  try { await check(browser); }
  finally { await browser.close(); }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
