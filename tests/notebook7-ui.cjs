// All content is synthetic. Use a local file and the same mobile bridge as the phone editor.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function exercise(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack);});
  await page.addInitScript(()=>{
    const now=Date.now(), journal=(day,body)=>({id:day,kind:"journal",day,title:"Private "+day,body,strokes:[],updated:now});
    window.mockPrefs={cover:8,mode:"Light",pages:[
      journal("2028-02-29","First leap day"), journal("2028-03-01","Different day"),
      journal("2032-02-29","Second leap day"),journal("2036-02-29","Third leap day"),
      {kind:"notebook",id:"expired",title:"Expired copy",body:"",deleted:now-32*86400000}
    ]};
    window.DiaryNative={async request(c){
      if(c.op==="prefs"){
        if(window.fail){window.fail=false;return {ok:false,error:"Sample write failed"};}
        if(window.waitOnSave)await new Promise(resolve=>window.finishSave=resolve);
        window.mockPrefs=JSON.parse(c.prefs);
      }
      if(c.op==="photo"){
        const cvs=document.createElement("canvas");
        cvs.width=cvs.height=120;
        const ctx=cvs.getContext("2d");
        ctx.fillStyle="#94ccba";ctx.fillRect(12,12,96,96);
        return {ok:true,photo:cvs.toDataURL("image/jpeg",.78)};
      }
      if(c.op==="print"){
        const el=document.getElementById("print-pages");
        window.printed={portrait:c.portrait,text:el.innerText,photos:el.querySelectorAll("img").length,
          strong:el.querySelectorAll(".n7-readback strong").length};
      }
      if(c.op==="save")window.saved=c;
      return {ok:true,prefs:JSON.stringify(window.mockPrefs),entries:[]};
    }};
  });
  const el=sel=>page.locator("#sheet "+sel).first();
  const tap=action=>page.locator('[data-action="'+action+'"]:visible').first().tap();
  const tool=action=>el('[data-n7="'+action+'"]').tap();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const body=el("#s6-body");
  const held=()=>page.evaluate(()=>window.mockPrefs.pages.find(p=>p.kind==="notebook"));
  const select=async(a,b)=>body.evaluate((e,r)=>e.setSelectionRange(...r),[a,b]);
  const hidden=()=>page.locator("#overlay").waitFor({state:"hidden"});
  const capture=async name=>{
    assert.ok(await page.locator("#sheet").evaluate(e=>e.scrollWidth<=e.clientWidth+1),"overflow in "+name);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"notebook7-"+name+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await hidden();
  await tap("writeNow/notebook");await tap("nb/new");
  await el("#s6-title").fill("Studio notes");
  await body.fill("Pack three mugs");
  await tool("case");await select(0,4);await tool("bold");
  assert.equal(await el(".n7-reader strong").innerText(),"Pack");
  await select(5,10);await tool("italic");
  await select(11,15);await tool("underline");
  await el('[data-pen="ink"]').selectOption("4");
  await el('[data-pen="highlight"]').selectOption("2");
  await el('#n7-name').fill("Forest"); await tool("savePen");
  await select(5,10);await tool("preset");
  assert.equal(await el(".n7-reader span em").innerText(),"three");
  await capture("pens");
  await tool("read");await select(0,0);await tool("check");
  await tool("read");await el("[data-inline]").tap();
  assert.equal(await body.inputValue(),"☑ Pack three mugs");
  assert.equal(await el(".n7-reader strong").innerText(),"Pack");
  await tool("case");await tool("focus");await el(".n7-reader").waitFor();
  await back();await tap("nb/photo");await tap("nb/pin");
  await page.waitForFunction(()=>document.querySelector(".n7-photos img")?.naturalWidth===120);
  await tap("nb/print");
  const pdf=await page.evaluate(()=>window.printed);
  assert.equal(pdf.photos,1);assert.ok(pdf.portrait&&pdf.strong===1);
  assert.doesNotMatch(pdf.text,/Private|leap day/);
  await tap("nb/save");await hidden();
  assert.equal((await held()).pinned,true);
  assert.equal(await page.evaluate(()=>window.mockPrefs.pages.some(p=>p.id==="expired")),false);
  await tap("writeNow/notebook");
  if(!await body.isVisible())await tool("read");
  await body.fill("Newer text");
  await page.evaluate(()=>window.waitOnSave=true);
  await page.waitForFunction(()=>!!window.finishSave);
  await body.fill("Most recent text");
  await page.evaluate(()=>{window.waitOnSave=false;window.finishSave();});
  await page.waitForFunction(()=>window.mockPrefs.pages.some(p=>p.body==="Most recent text"));
  assert.equal(await el("#n7-status").innerText(),"Saved");
  await tap("nb/save");await hidden();await tap("writeNow/notebook");
  const history=(await held()).versions;
  const index=history.findIndex(v=>v.body==="☑ Pack three mugs");
  assert.ok(index>=0);assert.ok(!history[index].photos);
  await tap("nb/history");await tap("nb/version/"+index);await tap("nb/revert/"+index);
  assert.equal(await body.inputValue(),"☑ Pack three mugs");
  assert.ok((await held()).versions.some(v=>v.body==="Most recent text"));
  await tap("nb/delete");await tap("nb/remove");await hidden();
  assert.ok((await held()).deleted);
  await tap("writeNow/notebook");await tap("nb/trash");await tap("nb/removed/0");await tap("nb/restore/0");
  assert.ok(!(await held()).deleted);assert.ok((await held()).photoIds.length===1);
  await back();await hidden();
  await tap("writeNow/scratch");await body.fill("Call the studio tomorrow");await select(0,15);
  await tap("nb/convert");await tap("nb/createTask");
  assert.equal(await el("form textarea").inputValue(),"Call the studio");
  await back();await hidden();
  assert.ok(await page.evaluate(()=>window.mockPrefs.pages.some(p=>p.kind==="scratch"&&p.body==="Call the studio tomorrow")));
  await page.evaluate(()=>{
    window.DiaryJournalLocked=true;
    window.unlockJournal7=async()=>{window.DiaryJournalLocked=false;return true;};
  });
  await tap("menu");await tap("notebook");
  assert.doesNotMatch(await el("#s6-pages").innerText(),/Private/);
  await tap("journal");await el(".s6-links summary").tap();await el("#s6-day").fill("2040-02-29");
  await tap("nb/memories");
  const text=await page.locator("#sheet").innerText();
  assert.match(text,/2036-02-29/);assert.match(text,/2032-02-29/);assert.doesNotMatch(text,/2028-/);
  await tap("nb/memory/0");assert.match(await page.locator("#sheet").innerText(),/Third leap day/);
  await back();await back();
  await page.setViewportSize({width:320,height:640});await page.emulateMedia({colorScheme:"dark"});
  await tool("case");await capture("narrow");
  await body.fill("Unfinished leap day");
  await page.evaluate(()=>window.fail=true);
  await el("[role=alert]").waitFor();
  assert.equal(await body.inputValue(),"Unfinished leap day");
  assert.ok(await page.evaluate(()=>localStorage.getItem("planmyweek.6.drafts").includes("Unfinished leap day")));
  assert.deepEqual(errors,[]);
  console.log("Notebook 7 passed rich text, pencil case, photo/PDF, autosave race and failure, versions, page recovery, tasks, privacy and leap-day checks.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await exercise(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
