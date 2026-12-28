// Synthetic diary and print-free native bridge. Every mutation is recorded so
// a preview or an unopened check box cannot silently change a diary entry.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(40000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,9,15);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
    window.log12=[];
    const entries=[
      {key:"2027-11-10/10:00",text:"Team meeting",duration:45,detail:{project:"p1"}},
      {key:"2027-11-10/08:00",text:"Completed visit",duration:30,done:true},
      {key:"2027-11-10/12:00",text:"Personal visit",detail:{private:true}},
      {key:"2027-11-10/priority",text:"Post the cards"},
      {key:"2027-11-10/priority",text:"Book train",done:true},
      {key:"2027-11-10/priority",text:"Private errand",detail:{private:true}},
      {key:"2027-11-08/note2",text:"Read proofs",duration:30,detail:{project:"p1"}},
      {key:"2027-11-08/note2",text:"Paint a room",duration:120},
      {key:"2027-11-08/note2",text:"Ordered gifts",done:true},
      {key:"2027-11-08/note2",text:"Hidden job",detail:{private:true}},
      {key:"2027-11-17/11:00",text:"Tomorrow lunch"},
      {key:"2027-11-15/priority",text:"Jamie",eventKind:"Birthday"},
      {key:"2027-11-17/12:00",text:"Travel protected",detail:{private:true}},
      {key:"2027-11-29/priority",text:"November done",done:true},
      {key:"2027-01-02/priority",text:"January done",done:true}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    const prefs={
      pages:[{id:"journal",day:"2027-11-10",body:"My first journal",kind:"journal"},
        {id:"hidden",day:"2027-11-11",body:"Private journal",kind:"journal",private:true}],
      money9:{rows:[
        {id:"u",kind:"bill",name:"Utilities",date:"2027-11-17",cadence:"month",cents:8900},
        {id:"r",kind:"bill",name:"Already paid",date:"2027-11-11",cadence:"once",cents:900,paid:["2027-11-11"]},
        {id:"p",kind:"pay",name:"Pay cheque",date:"2027-11-11",cadence:"fortnight",cents:60000}
      ]},
      planning8:{projects:[{id:"p1",title:"New cookbook"}]},
      journal8:{habits:[{id:"read",label:"Read a chapter",days:[3],checks:["2027-11-10"],starts:"2027-11-01"}]}
    };
    window.DiaryNative={async request(c){
      window.log12.push(structuredClone(c));
      if(c.op==="prefs")localStorage.setItem("prefs12",c.prefs);
      if(c.op==="weather13")return {ok:true,expires:now+3600000,points:[{time:now,temp:12.1,symbol:"clearsky_day"}]};
      if(c.op==="history12")return {ok:true,versions:[{key:c.key,text:"Earlier <meeting>",when:now-3600000}]};
      if(c.op==="delete"){
        const i=entries.findIndex(r=>r.id===c.id&&r.key===c.key);
        if(i<0)return {ok:false,error:"Unknown entry"};
        entries.splice(i,1);
      }
      if(c.op==="save")entries.push({id:"new"+entries.length,key:c.key,text:c.text,duration:c.duration,detail:c.detail});
      return {ok:true,entries:structuredClone(entries),prefs:localStorage.getItem("prefs12")||JSON.stringify(prefs)};
    }};
  });
  const el=q=>page.locator(q).first();
  const act=a=>el('[data-action="'+a+'"]:visible').tap();
  const read=()=>page.locator("#sheet").innerText();
  const commands=op=>page.evaluate(op=>window.log12.filter(c=>c.op===op),op);
  const back=()=>page.evaluate(()=>window.diaryBack());
  const stat=label=>page.locator("#sheet .week13-row").filter({hasText:label}).locator("strong").first().textContent();
  const shot=async id=>{
    assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1),"Overflow on "+id);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"week13-"+id+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await act("menu");await act("w13/start");
  assert.match(await read(),/2 completed/);assert.doesNotMatch(await read(),/Private errand|Hidden job/);
  await shot("review");
  await page.locator('[data-choice13="0"]').selectOption("carry");
  await act("w13/remind");await page.locator("#w13-hour").selectOption("19");await act("w13/saveTime");
  assert.equal(await page.locator('[data-choice13="0"]').inputValue(),"carry");
  assert.equal(JSON.parse((await commands("prefs")).at(-1).prefs).weekPlan13.hour,19);
  await act("w13/next");
  for(const t of ["Jamie","Utilities","Tomorrow lunch","09:00–11:00","Busy"])assert.ok((await read()).includes(t),t);
  assert.doesNotMatch(await read(),/Travel protected|Pay cheque|Already paid/);
  await page.locator('[data-focus13="0"]').fill("Make an album");
  await shot("next");
  await act("w13/check");await shot("confirm");
  assert.match(await read(),/Make an album/);assert.match(await read(),/Read proofs/);
  assert.equal((await commands("weekPlan13")).length,0);
  await back();assert.equal(await page.locator('[data-focus13="0"]').inputValue(),"Make an album");
  await act("w13/check");await act("w13/apply");
  const saved=await commands("weekPlan13");
  assert.equal(saved.length,1);assert.equal(saved[0].confirmed,true);
  assert.equal(saved[0].selection.length,1);assert.equal(saved[0].dest,"2027-11-15");
  assert.deepEqual(saved[0].items,[{key:"2027-11-15/priority",text:"Make an album"}]);
  await act("today");await act("menu");await act("w13/weather");
  assert.equal((await commands("weather13")).length,0);
  await page.locator("#w13-city").selectOption("Ottawa");await act("w13/saveWeather");
  await page.locator(".w13-weather").first().waitFor();
  assert.equal((await commands("weather13")).length,1);
  assert.match(await page.locator(".w13-weather").first().innerText().catch(()=>page.locator(".w13-weather").first().textContent()),/12°/);
  await shot("weather");
  await act("menu");await act("w13/weather");await page.locator("#w13-city").selectOption("off");await act("w13/saveWeather");
  assert.equal(await page.locator(".w13-weather").count(),0);
  await act("menu");await act("w13/read");
  for(const id of ["large","contrast","motion"])await page.locator("#w13-"+id).check();
  await act("w13/saveRead");await act("w13/start");await shot("reading");
  assert.equal(await page.locator("html.contrast13.large13.reduced13").count(),1);
  await act("w13/cancel");assert.equal((await commands("weekPlan13")).length,1);
  assert.deepEqual(errors,[]);
  console.log("Passed weekly planning, protected time, manual save, Sunday opt-in, local weather, accessibility and cancellation.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
