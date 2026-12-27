// Android result stubs. No real calendar, camera or address book is used.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

async function run(browser){
  const page=await browser.newPage({viewport:{width:360,height:810},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on("pageerror",e=>{console.error(e.message);errors.push(e.message);});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,10,20);
    window.Date=class extends Date{constructor(...args){super(...args.length?args:[now]);}static now(){return now;}};
    const entries=[
      {id:"1",key:"2027-11-10/10:30",text:"Print <studio>",duration:45,priority:true,detail:{location:"20 Willamette St"}},
      {id:"2",key:"2027-11-10/11:30",text:"Hidden event",detail:{private:true}},
      {id:"3",key:"2027-11-10/12:30",text:"Locked appointment",locked:true}
    ];
    window.prefs={};
    window.calls=[];
    window.DiaryNative={async request(c){
      window.calls.push(c);
      if(c.op==="prefs")window.prefs=JSON.parse(c.prefs);
      if(c.op==="android8"){
        if(c.action==="centre")return {ok:true,allowed:true,rows:[
          {section:"upcoming",at:now+3600000,key:"2027-11-10/10:30",title:"Morning",body:"Visit studio"},
          {section:"missed",at:now-3600000,key:"2027-11-10/priority",title:"Earlier",body:"Call baker"},
          {section:"snoozed",at:now+60000,key:"2027-11-10/priority",title:"Waiting",body:"Check prints"}]};
        if(c.action==="contact")return {ok:true,name:"Person <b>Smith",phone:"(555) 314-1592"};
        return {ok:true};
      }
      return {ok:true,entries,prefs:JSON.stringify(window.prefs)};
    }};
  });
  const tap=act=>page.locator('[data-action="'+act+'"]:visible').first().tap();
  const menu=async act=>{await tap("menu");await tap("a8/"+act);};
  const back=()=>page.evaluate(()=>window.diaryBack());
  const last=()=>page.evaluate(()=>window.calls.at(-1));
  const sheet=page.locator("#sheet");
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.locator("#overlay").waitFor({state:"hidden"});
  await menu("style");
  await page.selectOption('[name="background"]',"sage");
  await page.locator('[name="size"]').evaluate(el=>{el.value=18;el.dispatchEvent(new Event("input",{bubbles:true}));});
  await page.locator("#a8-style button").tap();
  assert.equal(await page.evaluate(()=>window.prefs.android8.size),18);
  await menu("lock");await page.selectOption('[name="shortcut"]',"dominant");
  await page.locator("#a8-quick button").tap();
  assert.equal(await page.evaluate(()=>window.prefs.android8.shortcut),"dominant");
  await menu("centre");await tap("a8/tab/missed");
  assert.match(await sheet.innerText(),/Call baker/);
  await tap("a8/tab/snoozed");await tap("a8/cancel/0");
  assert.ok(await page.evaluate(()=>window.calls.some(c=>c.action==="cancel"&&c.key==="2027-11-10/priority")));
  await tap("a8/tab/upcoming");
  await page.check('#a8-preview [name="enabled"]');
  await page.locator("#a8-preview button").tap();
  await page.waitForFunction(()=>window.prefs.android8.preview);
  await back();await tap("a8/links");
  assert.doesNotMatch(await sheet.innerText(),/Hidden event|Locked appointment/);
  await tap("a8/event/0");await tap("a8/contact");
  assert.match(await sheet.innerText(),/Person <b>Smith/);
  await tap("a8/dial");assert.equal((await last()).value,"5553141592");
  await tap("a8/share");
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.action==="invite")),false);
  await tap("a8/send");
  assert.deepEqual(await last(),{op:"android8",action:"invite",id:"1",key:"2027-11-10/10:30"});
  await page.setViewportSize({width:320,height:705});
  await page.emulateMedia({colorScheme:"dark"});
  assert.ok(await sheet.evaluate(s=>s.scrollWidth<=s.clientWidth+2));
  await page.evaluate(()=>{
    const art=document.createElement("canvas");art.width=520;art.height=700;
    const c=art.getContext("2d");c.fillStyle="white";c.fillRect(0,0,520,700);
    c.fillStyle="black";c.fillText("Receipt",25,25);
    window.photo=art.toDataURL("image/jpeg");
    window.scan=Android8.capture(async()=>({ok:true,photo:window.photo}),"scan",console.error);
  });
  await page.locator("[data-source=scan]").tap();
  await page.locator("[data-turn]").tap();
  await page.selectOption("[data-tone]","mono");
  await page.locator("[data-accept]").tap();
  const result=await page.evaluate(async()=>{
    const image=await window.scan;
    const photo=new Image();photo.src=image.data;await photo.decode();
    const pdf=await Android8.capture(async()=>({ok:true,name:"Sample.pdf",data:"data:application/pdf;base64,JVBERi0="}),"file");
    let call;await Android8.openFile(async cmd=>{call=cmd;return {ok:true};},pdf);
    return [photo.width,photo.height,call.action,pdf.type];
  });
  assert.deepEqual(result,[700,520,"open","application/pdf"]);
  assert.deepEqual(errors,[]);
  console.log("Passed notification centre, widget appearance, shortcut, private filtering, contact linking, calendar share confirmation, scan and PDF routes.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
