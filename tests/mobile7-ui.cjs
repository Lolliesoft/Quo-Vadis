// No native data. Exercise the routes used by Android broadcasts and the settings panel.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

async function run(browser){
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(45000);
  const errors=[];
  page.on("pageerror",error=>{errors.push(error.message); console.error(error.message);});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,20);
    window.Date=class extends Date{constructor(...args){super(...args.length?args:[now]);}static now(){return now;}};
    const entries=[
      {id:"1",key:"2027-11-10/10:30",text:"Museum visit",priority:true,detail:{countdown:true,location:"123 Queen Street"}},
      {id:"2",key:"2027-11-10/priority",text:"Call Joe",priority:true}
    ];
    window.prefs={pages:[
      {id:"book",kind:"notebook",title:"Workshop",body:"Paint <tile>",updated:12},
      {id:"secret",kind:"journal",title:"Private journal",body:"Secret",day:"2027-11-09",updated:123},
      {id:"removed",kind:"notebook",title:"Deleted",body:"In trash",deleted:123,updated:123},
      {id:"foods",kind:"list",title:"Dinner",body:"Tomatoes\nPotatoes\nPepper",checks:[true,false,false],updated:34}
    ]};
    if(localStorage.saved)window.prefs=JSON.parse(localStorage.saved);
    window.sent=[];
    window.DiaryNative={async request(c){
      window.sent.push(c);
      if(c.op==="prefs"){window.prefs=JSON.parse(c.prefs);localStorage.saved=c.prefs;}
      return {ok:true,entries,prefs:JSON.stringify(window.prefs)};
    }};
  });
  const act=a=>page.locator('[data-action="'+a+'"]:visible').first().tap();
  const setting=a=>page.locator('[data-mobile6="'+a+'"]');
  const open=key=>page.evaluate(k=>window.openReminder(k),key);
  const back=()=>page.evaluate(()=>window.diaryBack());
  const card=page.locator(".qa-widget-open");
  const sheet=page.locator("#sheet");
  const fit=async()=>assert.ok(await sheet.evaluate(s=>s.scrollWidth<=s.clientWidth+1),"horizontal overflow");
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.locator("#overlay").waitFor({state:"hidden"});
  await page.locator("#paper .hour-slot").first().waitFor();
  await act("menu");await act("tools");await act("widgets");
  await act("widget/Notebook");
  assert.deepEqual(await setting("widgetNotebook").locator("option").allTextContents(),["Choose a notebook page","Workshop"]);
  await setting("widgetNotebook").selectOption("book");
  assert.match(await card.innerText(),/Paint <tile>/);
  assert.equal(await card.locator("tile").count(),0);
  await act("widget/Shopping");
  await setting("widgetShopping").selectOption("foods");
  assert.match(await card.innerText(),/Potatoes/);
  assert.doesNotMatch(await card.innerText(),/Tomatoes/);
  await act("widgetPrivate");
  assert.doesNotMatch(await card.innerText(),/Potatoes/);
  await act("widgetPrivate");
  await act("widget/Countdown");
  await setting("widgetCount").selectOption("1");
  assert.match(await card.innerText(),/Museum visit/);
  await act("alert6/briefing");await act("alert6/evening");await act("alert6/journal");
  await setting("journalAt").fill("20:15");
  await page.waitForFunction(()=>window.prefs.alerts7.journalAt===1215);
  await page.locator(".q7-topics summary").first().tap();
  await setting("mute.appointment").check();
  await page.locator(".q7-topics summary").last().tap();
  await setting("sound.journal").selectOption("soft_chime");
  const options=await page.evaluate(()=>window.prefs.alerts7);
  assert.deepEqual(options.mute,["appointment"]);
  assert.equal(options.sounds.journal,"soft_chime");
  assert.ok(options.briefing && options.evening && options.journal);
  await page.setViewportSize({width:320,height:675});
  await fit();
  await page.reload();
  await page.locator("#overlay").waitFor({state:"hidden"});
  await page.locator("#paper .hour-slot").first().waitFor();
  await open("widgetNotebook");assert.equal(await page.locator("#s6-body").inputValue(),"Paint <tile>");await back();
  await open("widgetShopping");assert.equal(await page.locator("#s6-checks input").count(),3);await back();
  await open("widgetCount");assert.match(await sheet.innerText(),/Museum visit/);await back();
  await open("move.2027-11-10/alert1-1030-30");
  assert.equal(await page.locator("#appointment-time").inputValue(),"10:30");await back();
  await open("snooze.2027-11-10/10:30");await page.locator("#qa-minutes").fill("27");
  await page.locator('[data-tool="custom"]').tap();
  assert.equal(await page.evaluate(()=>window.sent.find(c=>c.tool==="delay").minutes),27);
  await back();
  await open("2027-11-10/journal");
  assert.equal(await page.locator("#s6-day").inputValue(),"2027-11-10");
  assert.deepEqual(errors,[]);
  console.log("Passed widget selections, privacy, mobile reminders, snooze, appointment and journal routes.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
