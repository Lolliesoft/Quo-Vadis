const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const {resolve}=require("node:path"),{pathToFileURL}=require("node:url");
async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(6000);
  const issues=[];
  page.on("pageerror",e=>{issues.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    const today=+new Date(2027,10,10,10,22);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[today]));}static now(){return today;}};
    const entries=[
      {key:"2027-11-10/11:15",text:"Studio",duration:60,detail:{notes:"Meet Jo",category:"Work",clip:"demo"}},
      {key:"2027-11-10/priority",text:"Order photos"},
      {key:"2027-11-10/priority",text:"Order photos"},
      {key:"2027-11-08/note2",text:"Print tickets",detail:{deadline:"2027-11-09"}},
      {key:"2027-11-10/priority",text:"Secret",detail:{private:true,clip:"other"}}
    ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
    let prefs=localStorage.getItem("fiction")||"{}";
    window.sent=[];
    window.DiaryNative={async request(c){
      window.sent.push(c);
      if(c.op==="prefs"){prefs=c.prefs;localStorage.setItem("fiction",prefs);}
      if(c.op==="storageInfo")return {ok:true,bytes:1468006,available:1600624000};
      if(c.op==="reminders")return {ok:true,priorities:true,allowed:true,exact:true};
      if(c.op==="autoBackup")return {ok:true,enabled:true,lastSaved:today,history:[]};
      return {ok:true,entries:structuredClone(entries),prefs};
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const tap=q=>page.locator(q).first().tap();
  const route=a=>tap('[data-action="'+a+'"]:visible');
  const back=()=>page.evaluate(()=>window.diaryBack());
  const prefs=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("fiction")));
  const shot=async id=>{
    const ok=await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1);
    assert.ok(ok,"Overflow on "+id);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"diary9-"+id+".png")});
  };
  await route("menu");
  await page.fill(".m9-search input","money");
  assert.equal(await page.locator(".pm-group:visible").count(),1);
  await tap(".m9-search button");await route("d9/money");
  assert.deepEqual((await prefs()).favourites9,["d9/money"]);
  await tap(".m9-search button");await page.fill(".m9-search input","");
  await shot("menu");await tap(".m9-pins button");
  const add=async(name,amount,kind,start,repeat,lead=-1)=>{
    await route("d9/add");await page.fill('[name=label]',name);await page.fill('[name=amount]',amount);
    await page.selectOption('[name=kind]',kind);await page.fill('[name=start]',start);
    await page.selectOption("#payment9 [name=cadence]",repeat);
    await page.selectOption("#payment9 [name=lead]",String(lead));
    await tap("#payment9 button");
  };
  await add("Payday","1450","pay","2027-11-12","fortnight");
  await add("Home internet","72.25","bill","2027-11-04","month",1);
  await add("Music subscription","14.99","subscription","2027-11-21","month",3);
  await tap('[data-settle][data-date="2027-11-04"]');
  assert.deepEqual((await prefs()).money9.rows[1].paid,["2027-11-04"]);
  await shot("money");await route("d9/next");
  assert.equal(await page.locator('[data-settle][data-date="2027-12-04"]').getAttribute("aria-checked"),"false");
  await route("d9/year");await shot("annual");await route("d9/upcoming");
  assert.match(await page.innerText("#sheet"),/Next 90 days/);
  await page.reload();await route("menu");await tap(".m9-pins button");
  assert.equal(await page.locator('[data-settle][data-date="2027-11-04"]').getAttribute("aria-checked"),"true");
  assert.deepEqual(await page.evaluate(()=>Diary9.occurrences([{date:"2028-01-31",cadence:"month",paid:[]}],"2028-01-01","2028-04-30").map(x=>x.d)),["2028-01-31","2028-02-29","2028-03-31","2028-04-30"]);
  await back();await route("d9/digest");await tap('[name=digest]');await tap('[name=open]');
  await page.fill('[name=at]',"07:45");await shot("digest");await tap("#digest9 button");
  assert.deepEqual((await prefs()).alerts9,{digest:true,open:true,at:465,briefing:false,briefOpen:false,briefAt:480});
  await route("edit/2027-11-10/11:15");
  if(!await page.isVisible("#min9"))await page.locator("#time9").evaluate(e=>e.closest("details").open=true);
  await page.fill("#min9","37");await tap("#plus9");await tap("#q6-lead15");
  await page.fill("#travel9","44");await page.selectOption("#zone9","Europe/London");
  await tap("#sheet .save");
  const detail=await page.evaluate(()=>window.sent.findLast(c=>c.op==="save")?.detail);
  assert.equal(detail?.travelMinutes,44);assert.equal(detail.timeZone,"Europe/London");assert.deepEqual(detail.alerts,[15,37]);
  await route("menu");await route("d9/health");await page.waitForSelector(".d9-stat");
  const report=await page.innerText("#sheet");
  assert.match(report,/1 missing link/);assert.match(report,/1 matching entry/);assert.doesNotMatch(report,/Secret/);
  await page.setViewportSize({width:320,height:675});await shot("health");await back();await route("d9/money");await shot("narrow");
  assert.deepEqual(issues,[]);
  console.log("Passed menu search and favourites, payment recurrence and amounts, digest, travel time, custom reminders, permission and storage review, private item exclusion.");
}
(async()=>{
  const b=await chromium.launch({channel:"chrome",headless:true});
  try{await test(b);}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
