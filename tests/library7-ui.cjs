// Real PlanMyWeek panels backed by a disposable diary. No USB device or personal data.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");
async function exercise(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(11000);
  page.setDefaultNavigationTimeout(30000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  await page.addInitScript(()=>{
    const now=+new Date(2029,1,13,11,15);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]))} static now(){return now}};
    const entries=[{id:"1",key:"2029-02-12/priority",text:"Order seeds"}];
    const start={scheme:3,cover:8,archives:{2027:1,2028:3},diaryCovers:{
      2027:{cover:1,six:{name:"My first diary",stitch:"Contrast",grain:"Basket weave",metal:"Silver"}},
      2028:{cover:3,six:{name:"R. Ellis",stitch:"Tonal",grain:"Suede",ribbon:"Plum"}}
    },six:{name:"R. Ellis",grain:"Calfskin",ribbon:"Gold"}};
    window.DiaryNative={async request(c){
      if(c.op==="prefs") localStorage.prefs=c.prefs;
      if(c.op==="privacySettings")return {ok:true,available:true,locked:!!c.journal};
      if(c.op==="storageInfo")return {ok:true,bytes:2500000,available:8500000000};
      return {ok:true,entries,prefs:localStorage.prefs||JSON.stringify(start)};
    }};
  });
  const tap=id=>page.locator('[data-action="'+id+'"]:visible').first().tap();
  const shot=async name=>{
    assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+2),"overflow "+name);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"7-"+name+".png")});
  };
  const close=()=>page.locator("#overlay").waitFor({state:"hidden"});
  const settings=()=>page.evaluate(()=>JSON.parse(localStorage.prefs));
  const menu=async id=>{await close();await tap("menu");await tap(id);};
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await menu("sticky7");await page.fill("#l7-body","Seedlings for the community garden");
  await page.locator('[name=sticker][value="4"]').check();await shot("sticky");
  await tap("slip7/copy");await close();assert.equal((await settings()).pages[0].body,"Seedlings for the community garden");
  await tap("sticky7");await tap("slip7/move");await close();
  const moved=Object.values((await settings()).paper7.notes);
  assert.equal(moved.length,1);
  assert.equal(moved[0].week,"2029-02-19");
  assert.equal(moved[0].sticker,4);
  await menu("custom7");await page.fill("#l7-name","Lagoon");await tap("addColour7");
  await page.waitForSelector('[data-action="apply7/0"]');
  await page.fill("#l7-label","Garden week");await tap("addMark7");
  await page.waitForSelector('[data-action="mark7/0"]');await shot("colours");
  assert.equal((await settings()).paper7.active,"Lagoon");
  await page.reload(); await menu("shelf7");await shot("shelf");
  assert.equal(await page.locator(".l7-volume").count(),3);
  assert.equal(await page.locator('[data-action="volume7/2027"] em').innerText(),"My first diary");
  await tap("volume7/2027");await tap("keepsake7/2027");
  assert.equal(await page.locator('[data-action="pdfoption/period/Full"]').getAttribute("aria-pressed"),"true");
  await page.reload();await menu("reading7");await close();
  assert.ok(await page.locator("#l7-reader").evaluate(e=>e.scrollWidth>e.clientWidth&&e.scrollHeight>e.clientHeight));
  await tap("reading7");assert.equal(await page.locator("#l7-reader").count(),0);
  await menu("privacy7");await page.check("#l7-lock");await tap("protect7");await close();
  assert.ok(await page.evaluate(()=>window.DiaryJournalLocked));
  await menu("transfer7");await shot("transfer");await tap("transfer7/send");await tap("transfer7/write");
  await page.getByText("Copy verified").first().waitFor();
  await page.reload();await page.setViewportSize({width:320,height:700});await menu("shelf7");await shot("small");
  await page.setViewportSize({width:844,height:390});await shot("wide");
  // Android 13's stock WebView can predate light-dark() and color-mix().
  await page.addInitScript(()=>{
    const supports=CSS.supports.bind(CSS);
    CSS.supports=(...args)=>args.join("").includes("light-dark(")?false:supports(...args);
  });
  await page.emulateMedia({colorScheme:"dark"});
  await page.reload();
  await menu("shelf7");
  assert.equal(await page.locator("html").getAttribute("data-classic"),"night");
  assert.equal(await page.locator("html").evaluate(root=>getComputedStyle(root).getPropertyValue("--q-paper").trim()),"#211e25");
  assert.notEqual(await page.locator("#sheet").evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(0, 0, 0, 0)");
  assert.deepEqual(errors,[]);
  console.log("Passed sticky notes, stickers, colours, ribbons, archived covers, PDF selection, reader, privacy and transfer screens.");
}
(async()=>{const browser=await chromium.launch({channel:"chrome",headless:true});try{await exercise(browser)}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
