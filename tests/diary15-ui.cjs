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
      {key:"2027-11-08/note2",text:"Apple",detail:{deadline:"2027-11-09"}},
      {key:"2027-11-08/note0",text:"Joinery",detail:{person:"Alex",project:"proj",phoneNumber:"6135550142"}},
      {key:"2027-11-08/note1",text:"Quote",detail:{person:"Alex",waiting:"2027-11-08",project:"proj",emailAddress:"studio@example.com"}},
      {key:"2027-11-10/11:00",text:"Assembly",detail:{project:"proj",clip:"c1",person:"Alex"}}
    ].map((r,i)=>({id:String(i+1),...r}));
    initial.push({id:"7",text:"Private title",key:"2027-11-08/note3",detail:{private:true,person:"Alex"}});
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
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"day15-"+label+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);

  const week=async()=>{await page.reload();await page.locator('.week-list[data-list="2"]').waitFor();};
  const menu=async action=>{await route("menu");await route(action);};
  const todayButton=page.locator('#phone-footer [data-action="today"]');
  await todayButton.tap();await page.waitForTimeout(220);
  assert.ok(!await page.locator("#sheet-title").isVisible());
  await todayButton.click({delay:700});
  assert.equal(await page.innerText("#sheet-title"),"My Day");
  assert.match(await page.innerText(".d15-stats"),/Overdue/);
  assert.match(await page.innerText(".d15-window"),/11:30/);
  await screen("today");
  await week();await menu("d15/people");
  await tap("[data-action^='d15/profile/']");
  assert.match(await page.innerText("#sheet"),/Alex/);
  assert.match(await page.innerText("#sheet"),/Assembly/);
  assert.ok(!(await page.innerText("#sheet")).includes("Private title"));
  await screen("person");
  await back();await route("d15/mail");assert.match(await page.innerText("#sheet"),/Quote/);
  await week();await route("toggleSection/0");await route("openNote/2027-11-08/note0/4");
  await tap("#diary15-fields summary");
  await page.fill("#d15-outcome","Leave details with Pat");
  await page.fill("#d15-days","4");
  await tap("#d15-wait");
  assert.equal(await page.inputValue("#q6-follow"),"2027-11-14");
  await page.check("#contact-completed");await tap("#sheet .save");
  assert.equal((await latest("save")).detail.person,"Alex");
  assert.equal((await latest("save")).detail.outcome,"Leave details with Pat");
  await route("d15/follow");
  assert.equal(await page.inputValue("#d15-follow input[type=date]"),"2027-11-14");
  await tap("#d15-follow .q-primary");
  assert.equal((await latest("save")).detail.phoneNumber,"6135550142");
  await week();await route("edit/2027-11-10/11:00");
  await tap("#diary15-fields summary:has-text('check-in')");
  await page.fill("#d15-start","2027-11-10T11:10");
  await page.fill("#d15-end","2027-11-10T11:55");
  assert.match(await page.innerText("#d15-elapsed"),/45 min actual/);
  await tap("#sheet .save");
  const actual=(await latest("save")).detail;
  assert.equal(actual.actualEnd-actual.actualStart,45*60000);
  await week();await menu("d15/reflect");assert.match(await page.innerText("#sheet"),/45 min actual/);
  await screen("reflection");
  await week();await menu("d15/batch");
  assert.ok(!(await page.innerText("#sheet")).includes("Private title"));
  await page.check("[data-pick15='0']");await page.check("[data-pick15='1']");
  await page.selectOption("#d15-op","copy");
  await tap("#d15-batch [type=submit]");assert.equal(await latest("batch15"),undefined);
  await tap("#d15-batch [type=submit]");assert.equal((await latest("batch15")).selection.length,2);
  await week();await route("search");await page.fill("#find-entry","Assembly");
  await tap("#d15-searches summary");await tap("#d15-save-search");await week();await menu("d15/saved");
  await tap("#d15-search-list [data-load15]");assert.equal(await page.inputValue("#find-entry"),"Assembly");
  await week();await menu("d15/quiet");
  assert.equal(await page.locator(".weekly-stack").count(),0);
  await screen("quiet");await page.setViewportSize({width:844,height:390});await page.waitForTimeout(250);
  await screen("quiet-wide");await tap("#exit15");
  await page.locator(".weekly-stack").waitFor();
  assert.deepEqual(errors,[]);
  console.log("Passed Today tap and hold, contact history and privacy, follow-up, check-in, reflection, multi-select preview, saved filters and quiet writing.");
}
(async()=>{const browser=await chromium.launch({channel:"chrome",headless:true});try{await test(browser);}finally{await browser.close();}})()
  .catch(e=>{console.error(e);process.exitCode=1;});
