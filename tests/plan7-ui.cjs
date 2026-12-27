// Headless phone simulation with a fictional week and read-only phone calendar.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
async function test(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(18000);
  page.setDefaultNavigationTimeout(45000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,10);
    window.Date=class extends Date{
      constructor(...args){super(...(args.length?args:[now]));}
      static now(){return now;}
    };
    const entries=[
      {key:"2027-11-08/priority",text:"Order cake",done:true},
      {key:"2027-11-08/note2",text:"Dry cleaning"},
      {key:"2027-11-08/note3",text:"Sketch design"},
      {key:"2027-11-09/priority",text:"Theo",eventKind:"Birthday",detail:{originYear:1987}},
      {key:"2027-11-10/09:00",text:"Swim",duration:60,detail:{category:"Health"}},
      {key:"2027-11-10/12:00",text:"Hike",calendarUid:"android:20:100",detail:{calendarId:"2",calendarKey:"2027-11-10/12:00",calendarText:"Hike"}},
      {key:"2027-11-10/13:00",text:"Shop",calendarUid:"android:21:300",detail:{calendarId:"2",calendarKey:"2027-11-10/13:00",calendarText:"Shop"}},
      {key:"2027-11-10/17:00",text:"Edited",calendarUid:"android:55:100",detail:{calendarId:"2",calendarKey:"2027-11-10/17:00",calendarText:"Lunch"}}
    ].map((row,i)=>({id:String(1+i),done:false,carried:false,...row}));
    window.sent=[];
    window.DiaryNative={async request(c){
      window.sent.push(c);
      if(c.op==="prefs")sessionStorage.prefs=c.prefs;
      if(c.op==="calendar")return {ok:true,skipped:window.omitted?1:0,calendars:[{name:"Home",id:"2"},{name:"Work",id:"7"}],events:[
        {calendarId:"2",uid:"android:20:200",key:"2027-11-10/11:00",text:"Cycle"},
        {calendarId:"2",uid:"android:22:450",key:"2027-11-10/19:00",text:"Dinner"},
        {calendarId:"2",uid:"android:55:100",key:"2027-11-10/17:00",text:"Picnic"},
        {calendarId:"7",uid:"android:90:200",key:"2027-11-10/17:15",text:"Ignore this"}
      ]};
      return {ok:true,entries,prefs:sessionStorage.prefs||JSON.stringify({pages:[
        {id:"j1",day:"2027-11-09",kind:"journal",body:"My day"},
        {id:"j2",day:"2027-11-10",kind:"journal",body:"Deleted",deleted:now}
      ]})};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const act=name=>page.locator('[data-action="'+name+'"]:visible').first().tap();
  const click=k=>page.locator(k).first().tap();
  const cmd=op=>page.evaluate(op=>window.sent.filter(c=>c.op===op).at(-1),op);
  const back=()=>page.evaluate(()=>window.diaryBack());
  const shot=async k=>{
    assert.ok(await page.locator("#sheet").evaluate(el=>el.clientWidth>=el.scrollWidth-1),"overflow "+k);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"plan7-"+k+".png")});
  };
  await act("menu");await act("glance7");await shot("glance");
  assert.deepEqual(await page.locator(".p7-grid b").allTextContents(),["4","1 / 1","0 / 1","0","1","1"]);
  await page.fill("#p7-goals input:first-of-type >> nth=0","Finish shelf");
  await click("#p7-goals button");
  assert.deepEqual(JSON.parse((await cmd("prefs")).prefs).plan7.goals["2027-11-08"],["Finish shelf","",""]);
  await click(".p7-grid button:last-child");
  assert.match(await page.innerText("#sheet"),/Age 40/);
  await back();await back();await page.evaluate(()=>window.DiaryJournalLocked=true);await act("glance7");
  assert.doesNotMatch(await page.innerText("#sheet"),/Days journalled/);
  await page.evaluate(()=>window.DiaryJournalLocked=false);await act("free7");
  await page.fill("#p7-title","Music");
  await page.selectOption("#p7-prep","15");await page.selectOption("#p7-travel","15");
  await click("#p7-search button");
  assert.ok(!(await page.locator(".p7-times button").allTextContents()).includes("08:30"));
  await page.locator(".p7-times button").getByText("10:15",{exact:true}).tap();
  await shot("time");await click("#p7-confirm");
  const booking=await cmd("freeBooking");
  assert.equal(booking.key,"2027-11-10/10:15");
  assert.equal(booking.prepMinutes,15);assert.equal(booking.travelMinutes,15);
  await act("menu");await act("weeklyReview");await page.selectOption("[data-review='0']","carry");
  await page.fill("#p7-later","2027-12-03");await page.locator("#p7-later").blur();await act("q5/confirm");
  await act("q5/apply");assert.equal((await cmd("review")).dest,"2027-11-29");
  await act("today");await act("menu");await act("quickAdd");
  await page.fill("#qa-add textarea","Dentist next Thursday at 10:30 am for one hour. Remind me the day before.");
  await click("#p7-interpret");await shot("quick");
  assert.equal(await page.inputValue("#qa-add textarea"),"Dentist");
  assert.equal(await page.inputValue("#qa-time"),"10:30");
  await click("#qa-add .save");
  const save=await cmd("save");
  assert.equal(save.key,"2027-11-11/10:30");
  assert.deepEqual(save.detail.alerts,[1440]);assert.equal(save.duration,60);
  await act("menu");await act("quickAdd");
  await page.fill("#qa-add textarea","Dinner tomorrow at 7");
  await click("#p7-interpret");
  assert.ok(await page.locator("#qa-add .save").isDisabled());
  await click("#p7-restore");assert.equal(await page.inputValue("#qa-add textarea"),"Dinner tomorrow at 7");await back();
  await act("dayView/2027-11-10");await act("edit/2027-11-10/09:00");await click(".p7-editor summary");
  await page.fill("#p7-date","2027-11-17");await click("#p7-pick");
  await click("#p7-copy");assert.deepEqual((await cmd("copyDates")).tasks,["2027-11-17"]);
  await act("today");
  await act("menu");await act("tools");await act("calendar");await act("calendar7");await click("#p7-range button");
  await click(".p7-source");await click("#p7-compare");await shot("calendar");
  const preview=await page.innerText("#sheet");
  assert.match(preview,/Keep local changes/);assert.doesNotMatch(preview,/Ignore this/);
  assert.equal(await page.locator("[data-change7]:checked").count(),0);
  for(const el of await page.locator("[data-change7]:enabled").all())await el.check();
  await click("#p7-apply");
  assert.deepEqual((await cmd("calendarChanges")).items.map(it=>it.action).sort(),["add","remove","update"]);
  await page.evaluate(()=>window.omitted=true);
  await act("menu");await act("tools");await act("calendar");await act("calendar7");await click("#p7-range button");
  await click(".p7-source");await click("#p7-compare");
  assert.match(await page.innerText("#sheet"),/Incomplete source/);
  assert.equal(await page.locator("[data-change7]:enabled").count(),2);
  await back();await back();await back();await back();
  await act("menu");await act("yearLayers7");await shot("layers");
  await page.fill("#p7-name","Milestone");await page.fill("#p7-day","2027-11-21");
  await click("#p7-custom button");await click("#p7-year-open");
  assert.ok(await page.locator(".p7-marks").count()>=3);
  await act("yearLayers7");await page.locator("[data-layer7=birthday]").uncheck();await back();
  assert.equal(await page.locator(".p7-marks").count(),2);
  await act("date/2027-11-10");
  assert.deepEqual(errors,[]);
  console.log("Passed weekly goals and totals, birthdays, free time, review destination, natural quick add, copy dates, calendar checks and year layers.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
