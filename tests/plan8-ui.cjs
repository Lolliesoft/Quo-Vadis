// Exercise the integrated phone controls against isolated, fictional records.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(14000);
  page.setDefaultNavigationTimeout(40000);
  const issues=[];
  page.on("pageerror",e=>{issues.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    const today=+new Date(2027,10,10,10,22);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[today]));}static now(){return today;}};
    let entry=[
      {key:"2027-11-10/09:00",text:"Swim",duration:60,detail:{notes:"First visit"}},
      {key:"2027-11-10/09:30",text:"Class",duration:60},
      {key:"2027-11-10/priority",text:"Gifts"},
      {key:"2027-11-11/09:30",text:"Swim",duration:60,detail:{notes:"Second visit"}},
      {key:"2027-11-11/priority",text:"Sophia",eventKind:"Birthday"},
      {key:"2027-11-08/note2",text:"Trip",detail:{steps:[{text:"Tickets",done:false}]}},
      {key:"2027-11-17/09:00",text:"Lecture",duration:90}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    let prefs=JSON.stringify({pages:[{id:"photo",title:"Notebook",body:"note",kind:"notebook",updated:today}]});
    window.sent=[];
    window.DiaryNative={async request(c){
      window.sent.push(c);
      if(c.op==="prefs")prefs=c.prefs;
      if(c.op==="organise8"){
        const original=entry.find(r=>r.id===c.id);
        if(c.detail)original.detail={...original.detail,...c.detail};
        if(c.dest)original.key=c.dest;
      }
      if(c.op==="save"&&!c.id)entry.push({id:String(entry.length+1),...c});
      return {ok:true,entries:structuredClone(entry),prefs};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  assert.deepEqual(await page.evaluate(()=>Plan8.occurrence({key:"2027-12-27/note2",
    detail:{deadline:"2027-12-30",steps:[{text:"Pack",done:true}]}},"2028-01-03")),
    {deadline:"2028-01-06",steps:[{text:"Pack",done:false}]});
  const tap=q=>page.locator(q).first().tap();
  const route=name=>tap('[data-action="'+name+'"]:visible');
  const back=()=>page.evaluate(()=>window.diaryBack());
  const cmd=op=>page.evaluate(op=>window.sent.filter(c=>c.op===op).at(-1),op);
  const shot=async k=>{
    const fit=await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1);
    assert.ok(fit,"Overflow in "+k);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"plan8-"+k+".png")});
  };
  await route("menu");await route("p8/compare");await shot("compare");
  assert.equal(await page.locator("[data-day8]").count(),14);
  assert.match(await page.innerText("[data-day8='2']"),/1 h 30 min booked/);
  await tap("[data-day8='2']");await tap("[data-move8='0']");await shot("move");
  assert.equal(await page.inputValue("#p8-date"),"2027-11-17");
  assert.equal(await page.locator('#p8-time option[value="09:00"]').count(),0);
  await page.selectOption("#p8-time","10:30");await tap("#p8-book .q-primary");
  assert.equal((await cmd("organise8")).dest,"2027-11-17/10:30");
  await tap("#p8-reserve");await page.fill("#p8-name","Family lunch");await page.selectOption("#p8-category","Family");
  await page.selectOption("#p8-time","12:00");await tap("#p8-book .q-primary");
  assert.equal((await cmd("save")).detail.category,"Family");
  await back();await route("p8/tasks");await tap("[data-step8]");
  assert.equal((await cmd("organise8")).detail.steps[0].done,true);
  await tap('.p8-row:has-text("Trip")');await page.fill("#p8-deadline","2027-11-11");
  await tap("#p8-add-step");await page.locator("#p8-steps input[type=text]").last().fill("Passports");
  await tap("#sheet .save");
  assert.equal((await cmd("save")).detail.deadline,"2027-11-11");assert.equal((await cmd("save")).detail.steps.length,2);
  await route("menu");await route("p8/projects");await tap("#p8-create");await page.fill("#p8-title","Camping");
  await page.fill("#p8-budget","Camping permit");await page.fill("#p8-due","2027-12-01");
  await tap("#p8-add-pack");await page.fill("#p8-pack input[type=text]","Tent");
  await tap("#p8-project .q-primary");await tap("#p8-links");await tap("[data-page8]");await tap('[data-tag8]:has-text("Trip")');
  await tap("#p8-return");await tap("[data-pack8]");await shot("project");
  const proj=JSON.parse((await cmd("prefs")).prefs).planning8.projects[0];
  assert.equal(proj.packing[0].done,true);assert.deepEqual(proj.pages,["photo"]);
  assert.equal((await cmd("organise8")).detail.project,proj.id);
  await tap("#p8-done");await tap("#p8-archive");await back();
  await route("p8/someday");await tap("#p8-new-idea");await page.fill("#p8-text","Ideas");
  await tap("#p8-idea .q-primary");await tap("[data-edit8]");
  await page.fill("#p8-when","2027-11-16");await tap("#p8-schedule");
  assert.equal((await cmd("save")).key,"2027-11-15/note2");
  await back();await route("p8/history");await page.fill("#p8-search","Swim");await tap("[data-history8]");
  assert.match(await page.innerText("#sheet"),/Second visit/);await back();await back();
  await route("p8/tomorrow");await shot("tomorrow");assert.match(await page.innerText("#sheet"),/Sophia/);
  await tap("#p8-plan");assert.equal(await page.locator("[data-next8]:checked").count(),0);
  await tap("[data-next8]");await tap("#p8-confirm");assert.equal((await cmd("tomorrow8")).selection.length,1);
  await page.setViewportSize({width:320,height:700});
  await route("menu");await route("p8/compare");await shot("narrow");
  assert.deepEqual(issues,[]);
  console.log("Passed planning 8 comparison, overlap arithmetic, moves, time blocks, tasks, projects, Someday, appointment history and manual tomorrow selection.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
