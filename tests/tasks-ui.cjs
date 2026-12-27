// Run the packaged task screens with a synthetic diary. Native transaction
// validation, archive protection and backup checks live in TaskTemplateTests.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(7000);
  page.setDefaultNavigationTimeout(20000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message);});
  const target=a=>page.locator('[data-action="'+a+'"]:visible').first();
  const tap=a=>target(a).tap();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const shot=async k=>{
    assert.ok(await page.locator("#sheet").evaluate(el=>el.clientWidth>=el.scrollWidth-1),k);
    assert.equal(await page.locator('#sheet path[d="undefined"]').count(),0,k);
    if(process.env.DIARY_CAPTURES) await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"template-"+k+".png")});
  };
  const cmd=()=>page.evaluate(()=>window.commands.at(-1));
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,20);
    window.Date=class extends Date {
      constructor(...args){super(...(args.length?args:[now]));}
      static now(){return now;}
    };
    const entries=[
      {key:"2027-11-08/priority",text:"Order cake",done:true},
      {key:"2027-11-08/note2",text:"Pick up dry cleaning",carried:true,carriedTo:"2027-11-15"},
      {key:"2027-11-08/note3",text:"Dining room colours"},
      {key:"2027-11-09/priority",text:"Birthday",eventKind:"Birthday"},
      {key:"2027-11-10/priority",text:"Pack lunch",repeat:"Daily",skip:["2027-11-11"]},
      {key:"2027-11-11/priority",text:"Pack lunch",done:true},
      {key:"2027-11-13/priority",text:"Moved",carried:true,carriedTo:"2027-11-14"},
      {key:"2027-11-14/priority",text:"Moved"}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    window.commands=[];
    window.DiaryNative={async request(c){
      window.commands.push(c);
      if(c.op==="prefs") sessionStorage.prefs=c.prefs;
      if(c.op==="previewTasks") return {ok:true,taskPreview:c.tasks.map(text=>({
        text,conflict:entries.some(r=>r.text===text)?"2027-11-10":null
      }))};
      if(c.op==="applyTasks") for(const text of c.tasks) entries.push({key:c.key,text,id:String(entries.length+1)});
      return {ok:true,entries,prefs:sessionStorage.prefs||"{}"};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.evaluate(()=>document.fonts.ready);
  await tap("menu");await tap("weeklyReview");await shot("review");
  assert.deepEqual(await page.locator(".q66-counts b").allTextContents(),["2","6","1"]);
  assert.equal(await page.locator("[data-review]").count(),6);
  await page.locator("[data-review]").first().selectOption("done");
  await tap("taskTemplates/review");await back();
  assert.equal(await page.locator("[data-review]").first().inputValue(),"done");
  await tap("taskTemplates/review");await tap("tpl/new");await shot("form");
  await page.fill("#tpl-name","Before work");
  await page.selectOption("#tpl-slot","priority");
  await page.selectOption("#tpl-repeat","Daily");
  await page.fill("#tpl-lines","Pack lunch\nWater plants\nwater    plants");
  await tap("tpl/save");
  const prefs=JSON.parse((await cmd()).prefs);
  assert.deepEqual(prefs.taskTemplates,[{name:"Before work",slot:"priority",repeat:"Daily",tasks:["Pack lunch","Water plants"]}]);
  await page.fill("#tpl-until","2027-11-21");
  await shot("schedule");
  await tap("tpl/preview");await shot("preview");
  assert.equal((await cmd()).op,"previewTasks");
  assert.equal((await cmd()).key,"2027-11-10/priority");
  assert.match(await page.locator("#sheet").innerText(),/Skipped/);
  await page.locator("[data-planned-task]").uncheck();
  assert.ok(await target("tpl/apply").isDisabled());
  await page.locator("[data-planned-task]").check();
  assert.ok(await target("tpl/apply").isEnabled());
  await tap("tpl/dates");
  assert.equal(await page.locator("#tpl-until").inputValue(),"2027-11-21");
  await tap("tpl/preview");await tap("tpl/apply");
  assert.deepEqual(await cmd(),{op:"applyTasks",key:"2027-11-10/priority",
    repeat:"Daily",tasks:["Water plants"],detail:{until:"2027-11-21"}});
  await page.reload();
  await page.setViewportSize({width:320,height:640});
  await page.emulateMedia({colorScheme:"dark"});
  await tap("menu");await tap("taskTemplates");await shot("list");
  await tap("tpl/open/0");await tap("tpl/edit");
  await page.selectOption("#tpl-slot","note2");
  assert.equal(await page.locator("#tpl-repeat").inputValue(),"Weekly");
  await shot("small");
  await tap("tpl/save");
  assert.equal(await page.locator("#tpl-start").inputValue(),"2027-11-08");
  await page.fill("#tpl-start","2027-11-19");
  await page.locator("#tpl-start").blur();
  await tap("tpl/preview");await shot("narrow");
  assert.equal((await cmd()).key,"2027-11-15/note2");
  await back();await tap("tpl/edit");await tap("tpl/delete");
  await tap("tpl/remove");
  assert.equal(JSON.parse((await cmd()).prefs).taskTemplates.length,0);
  assert.deepEqual(errors,[]);
  console.log("Passed weekly totals, template editing, date selection, conflicts, preview, persistence and small-screen checks.");
}
(async()=>{const browser=await chromium.launch({channel:"chrome",headless:true});try{await test(browser);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
