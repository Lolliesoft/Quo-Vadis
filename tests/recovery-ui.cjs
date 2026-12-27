// Mounted handset UI with a synthetic bridge. Real transactions are exercised in Diary.Core.Tests.
const { chromium } = require("playwright-core");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");

async function check(browser) {
  const page = await browser.newPage({ viewport: { width:390, height:844 }, isMobile:true, hasTouch:true });
  const errors = [];
  page.on("pageerror", e => { console.error(e); errors.push(e.message); });
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    const rows = [
      { id:"1", key:"2027-11-10/10:30", text:"Haircut", priority:false, done:false },
      { id:"2", key:"2027-11-08/note2", text:"Buy stamps", priority:false, done:false }
    ];
    const sample = {id:"3",key:"2027-11-10/18:00",text:"Dinner with Jess",priority:true};
    const now = +new Date(2027,10,10,9,41);
    window.Date = class extends Date {
      constructor(...args) {super(...(args.length ? args : [now]));}
      static now(){return now;}
    };
    let deleted = [sample, rows[1], {...sample,text:"<img onerror=x>",id:"4"}].map((entry,i)=>({
      entry, id:"d"+i,daysLeft:29-i*14,conflict:i===2 ? "Slot occupied" : undefined
    }));
    let active = rows.slice(0,1);
    const backup = {enabled:false,weekly:false,minutes:1260,weekday:0,keep:7,folder:"",
      password:false,history:[]};
    const lock = {enabled:false,available:true,delay:60,hide:true,widget:true};
    window.commands = [];
    window.DiaryNative = { async request(c) {
      window.commands.push(c);
      const out = {ok:true, prefs:'{"scheme":5}', entries:active};
      switch (c.op) {
        case "autoBackup":
          if (c.action === "save") Object.assign(backup,c);
          if (c.action === "now") {
            backup.folder = "Documents / Quo Vadis";
            backup.password = true;
            backup.history = [{id:"a/b",count:3,manual:true,when:now}];
          }
          return {...backup,ok:true, restored:c.action==="restore"};
        case "lockSettings": return {...lock,ok:true};
        case "setLock":
          if (!c.enabled) return {ok:false,error:"Authentication cancelled."};
          return Object.assign(lock,c,{ok:true});
        case "save":
          active = [{...rows[0],key:c.dest}];
          return {...out,entries:active,undoToken:"u"};
        case "undo":
          if (c.token === "u") active = rows.slice(0,1);
          return {...out,entries:active,redoToken:"r"};
        case "redo":return {...out,entries:[{...rows[0],key:"2027-11-11/11:00"}],undoToken:"u"};
        case "recentlyDeleted": return {...out,deleted};
        case "restoreDeleted":
          deleted = deleted.filter(d=>!c.ids.includes(d.id));
          return {...out,deleted,changed:c.ids.length,undoToken:"restore"};
        default: return out;
      }
    }};
  });
  const screenshot = async name => {
    if (process.env.DIARY_CAPTURES)
      await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"safe-"+name+".png")});
    const bad = await page.locator("#sheet").evaluate(s=>s.scrollWidth - s.clientWidth);
    assert.ok(bad<3,"Overflow on "+name+" "+bad);
  };
  const action = id => page.locator('[data-action="'+id+'"]:visible').first();
  const tap = id => action(id).tap();
  const set = id => page.locator('[data-feature="safe/'+id+'"]').tap();
  const last = () => page.evaluate(()=>window.commands.at(-1));
  const back = () => page.evaluate(()=>window.diaryBack());
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await tap("edit/2027-11-10/10:30");
  await page.locator("#appointment-date").fill("2027-11-11");
  await page.locator("#appointment-time").selectOption("11:00");
  await page.locator(".save").tap();
  await screenshot("move");
  await tap("safe/reverse");
  assert.deepEqual(await last(), {op:"undo",token:"u"});
  await tap("safe/reverse");
  assert.deepEqual(await last(), {op:"redo",token:"r"});
  await tap("menu");
  await tap("safe/bin");
  assert.equal(await page.locator(".qr-item").count(),2);
  assert.equal(await page.locator("#sheet img").count(),0);
  await tap("safe/pick/d0");
  await screenshot("deleted");
  await tap("safe/review");
  await screenshot("review");
  await back();
  await tap("safe/all");
  await tap("safe/review");
  await tap("safe/confirm");
  assert.deepEqual((await last()).ids, ["d0","d1"]);
  await tap("safe/reverse");
  assert.deepEqual(await last(), {op:"undo",token:"restore"});
  await back();
  await tap("safe/auto");
  await screenshot("off");
  await set("enabled");
  assert.equal((await last()).enabled,true);
  await tap("safe/weekly");
  await page.locator('[data-safe="weekday"]').selectOption("4");
  assert.equal((await last()).weekday,4);
  await page.locator('[data-safe="minutes"]').fill("20:15");
  assert.equal((await last()).minutes,1215);
  await page.locator('[data-safe="keep"]').selectOption("14");
  assert.equal((await last()).keep,14);
  await tap("safe/now");
  await screenshot("on");
  await tap("safe/history");
  await screenshot("history");
  await tap("safe/file/0");
  assert.deepEqual(await last(), {op:"load"});
  await tap("safe/close");
  await page.emulateMedia({colorScheme:"dark"});
  await page.setViewportSize({width:320,height:648});
  await tap("menu");
  await tap("safe/lock");
  await set("fingerprint");
  await page.locator('[data-safe="delay"]').selectOption("0");
  await set("hide");
  assert.equal((await last()).hide,false);
  await set("widget");
  assert.equal((await last()).widget,false);
  await screenshot("lock");
  await tap("safe/lockNow");
  assert.equal((await last()).op,"lockNow");
  await set("fingerprint");
  assert.ok(await page.locator('[data-feature="safe/fingerprint"]').isChecked());
  await page.locator("#sheet [role=alert]").waitFor();
  await back();
  await tap("safe/auto");
  await screenshot("small");
  await page.setViewportSize({width:825,height:390});
  await screenshot("land");
  assert.deepEqual(errors,[]);
  console.log("Recovery UI passed for move, undo/redo, selection, review, schedule, history, privacy and cancelled authentication.");
}
(async ()=>{
  const browser = await chromium.launch({channel:"chrome",headless:true});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
