// Exercise the packaged pages using isolated sample entries and a fixed local time.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message);});
  const target=a=>page.locator('[data-action="'+a+'"]:visible').first();
  const tap=a=>target(a).tap();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const shot=async k=>{ if(process.env.DIARY_CAPTURES) await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"plan-"+k+".png")}); };
  const cmd=()=>page.evaluate(()=>window.commands.at(-1));
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,20);
    window.Date=class extends Date {
      constructor(...args){super(...(args.length?args:[now]));}
      static now(){return now;}
    };
    const entries=[
      {key:"2027-11-08/note2",text:"Pick up dry cleaning",repeat:"Weekly"},
      {key:"2027-11-08/note3",text:"Dining room colours"},
      {key:"2027-11-09/priority",text:"Order cake",priority:true},
      {key:"2027-11-10/priority",text:"Send proofs",priority:true,repeat:"Daily"},
      {key:"2027-11-10/11:00",text:"Haircut",duration:60},
      {key:"2027-11-10/12:00",text:"Lunch with Jo"},
      {key:"2027-11-09/priority",text:"Kingston",span:3,eventKind:"Event"},
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    window.commands=[];
    window.DiaryNative={async request(c){
      window.commands.push(c);
      if(c.op==="prefs") window.prefs=c.prefs;
      if(c.op==="save"&&c.dest) entries.find(r=>r.id===c.id).key=c.dest;
      return {ok:true,entries,prefs:window.prefs||"{}"};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.evaluate(()=>document.fonts.ready);
  await target("dayView/2027-11-10").waitFor();
  await shot("week");
  assert.equal(await page.locator(".q5-now").count(),1);
  assert.equal(await page.locator(".q5-duration").count(),1);
  await tap("menu");await tap("weeklyReview");await shot("review");
  assert.equal(await page.locator(".q5-choice").first().evaluate(el=>getComputedStyle(el).display),"flex");
  await page.locator("#q5-reminder").selectOption("sun18");
  assert.equal(JSON.parse((await cmd()).prefs).reviewTime,"sun18");
  const choices=page.locator("[data-review]");
  await choices.first().selectOption("done");
  await choices.last().selectOption("carry");
  await tap("q5/confirm");await tap("q5/apply");
  assert.equal((await cmd()).op,"review");
  assert.equal((await cmd()).selection.length,2);
  await tap("today");
  await tap("dayView/2027-11-10");await shot("day");
  const grip=page.locator("[data-grip]").first();
  await page.locator(".q5-hours").evaluate(el=>el.scrollTop=46*23);
  const pos=await grip.boundingBox();
  await page.mouse.move(pos.x+12,pos.y+20);await page.mouse.down();
  await page.mouse.move(pos.x+12,pos.y+20+46*6,{steps:6});await page.mouse.up();
  assert.equal((await cmd()).dest,"2027-11-10/12:30");
  await back();
  const moved=await target("edit/2027-11-10/12:30").boundingBox();
  await page.mouse.move(moved.x+30,moved.y+5);await page.mouse.down();
  await page.waitForTimeout(440);await page.mouse.move(moved.x+30,moved.y+5-moved.height*2,{steps:6});await page.mouse.up();
  await page.locator(".q6-dialog [value=keep]").tap();
  await page.waitForFunction(()=>window.commands.some(c=>c.dest==="2027-11-10/11:30"));
  assert.equal((await cmd()).dest,"2027-11-10/11:30");
  await page.waitForTimeout(350);
  await tap("edit/2027-11-10/11:30");await shot("edit");
  await page.locator("#appointment-time").selectOption("14:00");
  await page.locator("#q5-duration").selectOption("90");
  await page.locator("#q5-copy").tap();
  assert.equal((await cmd()).op,"copy");assert.equal((await cmd()).duration,90);
  await tap("menu");await tap("events");await shot("events");
  await tap("q5/new/Birthday");
  await page.locator('[aria-label="Entry"]').fill("Emma");
  await shot("birthday");
  await page.locator("#sheet .save").tap();
  assert.equal((await cmd()).repeat,"Yearly");
  assert.equal((await cmd()).eventKind,"Birthday");
  assert.equal((await cmd()).alertDays,1);
  await tap("menu");await tap("bookmark");await tap("q5/mark");
  assert.equal(JSON.parse((await cmd()).prefs).bookmark,"2027-11-08/0");
  await tap("nextWeek");await tap("menu");await tap("bookmark");await tap("q5/jump");
  await target("dayView/2027-11-10").waitFor();
  await page.setViewportSize({width:320,height:660});
  await page.emulateMedia({colorScheme:"dark"});
  await tap("menu");await tap("weeklyReview");await shot("small");
  assert.ok(await page.locator("#sheet").evaluate(el=>el.clientWidth>=el.scrollWidth-1));
  await back();await back();
  await page.evaluate(()=>window.openReminder("2027-11-08/weeklyReview"));
  await page.locator("#q5-reminder").waitFor();
  assert.deepEqual(errors,[]);
  console.log("Weekly review, both drag gestures, day view, event alerts, duration, copy and bookmark passed.");
}
(async()=>{const browser=await chromium.launch({channel:"chrome",headless:true});try{await test(browser);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
