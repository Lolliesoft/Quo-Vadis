const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  // No calls to a real weather service, location permission prompt or diary.
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.stack||e.message));
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,9,15);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
    window.wxlog=[];
    window.DiaryNative={async request(c){
      if(c.op.startsWith("weather"))window.wxlog.push(structuredClone(c));
      if(c.op==="weather16"){
        if(c.action==="search")return {ok:true,places:[{label:"Test <b>Town</b>",lat:45.424,lon:-75.6958}]};
        if(c.action==="locate")return {ok:true,lat:49.3,lon:-123.1};
        return {ok:true};
      }
      if(c.op==="weather13")return {ok:true,expires:now+3600000,points:[
        {time:now,temp:12.1,symbol:"clearsky_day"},{time:now+7200000,temp:11.9,symbol:"heavyrainandthunder"}]};
      return {ok:true,entries:[],prefs:"{}"};
    }};
  });
  const el=q=>page.locator(q).first(),click=async q=>el(q).tap();
  const act=a=>click('[data-action="'+a+'"]:visible');
  const wx=async()=>{await act("menu");await act("w13/weather");await el("#w13-city").waitFor();};
  const save=async()=>{await act("w13/saveWeather");await el("#w13-city").waitFor({state:"hidden"});};
  const calls=async action=>page.evaluate(action=>window.wxlog.filter(c=>c.action===action),action);
  const settings=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("pmw13.weather")));
  const fit=async()=>assert.ok(await el("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1),"weather panel overflow");
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await wx();
  assert.deepEqual(await page.evaluate(()=>window.wxlog),[]);
  await el("#w16-query").fill("Ottawa");assert.deepEqual(await calls("search"),[]);
  await click("#w16-search");await el("#w16-results button").waitFor();
  assert.equal(await el("#w16-results b").count(),0);
  await click("#w16-results button");
  assert.deepEqual(await calls("search"),[{op:"weather16",action:"search",query:"Ottawa"}]);
  await el("#w16-label").fill("Cottage");await click("#w16-add");
  await el("#w13-unit").selectOption("f");await fit();await save();
  await el(".w13-weather").waitFor();
  assert.match(await el(".w13-weather").textContent(),/53°/);
  assert.equal((await settings()).saved[0].label,"Cottage");
  assert.deepEqual(await calls("alert"),[]);
  await wx();await click("#w13-alerts");await save();
  await page.waitForFunction(()=>window.wxlog.some(c=>c.action==="alert"));
  assert.deepEqual(await calls("alert"),[{op:"weather16",action:"alert",kind:"thunder"}]);
  assert.ok(await el(".w16-risk").isVisible());
  await wx();await fit();assert.match(await el("#w16-current").innerText(),/Thunderstorms/);
  await click("#w13-headings");await save();assert.equal(await el(".w13-weather").count(),0);
  assert.equal((await calls("alert")).length,1);
  await wx();await click("#w16-locate");
  await page.waitForFunction(()=>document.querySelector("#w13-city option:checked").textContent.includes("Current area"));
  await click("#w13-alerts");await save();
  assert.equal((await settings()).lat,49.3);
  assert.deepEqual(await calls("locate"),[{op:"weather16",action:"locate"}]);
  await wx();await click("#w16-saved button");await el("#w13-headings").check();
  await page.setViewportSize({width:810,height:360});await fit();await save();
  assert.equal((await settings()).lat,45.42);
  await wx();await click("#w16-reset");await save();
  assert.deepEqual(await settings(),{});
  assert.equal(await el(".w13-weather").count(),0);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem("pmw13.forecast"))),{});
  assert.ok(await page.evaluate(()=>window.wxlog.every(c=>!JSON.stringify(c).includes("Cottage"))));
  assert.deepEqual(errors,[]);
  console.log("Passed opt-in weather search, one-shot position, favourites, units, heading visibility, private alerts, deduplication and clearing.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
