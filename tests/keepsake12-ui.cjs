// Print requests are intercepted here. Only fictional diary entries appear.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  const act=a=>page.locator('[data-action="'+a+'"]:visible').first().tap();
  const field=name=>page.locator('[data-k12="'+name+'"]');
  await page.addInitScript(()=>{
    const now=+new Date(2027,11,22,12);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
    const entries=[
      {id:"1",key:"2027-12-26/priority",text:"Sunday plans"},
      {id:"2",key:"2027-12-26/14:00",text:"Secret call",detail:{private:true}},
      {id:"3",key:"2027-12-26/15:00",text:"Movie"},
      {id:"4",key:"2027-12-26/16:00",text:"Locked call",locked:true},
      {id:"5",key:"2028-01-01/17:00",text:"Next year"}
    ];
    window.writes=0;
    window.DiaryNative={async request(c){
      if(!window.prefs){
        const photo=document.createElement("canvas").toDataURL("image/jpeg");
        const entry={id:"j1",title:"A trip to the lake",kind:"journal",body:"Saw a heron",day:"2027-05-01",
          photos:{a:photo,b:photo},photoIds:["a","b"]};
        window.prefs=JSON.stringify({
          pages:[entry,{...entry,id:"j2",day:"2027-05-02",body:"Unselected page"},
            {...entry,id:"j3",title:"Secret journal",private:true},
            {...entry,id:"j4",title:"Deleted journal",deleted:now}],
          paper8:{owner:{name:"A. Reader",contact:"PRIVATE ADDRESS"},
            drawings:{"2027-12-20":[{id:"2027-12-26/priority",pen:1,points:[150,500,350,200]}]}},
          journal8:{goals:[{id:"g1",label:"First marathon",completed:"2027-04-21"}]}
        });
      }
      if(["save","prefs","restore"].includes(c.op))window.writes++;
      if(c.op==="print"){
        const host=document.querySelector("#print-pages");
        window.printed={text:host.textContent,images:host.querySelectorAll("img").length,
          ink:host.querySelectorAll(".f9-ink").length,pages:host.querySelectorAll(".spread").length,
          chapters:host.querySelectorAll(".k12-chapter").length,cover:host.firstElementChild.classList.contains("k12-cover")};
        await window.captureBook?.();
      }
      return {ok:true,entries:structuredClone(entries),prefs:window.prefs};
    }};
  });
  if(process.env.KEEP_BOOK_PDF) await page.exposeFunction("captureBook",async()=>{
    await page.pdf({path:resolve(process.env.KEEP_BOOK_PDF),printBackground:true,preferCSSPageSize:true});
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await act("menu");await act("tools");await act("pdf");await act("pdfoption/period/Keepsake");
  assert.equal(await page.locator(".k12-choice [aria-pressed=true]").textContent(),"Diary keepsake");
  assert.equal(await field("owner").inputValue(),"");
  assert.equal(await page.locator(".k12-options :checked:not(option)").count(),0);
  assert.doesNotMatch(await page.locator(".k12-options").textContent(),/Secret journal|Deleted journal|PRIVATE ADDRESS/);
  const writes=await page.evaluate(()=>window.writes);
  await page.locator("#k12-name").tap();
  await field("cover").selectOption("8");
  await field("entries").check();await field("ink").check();await field("goals").check();
  await page.locator(".k12-options summary").first().tap();await field("page-0").check();
  await page.locator(".k12-options summary").last().tap();await field("photo-1").check();
  await field("memory").fill("Hiked the trail");
  await field("reflection").fill("Be curious <always>");
  await act("pdfoption/size/A4");
  assert.equal(await field("page-0").isChecked(),true);
  assert.equal(await field("photo-1").isChecked(),true);
  assert.match(await page.locator("#pdf-preview").textContent(),/A. Reader/);
  if(process.env.DIARY_CAPTURES) {
    await page.locator("#pdf-preview").scrollIntoViewIfNeeded();
    await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"keepsake12.png")});
  }
  await act("print");
  await page.waitForFunction(()=>!!window.printed&&!document.getElementById("print-pages"),null,{timeout:90000});
  const job=await page.evaluate(()=>window.printed);
  assert.ok(job.cover);assert.equal(job.pages,54);assert.equal(job.chapters,4);
  assert.equal(job.images,1);assert.equal(job.ink,1);
  for(const t of ["Hiked the trail","Be curious <always>","Saw a heron","First marathon","Sunday plans","Movie","A. Reader"])assert.ok(job.text.includes(t),t);
  assert.doesNotMatch(job.text,/Unselected page|Secret call|Locked call|Secret journal|Deleted journal|PRIVATE ADDRESS|Next year/);
  assert.equal(await page.evaluate(()=>window.writes),writes);
  assert.deepEqual(errors,[]);
  console.log("Passed keepsake cover, print year, filtered entries, ink, journal and photo picks, reflection and no diary writes.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
