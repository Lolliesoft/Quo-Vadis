// Exercise the shipped Sync Centre UI with a local, in-memory bridge.
// The fake providers never sign in, open the network or access a real diary.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

async function test(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  page.setDefaultTimeout(12000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    window.DiaryBuild={version:"0.12.5",build:21};
    window.commands=[];
    const now=Date.now();
    let profile;
    window.setProfile=({provider,direct=true,google=true,one=true,online=true})=>{
      profile={ok:true,device:"Test phone",connected:!!provider,online,onWifi:true,
        oneDriveAvailable:one,googleAvailable:google,oneDriveClientId:"",exchange:!!provider&&!direct};
      if(provider)profile.link={id:"P",name:"Test phone",provider,direct,auto:false,scope:{journal:true,attachments:true},
        last:now,history:[],peers:[{id:"P",name:"Test phone",when:now},{id:"W",name:"Test PC",when:now}],
        seen:["P","W"],receipts:{W:now}};
      window.commands=[];
    };
    window.setProfile({});
    window.DiaryNative={async request(c){
      commands.push(c);
      if(c.op==="notify11")return {ok:true,enabled:true};
      if(c.op!=="sync10")return {ok:true,entries:[],prefs:"{}"};
      switch(c.action){
        case "driveJoin":
          window.setProfile({provider:c.provider});
          commands.push(c);profile.oneDriveClientId=c.clientId;
          break;
        case "driveTest":return {ok:true,message:"Connection verified."};
        case "pending12":return {ok:true,groups:[
          {group:"entries",added:2,changed:1,removed:0},{group:"pages",added:0,changed:1,removed:1}
        ]};
        case "versions12":return {ok:true,versions:[{id:"v1",when:now-5000,size:4096}]};
        case "preview12":return {ok:true,proof:"sample-proof",when:now-5000,added:2,edited:1,pages:3};
        case "restore12":return structuredClone({...profile,reload:true,message:"Sample version recovered."});
        case "rename12":profile.link.name=c.name;break;
        case "drivePreview":return {ok:true,message:"Test cloud ready",heads:2,bytes:10240};
        case "driveSwitch":profile.link.provider=c.provider;profile.oneDriveClientId=c.clientId||"";break;
        case "kit":return {ok:true,code:"PMW10-EXAMPLE",qr:""};
      }
      return structuredClone(profile);
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const control=name=>page.locator('#sheet [data-action="s10/'+name+'"]');
  const tap=name=>control(name).first().tap();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const body=()=>page.locator("#sheet").innerText();
  const invoked=action=>page.evaluate(action=>commands.filter(c=>c.action===action),action);
  const absent=async(...names)=>{for(const name of names)assert.equal(await control(name).count(),0,name);};
  const present=async(...names)=>{for(const name of names)await control(name).first().waitFor();};
  async function centre(config) {
    for(let i=0;i<6&&await page.locator("#overlay").isVisible();i++)await back();
    await page.evaluate(profile=>window.setProfile(profile),config);
    await page.locator('[data-action="menu"]:visible').first().tap();
    await tap("home");
    await present(config.provider?"pending12":"create");
    assert.match(await body(),/Sync Centre/);
    assert.ok(await page.locator("#sheet").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }

  await centre({google:false,one:false});
  await present("join");await absent("oneDrive","google","drivePreview","driveTest","versions12","peers");
  await centre({one:false});
  await present("google");await absent("oneDrive");
  await tap("google");await tap("first");
  assert.equal(await page.locator("#client12").count(),0);
  assert.match(await body(),/Pairing preview/);

  await centre({google:false});
  await present("oneDrive");await absent("google");
  await tap("oneDrive");await tap("second");
  await present("driveJoin");
  assert.match(await body(),/Pairing preview/);
  await page.fill("#code10","PMW10-EXAMPLE");
  await tap("driveJoin");assert.equal((await invoked("driveJoin")).length,0);
  await page.fill("#client12","00000000-0000-0000-0000-000000000001");
  await tap("driveJoin");await present("save");
  const join=(await invoked("driveJoin"))[0];
  assert.equal(join.provider,"OneDrive");assert.equal(join.code,"PMW10-EXAMPLE");assert.equal(join.confirm,true);

  await centre({provider:"Google Drive",direct:false});
  await present("pending12","import","export","google","peers");
  await absent("versions12","drivePreview","driveTest","oneDrive");
  await tap("peers");await present("rename");await absent("lost/W");

  await centre({provider:"Google Drive",online:false});
  assert.match(await body(),/Offline/);
  await tap("pending12");
  await page.getByText("Diary entries",{exact:true}).waitFor();
  assert.match(await body(),/2 new · 1 edited · 0 removed/);
  assert.match(await body(),/Notebook pages/);

  await centre({provider:"Google Drive"});
  await present("google","driveTest","drivePreview","versions12","storage");
  await absent("oneDrive","import","export");
  await tap("driveTest");await page.getByText("Connection verified.",{exact:true}).waitFor();
  await tap("peers");await present("rename","lost/W","options");
  await absent("lost/P");
  assert.match(await body(),/Confirmed latest copy.*Last receipt/);
  await tap("lost/W");await present("rotate12/W");
  assert.equal((await invoked("rotate12")).length,0);
  await back();await tap("rename");await page.fill("#name12","Handset");
  await tap("rename12");await present("peers");
  assert.match(await body(),/Handset/);
  await tap("versions12");await tap("preview12/v1");await present("restore12");
  assert.match(await body(),/2 entries to add · 1 entries to update · 3 page changes/);
  assert.equal((await invoked("restore12")).length,0);
  await tap("restore12");await present("drivePreview");
  const restore=(await invoked("restore12"))[0];
  assert.equal(restore.id,"v1");assert.equal(restore.proof,"sample-proof");assert.equal(restore.confirm,true);
  await tap("drivePreview");await present("driveSwitch");
  assert.equal((await invoked("driveSwitch")).length,0);
  assert.match(await body(),/Switch to OneDrive/);
  await page.fill("#client12","00000000-0000-0000-0000-000000000002");
  await tap("driveSwitch");await present("oneDrive");
  const change=(await invoked("driveSwitch"))[0];
  assert.equal(change.provider,"OneDrive");assert.equal(change.confirm,true);
  await absent("google","import","export");
  await tap("drivePreview");await present("driveSwitch");
  assert.match(await body(),/Switch to Google Drive/);
  assert.equal(await page.locator("#client12").count(),0);

  await page.setViewportSize({width:320,height:700});
  await centre({provider:"OneDrive",google:false});
  await present("oneDrive","driveTest","storage","versions12");await absent("google","drivePreview");
  await tap("oneDrive");await present("reconnect");await absent("first","second");
  assert.deepEqual(errors,[]);
  console.log("Passed Sync Centre provider availability, pairing preview, manual exchange, offline changes, My Devices, connection test, recovery confirmation and provider switches.");
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
