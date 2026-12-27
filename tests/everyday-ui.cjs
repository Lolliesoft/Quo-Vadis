// Exercise real 6.6 panels on a synthetic phone, including a year boundary.
const {chromium}=require("playwright-core");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
async function run(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8500);
  page.setDefaultNavigationTimeout(30000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const now=+new Date(2027,11,29,10,22);
    window.Date=class extends Date{
      constructor(...args){super(...(args.length?args:[now]));}
      static now(){return now;}
    };
    const entries=[
      {key:"2027-12-29/10:00",id:"1",text:"School run",duration:15,detail:{category:"School"}},
      {key:"2027-12-29/10:15",id:"2",text:"Meeting",duration:15,detail:{category:"Work"}},
      {key:"2027-12-29/priority",id:"3",text:"Call florist"},
      {key:"2027-12-27/note2",id:"4",text:"Get milk"},
      {key:"2027-12-27/note3",id:"5",text:"Park entrance"}
    ];
    window.sent=[];
    window.DiaryNative={async request(c){
      window.sent.push(c);
      if(c.op==="prefs")localStorage.layout=c.prefs;
      if(c.op==="save"||c.op==="pin")Object.assign(entries.find(e=>e.id===c.id),c);
      return {ok:true,prefs:localStorage.layout||JSON.stringify({scheme:3,haptics:true}),entries:structuredClone(entries)};
    }};
  });
  const target=a=>page.locator('[data-action="'+a+'"]:visible').first();
  const tap=a=>target(a).tap();
  const still=()=>page.locator("#overlay").waitFor({state:"hidden"});
  const back=()=>page.evaluate(()=>window.diaryBack());
  const pic=async name=>{
    assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+2),"overflow "+name);
    if(process.env.DIARY_CAPTURES) await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"daily-"+name+".png")});
  };
  const first=()=>page.locator("#paper .hour-slot").first().getAttribute("data-action");
  const saveLayout=async()=>{
    await page.locator("#pm-layout [type=submit]").tap();
    await still();
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await still();
  assert.match(await first(),/10:00$/);
  await pic("week");
  assert.equal(await page.locator(".pm-category").count(),2);
  const booked=target("edit/2027-12-29/10:00");
  assert.match(await booked.getAttribute("aria-label"),/School.*School run/);
  await tap("dayView/2027-12-29");
  assert.equal(await page.locator(".pm-cat small").first().innerText(),"School");
  await pic("day");await back();
  const longPress=async el=>{
    await el.scrollIntoViewIfNeeded();
    const r=await el.boundingBox();
    await page.mouse.move(r.x+r.width*.5,r.y+r.height*.5);
    await page.mouse.down();
    await page.waitForTimeout(485);
    await page.mouse.up();
    await target("hold/edit").waitFor();
    await page.waitForTimeout(430);
  };
  await longPress(booked);
  await pic("held");await tap("hold/done");await still();
  assert.ok(await page.evaluate(()=>window.sent.some(c=>c.op==="haptic"&&c.kind==="done")));
  await longPress(target("openNote/2027-12-27/note3/5"));
  await tap("hold/pin");await still();
  assert.ok(await page.evaluate(()=>window.sent.some(c=>c.op==="pin"&&c.pinned&&c.id==="5")));
  await tap("menu");await pic("menu");
  const write=page.locator(".pm-group").filter({has:page.locator("summary",{hasText:"Write"})});
  await write.locator("summary").tap();
  await page.waitForFunction(()=>localStorage.collapsedGroups?.includes("Write"));
  await back();await still();
  await tap("menu");assert.equal(await write.evaluate(el=>el.open),false);
  await page.locator(".pm-group summary").filter({hasText:"Write"}).tap();
  await tap("diaryLayout");await pic("options");
  await page.locator("[data-layout='pref66/followClock']").uncheck();
  await page.locator("[data-layout='pref66/weekendShade']").check();
  await page.locator("[data-layout='pref66/openingCover']").check();
  await page.selectOption("#pm-layout [name=startHour]","7");
  await page.selectOption("#pm-layout [name=visibleHours]","4");
  await saveLayout();
  assert.match(await first(),/07:00$/);
  assert.equal(await page.locator(".hour-slot").count(),33); // Includes the adjacent quarter-hour booking.
  await tap("jumpDate");await pic("jump");
  await page.locator("#pm-jump [name=date]").fill("2028-01-01");
  await page.locator("#pm-jump [type=submit]").tap();
  await target("dayView/2028-01-01").waitFor();
  assert.equal(await page.locator('rect[fill*="pm-weekend"]').count(),2);
  await tap("nextWeek");
  assert.ok(await page.evaluate(()=>window.sent.some(c=>c.op==="haptic"&&c.kind==="page")));
  await tap("jumpDate");await tap("now66");await still();
  assert.match(await first(),/10:00$/);
  await page.reload();await still();
  await page.evaluate(()=>window.diaryCover());
  await page.locator(".pm-opening").waitFor();
  await pic("cover");await back();await still();
  await page.evaluate(()=>window.diaryCover());await still();
  await page.setViewportSize({width:320,height:635});await page.emulateMedia({colorScheme:"dark"});
  await tap("menu");await tap("about");
  for(const key of ["aboutTerms","aboutPrivacy","aboutHelp"]){
    await tap(key);await pic(key);
    assert.equal(await page.locator("#sheet .pm-answer[open]").count(),1);
    await back();
  }
  await back();await tap("diaryLayout");await pic("narrow");await back();
  await tap("themes");
  for(const mode of ["Light","Dark"]){
    await tap("mode/"+mode);
    for(let n=0;n<12;n++){
      await tap("scheme/"+n);
      assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+2));
      assert.equal(await page.locator('#sheet path[d="undefined"]').count(),0);
    }
  }
  await tap("return");await still();
  await page.setViewportSize({width:844,height:390});
  await page.waitForTimeout(150);
  assert.equal(await page.locator('[data-action^="writeNow/"]:visible').count(),0);
  assert.deepEqual(errors,[]);
  console.log("Passed layout, cover, date jump, time, hold, category labels, menu groups, haptics, help, 12 schemes in light and dark.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
