// Exercise the handset UI without touching Android permissions or a real diary.
// Run with playwright-core and Chrome: node tests/reminders-ui.cjs
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

async function check(browser) {
  const page = await browser.newPage({viewport:{width:390, height:844}, isMobile:true, hasTouch:true});
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  page.setDefaultTimeout(5000);
  const target = id => page.locator(`[data-action="${id}"]:visible`).first();
  const tap = id => target(id).tap();
  const open = key => page.evaluate(k => window.openReminder(k), key);
  const field = page.locator('#sheet input[aria-label="Entry"]');
  const list = page.locator("#sheet .edit-item");
  const save = () => page.locator("#sheet .save").tap();
  const back = () => page.evaluate(() => window.diaryBack());
  await page.addInitScript(() => {
    const entries = [
      ["2027-01-01/priority","Pay rent"], ["2027-11-14/10:00","Brunch"],
      ["2027-11-14/16:00","Train"], ["2027-11/month","Travel"], ["2027-11-08/note0","Call Ana"]
    ].map(([key,text], i) => ({key,text,id:String(i+1),priority:true,done:false}));
    let nextId = entries.length;
    const settings = {ok:true,priorities:true,monday:true,morningMinutes:480,leadMinutes:15,
      allowed:false,exact:false,priorityBlocked:false,mondayBlocked:false};
    window.DiaryNative = {
      settings,
      async request(command) {
        switch (command.op) {
          case "load":
            window.openReminder(entries[0].key); // A cold launch, before SQLite replies.
            return {ok:true,entries};
          case "save":
            if (!command.id) entries.push({...command, id:String(++nextId)});
            else Object.assign(entries.find(row => row.id === command.id && row.key === command.key), command);
            return {ok:true,entries};
          case "delete":
            entries.splice(entries.findIndex(row => row.id === command.id && row.key === command.key), 1);
            return {ok:true,entries};
          case "reminders": return {...settings};
          case "setReminders":
            window.saved = command;
            return Object.assign(settings,command);
          case "notifications": settings.allowed = true; break;
          case "alarms": settings.exact = true; break;
          case "testReminder": window.tested = true; break;
          default: throw new Error("Unexpected operation");
        }
        return {ok:true};
      }
    };
  });
  await page.goto(pathToFileURL(resolve(__dirname, "../index.html")).href);
  assert.equal(await list.textContent(), "Pay rent");
  await list.tap();
  assert.equal(await field.inputValue(), "Pay rent");
  await field.fill("Revised draft");
  await open("2027-11-08/review");
  assert.equal(await field.inputValue(), "Revised draft");
  await save();
  await target("edit/2027-11-08/note0").waitFor();
  await target("edit/2027-11-08/priority").waitFor();
  assert.equal(await target("edit/2027-11-12/priority").count(),0);
  const phone = page.locator('.week-list[data-list="0"]');
  if (await target("toggleSection/0").getAttribute("aria-expanded") === "false") await tap("toggleSection/0");
  assert.match(await phone.innerText(), /Call Ana/);
  assert.doesNotMatch(await page.locator('.week-list[data-list="3"]').innerText(), /Call Ana/);
  for (const [key, text] of [["2027-11-14/10:00","Brunch"], ["2027-11-14/16:00","Train"]]) {
    await open(key);
    await target("edit/" + key).waitFor();
    assert.equal(await field.inputValue(), text);
    await back();
  }
  for (const [key, text] of [["2027-11/month","Travel"], ["2027-01-01/priority","Revised draft"]]) {
    await open(key);
    await target("edit/" + key).waitFor();
    assert.equal(await list.textContent(), text);
    assert.equal(await page.locator(".carry-one").count(), 0);
    await tap("addItem");
    assert.equal(await field.inputValue(), "");
    await field.fill("Second priority");
    await save();
    await open(key);
    assert.deepEqual(await list.allTextContents(), [text,"Second priority"]);
    await page.locator(".check-item").first().tap();
    assert.deepEqual(await list.allTextContents(), ["Second priority",text]);
    assert.equal(await page.locator(".completed .edit-item").textContent(), text);
    await list.first().tap();
    await field.fill("Changed priority");
    await save();
    await tap("edit/" + key);
    await list.first().waitFor();
    assert.deepEqual(await list.allTextContents(), ["Changed priority",text]);
    await list.first().tap();
    await tap("delete");
    await tap("delete");
    assert.equal(await list.textContent(), text);
    await back();
  }
  const selector = page.locator('select[aria-label="Time or Focus"]');
  // A shorter diary above the expanded lists can require an hours jump.
  await open("2027-01-01/10:30");
  assert.ok(await page.locator("#overlay").isHidden());
  await tap("edit/2027-01-01/10:30");
  await field.fill("Unsaved");
  await selector.selectOption("priority");
  assert.equal(await selector.inputValue(), "10:30");
  assert.equal(await field.inputValue(), "Unsaved");
  await field.fill("");
  await selector.selectOption("priority");
  assert.equal(await list.textContent(), "Revised draft");
  await back();
  await open("2027-07-14/priority");
  assert.ok(await page.locator("#overlay").isHidden());
  await tap("edit/2027-07-14/priority");
  assert.equal(await field.inputValue(), "");
  await field.fill("New priority");
  await save();
  await open("2027-07-14/priority");
  assert.equal(await list.textContent(), "New priority");
  await back();
  await tap("menu");
  await tap("reminders");
  const morning = page.locator('[name="morning"]');
  const lead = page.locator('[name="lead"]');
  assert.equal(await morning.inputValue(), "08:00");
  assert.equal(await lead.inputValue(), "15");
  await morning.fill("07:45");
  await lead.selectOption("30");
  await tap("monday");
  await tap("notifications");
  await page.evaluate(() => window.diaryResume());
  await tap("alarms");
  await page.evaluate(() => window.diaryResume());
  assert.equal(await morning.inputValue(), "07:45");
  assert.equal(await lead.inputValue(), "30");
  assert.ok(await page.locator("#timing").isHidden());
  await tap("testReminder");
  assert.ok(await page.evaluate(() => window.tested));
  await save();
  assert.deepEqual(await page.evaluate(() => window.saved),
    {op:"setReminders",priorities:true,monday:false,morningMinutes:465,leadMinutes:30});
  await page.setViewportSize({width:844, height:390});
  await page.locator("#paper .page").nth(1).waitFor();
  await tap("menu");
  await tap("reminders");
  await tap("priorities");
  assert.ok(await morning.isDisabled());
  assert.ok(await lead.isDisabled());
  await tap("monday");
  assert.ok(await morning.isEnabled());
  await page.evaluate(() => {
    window.DiaryNative.settings.mondayBlocked = true;
    window.diaryResume();
  });
  await target("notifications").waitFor();
  await save();
  assert.equal(await page.evaluate(() => window.saved.monday), true);
  assert.ok(await page.locator("#blocked").isVisible());
  assert.deepEqual(errors, []);
  console.log("Reminder settings and notification navigation passed.");
}

(async () => {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || "chrome"});
  try { await check(browser); }
  finally { await browser.close(); }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
