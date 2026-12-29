// Synthetic diary only. The same editor runs inside Android and WebView2.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

async function check(browser){
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(45000);
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,16,0);
    window.Date=class extends Date{constructor(...args){super(...args.length?args:[now]);}static now(){return now;}};
    const entries=[
      {id:"1",key:"2027-11-10/16:10",duration:60,text:"An appointment title that needs to wrap across several lines",priority:true},
      {id:"2",key:"2027-11-03/17:17",duration:27,repeat:"Weekly",text:"Train"},
      {id:"3",key:"2027-11-09/17:30",duration:60,text:"ADIRONDACK THUNDER"},
      {id:"4",key:"2027-11-08/17:30",duration:75,text:"Otonabee Wolves",done:true}
    ];
    window.sent=[];
    window.DiaryNative={async request(c){
      window.sent.push(c);
      return {ok:true,entries,prefs:JSON.stringify({mode:"Dark"})};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.locator("#paper .hour-slot").first().waitFor();
  for(const [width,height] of [[360,800],[806,393],[1440,900]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(n=>document.querySelectorAll("#paper .wf-calendar").length===n,width>height?2:0);
    const title=page.locator(".appointment-title").filter({hasText:"ADIRONDACK THUNDER"}).locator(".hand");
    assert.deepEqual(await title.allTextContents(),["ADIRONDACK","THUNDER"]);
    assert.equal(await page.locator('.time-label').evaluateAll(nodes=>new Set(nodes.map(n=>n.getBoundingClientRect().y)).size===nodes.length),true);
    assert.equal(await page.locator('.booked-slot[data-action="edit/2027-11-10/16:10"]').count(),1);
    assert.equal(await page.locator('.booked-slot[data-action="edit/2027-11-10/17:17"]').count(),1);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"wrapped-"+width+".png")});
  }
  await page.setViewportSize({width:360,height:800});
  await page.locator(".writing-shortcuts").waitFor();
  const open=key=>page.evaluate(k=>window.openReminder(k),key);
  const fit=async()=>assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1),"Editor overflow");
  const tap=q=>page.locator(q).first().tap();
  const saved=()=>page.evaluate(()=>window.sent.filter(c=>c.op==="save").at(-1));
  await open("move.2027-11-10/16:10");
  assert.equal(await page.locator('.appointment-entry').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true);
  assert.equal(await page.inputValue("#appointment-time"),"16:10");
  assert.equal(await page.inputValue("#q6-end"),"17:10");
  assert.equal(await page.inputValue('[aria-label="Start hour"]'),"04");
  if(process.env.DIARY_CAPTURES){
    await page.locator("#sheet").evaluate(e=>e.scrollTop=0);
    await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"custom-time.png")});
  }
  await fit();
  await tap('[data-minute="15"]');
  assert.equal(await page.inputValue("#appointment-time"),"16:15");
  await tap('[data-minute="10"]');
  await page.fill('[aria-label="Start minute"]',"13");
  assert.equal(await page.inputValue("#q6-end"),"17:13");
  await tap('[data-period="AM"]');
  assert.equal(await page.inputValue("#appointment-time"),"");
  await tap('[data-period="PM"]');
  await page.selectOption("#q6-end","17:00");
  await tap("#sheet .save");
  assert.equal((await saved()).dest,"2027-11-10/16:13");
  assert.equal((await saved()).duration,47);
  await tap('[data-action="dayView/2027-11-10"]');
  assert.equal(await page.locator(".q5-slot").count(),78);
  assert.equal(await page.locator('[data-slot="2027-11-10/17:17"] .q5-planned>small').innerText(),"– 17:44");
  assert.ok(await page.locator('[data-slot="2027-11-10/16:10"] span').evaluate(s=>s.scrollHeight<=s.clientHeight+1));
  await tap('[data-slot="2027-11-10/17:17"] .q5-planned');
  assert.equal(await page.inputValue("#q5-duration"),"27");
  await page.selectOption("#appointment-time","23:45");
  await page.fill('[aria-label="Start minute"]',"59");
  assert.equal(await page.inputValue("#q6-end"),"24:00");
  assert.equal(await page.inputValue("#q5-duration"),"1");
  await page.evaluate(()=>window.diaryBack());
  await open("quick");
  await page.fill("#qa-add textarea","Workshop tomorrow at 4:10 pm for 37 minutes");
  await tap("#p7-interpret");
  assert.equal(await page.inputValue("#qa-time"),"16:10");
  await page.setViewportSize({width:320,height:720});
  await fit();
  await tap("#qa-add .save");
  assert.equal((await saved()).key,"2027-11-11/16:10");
  assert.equal((await saved()).duration,37);
  assert.equal(await page.evaluate(()=>Day12.parse("Workshop tomorrow at 4:10 pm").key),"2027-11-11/16:10");
  assert.deepEqual(errors,[]);
  console.log("Passed minute entry, meridian validation, recurrence, Day view, midnight, wrapping and Quick add.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await check(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
