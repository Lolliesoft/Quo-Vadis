const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const {resolve}=require("node:path"),{pathToFileURL}=require("node:url");
async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    window.DiaryBuild={version:"0.11.5",build:19};
    window.commands=[];
    const now=Date.now();
    const link={id:"P",name:"Phone",provider:"Google Drive",scope:{money:true,journal:true,attachments:true},wifi:true,
      peers:[{id:"W",name:"Windows",when:now}],history:[],last:now,received:now,seen:[],auto:false};
    const profile={ok:true,connected:true,device:"Phone",googleAvailable:true,relayAvailable:true,exchange:true,online:true,onWifi:true,link};
    let enabled=true;
    window.DiaryNative={async request(c){
      commands.push(c);
      if(c.op==="notify11"){
        if(c.action==="set")enabled=c.enabled;
        return {ok:true,enabled};
      }
      if(c.op!=="sync10")return {ok:true,entries:[],prefs:"{}"};
      switch(c.action){
      case "driveStart":case "driveJoin":
        profile.canRevert=profile.connected;profile.connected=true;profile.exchange=false;
        link.direct=true;link.relay=false;link.auto=true;break;
      case "relay":link.relay=c.enabled;link.auto=c.enabled;break;
      case "driveRevert":link.direct=false;link.auto=false;profile.exchange=true;break;
      case "driveStorage":case "driveCleanup":
        return {ok:true,count:15,used:4013820,media:3243443,usage:912345678,quota:9999999999,
          old:c.confirm?0:3,moved:c.confirm?3:0};
      case "settings":link.scope=c;link.position=c.position;link.wifi=c.wifi;link.auto=c.auto;break;
      case "sync":
        link.last=now;link.uploaded=now;link.seen=["W","P"];link.history=[{when:now,text:"Drive checked"}];
        return structuredClone({...profile,completed:true,message:"Drive checked"});
      case "pause":link.until=c.until==="resume"?0:c.until==="manual"?-1:now+3600000;break;
      }
      return structuredClone(profile);
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const click=a=>page.locator('[data-action="'+a+'"]:visible').first().tap();
  const tap=a=>click("s10/"+a);
  const back=()=>page.evaluate(()=>window.diaryBack());
  const shot=async id=>{
    assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1),id);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"sync11-"+id+".png")});
  };
  await click("menu");await tap("home");
  assert.equal(await page.evaluate(()=>Sync11CanRun()),false);
  await tap("usb");await tap("relay");await tap("google");await shot("connect");await tap("first");await tap("driveStart");
  await page.waitForSelector('[data-action="s10/storage"]');
  assert.equal(await page.locator('[data-action="s10/import"]').count(),0);
  await shot("connected");
  await tap("options");await page.uncheck("[name=notify]");await page.check("[name=position]");await tap("save");
  assert.equal(await page.evaluate(()=>commands.find(c=>c.op==="notify11"&&c.action==="set").enabled),false);
  assert.ok(await page.evaluate(()=>commands.find(c=>c.action==="settings").journal));
  await tap("pause");await shot("pause");await tap("manual");
  assert.match(await page.locator("#sheet").innerText(),/Paused until you resume/);
  await tap("resume");await tap("peers");assert.match(await page.locator("#sheet").innerText(),/Confirmed/);await back();
  await tap("storage");await shot("storage");await tap("cleanup");
  assert.equal(await page.evaluate(()=>commands.some(c=>c.action==="driveCleanup")),false);
  await tap("clean");assert.match(await page.locator("#sheet").innerText(),/Moved 3/);await back();
  await tap("google");await tap("revert");await tap("driveRevert");await tap("google");await tap("second");await tap("driveJoin");
  await page.setViewportSize({width:320,height:700});await shot("narrow");
  await page.evaluate(()=>{window.Sync11Activity(true);window.dispatchEvent(new Event("online"));});
  const initial=await page.evaluate(()=>commands.filter(c=>c.op==="load").length);
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(()=>commands.filter(c=>c.op==="load").length),initial);
  await back();await back();
  await page.waitForFunction(()=>window.Sync11CanRun());
  await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await page.waitForFunction(()=>commands.some(c=>c.action==="sync"&&c.background));
  await page.waitForFunction(n=>commands.filter(c=>c.op==="load").length>n,initial);
  assert.deepEqual(errors,[]);
  console.log("Passed automatic Google setup, USB opt-in, preferences, reminders, pause, receipts, cleanup confirmation, reconnection and deferred reload.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
