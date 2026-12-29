// Only the mock bridge receives the dialer and email commands.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

async function check(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.addInitScript(()=>{
    const now=+new Date(2026,11,28,10,20);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]))} static now(){return now}};
    const entries=[
      {id:"1",key:"2026-12-28/note0",text:"Call the rink"},
      {id:"2",key:"2026-12-28/note1",text:"Send photos",detail:{emailAddress:"jamie+team@example.com"}},
      {id:"3",key:"2026-12-28/note1",text:"Private",detail:{private:true,emailAddress:"hidden@example.com"}}
    ];
    window.sent=[];
    window.DiaryNative={async request(c){
      sent.push(structuredClone(c));
      if(c.op==="contact13")return window.unavailable?{ok:false,error:"No email app available."}:{ok:true};
      if(c.op==="save"){
        if(c.id)Object.assign(entries.find(r=>r.id===c.id),c);
        else entries.push({...c,id:String(entries.length+1)});
      }
      return {ok:true,entries:structuredClone(entries),prefs:"{}"};
    }};
  });
  const paper=page.locator("#paper");
  const act=a=>page.locator('[data-action="'+a+'"]:visible').first();
  const tap=a=>act(a).tap();
  const latest=op=>page.evaluate(op=>sent.filter(c=>c.op===op).at(-1),op);
  const save=async()=>{
    await page.locator("#sheet .save").tap();
    await page.locator("#overlay").waitFor({state:"hidden"});
  };
  const shot=async name=>{
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,name+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const phone="2026-12-28/note0",email="2026-12-28/note1";
  await tap("toggleSection/0");
  await tap("toggleSection/1");
  assert.equal(await paper.locator(".contact-go13").count(),1);
  assert.doesNotMatch(await paper.innerHTML(),/hidden@example/);
  await tap("openNote/"+phone+"/1");
  assert.equal(await page.inputValue("#contact-phoneNumber"),"");
  await page.fill("#contact-phoneNumber","(613) 555-0142");
  await save();
  assert.equal((await latest("save")).detail.phoneNumber,"(613) 555-0142");
  await tap("contact13/"+phone+"/1");
  assert.deepEqual(await latest("contact13"),{op:"contact13",action:"dial",value:"(613) 555-0142"});
  await tap("openNote/"+email+"/2");
  assert.equal(await page.inputValue("#contact-emailAddress"),"jamie+team@example.com");
  await page.fill("#contact-emailAddress","jamie@example.com");
  await shot("email-editor");
  await save();
  await tap("contact13/"+email+"/2");
  assert.deepEqual(await latest("contact13"),{op:"contact13",action:"email",value:"jamie@example.com"});
  assert.equal(await page.evaluate(()=>sent.filter(c=>c.op==="save").length),2);
  for (const i of [2,3]) {
    assert.equal(await act("toggleSection/"+i).count(),0);
    assert.ok(await act("addNote/2026-12-28/note"+i).isVisible());
  }
  await shot("contact-lists");
  await page.setViewportSize({width:844,height:390});
  await paper.locator(".page").nth(1).waitFor();
  await shot("sunday-contacts");
  await tap("edit/"+email);
  await page.locator("#sheet .contact-go13").tap();
  assert.equal((await latest("contact13")).value,"jamie@example.com");
  await page.locator("#sheet .edit-item").first().tap();
  await page.fill("#contact-emailAddress","");
  await page.check("#contact-completed");
  await save();
  assert.equal((await latest("save")).detail.emailAddress,"");
  assert.equal((await latest("save")).done,true);
  assert.equal(await paper.locator("#list-entries-1 .contact-go13").count(),0);
  await tap("menu");await tap("quickAdd");
  await page.selectOption("#qa-type","note1");
  await page.fill("#qa-add textarea","Confirm booking");
  await page.fill("#contact-emailAddress","bookings@example.com");
  await page.selectOption("#qa-type","note0");
  assert.ok(await page.isDisabled("#contact-emailAddress"));
  await page.selectOption("#qa-type","note1");
  await save();
  assert.deepEqual((await latest("save")).detail,{emailAddress:"bookings@example.com"});
  await page.evaluate(()=>window.unavailable=true);
  await tap("contact13/"+email+"/4");
  assert.match(await page.locator("#sheet [role=alert]").textContent(),/No email app/);
  assert.deepEqual(errors,[]);
  console.log("Verified optional destinations, privacy, explicit clear, quick add, weekly and full-list actions, and missing email app.");
}
(async()=>{const b=await chromium.launch({channel:"chrome"});try{await check(b)}finally{await b.close()}})()
  .catch(e=>{console.error(e);process.exitCode=1});
