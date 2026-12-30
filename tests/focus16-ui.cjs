// Isolated, synthetic Focus projections. No live diary or notification writes.
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require("playwright-core");
async function check(browser){
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(11000);
  const errors=[];
  p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  await p.addInitScript(()=>{
    const today=+new Date(2027,10,10,9,45);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[today]))}static now(){return today}};
    const entries=[
      {id:"1",key:"2027-11-08/note2",text:"Order prints",detail:{category:"Home"}},
      {id:"2",key:"2027-11-08/note0",text:"Ask Jo",detail:{phoneNumber:"6135550101",focusDay:2}},
      {id:"3",key:"2027-11-10/10:15",text:"Visit",priority:true,duration:30,detail:{category:"Health"}},
      {id:"4",key:"2027-11-08/note1",text:"Travel",detail:{focusDay:6,emailAddress:"alex@example.com"}},
      {id:"5",key:"2027-11-08/note3",text:"Pick up dry cleaning",detail:{private:true,focusDay:2}},
      {id:"6",key:"2027-11-10/priority",text:"Walk",priority:true},
      {id:"7",key:"2027-11-10/priority",text:"Journal",priority:true}
    ];
    window.commands=[];
    window.DiaryNative={async request(c){
      window.commands.push(c);
      if(c.op==="save"||c.op==="organise8"){
        const row=entries.find(r=>r.id===c.id&&r.key===c.key);
        if(!row)throw Error("Expected an existing source row");
        const detail={...row.detail,...c.detail};
        if(detail.focusDay===-1)delete detail.focusDay;
        if(c.op==="save")Object.assign(row,c);
        if(row.repeat==="Never")row.repeat=null;
        row.detail=detail;
      }
      return {ok:true,entries:structuredClone(entries),prefs:"{}"};
    }};
  });
  const route=a=>p.locator('[data-action="'+a+'"]:visible').first().tap();
  const last=op=>p.evaluate(op=>commands.filter(c=>c.op===op).at(-1),op);
  const close=async()=>{await p.evaluate(()=>window.diaryBack());};
  const closed=()=>p.locator("#overlay").waitFor({state:"hidden"});
  const tap=s=>p.locator(s).first().tap();
  await p.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await p.waitForSelector(".focus-entry");
  await route("edit/2027-11-10/priority");
  await p.locator("#sheet .edit-item").first().waitFor();
  assert.equal(await p.locator(".edit-item").count(),4);
  assert.doesNotMatch(await p.innerText("#sheet"),/dry cleaning/);
  await p.locator(".edit-item").filter({hasText:"Visit"}).tap();
  assert.ok(await p.isChecked("#priority-flag"));
  await p.uncheck("#priority-flag");await tap("#sheet .save");await closed();
  assert.equal((await last("save")).id,"3");
  assert.equal((await last("save")).priority,false);
  await route("focus16/2027-11-08/note2/1");
  await p.selectOption("#focus16-choose","0");await tap("#focus16-link");await closed();
  assert.equal((await last("organise8")).detail.focusDay,0);
  assert.equal(await p.locator('#paper .focus16-colour').count(),1);
  await route("edit/2027-11-08/priority");
  await tap("#sheet .check-item");
  await p.locator("#sheet .note-item.completed").first().waitFor();
  assert.equal((await last("save")).key,"2027-11-08/note2");
  assert.equal((await last("save")).id,"1");
  await tap("#sheet .check-item");
  await p.locator("#sheet .note-item:not(.completed)").waitFor();
  await tap("#sheet .edit-item");
  assert.ok(await p.isChecked("#focus16-flag"));
  await p.selectOption("#focus16-day","1");await p.selectOption("#focus16-category","Work");
  await tap("#sheet .save");await closed();
  assert.equal((await last("save")).detail.focusDay,1);
  assert.equal((await last("save")).detail.category,"Work");
  await route("menu");await route("day12/evening");await route("focus16/review");
  assert.match(await p.innerText("#sheet"),/Ask Jo/);
  assert.doesNotMatch(await p.innerText("#sheet"),/Visit|dry cleaning|Order prints/);
  await close();await route("dismiss");await closed();
  await p.setViewportSize({width:844,height:390});
  await p.waitForSelector(".sunday-strip .focus-entry");
  assert.match(await p.textContent(".sunday-strip .focus-entry"),/Travel/);
  await p.setViewportSize({width:390,height:844});
  await p.locator(".sunday-strip").first().waitFor({state:"detached"});
  const handle=p.locator('.q6-grip[data-task="1"]');
  await handle.waitFor();await handle.scrollIntoViewIfNeeded();
  const grip=await handle.boundingBox();
  const target=await p.locator('.hit[data-action="edit/2027-11-11/priority"]').first().boundingBox();
  await p.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
  await p.mouse.down();await p.waitForSelector(".q5-float");
  await p.mouse.move(target.x+target.width/2,target.y+target.height*.75,{steps:6});
  await p.mouse.up();
  await p.waitForFunction(()=>commands.some(c=>c.op==="organise8"&&c.detail.focusDay===3));
  assert.equal((await last("organise8")).key,"2027-11-08/note2");
  assert.equal(await p.evaluate(()=>commands.some(c=>c.op==="convert")),false);
  assert.deepEqual(errors,[]);
  console.log("Passed Focus links, editor, colours, overflow, completion, private exclusion, Sunday, evening review and weekly drag.");
}
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try{await check(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
