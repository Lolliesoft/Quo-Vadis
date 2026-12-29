const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

async function test(browser){
  const page=await browser.newPage({viewport:{width:1580,height:900}});
  page.setDefaultTimeout(4000);
  const issues=[];
  page.on("pageerror",e=>{issues.push(e.message); console.error(e);});
  await page.addInitScript(()=>{
    window.DiaryDesktop=true;
    const today=+new Date(2027,10,10,10,22);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[today]));}static now(){return today;}};
    const entries=[
      {key:"2027-11-10/11:00",text:"Studio",duration:60},
      {key:"2027-11-10/priority",text:"Order photos"},
      {key:"2027-11-08/note2",text:"Print tickets"},
      {key:"2027-11-08/note3",text:"Private test",detail:{private:true}},
      {key:"2027-11-08/note0",text:"Call Jo"},
      {key:"2027-11-08/note1",text:"Send proofs"},
      {key:"2027-11-08/note0",text:"Private test",locked:true},
      {key:"2027-11-08/note1",text:"Private test",detail:{private:true}}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    window.sent=[];
    window.DiaryNative={async request(c){
      window.sent.push(c);
      if(c.op==="reminders")return {ok:true,priorities:true,monday:true,allowed:false,leadMinutes:15,morningMinutes:480};
      if(c.op==="desktop10")return {ok:true,sticky:c.action==="sticky",fullscreen:c.action==="fullscreen",upcoming:[today+1800000]};
      return {ok:true,entries:structuredClone(entries),prefs:"{}"};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const get=q=>page.locator(q).first();
  const action=a=>get('[data-action="'+a+'"]');
  const cell=(d,h)=>get('#paper .hour-slot[data-action="edit/2027-11-'+d+'/'+h+':00"]');
  const waitAction=async op=>page.waitForFunction(op=>window.sent.some(c=>c.op===op),op);
  const key=k=>page.keyboard.press(k);
  const dismiss=async()=>{
    for(let i=0;i<4 && !await get("#overlay").isHidden();i++) await page.evaluate(()=>window.diaryBack());
    await get("#overlay").waitFor({state:"hidden"});
  };
  const shot=async id=>{if(process.env.PMW_SHOTS)await page.screenshot({path:".preview/windows10-"+id+".png"});};
  await get(".hour-slot").waitFor();
  await shot("desk");
  assert.deepEqual(issues,[]);
  const idle = ()=>page.evaluate(()=>window.Desktop10.canBackground());
  assert.equal(await idle(),true);
  await page.evaluate(()=>document.documentElement.dataset.sync10="Paused");
  assert.equal(await get("#desk10 .w10-sync").textContent(),"Paused");
  await page.evaluate(()=>delete document.documentElement.dataset.sync10);
  assert.equal(await get("#desk10 .w10-sync").textContent(),"");
  assert.ok(await get("#desk10 aside").isVisible());
  assert.match(await get("#desk10 aside").innerText(),/Studio/);
  await action("reminders").click();
  await get("#reminders").waitFor();
  assert.equal(await idle(),false);
  assert.match(await get("#blocked").innerText(),/Windows notifications/);
  await dismiss();
  await action("desktop10/sticky").click();
  const pin=await page.evaluate(()=>sent.find(c=>c.action==="sticky"));
  assert.match(JSON.stringify(pin),/Print tickets/);
  assert.doesNotMatch(JSON.stringify(pin),/Private test/);
  assert.deepEqual(pin.lists.map(list=>list.length),[1,0,1,1]);
  assert.equal(pin.lists[2][0].label,"Call Jo");
  assert.equal(pin.lists[3][0].label,"Send proofs");
  for(const [name,slot] of [["Phone",2],["Email",3]]) {
    await page.evaluate(name=>Desktop10.show("new"+name),name);
    assert.match(await get("#sheet-title").innerText(),new RegExp(name));
    await dismiss();
    await page.evaluate(target=>Desktop10.show(target),pin.lists[slot][0].target);
    assert.equal(await get("#sheet textarea").inputValue(),pin.lists[slot][0].label);
    await dismiss();
  }
  await cell(10,11).hover();
  await key("Control+c");await key("Alt+ArrowRight");
  await cell(17,11).hover();
  await key("Control+v");await waitAction("copy");
  assert.equal(await page.evaluate(()=>sent.find(c=>c.op==="copy").dest),"2027-11-17/11:00");
  await key("Home");
  await cell(10,11).dragTo(cell(11,11));
  await waitAction("save");
  assert.equal(await page.evaluate(()=>sent.find(c=>c.op==="save").dest),"2027-11-11/11:00");
  await cell(10,11).evaluate(el=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File(["%PDF-1.7 test"],"example.pdf",{type:"application/pdf"}));
    el.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:transfer}));
  });
  await get("#f8-file").waitFor();
  assert.match(await get("#f8-entry").innerText(),/example.pdf/);
  await key("Control+s");
  await page.waitForFunction(()=>sent.some(c=>c.op==="save"&&c.prefs&&c.detail.clip));
  await get("#overlay").waitFor({state:"hidden"});
  await key("Control+n");
  await get("#sheet .save").waitFor();
  assert.equal(await idle(),false);
  await dismiss();
  assert.equal(await idle(),true);
  await key("Control+p");await get("#pdf-preview").waitFor();await shot("print");await dismiss();
  if(!await get("#overlay").isHidden())await dismiss();
  await key("Control+f");await get("#sheet").waitFor();await dismiss();
  if(!await get("#overlay").isHidden())await dismiss();
  await action("desktop10/settings").click();await get("#w10-settings").waitFor();await shot("settings");
  assert.match(await get("#w10-settings").innerText(),/automatic sync/);
  await get("#w10-settings [name=tray]").check();
  await get("#w10-settings button.save").click();
  assert.equal(await page.evaluate(()=>sent.find(c=>c.op==="desktop10"&&c.action==="save").tray),true);
  await key("F11");await get(".w10-focus").waitFor();
  assert.deepEqual(issues,[]);
  console.log("Passed desktop planner, redacted pinned lists, copy across weeks, mouse drag, attachment review, shortcuts, print preview, desktop settings and draft protection.");
}
(async()=>{
  const b=await chromium.launch({channel:"chrome",headless:true});
  try{await test(b);}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
