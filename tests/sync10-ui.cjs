const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const {resolve}=require("node:path"),{pathToFileURL}=require("node:url");
async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(7000);
  const issues=[];
  page.on("pageerror",e=>{issues.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    window.DiaryBuild={version:"0.10.5",build:18};
    window.sent10=[];
    const profile={ok:true,device:"Phone",online:true,onWifi:true,connected:false,manualAvailable:true};
    const now=Date.now();
    const link={id:"a",provider:"OneDrive",name:"My phone",scope:{},wifi:true,last:0,peers:[],history:[],size:0};
    window.DiaryNative={async request(c){
      if(c.op!=="sync10")return {ok:true,entries:[],prefs:"{}"};
      window.sent10.push(c);
      switch(c.action){
      case "create":case "join":
        link.provider=c.provider;link.name=c.name;profile.exchange=c.exchange;profile.connected=true;profile.link=link;profile.pending=true;break;
      case "settings":
        link.scope=c;link.position=c.position;link.wifi=c.wifi;link.auto=c.auto;break;
      case "sync":
        if(!c.choices.test)return {ok:true,total:1,conflicts:[{id:"test",kind:"Diary entry",local:"Dentist · Thursday 9 am",remote:"Dentist · Friday 11 am",both:true}]};
        link.peers=[{name:"My computer",id:"b",when:now-3600000}];link.last=now;link.size=385555;
        link.place="week/2027-02-15/1";link.history=[{text:"File verified",when:now}];profile.pending=false;
        return {...profile,completed:true,reload:true,message:"Encrypted file verified."};
      case "scan":return {ok:true,code:"PMW10-SAMPLE"};
      case "kit":return {ok:true,code:"PMW10-FICTIONAL-TEST",qr:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+k1GgAAAAASUVORK5CYII="};
      case "disconnect":profile.connected=false;delete profile.link;break;
      }
      return structuredClone(profile);
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const click=a=>page.locator('[data-action="'+a+'"]:visible').first().tap();
  const tap=a=>click("s10/"+a);
  const shot=async id=>{
    assert.ok(await page.locator("#sheet").evaluate(s=>s.scrollWidth<=s.clientWidth+1),id);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"sync10-"+id+".png")});
  };
  const back=()=>page.evaluate(()=>window.diaryBack());
  await click("menu");await tap("home");await shot("setup");
  await tap("create");await page.selectOption("#drive10","Google Drive");await page.fill("#device10","My phone");
  await tap("connect");await shot("preferences");
  assert.equal(await page.locator('input[name=money]').isChecked(),false);
  await page.check('[name=position]');await tap("save");
  await tap("run");await shot("compare");await tap("later");await tap("run");await tap("resolve");
  await page.waitForSelector("#sheet [role=alert]");
  await page.check('[value=both]');await tap("resolve");
  await page.waitForSelector('[data-action="s10/place"]');
  assert.equal(await page.evaluate(()=>sent10.filter(c=>c.action==="sync").at(-1).choices.test),"both");
  await shot("home");
  await tap("peers");assert.match(await page.locator("#sheet").innerText(),/My computer/);await back();
  await tap("history");await back();await tap("media");await back();
  await tap("kit");assert.match(await page.locator("#sheet").innerText(),/PMW10-FICTIONAL/);await tap("print");
  assert.equal(await page.locator("#printKit10").count(),0);await back();
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes("FICTIONAL")));
  await page.emulateMedia({colorScheme:"dark"});await page.setViewportSize({width:320,height:700});await shot("narrow");
  await tap("place");await click("menu");await tap("home");
  await tap("leave");await tap("disconnect");await tap("join");await tap("scan");
  assert.equal(await page.inputValue("#code10"),"PMW10-SAMPLE");
  await page.check("[name=exchange]");await tap("pair");await tap("save");
  await tap("import");await tap("export");
  assert.equal(await page.locator('[data-action="s10/import"]').count(),1);
  assert.deepEqual(issues,[]);
  console.log("Passed device setup, pairing, privacy defaults, conflict review, handoff, history, kit, print, narrow mode and file exchange.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
