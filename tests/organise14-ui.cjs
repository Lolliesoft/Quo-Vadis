// No device, cloud account or saved diary is used by these UI checks.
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
    const now=+new Date(2027,10,10,9,15);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
    const initial=[
      {key:"2027-11-08/note2",text:"Print",detail:{project:"proj",steps:[{text:"First",done:true},{text:"Second",done:false}]}},
      {key:"2027-11-08/note2",text:"Zips",done:true},
      {key:"2027-11-08/note2",text:"Apple",detail:{deadline:"2027-11-10"}},
      {key:"2027-11-08/note0",text:"Joinery",detail:{project:"proj",phoneNumber:"6135550142"}},
      {key:"2027-11-08/note1",text:"Quote",detail:{project:"proj",emailAddress:"studio@example.com"}},
      {key:"2027-11-09/09:00",text:"Assembly",detail:{project:"proj",clip:"c1"}}
    ].map((r,i)=>({id:String(i+1),...r}));
    const entries=JSON.parse(localStorage.getItem("rows")||"null")||initial;
    let prefs=localStorage.prefs||JSON.stringify({
      planning8:{projects:[{id:"proj",title:"Furniture",colour:"#224499"}]},
      organise9:{inbox:[{id:"idea",text:"Order parts",added:now}]},
      money9:{rows:[{id:"f1",name:"Delivery",kind:"expense",date:"2027-11-11",cents:1299,cadence:"once"}]},
      paper8:{clips:{c1:{name:"Plan.pdf",data:"data:application/pdf;base64,QQ=="}}}
    });
    window.commands=[];
    window.DiaryNative={async request(c){
      window.commands.push(c);
      if(c.prefs)prefs=localStorage.prefs=c.prefs;
      if(c.op==="pin")entries.find(r=>r.id===c.id).pinned=c.pinned;
      if(c.op==="save"){
        if(c.id)Object.assign(entries.find(r=>r.id===c.id),c);
        else entries.push({...c,id:String(entries.length+1)});
      }
      localStorage.rows=JSON.stringify(entries);
      return {ok:true,entries:structuredClone(entries),prefs};
    }};
  });
  const route=action=>page.locator('[data-action="'+action+'"]:visible').first().tap();
  const tap=s=>page.locator(s).first().tap();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const pref=()=>page.evaluate(()=>JSON.parse(localStorage.prefs));
  const latest=op=>page.evaluate(op=>commands.filter(c=>c.op===op).at(-1),op);
  const screen=async label=>{
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"organise14-"+label+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const list=page.locator('.week-list[data-list="2"]');
  await list.waitFor();
  assert.match(await list.textContent(),/1\/2 · 50%/);
  await route("openNote/2027-11-08/note2/1");
  await page.fill("#p8-deadline","2027-11-12");
  await page.check("#p8-remind");
  await page.check("#p8-steps .p8-check:nth-child(2) input[type=checkbox]");
  assert.match(await page.innerText(".o14-progress"),/100%/);
  await tap("#sheet .save");
  assert.equal((await latest("save")).detail.dueReminder,true);
  await route("edit/2027-11-08/note2");
  await tap(".o14-pin");
  assert.equal((await latest("pin")).pinned,true);
  await back();
  await route("toggleSection/0");
  await route("openNote/2027-11-08/note0/4");
  await page.check("#q6-wait");await tap(".o14-follow button");
  await tap("#sheet .save");
  const phone=(await latest("save")).detail;
  assert.equal(phone.follow,"2027-11-11");
  assert.equal(phone.phoneNumber,"6135550142");
  await route("menu");await route("o14/start");
  await screen("controls");
  await page.selectOption("#o14-options [name=complete]","hide");
  await page.selectOption("#o14-options [name=order]","abc");
  await tap("#o14-options .q-primary");
  assert.deepEqual(await list.locator(".list-text span:first-child").allTextContents(),["Print","Apple"]);
  assert.equal(await list.locator(".list-count small").textContent(),"2/3");
  await route("menu");await route("o14/start");await route("o14/lists");
  await page.fill('#o14-lists input[name="base-2"]',"Errands");
  await page.fill("#o14-new","Shopping");
  await tap("#o14-lists .q-primary");
  assert.match(await list.textContent(),/Errands/);
  const extra=page.locator(".o14-list");
  await extra.locator(".list-add").tap();
  await page.fill("#o14-item textarea","Screws");
  await page.selectOption('#o14-item select[name="project"]',"proj");
  await tap("#o14-item .q-primary");
  await extra.locator(".list-text").waitFor();
  assert.match(await extra.textContent(),/Screws/);
  assert.equal((await latest("prefs")).key,"2027-11-08/note2");
  await screen("week");
  await page.reload();
  await extra.waitFor();
  assert.match(await extra.textContent(),/Screws/);
  await extra.locator("[data-week-icon]").tap();
  assert.equal(await extra.locator("[data-week-icon]").getAttribute("aria-expanded"),"false");
  await page.setViewportSize({width:844,height:390});
  await page.locator(".sunday-strip").first().waitFor();
  await extra.locator("[data-week-icon]").tap();
  assert.equal(await extra.locator(".list-text").innerText(),"Screws");
  await page.setViewportSize({width:390,height:844});
  await route("menu");await route("p8/projects");await route("p8/project/proj");
  await tap("#p8-links");await tap("[data-payment8]");await tap("#p8-return");
  assert.equal((await pref()).money9.rows[0].project,"proj");
  const project=await page.innerText("#sheet");
  for(const text of ["Plan.pdf","Delivery","Screws","Errands","Joinery","Quote","Assembly"])assert.ok(project.includes(text),text);
  await screen("project");
  await back();await back();await route("w13/start");await route("w13/inbox");
  await tap("[data-o9]");
  assert.equal(await page.inputValue("#o9-date"),"2027-11-15");
  await page.selectOption("#o9-kind","note2");await tap("#o9-file .q-primary");
  assert.equal((await latest("save")).key,"2027-11-15/note2");
  assert.equal((await pref()).organise9.inbox.length,0);
  await page.fill("#o9-idea","Wood glue");
  await tap("#o9-capture .q-primary");await tap("[data-o9]");
  await page.selectOption("#o9-kind",{label:"Shopping"});
  await tap("#o9-file .q-primary");
  await tap("#o9-resume");await page.locator('[data-action="w13/next"]').waitFor();
  const stored=await pref();
  assert.equal(stored.organise9.inbox.length,0);
  const filed=stored.organise14.customItems.find(r=>r.text==="Wood glue");
  assert.equal(filed.week,"2027-11-15");
  assert.equal(filed.section,stored.organise14.customItems.find(r=>r.text==="Screws").section);
  assert.deepEqual(errors,[]);
  console.log("Passed task progress, morning reminders, pinning, follow-up, filters, custom lists, payments, attachments and Inbox planning.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
