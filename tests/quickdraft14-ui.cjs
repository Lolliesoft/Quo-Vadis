// Local WebView simulation. No real contacts, storage, Drive, device or microphone.
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require("playwright-core");

async function check(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(20000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e);});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,0);
    window.Date=class extends Date{
      constructor(...args){super(...(args.length?args:[now]));}
      static now(){return now;}
    };
    window.calls=[];
    const rows=[];
    window.DiaryNative={async request(c){
      calls.push(c);
      if(c.op==="androidTool"){
        if(c.tool==="voice")return {ok:true,text:"Voice entry"};
        if(c.tool==="shared")return {ok:true,text:"Incoming text"};
      }
      if(c.op==="save")rows.push({...c,id:String(rows.length+1)});
      return {ok:true,entries:structuredClone(rows),prefs:"{}"};
    }};
  });
  const open=(k="quick")=>page.evaluate(key=>window.openReminder(key),k);
  const ready=()=>page.locator("#paper .hour-slot").first().waitFor();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const drafts=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("pmw.quick14")||"[]"));
  const saves=()=>page.evaluate(()=>calls.filter(c=>c.op==="save"));
  const form=page.locator("#qa-add"),field=form.locator("textarea"),type=form.locator("#qa-type");
  const box=form.locator(".quickdraft14"),select=box.locator("select");
  const resume=()=>box.getByText("Resume",{exact:true}).tap();
  const discard=()=>box.getByText("Discard",{exact:true}).tap();
  const save=()=>form.locator("button.save").tap();
  const date=form.locator("#qa-date"),time=form.locator("#qa-time");
  const hour=form.locator('[aria-label="Start hour"]'),minute=form.locator('[aria-label="Start minute"]');
  const length=form.locator("#p7-quick-length"),lead=form.locator("#p7-quick-lead"),urgent=form.locator("#qa-urgent");
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await ready();
  await open();
  await field.fill("Private rehearsal");
  await type.selectOption("time");
  await date.fill("2027-11-11");
  await hour.fill("4");
  await minute.fill("10");
  await form.locator("[data-period=PM]").tap();
  await length.selectOption("45");
  await lead.selectOption("15");
  await urgent.check();
  assert.equal((await drafts()).length,1);
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(calls)),/Private rehearsal/);

  // Simulate a process restart, then start two more entries from shortcuts.
  await page.reload();await ready();
  await open("shared");
  assert.equal(await field.inputValue(),"Incoming text");
  assert.equal(await box.isVisible(),false);
  await back();
  await open("voice");
  assert.equal(await field.inputValue(),"Voice entry");
  assert.equal((await drafts()).length,3);
  await save();
  assert.equal((await saves())[0].text,"Voice entry");
  assert.equal((await drafts()).length,2);
  await open();
  assert.equal(await field.inputValue(),"");
  assert.doesNotMatch(await form.innerHTML(),/Private rehearsal|Incoming text/);
  await discard();
  assert.equal((await drafts()).length,2);
  await select.selectOption({index:1});
  await discard(); // Switching drafts resets destructive confirmation.
  assert.equal((await drafts()).length,2);
  await resume();
  assert.equal(await field.inputValue(),"Private rehearsal");
  assert.equal(await type.inputValue(),"time");
  assert.equal(await date.inputValue(),"2027-11-11");
  assert.equal(await time.inputValue(),"16:10");
  assert.equal(await length.inputValue(),"45");
  assert.equal(await lead.inputValue(),"15");
  assert(await urgent.isChecked());
  assert.equal((await saves()).length,1);
  await save();
  const cmd=(await saves()).at(-1);
  assert.equal(cmd.key,"2027-11-11/16:10");
  assert.equal(cmd.duration,45);
  assert.deepEqual(cmd.detail.alerts,[15]);
  assert.equal(cmd.priority,true);
  assert.equal(cmd.allowOverlap,false);
  assert(!("dest" in cmd));
  assert.equal((await drafts()).length,1);
  await open();await discard();
  await box.getByText("Confirm discard").tap();
  assert.equal((await drafts()).length,0);
  assert.equal(await box.isVisible(),false);

  for(const [slot,id,value] of [["note0","phoneNumber","+1 555 0101"],["note1","emailAddress","mail@example.org"]]){
    const contact=form.locator("#contact-"+id);
    await type.selectOption(slot);
    await contact.fill(value);
    await back();await open();
    assert.doesNotMatch(await form.innerHTML(),/555 0101|mail@example/);
    await resume();
    assert.equal(await type.inputValue(),slot);
    assert.equal(await contact.inputValue(),value);
    await field.fill("Sample contact");
    await save();
    assert.equal((await saves()).at(-1).detail[id],value);
    assert.equal((await drafts()).length,0);
    await open();
  }
  await type.selectOption("time");
  await field.fill("Incomplete");
  await minute.fill("");
  await back();await open();await resume();
  assert.equal(await minute.inputValue(),"");
  assert(await form.locator("button.save").isDisabled());
  await field.fill("");
  assert.equal((await drafts()).length,0);
  await back();await open();
  const phrase="Dentist tomorrow at 10 am for one hour";
  await field.fill(phrase);await form.locator("#p7-interpret").tap();
  await back();await open();await resume();
  assert.equal(await type.inputValue(),"time");
  await form.locator("#p7-restore").tap();
  assert.equal(await field.inputValue(),phrase);
  assert.deepEqual(errors,[]);
  console.log("Quick add · independent drafts, explicit resume/discard, local privacy, clock, reminders, contacts and original wording passed.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await check(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
