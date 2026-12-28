// A fictional diary, fixed local date and a write recorder. Real storage
// and notifications are covered in Diary.Core.Tests/TaskTemplateTests.
const {chromium}=require("playwright-core");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{
    const p=await browser.newPage({viewport:{width:365,height:780},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(11000);
    const errors=[];
    p.on("pageerror",e=>{errors.push(e.message);console.error(e);});
    await p.addInitScript(()=>{
      const now=+new Date(2028,0,3,10,15);
      window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
      const entries=[
        {key:"2027-04-07/09:00",text:"Dentist checkup"},
        {key:"2027-04-08/09:00",text:"Dentist secret",detail:{private:true}},
        {key:"2028-01-03/10:00",text:"Dentist this year"},
        {key:"2027-12-27/note2",text:"Wrap books"},
        {key:"2027-12-27/note3",text:"Ordinary notes"},
        {key:"2027-12-29/priority",text:"Call office"},
        {key:"2027-12-30/priority",text:"Send cards",done:true},
        {key:"2027-12-31/priority",text:"Mail gifts",carried:true},
        {key:"2028-01-04/priority",text:"Mortgage renewal",detail:{countdown:true}},
        {key:"2028-01-05/priority",text:"Birthday",eventKind:"Birthday",span:1},
        {key:"2028-01-06/13:00",text:"Studio class",detail:{countdown:true}},
        {key:"2028-01-04/12:00",text:"Private visit",detail:{private:true,countdown:true}}
      ].map((r,i)=>({id:String(i+1),since:i+500,...r}));
      window.prefs={breaks:[["2028-01-06","2028-01-08"]],pages:[
        {id:"ja",kind:"journal",title:"Cottage",day:"2027-12-25",body:"A week of vacation",updated:1},
        {id:"jb",kind:"journal",title:"Locked",day:"2027-12-26",body:"private vacation",private:true},
        {id:"jc",kind:"journal",title:"Discarded",day:"2027-12-27",body:"vacation",deleted:true},
        {id:"jd",kind:"journal",title:"Work",day:"2027-12-28",body:"a workday"}
      ],money9:{rows:[10000,10001,91000].map((cents,i)=>({id:"pay"+i,name:"Bill "+i,kind:"bill",
        date:"2027-03-01",cadence:"once",paid:[],cents,private:i===2}))}};
      window.sent=[];
      window.DiaryNative={async request(c){
        sent.push(c);
        if(c.op==="previewTasks")return {ok:true,taskPreview:c.tasks.map(text=>({text}))};
        if(c.op==="prefs")window.prefs=JSON.parse(c.prefs);
        return {ok:true,entries:structuredClone(entries),prefs:JSON.stringify(window.prefs)};
      }};
    });
    await p.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
    const tap=name=>p.locator('[data-action="'+name+'"]:visible').first().tap();
    const back=()=>p.evaluate(()=>window.diaryBack());
    const close=async()=>{for(let i=0;i<6&&await p.locator("#overlay").isVisible();i++)await back();};
    const ask=async s=>{await p.fill("#find-entry",s);return p.locator("#hits .qf-row strong").allTextContents();};
    const menu=async dest=>{await close();await tap("menu");await tap(dest);};
    await tap("search");
    assert.deepEqual(await ask("Dentist appointments last year"),["Dentist checkup"]);
    assert.deepEqual(await ask("Unfinished tasks from December"),["Call office","Wrap books"]);
    assert.deepEqual(await ask("Payments over $100"),["Bill 1"]);
    assert.deepEqual(await ask("Payments at least $100"),["Bill 0","Bill 1"]);
    await tap("found/1");await p.locator("#payment9").waitFor();await close();
    await tap("search");
    assert.deepEqual(await ask("Journal entries mentioning vacation"),["Cottage"]);
    await p.evaluate(()=>window.DiaryJournalLocked=true);
    assert.deepEqual(await ask("Journal entries mentioning vacation"),[]);
    await p.evaluate(()=>window.DiaryJournalLocked=false);
    assert.deepEqual(await ask("Journal entries mentioning vacation"),["Cottage"]);
    await tap("found/0");await p.locator("#s6-body").waitFor();
    assert.match(await p.inputValue("#s6-body"),/vacation/);

    const plans=await p.evaluate(()=>{
      const rule={start:"2027-01-01",until:"2027-01-31",weekday:5,rule:"fortnight",slot:"priority",text:"Check"};
      const dates=(opt,s)=>Tools13.schedule({...rule,...opt},s);
      const weekdays=dates({rule:"weekdays",start:"2027-06-28",until:"2027-07-04",holidays:true,vacations:true},
        {breaks:[["2027-06-29","2027-06-30"]]});
      return [dates({}),dates({rule:"second"}),dates({rule:"business"}),
        dates({rule:"quarter",until:"2027-12-31"}),dates({rule:"months",start:"2027-01-31",until:"2027-07-31"}),
        weekdays,Tools13.compile({...rule,slot:"note2"},weekdays).list];
    });
    assert.deepEqual(plans,[["2027-01-01","2027-01-15","2027-01-29"],["2027-01-08"],["2027-01-29"],
      ["2027-01-04","2027-04-05","2027-07-05","2027-10-04"],["2027-01-31","2027-04-30","2027-07-31"],
      ["2027-06-28","2027-07-02"],["2027-06-28"]]);

    await menu("t13/countdowns");
    assert.doesNotMatch(await p.innerText("#sheet"),/Private visit/);
    const toggles=p.locator("[data-count13]");
    assert.equal(await toggles.count(),4);
    for(const toggle of await toggles.all())await toggle.check();
    await tap("t13/show");
    await p.locator("#overlay").waitFor({state:"hidden"});
    assert.equal(await p.locator("#paper .t13-badge").count(),3);
    assert.match(await p.textContent("#paper"),/VACATION 3d/);
    await menu("t13/routines");await tap("t13/new");
    await p.fill("#t13-text","Studio review");await p.fill("#t13-start","2028-01-03");
    await p.fill("#t13-until","2028-02-01");
    await p.selectOption("#t13-slot","note2");await tap("t13/save");
    await p.locator('[data-action^="t13/edit/"]').first().tap();await tap("t13/preview");
    await p.locator(".t13-preview").waitFor();
    assert.ok(await p.locator("#sheet").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.equal(await p.evaluate(()=>sent.some(c=>c.op==="applyTasks")),false);
    await tap("t13/apply");
    const applied=await p.evaluate(()=>sent.find(c=>c.op==="applyTasks"));
    assert.equal(applied.key,"2028-01-17/note2");
    assert.equal(applied.repeat,"Never");
    assert.deepEqual(errors,[]);
    console.log("Passed four local search prompts, journal and entry privacy, six routine patterns, holiday and vacation skips, saved templates, preview-only until approval, and countdowns on the spread.");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
