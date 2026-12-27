const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
(async () => {
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.log(e.message);});
    page.setDefaultTimeout(8000);
    if(process.env.DIARY_PDF) await page.exposeFunction("captureDiaryPdf",async()=>{
      await page.pdf({path:resolve(process.env.DIARY_PDF),preferCSSPageSize:true,printBackground:true});
    });
    await page.addInitScript(()=>{
      const now=+new Date(2027,11,30,8,15);
      window.Date=class extends Date {constructor(...args){super(...(args.length?args:[now]));} static now(){return now;}};
      const entries=[
        {id:"1",key:"2027-12-27/note3", text:"Unfinished"},
        {id:"2",key:"2027-12-28/priority", text:"Open",priority:true},
        {id:"3",key:"2027-12-27/note2", text:"Closed",done:true},
        {id:"4",key:"2027-12-28/09:15", text:"Time", duration:30},
        {id:"5",key:"2027-12-29/priority", text:"Birthday",eventKind:"Birthday",repeat:"Yearly"},
        {id:"6",key:"2027-01-03/23:45",text:"Late",duration:15},
        {id:"7",key:"2027-12-28/09:00",text:"Early",duration:15},
      ];
      let prefs={cover:5};
      window.commands=[];
      window.DiaryNative={async request(c){
        window.commands.push(c);
        if(c.op==="prefs")prefs=JSON.parse(c.prefs);
        if(c.op==="refill")Object.assign(prefs,{archives:{2027:5},cover:c.cover,refillIds:{2027:c.ids}});
        if(c.op==="print"){
          window.pages=document.querySelectorAll("#print-pages .print-page").length;
          window.printed=document.getElementById("print-pages").textContent;
          await window.captureDiaryPdf?.();
          window.finished=true;
        }
        return {ok:true,entries,changed:1,prefs:JSON.stringify(prefs)};
      }};
    });
    await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
    const tap=async action=>page.locator('[data-action="'+action+'"]:visible').first().tap();
    const back=async()=>page.evaluate(()=>window.diaryBack());
    const command=op=>page.evaluate(op=>window.commands.filter(c=>c.op===op).at(-1),op);
    const capture=async name=>{
      if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,name+".png")});
    };
    await tap("menu");await tap("backup");await tap("refill/cloud");await tap("refill/save");
    assert.equal((await command("cloudCopy")).share,false);
    await tap("refill/share");
    assert.equal((await command("cloudCopy")).share,true);
    await back();await back();await tap("tools");await tap("refill/calendar");await tap("refill/ics");
    assert.equal((await command("calendarExport")).year,2027);
    await back();await tap("pdf");await tap("pdfoption/period/Full");
    await capture("yr6-print");
    await tap("print");
    await page.waitForFunction(()=>window.finished,null,{timeout:65000});
    assert.equal(await page.evaluate(()=>window.pages),54);
    assert.match(await page.evaluate(()=>window.printed),/Unfinished/);
    for (const label of ["Late","Time","Early","27 Dec 2027 – 2 Jan 2028"])
      assert.ok((await page.evaluate(()=>window.printed)).includes(label), "Missing printed entry "+label);
    await back();await back();await tap("refill");await tap("refill/cover/8");
    await capture("yr6-refill");
    await tap("refill/select");
    assert.equal(await page.locator("[data-refill]").count(),2);
    await page.locator('[data-refill="2"]').check();
    await tap("refill/options");await tap("refill/preview");await tap("refill/confirm");
    assert.deepEqual(await command("refill"),{op:"refill",year:2027,ids:["2"],cover:8});
    await tap("refill/read");
    assert.match(await page.locator("#phone-header").textContent(),/Archive/);
    await tap("week");
    await tap("edit/2027-12-28/priority");
    assert.match(await page.locator("#sheet").textContent(), /read-only/);
    await tap("refill/year/2027");await tap("refill/open");
    await tap("refill/reopen");
    assert.deepEqual(JSON.parse((await command("prefs")).prefs).archives,{});
    assert.deepEqual(errors,[]);
    console.log("Passed Android export, full year, refill selection and reopening archived years.");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
