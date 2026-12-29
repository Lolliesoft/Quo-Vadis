// The mock bridge retains the pre-upgrade keys, including an older call and email.
// Only writes triggered by this test are applied, never any real user data.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

async function exercise(browser) {
  const page = await browser.newPage({ viewport:{ width:390, height:844 }, isMobile:true, hasTouch:true });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    const now = +new Date(2027,10,10,10,0);
    window.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
    const entries = ["Call Morgan","Send proof","Order paper","Call Pat"].map((text,i) => ({
      key:"2027-11-08/note"+i, id:String(i+1), text, done:false, carried:false
    }));
    const prefs = {
      weeks:{"2027-11-08":8, "2027-11-15":4, "2027-11-22":0, "2027-11-29":9},
      portraitWeeks:{"2027-11-08":12},
      glyphs:[1,2,0,0], forward:true, forwardGroups:[true,true,false,false,false]
    };
    window.calls = [];
    window.DiaryNative = { async request(command) {
      window.calls.push(structuredClone(command));
      if(command.op==="prefs") localStorage.testPrefs = command.prefs;
      if(command.op==="save") {
        if(command.id) Object.assign(entries.find(r=>r.id===command.id && r.key===command.key),command);
        else entries.push({...command,id:String(entries.length+1)});
      }
      return {ok:true,entries:structuredClone(entries),prefs:localStorage.testPrefs || JSON.stringify(prefs)};
    }};
  });
  const action = name => page.locator('[data-action="'+name+'"]:visible').first();
  const tap = name => action(name).tap();
  const saved = () => page.evaluate(()=>JSON.parse(localStorage.testPrefs));
  const commands = op => page.evaluate(op=>calls.filter(x=>x.op===op),op);
  const item = n => page.locator('input[data-section="'+n+'"]');
  const set = async n => {
    await item(n).tap();
    await item(n).waitFor();
  };
  const closed = () => page.locator("#overlay").waitFor({state:"hidden"});
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  for (const i of [0,1]) assert.equal(await action("toggleSection/"+i).getAttribute("aria-expanded"),"false");
  await tap("sections");
  assert.deepEqual(await page.locator(".q-section-setting .q-label").allTextContents(),["To do","Notes","Phone","Email"]);
  assert.deepEqual(await page.locator(".q-count").allTextContents(),Array(4).fill("1 item"));
  assert.equal(await page.locator("[data-section]:checked").count(),4);
  await tap("glyph/0/2");
  const prefs = await saved();
  assert.deepEqual(prefs.glyphs,[2,2,0,0]);
  assert.deepEqual(prefs.weeks,{"2027-11-08":11, "2027-11-15":7, "2027-11-22":0, "2027-11-29":9});
  assert.equal(prefs.portraitWeeks["2027-11-08"],15);
  assert.equal(prefs.listCategories,4);
  await set(0); await set(1);
  assert.equal((await saved()).portraitWeeks["2027-11-08"],12);
  await page.reload();
  await tap("sections");
  assert.equal(await item(0).isChecked(),false);
  assert.equal(await item(1).isChecked(),false);
  assert.equal(await item(3).isChecked(),true);
  await page.locator('#sheet [data-action="showAll"]').tap();
  await tap("closeSections");
  assert.deepEqual(await commands("save"),[]);
  assert.deepEqual(await commands("delete"),[]);
  await tap("toggleSection/0");
  assert.equal(await action("toggleSection/0").getAttribute("aria-expanded"),"true");
  assert.equal(await action("toggleSection/1").getAttribute("aria-expanded"),"false");
  assert.match(await page.locator('#list-entries-0').innerText(),/Call Morgan/);
  await tap("tab/1");
  assert.equal(await action("toggleSection/0").getAttribute("aria-expanded"),"true");
  await tap("toggleSection/0");

  await tap("search");
  for(const [name,text] of [["Notes","Call Pat"],["Email","Send proof"],["Phone","Call Morgan"]]) {
    await page.selectOption("#qf-type",name);
    assert.deepEqual(await page.locator("#hits .qf-row strong").allTextContents(),[text]);
  }
  await tap("found/0");
  assert.equal(await page.inputValue('#sheet textarea[aria-label="Note"]'),"Call Morgan");
  assert.equal(await page.locator('#q6-kind option[value="note1"]').count(),1);
  await page.fill('#sheet textarea[aria-label="Note"]',"Call Morgan tomorrow");
  await page.locator("#sheet .save").tap();
  await closed();
  const edit = (await commands("save")).at(-1);
  assert.equal(edit.key,"2027-11-08/note0");
  assert.equal(edit.id,"1");

  await tap("menu"); await tap("quickAdd");
  await page.fill("#qa-add textarea","Send photos");
  await page.selectOption("#qa-type","note1");
  await page.fill("#qa-date","2027-11-14");
  await page.locator("#qa-add .save").tap();
  await closed();
  assert.equal((await commands("save")).at(-1).key,"2027-11-08/note1");
  assert.equal(await action("toggleSection/1").getAttribute("aria-expanded"),"true");
  await tap("menu"); await tap("weeklyReview");
  assert.equal(await page.locator("[data-review]").count(),5);
  const chosen = await page.locator("[data-review]").evaluateAll(items =>
    items.filter(el=>el.value==="carry").map(el=>el.getAttribute("aria-label")));
  assert.deepEqual(chosen,["Action for Call Morgan tomorrow"]);
  await tap("q5/confirm"); await tap("q5/apply");
  assert.deepEqual((await commands("review")).at(-1).selection.map(x=>x.key),["2027-11-08/note0"]);
  assert.deepEqual(errors,[]);
  console.log("Passed four-list preferences, old visibility masks, search, editing, Quick add and selective carry.");
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try { await exercise(browser); } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
