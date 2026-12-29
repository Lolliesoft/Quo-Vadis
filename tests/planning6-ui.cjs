const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message);});
  const target=a=>page.locator('[data-action="'+a+'"]:visible').first();
  const tap=a=>target(a).tap();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const cmd=()=>page.evaluate(()=>window.commands.filter(c=>c.op!=="prefs").at(-1));
  const press=s=>page.locator(s).first().tap();
  const select=(s,v)=>page.locator(s).selectOption(v);
  const fit=async()=>assert.ok(await page.locator("#sheet").evaluate(el=>el.clientWidth>=el.scrollWidth-1));
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,20);
    window.Date=class extends Date {
      constructor(...args){super(...(args.length?args:[now]));}
      static now(){return now;}
    };
    const entries=[
      {key:"2027-11-08/note2",text:"Pick up dry cleaning",detail:{waiting:"2027-11-06",follow:"2027-11-12"}},
      {key:"2027-11-08/note2",text:"Buy groceries"},
      {key:"2027-11-09/priority",text:"Order cake",priority:true,detail:{trail:["2027-11-02"]}},
      {key:"2027-11-10/11:15",text:"Haircut",duration:30,detail:{category:"Work"}},
      {key:"2027-11-10/13:00",text:"Lunch with Jo",duration:15},
      {key:"2027-11-10/13:15",text:"Take train",duration:15},
      {key:"2027-11-11/priority",text:"Kingston",span:3,eventKind:"Event"}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    window.commands=[];
    window.DiaryNative={async request(c){
      window.commands.push(c);
      if(c.op==="prefs")window.prefs=c.prefs;
      return {ok:true,entries,prefs:window.prefs||"{}"};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await target("dayView/2027-11-10").waitFor();
  const drag=async(source,dest)=>{
    const x=source.x+source.width/2,y=source.y+source.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.waitForTimeout(440);
    await page.mouse.move(dest.x+dest.width/2,dest.y+dest.height/2,{steps:5});
    await page.mouse.up();await page.waitForTimeout(320);
  };
  // The second row can be below the first list's scroll window when all
  // four headings are visible. Drag the visible grip, not the Notes header.
  const grip=page.locator(".q6-grip").last();
  await grip.scrollIntoViewIfNeeded();
  const box=await grip.boundingBox();
  assert.ok(await grip.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }));
  await drag(box,await target("edit/2027-11-10/14:00").boundingBox());
  assert.equal((await cmd()).op,"convert");
  assert.equal((await cmd()).dest,"2027-11-10/14:00");
  await tap("edit/2027-11-10/11:15");
  assert.equal(await page.inputValue("#appointment-time"),"11:15");
  await select("#appointment-repeat","First");
  await page.locator("#q6-until").fill("2028-06-30");
  await select("#q6-end","11:45");
  await page.locator("#q6-notes").fill("A note");
  await page.locator("#q6-location").fill("Ottawa");
  await press("#q6-map");assert.equal((await cmd()).tool,"map");
  await press("#q6-lead15");await press("#q6-lead60");
  await fit();
  await press("#sheet .save");
  const sent=await cmd();
  assert.equal(sent.repeat,"First");
  assert.equal(sent.duration,30);
  assert.equal(sent.detail.until,"2028-06-30");
  assert.deepEqual(sent.detail.alerts,[15,60]);
  assert.equal(sent.detail.notes,"A note");
  assert.equal(sent.detail.category,"Work");
  await tap("menu");await tap("waiting");
  assert.ok((await page.locator(".q6-panel").innerText()).includes("4 days waiting"));
  await tap("plan6/go/0");await press("#sheet .save");
  assert.equal((await cmd()).detail.follow,"2027-11-12");
  await tap("menu");await tap("countdowns");
  assert.ok((await page.locator(".q6-panel").innerText()).includes("Tomorrow"));
  await back();await back();
  await tap("edit/2027-11-08/note2");
  await press(".q6-reorder");
  await press(".q6-shift:enabled");
  assert.equal((await cmd()).op,"reorder");
  assert.equal((await cmd()).selection[0].id,"2");
  await back();
  await tap("edit/2027-11-09/priority");await press(".edit-item");
  await page.getByText("Convert or duplicate",{exact:true}).tap();
  await select("#q6-kind","note3");await press("#q6-convert");
  assert.equal((await cmd()).dest,"2027-11-08/note3");
  await tap("dayView/2027-11-10");
  assert.equal(await page.locator(".q5-slot").count(),76);
  await fit();
  await back();
  const targetSlot=await target("edit/2027-11-10/11:15").boundingBox();
  await page.mouse.move(targetSlot.x+20,targetSlot.y+4);await page.mouse.down();
  await page.waitForTimeout(440);
  await page.mouse.move(389,220,{steps:5});await page.waitForTimeout(800);
  const friday=await target("edit/2027-11-12/14:30").boundingBox();
  await page.mouse.move(friday.x+20,friday.y+4,{steps:5});await page.mouse.up();await page.waitForTimeout(320);
  assert.equal((await cmd()).dest,"2027-11-12/14:30");
  assert.deepEqual(errors,[]);
  console.log("Quarter hours, details, repeat end, multiple alerts, cross-page dragging, task scheduling, conversion, waiting, ordering and countdowns passed.");
}
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try {await test(browser);} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
