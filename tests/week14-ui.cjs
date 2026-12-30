// An isolated diary spans the same New Year week in both orientations.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
async function run(browser){
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(12000);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(()=>{
    const now=+new Date(2026,11,29,10,0);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now;}};
    const data=[
      ["28/priority","Send proofs to the printer"],["29/priority","Ship the new collection"],
      ["28/note2","Order supplies"],["28/note2","Send receipts"],["28/note3","Workshop"],
      ["28/note0","Call framers"],["28/note2","Hidden task"],["29/11:30","Studio visit"]
    ].map(([k,text],n)=>({id:String(n+1),key:"2026-12-"+k,text,done:n===3,detail:n===6?{private:true}:n===5?{phoneNumber:"5551234"}:{}}));
    window.sent=[];
    window.DiaryNative={async request(cmd){
      sent.push(structuredClone(cmd));
      if(cmd.op==="convert")data.find(r=>r.id===cmd.id).key=cmd.dest;
      return {ok:true,entries:structuredClone(data),prefs:"{}"};
    }};
  });
  const action=id=>p.locator('[data-action="'+id+'"]:visible').first();
  const tap=id=>action(id).tap();
  const shot=async id=>{
    if(process.env.DIARY_CAPTURES)await p.screenshot({path:resolve(process.env.DIARY_CAPTURES,"week14-"+id+".png")});
  };
  await p.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const grip=p.locator(".divider14");
  await grip.waitFor();
  const pos=async()=> (await grip.boundingBox()).y;
  const original=await pos();
  await tap("toggleSection/2");await tap("toggleSection/3");
  assert.ok(await pos()>original+20,"Closed lists should give space back");
  await tap("toggleSection/2");await tap("toggleSection/3");
  await grip.tap();
  await p.locator('[data-option="progress"]').check();
  await p.locator('[data-weight="p2"]').selectOption("2");
  await tap("week14/save");
  assert.equal(await p.locator(".percent14").textContent(),"50%");
  const bounds=await grip.boundingBox();
  await p.mouse.move(bounds.x+24,bounds.y+9);await p.mouse.down();
  await p.mouse.move(bounds.x+24,bounds.y-53,{steps:6});await p.mouse.up();
  assert.ok(await pos()<original-20,"Drag enlarges the list area");
  const saved=await pos();
  await shot("portrait");
  const focus=action("edit/2026-12-29/priority");
  await focus.dblclick({delay:40});
  assert.match(await p.locator(".expanded14").innerText(),/Ship the new collection/);
  await tap("dismiss");
  async function drag(id,dest){
    const from=p.locator('[data-task="'+id+'"]').first();
    await from.scrollIntoViewIfNeeded();
    const src=await from.boundingBox(),end=await dest.boundingBox();
    await p.mouse.move(src.x+src.width/2,src.y+src.height/2);
    await p.mouse.down();await p.waitForTimeout(410);
    await p.mouse.move(end.x+end.width/2,end.y+end.height/2,{steps:5});
    await p.mouse.up();
    await p.waitForFunction(id=>sent.some(c=>c.op==="convert"&&c.id===id),id);
    await p.waitForTimeout(300);
    return p.evaluate(()=>sent.filter(c=>c.op==="convert").at(-1));
  }
  const note=await drag("5",action("toggleSection/2"));
  assert.equal(note.dest,"2026-12-28/note2");
  await tap("toggleSection/0");
  const call=await drag("6",action("edit/2026-12-29/12:00"));
  assert.equal(call.dest,"2026-12-29/12:00");
  await p.setViewportSize({width:844,height:390});
  await p.locator(".sunday-strip").first().waitFor();
  await grip.press("ArrowDown");
  await shot("landscape");
  await p.setViewportSize({width:390,height:844});
  await p.locator(".writing-shortcuts").waitFor();
  assert.ok(Math.abs((await pos())-saved)<2);
  await p.reload();await grip.waitFor();
  assert.ok(Math.abs((await pos())-saved)<2);
  assert.deepEqual(errors,[]);
  console.log("Passed list sizing, screen rotation, double-tap, private progress, list and appointment drag.");
}
(async()=>{const b=await chromium.launch({channel:"chrome",headless:true});try{await run(b);}finally{await b.close();}})()
  .catch(e=>{console.error(e);process.exitCode=1;});
