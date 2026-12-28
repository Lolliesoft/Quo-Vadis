// Use a real WebView UI with fictional records. Counting rule evaluations
// makes this fixture deterministic even on a heavily loaded build machine.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  const page=await browser.newPage({viewport:{width:806,height:393},isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const now=+new Date(2033,5,14,9);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
    // Expose the test's UI instance inside this page only. The production
    // bridge gets no debug hooks, additional commands or fixture records.
    Object.defineProperty(window,"DiaryUI",{configurable:true,set(factory){
      Object.defineProperty(window,"DiaryUI",{value:api=>{
        const ui=factory(api);window.profile13={ui,api};return ui;
      }});
    }});
    const entries=[];
    const push=(key,text,extra={})=>entries.push({id:String(entries.length+1),key,text,...extra});
    for(let i=0;i<3000;i++){
      const day=new Date(Date.UTC(2027,0,4+i%365)).toISOString().slice(0,10);
      const minute=i%76*15;
      const clock=String(5+Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");
      push(day+"/"+clock,"Expired template",{repeat:"Weekly",detail:{until:"2028-01-01"}});
    }
    push("2032-06-15/09:15","First",{duration:60,repeat:"Daily",skip:["2033-07-03"],detail:{until:"2033-07-05"}});
    push("2032-06-16/09:15","Second",{duration:30,repeat:"Daily"});
    push("2033-07-02/09:15","Override",{duration:120});
    push("2033-07-02/09:45","Parallel",{duration:60});
    push("2033-07-02/10:00","Confidential",{duration:30,detail:{private:true}});
    push("2033-07-01/priority","Long weekend",{eventKind:"Event",span:4});
    push("2033-07-01/priority","Private event",{eventKind:"Event",span:4,detail:{private:true}});
    window.loaded13=entries;
    window.DiaryNative={async request(){return {ok:true,entries:structuredClone(window.loaded13),prefs:"{}"};}};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.locator("#paper .wf-heading").first().waitFor();
  const report=await page.evaluate(async()=>{
    const {api,ui}=window.profile13,{rows}=ui;
    const {state,request}=api;
    const start=rows.generation,original=Planning6.occurs;
    let evaluations=0;
    Planning6.occurs=(...args)=>{evaluations++;return original(...args);};
    const decisions=[];
    for(const day of ["2033-07-01","2033-07-02","2033-07-03","2033-07-04"]){
      const optimized=Schedule9.dayLayout(day,state.rows);
      const unfiltered=Schedule9.dayLayout(day,k=>rows(k));
      decisions.push({day,booked:optimized.booked,
        match:JSON.stringify([...optimized.lanes])===JSON.stringify([...unfiltered.lanes]),
        text:optimized.lanes.get(day+"/09:15").row.text});
    }
    const masked=rows.timed("2033-07-02").find(r=>r.key.endsWith("/10:00"));
    const filtered=Schedule9.dayLayout("2033-07-02",()=>[]);
    const monday=DiaryDates.date(2033,5,27);
    state.indexEvents(monday);
    const publicEvent=state.eventsFor("2033-07-02").map(r=>r.text);
    window.DiaryPrivateOpen=true;
    await request({op:"load"});
    state.indexEvents(monday);
    const unlocked=rows.timed("2033-07-02").some(r=>r.text==="Confidential");
    const unlockedEvents=state.eventsFor("2033-07-02").map(r=>r.text);
    window.DiaryPrivateOpen=false;
    await request({op:"load"});
    const stale=state.eventsFor("2033-07-02").length;
    state.indexEvents(monday);
    const relocked=rows.timed("2033-07-02").some(r=>r.text==="Confidential");
    const lockEvents=state.eventsFor("2033-07-02").map(r=>r.text);
    window.loaded13=window.loaded13.filter(r=>r.text!=="Override"&&!r.eventKind);
    await request({op:"load"});
    state.indexEvents(monday);
    const replacement=rows.timed("2033-07-02").find(r=>r.key.endsWith("/09:15"))?.text;
    return {decisions,evaluations,masked:masked.locked,filtered:filtered.lanes.size,publicEvent,unlocked,
      unlockedEvents,stale,relocked,lockEvents,replacement,afterDelete:state.eventsFor("2033-07-02").length,
      generations:rows.generation-start};
  });
  assert.deepEqual(report.decisions.map(x=>x.text),["First","Override","Second","First"]);
  assert.ok(report.decisions.every(x=>x.match));
  assert.equal(report.decisions[1].booked,120);
  assert.ok(report.evaluations<50,"Expired repeats must not be evaluated for every day");
  assert.ok(report.masked&&report.unlocked&&!report.relocked);
  assert.equal(report.filtered,0);
  assert.deepEqual(report.publicEvent,["Long weekend"]);
  assert.deepEqual(report.unlockedEvents,["Long weekend","Private event"]);
  assert.deepEqual(report.lockEvents,report.publicEvent);
  assert.equal(report.stale,0);assert.equal(report.afterDelete,0);
  assert.equal(report.replacement,"First");assert.equal(report.generations,3);
  assert.deepEqual(errors,[]);
  console.log("Passed 3,000 expired templates, repeat precedence, exceptions, overlaps, private unlock/relock and replacement after delete.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
