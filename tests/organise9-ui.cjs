// Real planner shell, isolated in-memory entries and notebook pages.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,30);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
    window.saved={
      pages:[
        {id:"old",kind:"list",title:"Market",body:"Produce · Apples\nBakery · Bread",checks:[true,false],updated:now},
        {id:"secret",kind:"list",title:"Private basket",body:"Hidden",private:true,updated:now},
        {id:"archive",kind:"list",title:"Archive",week:"2026-12-21",body:"Archived",updated:now}
      ],
      planning8:{projects:[{id:"camping",title:"Camping"}]},
      archives:{"2026":4}
    };
    window.rows=[
      {key:"2027-11-10/11:00",text:"Pick up tent",detail:{tags:["Family"],project:"camping"}},
      {key:"2027-11-10/priority",text:"Check reservation",detail:{tags:["Trip"],project:"camping"}},
      {key:"2027-11-08/note2",text:"Repair quote",detail:{tags:["Home"],waiting:"2027-11-03",waitingFor:"Hal",follow:"2027-11-08"}},
      {key:"2027-11-08/note2",text:"Insurance documents",detail:{private:true,tags:["Secret"],waiting:"2027-11-03"}},
      {key:"2027-11-01/09:00",repeat:"Weekly",text:"Stand-up",detail:{tags:["Work"]}}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    window.DiaryNative={async request(c){
      if(c.op==="prefs")window.saved=JSON.parse(c.prefs);
      if(c.op==="save"){
        if(window.refuse){window.refuse=false;return {ok:false,error:"Simulated save failure"};}
        if(c.prefs)window.saved=JSON.parse(c.prefs);
        const row=window.rows.find(r=>r.id===c.id);
        if(row)Object.assign(row,structuredClone(c));
        else window.rows.push({id:String(window.rows.length+1),...structuredClone(c)});
      }
      return {ok:true,entries:structuredClone(window.rows),prefs:JSON.stringify(window.saved)};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const tap=s=>page.locator(s).first().tap();
  const route=a=>tap('[data-action="'+a+'"]:visible');
  const back=()=>page.evaluate(()=>window.diaryBack());
  const body=()=>page.innerText("#sheet");
  const saved=()=>page.evaluate(()=>window.saved);
  const records=()=>page.evaluate(()=>window.rows);
  const fit=async name=>{
    assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1),"Overflow in "+name);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"organise9-"+name+".png")});
  };
  await route("menu");await route("waiting");await fit("waiting");
  assert.match(await body(),/Hal · 7 days waiting · Overdue/);
  assert.doesNotMatch(await body(),/Insurance documents/);
  await page.fill("#o9-who","Joe");assert.doesNotMatch(await body(),/Repair quote/);
  await page.fill("#o9-who","Hal");await tap("[data-follow9]");
  assert.equal((await records())[2].detail.follow,"2027-11-11");
  await route("plan6/go/0");await page.fill("#o9-person","Harry");
  await tap("#o9-editor summary");await tap('#o9-editor button:has-text("Family")');
  await page.fill("#o9-tags","Family, Home, HOME, repairs");
  await tap("#sheet .save");
  assert.deepEqual((await records())[2].detail.tags,["Family","Home","repairs"]);
  assert.equal((await records())[2].detail.waitingFor,"Harry");
  await route("menu");await route("o9/tags");await fit("tags");
  assert.doesNotMatch(await body(),/Secret|Insurance documents/);
  await page.selectOption("#o9-tag","family");assert.equal(await page.locator("#o9-entries button").count(),2);
  await page.selectOption("#o9-project","camping");assert.equal(await page.locator("#o9-entries button").count(),1);
  await page.selectOption("#o9-tag","work");await page.selectOption("#o9-project","");
  await page.selectOption("#o9-scope","week");assert.match(await body(),/Nov 8, 2027/);
  await back();await route("o9/inbox");
  await page.fill("#o9-idea","Pack camp chairs");await tap("#o9-capture button");
  assert.equal((await saved()).organise9.inbox.length,1);
  await tap("[data-o9]");await page.selectOption("#o9-project","camping");
  await page.fill("#o9-date","2026-12-26");await tap("#o9-file .q-primary");
  assert.match(await body(),/outside the archive/);
  await page.fill("#o9-date","2027-11-10");
  await page.evaluate(()=>window.refuse=true);
  await tap("#o9-file .q-primary");assert.equal((await saved()).organise9.inbox.length,1);
  await tap("#o9-file .q-primary");assert.equal((await saved()).organise9.inbox.length,0);
  assert.equal((await records()).at(-1).key,"2027-11-08/note2");
  assert.equal((await records()).at(-1).detail.project,"camping");
  await page.fill("#o9-idea","Ask about the camper");await tap("#o9-capture button");
  await fit("inbox");await tap("[data-o9]");
  await page.selectOption("#o9-kind","someday");await tap("#o9-file .q-primary");
  assert.equal((await saved()).planning8.someday[0].text,"Ask about the camper");
  await back();await route("o9/shopping");assert.doesNotMatch(await body(),/Private basket|Archive/);
  await tap('button:has-text("Market")');await tap('[data-item9="1"]');
  await page.fill("#o9-category","Dairy");await page.fill("#o9-item","Milk");await tap("#o9-additem button");
  const market=(await saved()).pages.find(p=>p.id==="old");
  assert.deepEqual(market.checks,[true,true,false]);assert.match(market.body,/Dairy · Milk/);
  assert.equal(market.versions.length,2);
  await fit("shopping");
  await tap("#o9-template");await page.fill("#o9-title","Saturday");await tap("#o9-newlist button");
  await tap('button:has-text("Saturday")');await tap("#o9-newlist button");
  assert.equal(await page.locator("[data-item9]:checked").count(),0);
  assert.doesNotMatch(await body(),/Hidden/);
  await back();await back();await route("o9/packing");await fit("packing");
  await tap('button:has-text("Business trip")');await page.selectOption("#o9-project","camping");
  await tap("#o9-newlist button");await tap("[data-item9]");
  const p=(await saved()).pages.at(-1);
  assert.equal(p.kind,"list");assert.equal(p.checks[0],true);
  assert.deepEqual((await saved()).planning8.projects[0].pages,[p.id]);
  await page.setViewportSize({width:320,height:680});
  await fit("narrow");await tap("#o9-reuse");await tap("#o9-newlist button");
  assert.equal(await page.locator("[data-item9]:checked").count(),0);
  assert.equal((await saved()).pages.find(x=>x.id===p.id).checks[0],true);
  assert.deepEqual(errors,[]);
  console.log("Passed follow-ups, tag and project filters, private exclusions, capture retry, categorised checklists, template reuse and notebook history.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
