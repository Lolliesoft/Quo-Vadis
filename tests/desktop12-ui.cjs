// No real bridge, accounts, OS shortcuts, database, or user pages.
const {chromium}=require("playwright-core");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    const p=await browser.newPage({viewport:{width:1580,height:900}});
    const problems=[];
    p.on("pageerror",e=>problems.push(e.message));
    p.setDefaultTimeout(5000);
    await p.addInitScript(()=>{
      window.DiaryDesktop=true;
      const now=+new Date(2027,10,10,10,22);
      window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
      const prefs={pages:[
        {id:"a",kind:"notebook",title:"Studio",body:"Book the kiln"},
        {id:"b",kind:"notebook",title:"Trip",body:"Buy tickets"},
        {id:"c",kind:"notebook",private:true,title:"Hidden page",body:"Hidden writing"},
        {id:"d",kind:"journal",title:"Hidden journal",body:"Hidden thoughts"}
      ],paper7:{notes:{"2027-11-08":{text:"Check travel times",colour:1}}}};
      const entries=[
        {key:"2027-11-10/11:00",text:"Studio class",duration:60},
        {key:"2027-11-10/priority",text:"Order photos"},
        {key:"2027-11-10/priority",text:"Hidden focus",detail:{private:true}},
        {key:"2027-11-10/12:00",text:"Hidden time",locked:true},
        {key:"2027-11-08/note2",text:"Print tickets"},
        {key:"2027-11-08/note3",text:"Hidden note",detail:{private:true}},
        {key:"2027-11-08/note3",text:"Sketch map"},
        {key:"2027-11-08/note3",text:"Pack liners"},
        {key:"2027-11-10/priority",text:"Finished task",done:true}
      ].map((r,i)=>({id:String(i+1),done:false,carried:false,...r}));
      window.sent=[];
      window.DiaryNative={async request(c){
        window.sent.push(c);
        if(c.op==="desktop10")return {ok:true,tray:true,agenda:true,panels:c.cards?.map(card=>card.key),upcoming:[]};
        if(c.op==="reminders")return {ok:true,priorities:true,monday:true,allowed:false,leadMinutes:15,morningMinutes:480};
        return {ok:true,entries:structuredClone(entries),prefs:JSON.stringify(prefs)};
      }};
    });
    await p.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
    const action=key=>p.locator('[data-action="'+key+'"]').first();
    const cell=day=>p.locator('#paper .hour-slot[data-action="edit/2027-11-'+day+'/11:00"]').first();
    const last=()=>p.evaluate(()=>window.sent.filter(c=>c.action==="panels12").at(-1));
    const close=()=>p.evaluate(()=>window.diaryBack());
    await cell(10).waitFor();
    await p.waitForFunction(()=>window.sent.some(c=>c.action==="panels12"&&c.focus.length));
    assert.deepEqual((await last()).focus.map(x=>x.label),["Focus   Order photos"]);
    assert.equal((await last()).upcoming.length,1);
    await action("desktop10/desk").click();
    for(const label of ["Mini planner","Today","Upcoming","To do","Pin this week","Pin · Sketch","Pin · Pack"])
      await p.locator(".w12-tools button").filter({hasText:label}).first().click();
    assert.equal((await last()).cards.length,7);
    await p.locator(".w12-tools button").filter({hasText:"Weekly companion"}).click();
    const companion=(await last()).cards.find(c=>c.key==="companion");
    assert.equal(companion.rows.filter(r=>r.heading).length,7);
    assert.ok(companion.weeklyRows.some(r=>r.label==="Pack liners"));
    assert.doesNotMatch(JSON.stringify(await last()),/Hidden|Finished task/);
    await close();
    await action("desktop10/split").click();
    assert.match(await p.innerText("#w12-pane"),/Book the kiln/);
    assert.doesNotMatch(await p.innerText("#w12-pane"),/Hidden/);
    await p.selectOption("#w12-pane select","b");
    assert.equal(await p.locator("[data-tab]").count(),2);
    await p.click('[data-w12="pin"]');
    assert.equal((await last()).cards.at(-1).body,"Buy tickets");
    const sep=p.locator("#w12-pane [role=separator]");
    const width=Number(await sep.getAttribute("aria-valuenow"));
    await sep.press("ArrowLeft");
    assert.equal(Number(await sep.getAttribute("aria-valuenow")),width+20);
    await p.click('[data-tab="0"]');
    assert.match(await p.innerText("#w12-pane"),/Book the kiln/);
    await p.click('[data-w12="close"]');
    await p.evaluate(()=>Desktop10.show("quickAdd"));
    await p.waitForSelector("#qa-add");
    await p.fill("#qa-add textarea","Draft");
    await p.evaluate(()=>Desktop10.show("today"));
    assert.equal(await p.inputValue("#qa-add textarea"),"Draft");
    await close();
    await cell(10).hover();
    await p.mouse.down();
    await p.locator('#desk10 header [data-action="nextWeek"]').hover();
    await cell(17).waitFor();
    await cell(17).hover();
    await p.mouse.up();
    await p.waitForFunction(()=>sent.some(c=>c.op==="save"&&c.key==="2027-11-10/11:00"&&c.dest==="2027-11-17/11:00"));
    assert.deepEqual(problems,[]);
    console.log("Passed tray agenda, seven floating views, privacy filters, split tabs, keyboard resize, quick capture, draft safety and drag across weeks.");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
