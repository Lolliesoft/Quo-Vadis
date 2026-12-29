// Portrait and rotation checks with a Sunday clock and an in-memory Android bridge.
// Run with playwright-core and Chrome: node tests/portrait-ui.cjs
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

// A touch drag checks the actual WebView gesture path. Assigning scrollTop
// directly would miss a schedule swipe handler stealing the pointer.
async function swipeList(page, list) {
  const session = await page.context().newCDPSession(page);
  const {x, y, width, height} = await list.boundingBox();
  await list.evaluate(el => el.addEventListener("scrollend", () => el.dataset.settled = "true", { once: true }));
  const touch = (type, position) => session.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [{ x: x + width / 2, y: y + height * position }]
  });
  try {
    await touch("touchStart", .9);
    for (let i = 1; i <= 8; i++) await touch("touchMove", .9 - i / 10);
    await touch("touchEnd");
    await page.waitForFunction(el => el.scrollTop > 0 && el.dataset.settled, await list.elementHandle());
  } finally {
    await session.detach();
  }
}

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
      ["2026-12-21/note3", "Call Jo"], ["2026-12-21/note3", "Book club"],
      ...Array.from({ length: 10 }, (_, i) => ["2026-12-21/note2", "Task " + (i + 1)]),
      ...Array.from({ length: 10 }, (_, i) => ["2026-12-21/note3", "Note " + (i + 1)])
    ].map(([key, text], i) => ({
      id: String(i + 1), key, text, priority: i === 0, done: false, carried: false
    }));
    // A week set up by a previous version and a deliberately hidden week.
    let prefs = JSON.stringify({
      weeks: { "2026-12-28": 9, "2027-01-04": 0 },
      portraitWeeks: { "2027-01-11": 14 }
    });
    window.commands = [];
    window.DiaryNative = {
      async request(command) {
        window.commands.push(command);
        if (command.op === "prefs") prefs = command.prefs;
        if (command.op === "save") {
          if (command.id) {
            const row = entries.find(e => e.id === command.id && e.key === command.key);
            if (!row) throw new Error("Save no longer targets the original entry");
            Object.assign(row, { text: command.text, done: command.done });
          } else {
            entries.push({ ...command, id: String(entries.length + 1), carried: false });
          }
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
  const block = i => paper.locator(`.week-list[data-list="${i}"]`);
  const list = i => block(i).locator(".list-scroll");
  const visibleLists = () => paper.locator(".week-list:visible").evaluateAll(elements =>
    elements.map(el => Number(el.dataset.list)));
  const saveRows = () => page.evaluate(() => window.commands.filter(c => c.op === "save"));
  const shownSections = selector => page.locator(selector + " [data-week-icon]").evaluateAll(elements =>
    elements.map(el => Number(el.dataset.weekIcon)));
  const listField = page.locator("#sheet textarea");
  const color = selector => paper.locator(selector).first().evaluate(el =>
    getComputedStyle(el).fill.match(/\d+/g).slice(0, 3).map(Number));
  const times = date => paper.locator(".grid-slot").evaluateAll((els,date)=>els.map(el=>el.dataset.anchor||el.dataset.action).filter(key=>key.startsWith("edit/2026-12-"+date+"/")).map(key=>key.split("/")[2]),date);
  const bounds = id => action(id).boundingBox();
  const priorities = () => paper.locator('[data-action$="/priority"]').evaluateAll(elements =>
    elements.map(el => el.dataset.action.split("/")[1].slice(-2)));

  await page.goto(pathToFileURL(resolve(__dirname, "../index.html")).href);
  await action("tab/1").waitFor();
  assert.equal(await action("tab/1").getAttribute("aria-pressed"), "true");
  assert.deepEqual(await priorities(), ["25", "26", "27"]);
  assert.equal((await times(27))[0], "09:00");
  assert.match(await action(sunday + "priority").getAttribute("aria-label"), /Sunday 27 December.*Today.*Focus/);
  assert.match(await paper.textContent(), /Plan January/);
  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme });
    const [r, g, b] = await color(".holiday.public");
    const [rt, gt, bt] = await color(".current-day");
    assert(g > r && b > r, "Holiday labels should be teal in " + colorScheme);
    assert(rt > gt && rt > bt, "Today should stay warm in " + colorScheme);
  }
  await tap(sunday + "priority");
  assert.equal(await page.locator("#sheet .edit-item").textContent(), "Plan January");
  await close();

  // Weekly content belongs to Monday, including additions from the weekend.
  // All four list headers stay below the last visible appointment.
  async function checkLists(day) {
    assert.deepEqual(await visibleLists(), [2, 3, 0, 1]);
    const left = await block(2).boundingBox(), right = await block(3).boundingBox();
    const last = await bounds("edit/2026-12-" + day + "/" + (await times(day)).at(-1));
    assert(left.y >= last.y + last.height - 1);
    assert(Math.abs(left.x - right.x) < 1 && Math.abs(left.width - right.width) < 1);
    assert(right.y >= left.y + left.height - 1);
    assert.match(await list(2).textContent(), /Task 10/);
    assert.match(await list(3).textContent(), /Book club/);
    for (const i of [2, 3]) {
      assert(await list(i).evaluate(el => el.scrollHeight > el.clientHeight));
      assert.equal(await action(note(i)).count(), 1);
    }
  }
  await checkLists(27);
  const beforeScroll = await times(27);
  await swipeList(page, list(2));
  assert.equal(await list(3).evaluate(el => el.scrollTop), 0);
  await swipeList(page, list(3));
  assert.deepEqual(await times(27), beforeScroll);
  assert(await page.locator("#overlay").isHidden(), "Swiping must never open the editor");
  assert.deepEqual(await saveRows(), [], "Swiping must never complete an item");

  // Each tab owns its dates, and all weekend columns share the same time scale.
  await tap("tab/0");
  assert.deepEqual(await priorities(), ["21", "22", "23", "24"]);
  assert.equal(await paper.locator(`[data-action^="${sunday}"]`).count(), 0);
  await checkLists(21);
  for (const i of [2, 3]) assert(await list(i).evaluate(el => el.scrollTop > 0), "Keep both list positions across tabs");
  await tap("toggleLists");
  assert.deepEqual(await visibleLists(), []);
  await tap("tab/1");
  assert.equal(await action("toggleLists").getAttribute("aria-expanded"), "false");
  await tap("toggleLists");

  for (const tab of [0, 1]) {
    await tap("tab/" + tab);
    const title = tab ? "Pack skates" : "Buy stamps";
    await tap("addNote/2026-12-21/note2");
    assert.equal(await listField.inputValue(), "");
    await listField.fill(title);
    await page.locator("#sheet .save").tap();
    const added = (await saveRows()).at(-1);
    assert.equal(added.key, "2026-12-21/note2");
    assert(!added.id);
    await tap("tab/" + (1 - tab));
    assert.match(await list(2).textContent(), new RegExp(title));
    const check = list(2).getByRole("checkbox", { name: new RegExp(title) });
    await check.tap();
    const completed = (await saveRows()).at(-1);
    assert.equal(completed.text, title);
    assert.equal(completed.key, added.key);
    assert.equal(completed.done, true);
    assert(completed.id);
    await tap("tab/" + tab);
    assert.equal(await check.getAttribute("aria-checked"), "true");
  }
  await list(3).locator(".list-text").filter({ hasText: "Book club" }).tap();
  assert.equal(await listField.inputValue(), "Book club");
  await listField.fill("Book club at 7");
  await page.locator("#sheet .save").tap();
  assert.equal((await saveRows()).at(-1).id, "6");
  await tap("tab/0");
  assert.match(await list(3).textContent(), /Book club at 7/);
  await tap("today");
  const expanded = await times(27);
  assert.deepEqual(expanded, await times(25));
  assert.deepEqual(expanded, await times(26));
  const columns = await Promise.all([25, 26, 27].map(date => paper.locator(`.grid-slot:is([data-action="edit/2026-12-${date}/10:30"],[data-anchor="edit/2026-12-${date}/10:30"])`).boundingBox()));
  for (const box of columns) {
    assert(Math.abs(box.width - columns[0].width) < 1);
    assert(Math.abs(box.y - columns[0].y) < 1);
  }
  assert.equal(await action("toggleLists").getAttribute("aria-expanded"), "true");
  await tap("toggleLists");
  assert.equal(await action("toggleLists").getAttribute("aria-expanded"), "false");
  assert.deepEqual(await visibleLists(), []);
  const collapsed = await times(27);
  const slot = await bounds(sunday + "10:30");
  assert(collapsed.length > expanded.length || slot.height > columns[2].height, "Collapse must free time space");
  await tap("toggleLists");
  assert.deepEqual(await visibleLists(), [2, 3, 0, 1]);
  await tap("toggleLists");
  await page.evaluate(() => window.openReminder("2026-12-21/review"));
  assert.equal(await action("edit/2026-12-21/priority").count(),1,"Monday review opens Mon–Thu");
  assert.equal(await action("toggleLists").getAttribute("aria-expanded"), "true");
  await tap(note(3));
  assert.match((await page.locator("#sheet .edit-item").allTextContents()).join(" "), /Call Jo/);
  await close();
  await tap("tab/0");
  assert.match(await paper.textContent(), /Call Jo/);
  assert.equal(await page.evaluate(() => window.commands.some(c => c.op === "prefs")), false,
    "A reminder may reveal a hidden list only temporarily");
  await tap("nextWeek");
  assert.deepEqual(await visibleLists(), [3, 0], "Respect legacy weekly choices");
  await tap("nextWeek");
  assert.deepEqual(await visibleLists(), [], "A saved mask of zero must remain valid");
  await tap("nextWeek");
  assert.deepEqual(await visibleLists(), [2, 3, 1], "A saved portrait choice should load on startup");
  await tap("today");
  assert.deepEqual(await visibleLists(), [2, 3, 0, 1]);
  const column = await block(3).boundingBox();
  const changeLists = async (...ids) => {
    await tap("sections");
    for (const i of ids) await page.locator(`input[data-section="${i}"]`).tap();
    await tap("closeSections");
  };
  await changeLists(2,0,1);
  assert.deepEqual(await visibleLists(), [3]);
  assert((await block(3).boundingBox()).height > column.height, "The remaining list should gain space");
  await tap("tab/0");
  assert.deepEqual(await visibleLists(), [3]);
  await changeLists(3);
  assert.deepEqual(await visibleLists(), []);
  await tap("tab/1");
  assert.deepEqual(await times(27), collapsed, "Hiding all lists should free the same hours as collapsing");

  // Portrait-only visibility must not change a printed or landscape spread.
  await tap("menu");
  await tap("tools");
  await tap("pdf");
  assert.deepEqual(await shownSections("#pdf-preview"), [2, 3, 0, 1]);
  await close();
  await close();
  await close();
  await page.setViewportSize({ width: 844, height: 390 });
  await paper.locator(".page").nth(1).waitFor();
  assert.deepEqual(await shownSections("#paper"), [2, 3, 0, 1]);
  assert.match(await paper.textContent(), /Call Jo/);
  await page.setViewportSize({ width: 390, height: 844 });
  await action("tab/1").waitFor();
  assert.deepEqual(await visibleLists(), []);
  await tap("sections");
  await page.locator('#sheet [data-action="showAll"]').tap();
  await tap("closeSections");
  assert.match(await paper.textContent(), /Call Jo/);
  assert.deepEqual(await visibleLists(), [2, 3, 0, 1]);
  const prefs = await page.evaluate(() => JSON.parse(window.commands.filter(c => c.op === "prefs").at(-1).prefs));
  assert.deepEqual(prefs.weeks, { "2026-12-28": 9, "2027-01-04": 0 });
  assert.deepEqual(prefs.portraitWeeks, { "2027-01-11": 14, "2026-12-21": 15 });
  const lists = await Promise.all([2, 3].map(i => block(i).boundingBox()));
  assert(lists[1].x === lists[0].x && lists[1].y > lists[0].y);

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
  assert.deepEqual(writes.map(c => c.key), [
    ...Array(4).fill("2026-12-21/note2"), "2026-12-21/note3", "2026-12-27/10:30"
  ], "Only the deliberate list edits and Sunday appointment should write to the diary");
  assert.equal(writes.at(-1).id, "2");
  assert.equal(writes.at(-1).key, "2026-12-27/10:30");
  assert.equal(writes.at(-1).dest, writes.at(-1).key);

  // Rotation puts Sunday beneath the six shared time columns.
  await tap("toggleLists");
  await page.setViewportSize({ width: 844, height: 390 });
  const pages = paper.locator(".page");
  await pages.nth(1).waitFor();
  assert.equal(await action("toggleLists").count(), 0);
  assert.equal(await action(note(0)).count(), 1);
  assert.equal(await action(note(3)).count(), 1);
  assert.equal(await pages.nth(0).locator('[data-action="'+sunday+'priority"]').count(),1);
  assert.equal((await times(27)).length,0);
  const strip=await bounds(sunday+"10:30");
  const saturday=await paper.locator('.grid-slot').last().boundingBox();
  assert(strip.y >= saturday.y + saturday.height);
  await page.setViewportSize({ width: 320, height: 700 });
  await action("tab/1").waitFor();
  assert.deepEqual(await priorities(), ["25", "26", "27"]);
  await tap(sunday + "10:30");
  assert.equal(await field.inputValue(), "Brunch at home");
  assert.deepEqual(errors, []);
  console.log("Portrait scrolling, shared lists, holiday colours, Sunday, deep links and rotation passed.");
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
  try { await check(browser); }
  finally { await browser.close(); }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
