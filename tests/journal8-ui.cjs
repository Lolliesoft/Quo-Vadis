// Simulated phone storage, including archived and protected records. No device data.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
async function run(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(17000);
  page.setDefaultNavigationTimeout(90000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.stack);console.error(e.stack);});
  if(process.env.DIARY_CAPTURES)await page.exposeFunction("captureDiaryPDF",async()=>{
    await page.pdf({path:resolve(process.env.DIARY_CAPTURES,"journal8-review.pdf"),printBackground:true,preferCSSPageSize:true});
  });
  await page.addInitScript(()=>{
    const now=+new Date(2028,2,2,10,30);
    window.Date=class extends Date{
      constructor(...args){super(...(args.length?args:[now]));}
      static now(){return now;}
    };
    const entries=[
      {id:"1",key:"2028-02-29/11:30",text:"Studio appointment",done:true},
      {id:"2",key:"2028-02-28/note2",text:"Pack pottery",done:true},
      {id:"3",key:"2028-03-02/priority",text:"Write letter",done:false},
      {id:"4",key:"2028-03-02/12:00",text:"Skipped session",done:false},
      {id:"5",key:"2028-03-02/12:30",text:"Protected appointment",locked:true,done:true}
    ];
    window.DiaryNative={async request(c){
      if(!localStorage.prefs){
        const pic=document.createElement("canvas");
        const ctx=pic.getContext("2d");
        ctx.fillStyle="#99c4d6";ctx.fillRect(0,0,300,150);
        ctx.fillStyle="#fff5bd";ctx.beginPath();ctx.arc(225,54,28,0,2*Math.PI);ctx.fill();
        ctx.fillStyle="#2b6859";ctx.fillRect(0,100,300,50);
        const jpeg=pic.toDataURL("image/jpeg");
        const p={id:"trip",title:"Lake trip",kind:"journal",body:"Found a hidden island",fav:true,day:"2028-02-29",photos:{a:jpeg,b:jpeg},photoIds:["a","b"]};
        localStorage.prefs=JSON.stringify({breaks:[["2028-02-29","2028-02-29"]],archives:{2027:3},pages:[p,
          {...p,id:"removed",deleted:now,title:"Deleted title",body:"Deleted memory"},
          {...p,id:"locked",private:true,title:"Protected page",body:"Protected memory"},
          {id:"public",kind:"notebook",title:"Travel plans",body:"Maps"}],
          planning8:{projects:[{id:"completed",title:"Ceramics class",completed:"2028-02-26"}]}});
      }
      if(c.op==="prefs"){
        if(window.failOnce){window.failOnce=false;return {ok:false,error:"Simulated failed write"};}
        localStorage.prefs=c.prefs;
      }
      if(c.op==="print"){
        const output=document.querySelector("#print-pages");
        window.printed={portrait:c.portrait,text:output.innerText,pictures:output.querySelectorAll("img").length};
        await window.captureDiaryPDF?.();
      }
      if(c.op==="journalAccess")return {ok:!window.deny};
      return {ok:true,prefs:localStorage.prefs,entries};
    }};
  });
  const at=selector=>page.locator("#sheet "+selector).first();
  const tap=cmd=>page.locator('[data-action="'+cmd+'"]:visible').first().tap();
  const text=()=>page.locator("#sheet").innerText();
  const details=()=>page.evaluate(()=>JSON.parse(localStorage.prefs).journal8);
  const back=()=>page.evaluate(()=>window.diaryBack());
  const button=()=>at('button[type="submit"]').tap();
  const menu=async cmd=>{
    await page.reload({waitUntil:"domcontentloaded"});
    await page.locator("#overlay").waitFor({state:"hidden"});
    await tap("menu");
    await tap(cmd);
  };
  const shot=async name=>{
    assert.ok(await page.locator("#sheet").evaluate(e=>e.scrollWidth<=e.clientWidth+2),"Overflow on "+name);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"journal8-"+name+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href,{waitUntil:"domcontentloaded"});
  await menu("j8/habits");await tap("j8/habit");await shot("new");
  await at("#j8-label").fill("Walk in the park");await at("#j8-starts").fill("2028-02-28");
  await at("#j8-target").selectOption("3");await at("#j8-reminder").fill("08:15");await button();
  await at(".j8-week").waitFor();
  const h=(await details()).habits[0], tick=d=>"j8/tick/"+h.id+"/"+d;
  assert.equal(h.reminder,495);assert.equal(h.target,3);
  assert.ok(await at('[data-action="'+tick("2028-02-29")+'"]').isDisabled());
  assert.ok(await at('[data-action="'+tick("2028-03-04")+'"]').isDisabled());
  await tap(tick("2028-02-28"));await tap(tick("2028-03-01"));await shot("week");
  assert.deepEqual((await details()).habits[0].checks,["2028-02-28","2028-03-01"]);
  await menu("weeklyReview");await at(".j8-inline").waitFor();await tap(tick("2028-03-02"));
  assert.equal((await details()).habits[0].checks.length,3);
  await menu("j8/goals");await tap("j8/goal");await at("#j8-label").fill("Complete the exhibition");
  await at("#j8-completed").fill("2028-02-29");await button();await tap("j8/milestone");
  await at("#j8-label").fill("First sale");await at("#j8-goal").selectOption({label:"Complete the exhibition"});await button();
  assert.equal((await details()).milestones[0].goal,(await details()).goals[0].id);
  await tap("j8/annual");await shot("annual");
  assert.match(await text(),/First sale/);assert.match(await text(),/3 days/);assert.match(await text(),/Complete the exhibition/);
  assert.match(await text(),/Ceramics class/);
  await at("#j8-year").selectOption("2027");
  assert.doesNotMatch(await text(),/First sale|Walk in the park|Ceramics class/);
  await menu("j8/reflection");await at("#j8-reflectionText").fill("A quiet afternoon");
  await at('[value="Steady"]').check();await at("#j8-favourite").check();await button();await at("[role=status]").waitFor();
  assert.equal((await details()).reflections["2028-03-02"].mood,"Steady");await shot("reflection");
  await menu("j8/index");await tap("j8/reference");await at("#j8-label").fill("Été");
  await at("#j8-note").fill("Places near the lake");await at("#j8-page").selectOption("public");await button();await tap("j8/letter/E");
  assert.match(await text(),/Été/);await at("#j8-search").fill("missing");assert.match(await text(),/No matching/);
  await at("#j8-search").fill("");await shot("index");
  await page.setViewportSize({width:320,height:710});await page.emulateMedia({colorScheme:"dark"});
  await menu("j8/keepsake");await shot("keepsake");
  await at("#j8-journal").check();await at("#j8-reflections").check();await at("#j8-favourites").check();
  await at(".j8-gallery input").check();await at("#j8-preview").tap();await shot("preview");await at("#j8-print").tap();
  const output=await page.evaluate(()=>window.printed);
  assert.equal(output.pictures,1);assert.ok(output.portrait);
  for(const word of ["Found a hidden island","A quiet afternoon","Pack pottery","Studio appointment","Complete the exhibition","First sale","Walk in the park","Vacations","Public holidays"])assert.ok(output.text.includes(word),word);
  assert.doesNotMatch(output.text,/Protected|Deleted|Write letter|Skipped session/);
  assert.match(output.text,/Ceramics class/);
  assert.equal(output.text.split("Found a hidden island").length,2);
  await page.waitForFunction(()=>!document.getElementById("print-pages"));
  await back();await back();await page.evaluate(()=>{window.DiaryJournalLocked=true;window.deny=true;});
  await tap("j8/keepsake");
  assert.equal(await at("#j8-journal").count(),0);
  assert.equal(await at(".j8-gallery input").count(),0);
  await at("#j8-preview").tap();assert.doesNotMatch(await text(),/hidden island|quiet afternoon/);
  await menu("j8/habits");await shot("narrow");
  await at("#j8-review").uncheck();await menu("weeklyReview");
  assert.equal(await at(".j8-inline").count(),0);
  await menu("j8/habits");
  await page.evaluate(()=>window.failOnce=true);await tap(tick("2028-03-02"));
  await at("[role=alert]").waitFor();
  assert.equal((await details()).habits[0].checks.length,3);
  assert.deepEqual(errors,[]);
  console.log("Passed habits, weekly review, leap-day vacation, goals and milestones, references, reflection, keepsake, private filters and failed writes.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
