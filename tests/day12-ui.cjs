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
      {key:"2027-11-11/11:00",text:"Tomorrow lunch"},
      {key:"2027-11-15/priority",text:"Jamie",eventKind:"Birthday"},
      {key:"2027-11-29/priority",text:"November done",done:true},
      {key:"2027-01-02/priority",text:"January done",done:true}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    const prefs={
      pages:[{id:"journal",day:"2027-11-10",body:"My first journal",kind:"journal"},
        {id:"hidden",day:"2027-11-11",body:"Private journal",kind:"journal",private:true}],
      money9:{rows:[
        {id:"u",kind:"bill",name:"Utilities",date:"2027-11-11",cadence:"month",cents:8900},
        {id:"r",kind:"bill",name:"Already paid",date:"2027-11-11",cadence:"once",cents:900,paid:["2027-11-11"]},
        {id:"p",kind:"pay",name:"Pay cheque",date:"2027-11-11",cadence:"fortnight",cents:60000}
      ]},
      planning8:{projects:[{id:"p1",title:"New cookbook"}]},
      journal8:{habits:[{id:"read",label:"Read a chapter",days:[3],checks:["2027-11-10"],starts:"2027-11-01"}]}
    };
    window.DiaryNative={async request(c){
      window.log12.push(structuredClone(c));
      if(c.op==="prefs")localStorage.setItem("prefs12",c.prefs);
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
  const stat=label=>page.locator("#sheet .day12-row").filter({hasText:label}).locator("strong").first().textContent();
  const shot=async id=>{
    assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1),"Overflow on "+id);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"day12-"+id+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await act("menu");await act("day12/today");
  const summary=await read();
  for(const t of ["My Day","Next at 10:00","Team meeting","Post the cards","Read proofs","Jamie","Utilities","Read a chapter"])assert.ok(summary.includes(t),t);
  assert.doesNotMatch(summary,/Private errand|Personal visit|Hidden job|Already paid|Pay cheque/);
  assert.equal(await stat("Payments tomorrow"),"1");
  assert.equal(await stat("Unfinished Focus"),"1");
  assert.equal(await stat("Weekly tasks left"),"2");
  await shot("today");
  await act("day12/evening");
  assert.match(await read(),/Tomorrow lunch/);
  assert.equal(await page.locator("[data-move12]:checked").count(),0);
  await act("day12/move");
  assert.equal((await commands("tomorrow8")).length,0);
  await page.locator("[data-move12]").first().check();
  await shot("evening");await act("day12/move");
  const moved=(await commands("tomorrow8")).at(-1);
  assert.equal(moved.start,"2027-11-10");assert.equal(moved.dest,"2027-11-11");
  assert.deepEqual(moved.selection.map(x=>x.id),["4"]);
  await back();await act("day12/report");
  assert.equal(await stat("Completed Focus"),"2");
  assert.equal(await stat("Appointments marked done"),"1");
  assert.equal(await stat("Journal days"),"1");
  assert.equal(await stat("Habit check-ins"),"1 / 1");
  assert.match(await read(),/0 h 45 min/);
  await shot("week");
  await act("day12/report/month");assert.equal(await stat("Completed Focus"),"3");
  await act("day12/report/year");assert.equal(await stat("Completed Focus"),"4");
  await back();await act("day12/morning");
  await page.check("#briefOpen");await page.check("#briefPush");
  await page.fill("#briefTime","07:45");await shot("morning");
  await act("day12/preferences");
  const saved=JSON.parse((await commands("prefs")).at(-1).prefs).alerts9;
  assert.equal(saved.briefOpen,true);assert.equal(saved.briefing,true);assert.equal(saved.briefAt,465);
  await page.reload();
  await page.getByText("Good morning",{exact:true}).first().waitFor();
  await act("dismiss");await page.reload();
  await page.locator("#paper .wf-heading").first().waitFor();
  assert.ok(await page.locator("#overlay").isHidden(),"Only one briefing per morning");
  await act("edit/2027-11-10/10:00");
  await page.locator("#history12 summary").tap();
  await page.locator("[data-restore12]").waitFor();
  assert.match(await read(),/Earlier <meeting>/);
  await shot("versions");await page.locator("[data-restore12]").tap();
  assert.equal(await page.inputValue('#sheet input[aria-label="Entry"]'),"Earlier <meeting>");
  assert.equal((await commands("save")).length,0);
  await act("dismiss");await act("edit/2027-11-10/10:00");
  assert.equal(await page.inputValue('#sheet input[aria-label="Entry"]'),"Team meeting");
  await act("delete");await act("delete");
  const proposed=await read();
  assert.match(proposed,/Read proofs/);assert.doesNotMatch(proposed,/Paint a room|Hidden job|Ordered gifts/);
  await page.locator("[data-fit12]").first().tap();await shot("opened");
  assert.equal((await commands("save")).length,0);
  await page.locator("#fit12 button").tap();
  const fitted=(await commands("save")).at(-1);
  assert.equal(fitted.key,"2027-11-10/10:00");assert.equal(fitted.text,"Read proofs");
  assert.equal(fitted.createOnly,true);assert.equal(fitted.duration,30);
  await act("menu");await act("day12/capture");
  await page.fill("#sentence12","Impossible 2027-02-29 at 9 am");await act("day12/parse");
  assert.equal(await page.locator("#confirm12").count(),0);
  await page.fill("#sentence12","Dentist next Tuesday at 2:30 for one hour, remind me the day before");
  await act("day12/parse");
  assert.equal((await commands("save")).length,1);
  assert.match(await page.locator("#parsed12").innerText(),/Tuesday, November 16 · 14:30 – 15:30/);
  assert.match(await page.locator("#parsed12").innerText(),/Day before/);
  await shot("preview");
  await page.locator("#sentence12").press("End");await page.locator("#sentence12").press(".");
  assert.equal(await page.locator("#confirm12").count(),0,"Changing input invalidates the preview");
  await act("day12/parse");await page.locator("#confirm12").tap();
  const savedAppointment=(await commands("save")).at(-1);
  assert.equal(savedAppointment.key,"2027-11-16/14:30");
  assert.equal(savedAppointment.text,"Dentist");assert.equal(savedAppointment.duration,60);
  assert.equal(savedAppointment.priority,true);assert.equal(savedAppointment.createOnly,true);
  assert.deepEqual(savedAppointment.detail.alerts,[1440]);
  assert.deepEqual(errors,[]);
  console.log("Passed My Day, morning, evening, Insights, entry history, task suggestions and confirmed natural-language capture.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
