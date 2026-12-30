// Fictional week, including handwriting and a full Sunday. No device required.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(45000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message)});
  const act=a=>page.locator('[data-action="'+a+'"]:visible').first().tap();
  const shot=async id=>{
    await page.evaluate(()=>document.fonts.ready);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"week12-"+id+".png")});
  };
  await page.addInitScript(()=>{
    const now=+new Date(2027,11,22,21,29);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
    const list=["Send cards","Gift list","Print album","Pack bags","Bake bread","Family","Call home"];
    const entries=[
      ...list.map((text,i)=>({key:"2027-12-"+(20+i)+"/priority",text})),
      {key:"2027-12-22/priority",text:"Call Jo"},
      ...Array.from({length:18},(_,i)=>({key:"2027-12-20/note2",text:"Get stamps "+(i+1)})),
      ...Array.from({length:14},(_,i)=>({key:"2027-12-20/note3",text:"Gifts "+(i+1)})),
      {key:"2027-12-23/18:00",text:"Dinner",duration:60},
      {key:"2027-12-26/05:00",text:"Early walk"},
      {key:"2027-12-26/16:10",text:"Pick up cake"},
      {key:"2027-12-26/16:25",text:"Drive"},
      {key:"2027-12-26/17:15",text:"Family",duration:90},
      {key:"2027-12-26/19:15",text:"Walk",duration:45},
      {key:"2027-12-26/23:59",text:"Alarm",duration:1}
    ].map((r,i)=>({...r,id:String(i+1)}));
    window.DiaryNative={async request(c){
      return {ok:true,entries:structuredClone(entries),prefs:"{}"};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const days=page.locator("#paper .wf-heading .wf-weekday");
  await days.first().waitFor();
  await page.evaluate(()=>document.fonts.ready);
  const font=()=>days.first().evaluate(el=>getComputedStyle(el).font);
  const type=await font();
  assert.match(type,/Barlow Condensed/);
  assert.deepEqual(await days.allTextContents(),["MONDAY","TUESDAY","WEDNESDAY","THURSDAY"]);
  assert.equal(await page.locator("#paper .wf-heading .wf-fold").textContent(),"22");
  assert.equal(await page.locator("#paper .wf-current .wf-label").evaluate(el=>getComputedStyle(el).fontStyle),"italic");
  const chips=()=>page.locator("#paper .wf-focus rect").count();
  assert.equal(await chips(),1);
  assert.equal(await page.locator("#paper .wf-current .wf-focus rect,#paper .wf-focus.wf-current rect").count(),1);
  assert.equal(await page.locator("#paper .wf-focus:not(.wf-current) .wf-label").first().evaluate(el=>getComputedStyle(el).fontStyle),"normal");
  await shot("portrait");
  await act("tab/1");
  assert.deepEqual(await days.allTextContents(),["FRIDAY","SATURDAY","SUNDAY"]);
  assert.equal(await font(),type);
  assert.ok(await page.locator("#paper .holiday.public").count());
  assert.equal(await chips(),0);
  await shot("weekend");
  await page.setViewportSize({width:806,height:393});
  await page.locator("#paper .wf-book").waitFor();
  assert.equal(await days.count(),7);
  assert.equal(await page.locator("#paper .wf-calendar").count(),2);
  assert.equal(await page.locator("#paper .wf-book").textContent(),"Week51");
  await page.evaluate(()=>document.fonts.ready);
  const calendars=await page.locator("#paper .wf-calendar").evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect()));
  const title=await page.locator("#paper .wf-calendar-title").boundingBox();
  const book=await page.locator("#paper .wf-book").boundingBox();
  assert.ok(Math.abs(title.x+title.width/2-(calendars[0].left+calendars[1].right)/2)<1);
  assert.ok(title.x+title.width<book.x && book.y+book.height<calendars[1].top);
  assert.equal(await page.locator("#paper .wf-label").count(),7);
  const slots=await page.locator("#paper .grid-slot").evaluateAll(all=>all.map(el=>{
    const r=el.getBoundingClientRect();
    return [(el.dataset.anchor||el.dataset.action).slice(5,15),r.width,r.top];
  }));
  const widths=new Map(slots.map(([day,width])=>[day,width]));
  assert.equal(widths.size,6);
  assert.equal(await page.locator(".sunday-strip .wf-heading").textContent().then(t=>t.startsWith("SUNDAY")),true);
  const sunday=page.locator(".sunday-column");
  assert.deepEqual(await sunday.evaluateAll(columns=>columns.map(col=>col.querySelectorAll(".sunday-slot").length)),[6,6,6,6]);
  assert.deepEqual(await sunday.locator(".sunday-civil").allTextContents(),
    ["12 pm","1 pm","2 pm","3 pm","4 pm","5 pm","6 pm","7 pm","8 pm","9 pm","10 pm","11 pm"]);
  assert.equal(await sunday.locator(".sunday-time").evaluateAll(nodes=>nodes.filter(n=>n.textContent==="30").length),12);
  assert.ok(Math.max(...widths.values())-Math.min(...widths.values())<.1);
  const lists=page.locator("#paper .list-scroll:visible");
  assert.equal(await lists.count(),2);
  assert.ok(await lists.evaluateAll(els=>els.every(el=>el.scrollHeight>el.clientHeight)));
  assert.equal(await chips(),1);
  await shot("spread");
  await lists.last().evaluate(el=>el.scrollTop=el.scrollHeight);
  assert.equal(await lists.first().evaluate(el=>el.scrollTop),0);
  assert.ok(await lists.last().evaluate(el=>el.scrollTop)>0);
  await page.emulateMedia({colorScheme:"dark"});
  await shot("dark");
  await act("edit/2027-12-26/priority");
  await page.locator("#sheet .edit-item").first().waitFor();
  assert.match(await page.innerText("#sheet"),/Call home/);
  assert.match(await page.innerText("#sheet"),/Focus/);
  await page.evaluate(()=>window.diaryBack());
  await act("edit/2027-12-26/19:15");
  assert.equal(await page.locator('#sheet input[aria-label="Entry"]').inputValue(),"Walk");
  assert.equal(await page.inputValue("#appointment-time"),"19:15");
  await page.evaluate(()=>window.diaryBack());
  await act("edit/2027-12-26/23:59");
  assert.equal(await page.inputValue("#appointment-time"),"23:59");
  await page.evaluate(()=>window.diaryBack());
  await act("edit/2027-12-26/14:30");
  assert.equal(await page.inputValue("#appointment-time"),"14:30");
  await page.evaluate(()=>window.diaryBack());
  await sunday.locator('.sunday-event[data-action="dayView/2027-12-26"]').tap();
  for(const minute of ["16:10","16:25"])assert.equal(await page.locator('[data-slot="2027-12-26/'+minute+'"] .q5-planned').count(),1);
  await page.evaluate(()=>window.diaryBack());
  for(let n=0;n<6&&await page.locator('[data-action="earlierHours"]').count();n++)await act("earlierHours");
  assert.equal(await sunday.locator(".sunday-civil").first().textContent(),"5 am");
  await act("edit/2027-12-26/05:00");
  assert.equal(await page.inputValue("#appointment-time"),"05:00");
  assert.deepEqual(errors,[]);
  console.log("Passed Weekfold headers, Sunday appointments, landscape calendars and scrollable weekly lists.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
