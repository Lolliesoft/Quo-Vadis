// Fictional diary records. Test both gesture input and precise, keyboard-friendly alternatives.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(9000);
  page.setDefaultNavigationTimeout(30000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message);});
  const el=s=>page.locator(s).first();
  const tap=s=>el(s).tap();
  const act=a=>tap('[data-action="'+a+'"]:visible');
  const back=()=>page.evaluate(()=>window.diaryBack());
  const command=()=>page.evaluate(()=>window.commands.filter(c=>["save","convert","calendarChanges"].includes(c.op)).at(-1));
  const shot=async id=>{
    assert.ok(await el("#sheet").evaluate(s=>s.clientWidth>=s.scrollWidth-1));
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"schedule9-"+id+".png")});
  };
  await page.addInitScript(()=>{
    const now=+new Date(2028,10,8,9,5);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
    const items=[
      {key:"2028-11-08/09:00",text:"Stand-up",duration:60,detail:{category:"Work"}},
      {key:"2028-11-08/09:30",text:"Studio",duration:90,detail:{category:"Creative"}},
      {key:"2028-11-08/12:00",text:"Lunch",duration:60,detail:{category:"Family"}},
      {key:"2028-11-08/14:00",text:"Workshop",duration:210,detail:{category:"Work"}},
      {key:"2028-11-07/10:00",text:"Swim",duration:60,detail:{category:"Fitness"}},
      {key:"2028-11-06/note2",text:"Book flights"},
      {key:"2028-11-06/note2",text:"Packed",done:true},
      {key:"2028-11-07/11:30",text:"Secret",detail:{private:true}},
      {key:"2028-11-09/11:00",text:"Choir",repeat:"Weekly"},
      {key:"2027-11-10/16:00",text:"Market"},
      {key:"2027-11-08/priority",text:"Bike tune-up"},
      {key:"2028-11-10/09:00",text:"Interview",calendarUid:"android:20:200",duration:45,
        detail:{calendarId:"2",calendarText:"Interview",calendarKey:"2028-11-10/09:00",calendarLocation:"London",location:"London",calendarDuration:45}}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    window.commands=[];
    window.DiaryNative={async request(c){
      window.commands.push(c);
      if(c.op==="calendar")return {ok:true,calendars:[{name:"Studio",id:"2"}],events:[
        {calendarId:"2",uid:"android:20:200",key:"2028-11-10/09:00",text:"Interview",duration:90,location:"Ottawa"},
        {calendarId:"2",uid:"android:23:400",key:"2028-11-10/10:15",text:"Overlap",duration:30}
      ]};
      if(c.op==="save"||c.op==="convert"){
        const original=items.find(r=>r.id===c.id);
        original.key=c.dest;
        original.duration=c.duration||original.duration;
      }
      return {ok:true,entries:structuredClone(items),prefs:"{}"};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await el(".s9-busy-day").waitFor();
  await act("menu");await act("balance9");await shot("balance");
  const balance=await page.innerText("#sheet");
  assert.match(balance,/8 h 45 min booked/);
  assert.match(balance,/Busy/);
  assert.match(balance,/Creative/);
  await back();await act("lastyear9");await shot("history");
  assert.match(await page.innerText("#sheet"),/Market/);
  assert.doesNotMatch(await page.innerText("#sheet"),/Secret/);
  await back();await act("schedule9");await shot("move");
  assert.equal(await page.locator("#s9-tray [data-row9]").count(),1);
  const event=t=>'.s9-event[aria-label^="'+t+'"]';
  const box=async q=>el(q).boundingBox();
  const a=await box(event("Stand-up")),b=await box(event("Studio"));
  assert.ok(a.x+a.width<=b.x+1&&a.y+a.height>b.y);
  assert.ok(await el(event("Private")).isDisabled());
  assert.ok(await el(event("Choir")).isDisabled());
  const drag=async (x,y,dx,dy)=>{
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:8});await page.mouse.up();
  };
  const swim=await box(event("Swim"));
  const session=await page.context().newCDPSession(page);
  const touch=(type,delta)=>session.send("Input.dispatchTouchEvent",{
    type,touchPoints:type==="touchEnd"?[]:[{x:swim.x+24,y:swim.y+swim.height-5+delta}]
  });
  await touch("touchStart",0);await touch("touchMove",12);await touch("touchMove",25);await touch("touchEnd");
  assert.equal((await command()).duration,75);
  assert.equal((await command()).dest,"2028-11-07/10:00");
  await act("menu");await act("schedule9");
  const block=await box(event("Swim"));
  await drag(block.x+16,block.y+15,(await box(".s9-col")).width,-100);
  await shot("conflict");
  assert.equal(await page.locator(".s9-conflict [value=keep]").count(),0);
  await tap('.s9-conflict [value="17:30"]');
  await page.waitForFunction(()=>window.commands.some(c=>c.dest==="2028-11-08/17:30"));
  assert.equal((await command()).allowOverlap,false);
  await act("menu");await act("schedule9");await tap(event("Swim"));await shot("precise");
  await el(".s9-precise [name=day]").fill("2028-11-15");
  await el(".s9-precise [name=start]").selectOption("15:00");
  await el(".s9-precise [name=end]").selectOption("16:30");
  await tap(".s9-precise [value=save]");
  await page.waitForFunction(()=>window.commands.some(c=>c.dest==="2028-11-15/15:00"));
  assert.equal((await command()).duration,90);
  await act("today");await act("menu");await act("schedule9");
  await el(".s9-scroll").evaluate(e=>{e.scrollLeft=0;e.scrollTop=375;});
  const t=await box("#s9-tray [data-row9]");
  const col=await box('[data-col9="2028-11-06"]');
  await drag(t.x+10,t.y+10,col.x+80-t.x-10,col.y+600-t.y-10);
  assert.equal((await command()).op,"convert");
  assert.equal((await command()).dest,"2028-11-06/11:00");
  await act("menu");await act("tools");await act("calendar");await act("calendar7");
  await tap("#p7-range button");await tap(".p7-source");await tap("#p7-compare");
  const preview=await page.innerText("#sheet");
  assert.match(preview,/London/);assert.match(preview,/Ottawa/);assert.match(preview,/Time occupied/);
  await tap("[data-change7]:enabled");await tap("#p7-apply");
  assert.equal((await command()).items[0].duration,90);
  assert.equal((await command()).items[0].location,"Ottawa");
  await act("menu");await act("schedule9");
  await el(".s9-scroll").evaluate(e=>{e.scrollLeft=0;e.scrollTop=375;});
  const flights=await box(event("Book flights")), arrow=await box('[data-week9="1"]');
  await page.mouse.move(flights.x+30,flights.y+8);await page.mouse.down();
  await page.mouse.move(arrow.x+16,arrow.y+10,{steps:8});
  await el('[data-col9="2028-11-13"]').waitFor();
  const monday=await box('[data-col9="2028-11-13"]');
  await page.mouse.move(monday.x+52,monday.y+700+8,{steps:8});await page.mouse.up();
  assert.equal((await command()).dest,"2028-11-13/12:00");
  await page.setViewportSize({width:320,height:650});
  await act("menu");await act("schedule9");await shot("narrow");
  await back();await back();
  await page.setViewportSize({width:760,height:360});
  await page.emulateMedia({colorScheme:"dark"});
  await act("menu");await act("schedule9");await shot("landscape");
  assert.ok(await el(".s9-scroll").evaluate(e=>e.clientHeight>=190));
  assert.deepEqual(errors,[]);
  console.log("Passed drag, resize, task conversion, lanes, open-time suggestions, busy days, balance, earlier years and calendar metadata.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
