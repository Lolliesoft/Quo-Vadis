// All fixtures, including the images, live in a disposable browser context.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");
async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  page.setDefaultTimeout(12000);page.setDefaultNavigationTimeout(35000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message)});
  await page.addInitScript(()=>{
    const now=+new Date(2030,1,13,10,15);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
    const c=document.createElement("canvas"),ctx=c.getContext("2d");
    ctx.fillStyle="#146960";ctx.fillRect(0,0,300,150);ctx.fillStyle="#fff0c5";ctx.fillRect(0,0,300,60);
    const picture=c.toDataURL("image/jpeg");
    const memory={id:"trip",day:"2028-12-30",kind:"journal",title:"Cabin trip",body:"First snowfall",fav:true,photos:{lake:picture},photoIds:["lake"]};
    const s={archives:{2027:2,2028:3,2029:7},cover:8,six:{name:"A. Reader"},diaryCovers:{
      2027:{cover:2,six:{name:"The first year",grain:"Calfskin"}},
      2028:{cover:3,six:{name:"Winter walks",grain:"Suede",ribbon:"Plum"}},
      2029:{cover:7,six:{name:"A. Reader",ribbon:"Gold",grain:"Linen"}}},
      pages:[memory,{...memory,id:"p2",title:"Private day",private:true},
        {...memory,id:"p3",title:"Deleted day",deleted:now}],
      paper7:{notes:{"2028-12-25":{text:"Earlier note",colour:1,sticker:3}},
        marks:[{date:"2027-01-04",tint:0,name:"Old ribbon",side:0}]}
    };
    window.commands=[];
    const entries=[{id:"1",key:"2030-02-13/priority",text:"Unchanged"},
      {id:"2",key:"2028-02-29/14:30",text:"An appointment",done:true},
      {id:"3",key:"2028-02-29/14:45",text:"Private visit",detail:{private:true}}];
    window.DiaryNative={async request(c){
      window.commands.push(structuredClone(c));
      if(c.op==="prefs"){
        if(window.reject13){window.reject13=false;return {ok:false,error:"Storage unavailable"};}
        localStorage.prefs=c.prefs;
      }
      if(c.op==="save")entries.push({id:"4",key:c.key,text:c.text});
      return {ok:true,prefs:localStorage.prefs||JSON.stringify(s),entries:structuredClone(entries)};
    }};
  });
  const el=q=>page.locator(q).first();
  const act=a=>el('[data-action="'+a+'"]:visible').tap();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const menu=async a=>{await act("menu");await act(a);};
  const closed=()=>page.locator("#overlay").waitFor({state:"hidden"});
  const prefs=()=>page.evaluate(()=>JSON.parse(localStorage.prefs));
  const notes=async()=>Object.values((await prefs()).paper7.notes);
  const commands=op=>page.evaluate(op=>window.commands.filter(c=>c.op===op),op);
  const shot=async id=>{
    assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+2),"Overflow on "+id);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"collection13-"+id+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await menu("shelf7");await shot("shelf");
  assert.equal(await page.locator("#sheet .l7-volume").count(),4);
  await act("volume7/2028");await shot("volume");
  assert.match(await page.innerText("#sheet"),/Winter walks/);
  assert.match(await page.innerText("#sheet"),/Cabin trip/);
  assert.doesNotMatch(await page.innerText("#sheet"),/Deleted day|Private day/);
  assert.equal(await page.locator(".c13-album img").count(),1);
  assert.equal(await page.locator(".c13-stats strong").first().textContent(),"1");
  await act("c13/photo/2028/0");assert.match(await page.innerText("#sheet"),/Cabin trip/);
  await back();await act("c13/keepsake/2028");
  assert.match(await page.innerText("#pdf-preview"),/2028/);
  assert.equal(await page.locator('[data-k12="cover"]').inputValue(),"3");
  await page.tap("#k12-name");
  assert.equal(await page.locator('[data-k12="owner"]').inputValue(),"Winter walks");
  await page.reload();await menu("shelf7");await act("volume7/2028");await act("day12/report/year/2028");
  assert.match(await page.innerText("#sheet"),/2028-01-01/);
  await page.reload();await page.evaluate(()=>window.DiaryJournalLocked=true);
  await menu("shelf7");await act("volume7/2028");
  assert.doesNotMatch(await page.innerText("#sheet"),/Cabin trip/);
  assert.equal(await page.locator(".c13-album img").count(),0);
  await page.reload();await menu("bookmark");await act("c13/edit");await act("c13/preset/1");
  await page.fill("#c13-label","Spring break");
  await page.fill("#c13-date","2030-03-04");
  await page.selectOption("#c13-kind","month");
  await shot("ribbon");await act("c13/mark/");
  await act("c13/edit");await act("c13/preset/2");await act("c13/mark/");
  await shot("ribbons");assert.match(await page.innerText("#sheet"),/Old ribbon/);
  const marks=Object.entries((await prefs()).paper7.ribbons);
  assert.equal(marks.length,2);
  assert.equal(marks[0][1].date,"2030-03-01");
  await act("c13/jump/"+marks[0][0]);await closed();
  await page.locator('[data-action="dayView/2030-03-01"]').waitFor();
  await act("today");await page.locator(".c13-threads").waitFor();
  await menu("sticky7");await page.fill("#l7-body","Call Alex");
  await page.selectOption("#c13-day","2");await page.fill("#c13-through","2030-02-25");
  await page.locator('[name=paper][value="1"]').check();
  const pad=el(".c13-pad canvas");
  await pad.scrollIntoViewIfNeeded();
  const box=await pad.boundingBox();
  await page.mouse.move(box.x+28,box.y+67);await page.mouse.down();
  await page.mouse.move(box.x+62,box.y+99,{steps:6});
  await page.mouse.move(box.x+133,box.y+26,{steps:9});await page.mouse.up();
  await page.tap("#c13-undo");await page.tap("#c13-redo");await shot("ink");
  await act("slip7/save");await closed();
  const saved=(await notes()).find(n=>n.text==="Call Alex");
  assert.equal(saved.strokes.length,1);assert.equal(saved.week,"2030-02-11");
  assert.equal(saved.day,2);assert.equal(saved.through,"2030-02-25");
  const slip=page.locator("#paper .c13-post").first();
  const old=await slip.boundingBox();
  await page.mouse.move(old.x+13,old.y+8);await page.mouse.down();
  await page.mouse.move(old.x-65,old.y+102,{steps:8});await page.mouse.up();
  await page.waitForFunction(()=>Object.values(JSON.parse(localStorage.prefs).paper7.notes).some(n=>n.text==="Call Alex"&&n.x<.85));
  await closed();await shot("placed");
  await act("tab/1");assert.equal(await slip.count(),0);
  await act("tab/0");await act("nextWeek");await slip.waitFor();
  await slip.tap();await act("slip7/copy");await closed();
  const copied=(await prefs()).pages.find(p=>p.body==="Call Alex");
  assert.deepEqual(copied.strokes,saved.strokes);
  await slip.tap();await act("c13/convert/priority");
  assert.equal((await commands("save")).length,0);
  await page.locator(".c13-convert button").tap();await closed();
  const entry=(await commands("save")).at(-1);
  assert.equal(entry.key,"2030-02-20/priority");assert.equal(entry.text,"Call Alex");
  await slip.tap();await act("c13/convert/note2");await page.locator(".c13-convert button").tap();await closed();
  assert.equal((await commands("save")).at(-1).key,"2030-02-18/note2");
  await slip.tap();await act("c13/new");await page.fill("#l7-body","Another note");
  await act("slip7/save");await closed();assert.equal((await notes()).length,3);
  await page.reload();await slip.waitFor();await slip.tap();
  await page.fill("#l7-date","2028-12-28");await act("slip7/move");
  assert.match(await page.locator("#sheet [role=alert]").textContent(),/archived/);
  assert.equal((await notes()).length,3);
  await page.evaluate(()=>window.reject13=true);await page.fill("#l7-body","Discarded change");
  await act("slip7/save");await page.locator("#sheet [role=alert]").waitFor();
  assert.ok((await notes()).some(n=>n.text==="Call Alex"));
  assert.equal((await prefs()).paper7.notes["2028-12-25"].text,"Earlier note");
  assert.deepEqual(errors,[]);
  console.log("Passed bookshelf, archive and privacy filters, coloured bookmarks, note pinning, ink, dragging, conversion and failed-write safety.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
