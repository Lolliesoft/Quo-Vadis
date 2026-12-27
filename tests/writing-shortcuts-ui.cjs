// Real diary panels with an isolated in-memory store and device-local draft fixture.
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");

async function exercise(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(20000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,15);
    window.Date=class extends Date {
      constructor(...args){super(...(args.length ? args:[now]));}
      static now(){return now;}
    };
    const entries=[2,3].flatMap(i=>Array.from({length:12},(_,n)=>({
      id:""+(i*20+n),key:"2027-11-08/note"+i,text:"Existing "+i+" item "+n,done:false,carried:false
    })));
    const start={scheme:3,cover:8,portraitWeeks:{"2027-11-15":0}};
    window.DiaryNative={async request(c){
      if(c.op==="prefs"){
        if(window.failSave){window.failSave=false;return {ok:false,error:"Simulated write failure"};}
        localStorage.mock=c.prefs;
      }
      if(c.op==="save"||c.op==="delete")window.modifiedEntries=true;
      return {ok:true,entries,prefs:localStorage.mock||JSON.stringify(start)};
    }};
  });
  const tap=id=>page.locator('[data-action="'+id+'"]:visible').first().tap();
  const sheet=page.locator("#sheet"),body=sheet.locator("#s6-body");
  const back=()=>page.evaluate(()=>window.diaryBack());
  const closed=()=>page.locator("#overlay").waitFor({state:"hidden"});
  const visible=()=>page.locator('#paper [data-action="writeNow/notebook"]').waitFor();
  const pages=()=>page.evaluate(()=>JSON.parse(localStorage.mock||"{}").pages||[]);
  const journal=d=>tap("nb/day/2027-11-"+d);
  const date=()=>sheet.locator("#s6-day").inputValue();
  const shot=async name=>{
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"writing66-"+name+".png")});
  };
  const buttons=async()=>{
    assert.deepEqual(await page.locator("#paper .writing-shortcuts [data-action^='writeNow']").allTextContents(),
      ["Notebook","Scratchpad","Journal"]);
    assert.ok(await page.locator("#paper .writing-shortcuts button").evaluateAll(els=>els.every(el=>
      el.clientWidth>=43&&el.clientHeight>=43&&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1)));
  };
  const position=()=>page.evaluate(()=>({
    lists:[...document.querySelectorAll(".list-scroll")].map(el=>el.scrollTop),
    first:document.querySelector("#paper .hour-slot")?.dataset.action,
    tab:document.querySelector("#phone-footer [aria-pressed=true]")?.dataset.action
  }));

  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await visible();
  await buttons();
  await tap("laterHours");
  await page.locator(".list-scroll").evaluateAll(els=>els.forEach((el,i)=>el.scrollTop=80+40*i));
  const before=await position();
  await shot("week");
  // First visit opens the index. New pages and edits save to the original week.
  await tap("writeNow/notebook");
  await tap("nb/new");
  const lines=Array.from({length:36},(_,i)=>"Line "+i).join("\n");
  await sheet.locator("#s6-title").fill("Reading page");
  await body.fill(lines);
  await body.evaluate(el=>{el.setSelectionRange(91,91);el.scrollTop=192;el.dispatchEvent(new Event("scroll"));});
  await tap("nb/save");await closed();
  assert.deepEqual(await position(),before);
  await tap("writeNow/notebook");
  assert.equal(await body.inputValue(),lines);
  assert.ok(await body.evaluate(el=>el.scrollTop>100));
  await body.fill("Updated draft");await back();await tap("nb/keep");await closed();
  await tap("writeNow/notebook");
  assert.equal(await body.inputValue(),"Updated draft");
  await tap("nb/save");await closed();
  assert.equal((await pages()).length,1);

  await tap("writeNow/scratch");
  assert.equal(await date(),"2027-11-08");
  await body.fill("One shared pad");
  await tap("nb/save");await closed();
  await tap("tab/1");await buttons();await tap("writeNow/scratch");
  assert.equal(await body.inputValue(),"One shared pad");
  await body.fill("Weekend edits");await back();await tap("nb/keep");await closed();
  await tap("tab/0");await tap("writeNow/scratch");
  assert.equal(await body.inputValue(),"Weekend edits");
  await tap("nb/save");await closed();
  assert.equal((await pages()).filter(p=>p.kind==="scratch").length,1);
  assert.deepEqual(await position(),before);

  // Journal days share the selector but never share the body or a draft ID.
  await tap("writeNow/journal");
  assert.equal(await date(),"2027-11-10");
  assert.equal(await sheet.locator(".s6-days button").count(),7);
  await body.fill("Wednesday memory");
  await shot("journal");
  await journal(13);await tap("nb/keep");
  assert.equal(await date(),"2027-11-13");
  await body.fill("Saturday entry");
  await journal(10);await tap("nb/save");
  assert.equal(await body.inputValue(),"Wednesday memory");
  await page.evaluate(()=>window.failSave=true);
  await tap("nb/save");
  await sheet.locator("[role=alert]").waitFor();
  assert.equal(await body.inputValue(),"Wednesday memory");
  await tap("nb/save");await closed();
  assert.equal((await pages()).filter(p=>p.kind==="journal").length,2);
  assert.deepEqual(await position(),before);
  await tap("writeNow/journal");await journal(13);
  assert.equal(await body.inputValue(),"Saturday entry");await back();await closed();
  await tap("writeNow/journal");
  assert.equal(await date(),"2027-11-13");await back();
  // A dated shortcut must never displace the notebook reading position.
  await tap("writeNow/notebook");
  assert.equal(await body.inputValue(),"Updated draft");
  await tap("nb/index");await sheet.locator("#s6-pages").waitFor();await back();await closed();

  await tap("toggleLists");await buttons();
  await tap("tab/1");await tap("nextWeek");await buttons();
  assert.equal(await page.locator(".week-list").count(),0);
  await tap("writeNow/journal");
  assert.equal(await date(),"2027-11-19");
  await back();await tap("tab/0");
  await tap("writeNow/journal");assert.equal(await date(),"2027-11-15");await back();
  await page.setViewportSize({width:812,height:390});
  await page.locator("#paper .page").nth(1).waitFor();
  assert.equal(await page.locator(".writing-shortcuts").count(),0);
  await page.setViewportSize({width:320,height:640});await visible();
  await page.emulateMedia({colorScheme:"dark"});await buttons();await shot("narrow");

  // Simulate removal by a restored notebook and a now-archived year.
  await page.evaluate(()=>{
    const prefs=JSON.parse(localStorage.mock);
    prefs.pages=prefs.pages.filter(p=>p.kind!=="notebook");
    prefs.archives={2027:3};
    localStorage.mock=JSON.stringify(prefs);
  });
  await page.reload();await visible();
  await tap("writeNow/notebook");await sheet.locator("#s6-pages").waitFor();await back();
  await tap("writeNow/scratch");
  assert.equal(await body.inputValue(),"Weekend edits");
  assert.ok(await body.evaluate(el=>el.readOnly));
  assert.equal(await sheet.locator('[data-action="nb/save"]').count(),0);
  await back();await closed();
  assert.equal(await page.evaluate(()=>!!window.modifiedEntries),false);
  assert.deepEqual(errors,[]);
  console.log("Writing shortcuts, week context, notebook position, journal dates, drafts, archives and narrow portrait layout passed.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await exercise(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
