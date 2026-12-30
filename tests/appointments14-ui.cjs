// Synthetic diary and platform replies only. Never opens Contacts, voice or maps.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");

async function check(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,5);
    window.Date=class extends Date{constructor(...a){super(...a.length?a:[now]);}static now(){return now;}};
    const rows=[
      {key:"2027-11-10/11:00",text:"Gallery visit",duration:60,detail:{bufferBefore:20,bufferAfter:15,location:"Maple Avenue",category:"Work"}},
      {key:"2027-11-10/13:00",text:"Study"},
      {key:"2027-11-11/11:00",text:"Train",duration:90},
      {key:"2027-11-11/11:45",text:"Lunch"},
      {key:"2027-11-11/23:30",text:"Late train",duration:30,detail:{bufferAfter:375}}
    ].map((r,i)=>({id:String(i+1),...r}));
    window.calls=[];
    window.DiaryNative={async request(c){
      calls.push(structuredClone(c));
      if(c.op==="android8"&&c.action==="contactEmail")return {ok:true,email:"maya@example.com",name:"Maya"};
      if(c.op==="android8"&&c.action==="contact")return {ok:true,phone:"5550101",name:"Leah",choices:["5550101","5550102"]};
      if(c.op==="androidTool"&&c.tool==="voice")return {ok:true,text:"Call to confirm"};
      if(c.op==="save") {
        const target=c.id&&rows.find(r=>r.id===c.id);
        if(target)Object.assign(target,c,{key:c.dest||c.key});
        else rows.push({...c,id:String(rows.length+1)});
      }
      return {ok:true,entries:structuredClone(rows),prefs:"{}"};
    }};
  });
  const tap=s=>page.locator(s).first().tap();
  const act=a=>tap('[data-action="'+a+'"]:visible');
  const fill=(id,text)=>page.locator(id).fill(text);
  const last=op=>page.evaluate(op=>calls.filter(c=>c.op===op).at(-1),op);
  const save=async()=>{await tap("#sheet .save");await page.locator("#overlay").waitFor({state:"hidden"});};
  const capture=async name=>{
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,name+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.locator(".a14-buffer").first().waitFor();
  assert.equal(await page.locator(".a14-shared").count(),2);
  await act("edit/2027-11-10/11:00");
  await tap("#q6-map");
  assert.equal((await last("androidTool")).value,"Maple Avenue");
  await fill("#a14-before","30");
  await tap('[data-category14="Travel"]');
  await tap('#q5-complete');
  await tap("#a14-completion .a14-speech");
  await tap("#p8-editor summary:has-text('Preparation checklist')");
  await tap("#p8-add-step");
  await fill("#p8-steps input[type=text]","Pack lunch");
  await tap('#a14-editor summary:has-text("Schedule a follow-up")');
  await tap("#a14-follow");
  const follow=await last("save");
  assert.equal(follow.key,"2027-11-17/11:00");
  assert.equal(follow.detail.bufferBefore,30);
  assert.ok(follow.createOnly&&!follow.id&&!follow.detail.completionNote);
  assert.equal(await page.locator("#a14-outcome").inputValue(),"Call to confirm");
  assert.ok(await page.locator("#sheet").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await capture("appointments14");
  await save();
  const updated=await last("save");
  assert.equal(updated.id,"1");
  assert.equal(updated.detail.bufferAfter,15);
  assert.equal(updated.detail.category,"Travel");
  assert.equal(updated.detail.completionNote,"Call to confirm");
  assert.deepEqual(updated.detail.steps,[{text:"Pack lunch",done:false}]);
  assert.equal(updated.done,true);
  await act("edit/2027-11-10/12:00");
  await fill('#sheet [aria-label="Entry"]',"Next meeting");
  await tap("#sheet .save");
  const conflict=page.locator(".s9-conflict");
  assert.match(await conflict.innerText(),/Travel time overlaps/);
  await capture("travel14");
  await tap('.s9-conflict [value="12:15"]');
  await page.locator("#overlay").waitFor({state:"hidden"});
  assert.equal((await last("save")).dest,"2027-11-10/12:15");
  const occupied=await page.evaluate(()=>Schedule9.occupied("2027-11-12",{
    timed:day=>day==="2027-11-11"?[{key:day+"/23:30",duration:30,detail:{bufferAfter:375}}]:[]
  }));
  assert.equal(occupied[0].to,375);
  await act("addNote/2027-11-08/note1");
  await tap(".a14-contact:visible");
  assert.equal(await page.locator("#contact-emailAddress").inputValue(),"maya@example.com");
  assert.equal(await page.locator('#sheet [aria-label="Note"]').inputValue(),"Maya");
  await save();
  await act("menu");await act("quickAdd");
  await page.selectOption("#qa-type","note0");
  await fill("#qa-add textarea","Keep my title");
  await tap(".a14-contact:visible");await tap('.a14-choose [value="v1"]');
  await page.locator(".a14-choose").waitFor({state:"detached"});
  assert.equal(await page.locator("#contact-phoneNumber").inputValue(),"5550102");
  assert.equal(await page.locator("#qa-add textarea").inputValue(),"Keep my title");
  await save();
  assert.deepEqual(errors,[]);
  console.log("Passed appointment preparation, completion, buffered conflicts, follow-up, contacts, voice and maps.");
}
(async()=>{const browser=await chromium.launch({channel:"chrome",headless:true});try{await check(browser);}finally{await browser.close();}})()
  .catch(e=>{console.error(e);process.exitCode=1;});
