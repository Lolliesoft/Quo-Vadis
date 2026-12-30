// All scheduling checks use a synthetic week with a masked booking,
// an intentionally crowded Monday and a vacation on Tuesday.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(14000);
  page.setDefaultNavigationTimeout(45000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,8,8,15);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
    const initial=[
      {key:"2027-11-08/note2",text:"Read proofs",detail:{estimateMinutes:45,trail:["2027-10-25","2027-11-01"],notes:"Keep note private"}},
      {key:"2027-11-08/note2",text:"Already done",done:true},
      {key:"2027-11-08/note2",text:"Personal task",detail:{private:true}},
      {key:"2027-11-08/note2",text:"Awaiting response",detail:{waiting:"2027-11-08"}},
      {key:"2027-11-08/09:00",text:"Flexible booking",duration:60},
      {key:"2027-11-08/10:00",text:"Fixed booking",duration:360,priority:true,detail:{bufferAfter:30}},
      {key:"2027-11-10/09:00",text:"Confidential",detail:{private:true},duration:60},
      {key:"2027-11-10/10:30",text:"Travel",detail:{bufferBefore:30,bufferAfter:15},duration:30},
      {key:"2027-11-11/priority",text:"Write cards"},
      {key:"2027-11-15/09:00",text:"Already there",duration:45}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    const entries=JSON.parse(localStorage.getItem("rows")||"null")||initial;
    let prefs=localStorage.prefs||JSON.stringify({breaks:[["2027-11-09","2027-11-09"]]});
    window.commands=[];
    window.DiaryNative={async request(c){
      window.commands.push(structuredClone(c));
      if(c.prefs)prefs=localStorage.prefs=c.prefs;
      if(c.op==="save"&&c.id){
        const row=entries.find(r=>r.id===c.id);
        row.text=c.text;
        row.detail={...row.detail,estimateMinutes:c.detail?.estimateMinutes};
      }
      localStorage.rows=JSON.stringify(entries);
      return {ok:true,entries:structuredClone(entries),prefs};
    }};
  });
  const tap=q=>page.locator(q).first().tap();
  const route=a=>tap('[data-action="'+a+'"]:visible');
  const sheet=()=>page.innerText("#sheet");
  const back=()=>page.evaluate(()=>window.diaryBack());
  const prefs=()=>page.evaluate(()=>JSON.parse(localStorage.prefs));
  const requests=()=>page.evaluate(()=>window.commands.filter(x=>x.op==="schedule15"));
  const shot=async name=>{
    assert.ok(await page.locator("#sheet").evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Overflow on "+name);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"schedule15-"+name+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await route("openNote/2027-11-08/note2/1");
  assert.equal(await page.inputValue("#p8-estimate"),"45");
  await page.fill("#p8-estimate","50");await tap("#sheet .save");
  assert.equal(await page.evaluate(()=>commands.find(c=>c.op==="save").detail.estimateMinutes),50);
  await route("menu");await route("s15/start");
  assert.match(await sheet(),/Carried 2 times/);
  assert.match(await sheet(),/1 busy day/);
  assert.doesNotMatch(await sheet(),/Confidential|Personal task|Already done|Awaiting response|Fixed booking/);
  await tap("[data-s15-pick='1']");assert.match(await sheet(),/Vacation/);
  await tap("[data-s15-pick='2']");assert.match(await sheet(),/11:15–17:00/);
  await shot("week");await tap("#s15-hours");
  const monday=page.locator("[data-s15-day='0'] input[type=time]");
  await monday.first().fill("08:55");
  await page.check("[data-s15-day='5'] input[type=checkbox]");
  await shot("hours");await tap("#s15-hours-save");
  assert.equal((await prefs()).schedule15.hours[0].from,535);
  assert.equal((await prefs()).schedule15.hours[5].enabled,true);
  await page.selectOption("#s15-strategy","first");
  await page.check("[data-s15-move='0']");await tap("#s15-propose");
  assert.match(await sheet(),/11:15–12:05/);
  assert.match(await sheet(),/Move from Mon 8/);
  assert.equal((await requests()).length,0);
  await shot("preview");await tap("#s15-back");
  assert.equal(await page.isChecked("[data-s15-move='0']"),true);
  await tap("#s15-propose");await page.uncheck("[data-s15-approve='1']");await tap("#s15-apply");
  const saved=(await requests())[0];
  assert.equal(saved.confirmed,true);
  assert.equal(saved.blocks.length,1);
  assert.equal(saved.blocks[0].action,"book");
  assert.equal(saved.blocks[0].key,"2027-11-10/11:15");
  assert.equal(saved.blocks[0].duration,50);
  await route("menu");await route("w13/start");
  assert.match(await sheet(),/carried repeatedly/);
  await route("w13/schedule");assert.equal(await page.inputValue("#s15-dest"),"7");
  await back();await back();
  await route("s15/templates");await tap("#s15-new");
  await page.fill("#s15-name","Work week");
  await tap("#s15-store");
  const stored=(await prefs()).schedule15.templates[0];
  assert.equal(stored.title,"Work week");
  assert.doesNotMatch(JSON.stringify(stored.items),/Keep note private|Confidential|Personal task/);
  await page.reload();await route("menu");await route("s15/templates");
  await tap("[data-s15-use]");await tap("#s15-preview");
  assert.match(await sheet(),/Already booked/);
  await shot("template");
  assert.equal((await requests()).length,0);
  await tap("#s15-apply");
  const template=(await requests())[0];
  assert.equal(template.start,"2027-11-15");
  assert.ok(template.blocks.every(b=>b.action==="template"&&b.key!=="2027-11-15/09:00"));
  assert.ok(template.blocks.some(b=>b.key==="2027-11-15/note2"&&b.estimate===50));
  assert.deepEqual(errors,[]);
  console.log("Passed estimated tasks, masked slots, travel buffers, quiet days, workload moves, carry flags and reusable weekly plans.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
