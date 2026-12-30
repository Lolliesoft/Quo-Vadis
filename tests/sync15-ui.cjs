const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
async function run(browser){
  const page=await browser.newPage({viewport:{width:360,height:760},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(11000);
  const issues=[];
  page.on("pageerror",e=>issues.push(e.message));
  await page.addInitScript(()=>{
    const now=Date.now();
    window.DiaryBuild={version:"0.15.4",build:27};
    window.actions15=[];
    const link={provider:"Google Drive",direct:true,id:"a",name:"Phone",scope:{},reviewAt15:5,
      undoWhen15:now-5000,peers:[{id:"b",name:"PC & desktop",when:now-10000}],seen:["a","b"],
      receipts:{a:now-2000,b:now-1000},last:now,review:false,history:[]};
    window.DiaryNative={async request(c){
      if(c.op!=="sync10")return {ok:true,entries:[],prefs:"{}"};
      actions15.push(c);
      const status=()=>({ok:true,connected:true,online:true,onWifi:true,link:structuredClone(link)});
      if(c.action==="settings")link.reviewAt15=c.reviewAt15;
      if(c.action==="previewUndo15")return {ok:true,when:now,added:2,removed:1,edited:4,prefs:true,proof:"preview-a"};
      if(c.action==="undo15"){link.until=-1;link.undoWhen15=0;return {...status(),reload:true};}
      if(c.action==="sync"){
        if(c.choices.a)return {...status(),completed:true};
        return {ok:true,otherDevice:"PC & desktop",published:now,total:2,conflicts:[
          {kind:"Diary entry",id:"a",local:"Deleted",remote:"Collect prints <11>"},
          {kind:"Phone",id:"b",local:"Ask Jo",remote:"Ask Mina",both:true}]};
      }
      return status();
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const sheet=page.locator("#sheet"),tap=name=>sheet.locator('[data-action="s10/'+name+'"]').first().tap();
  const bulk=side=>sheet.locator('[data-bulk15="'+side+'"]').tap();
  const requests=name=>page.evaluate(x=>actions15.filter(c=>c.action===x),name);
  const shot=async name=>{if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"sync15-"+name+".png")});};
  await page.locator("#phone-header .s14-badge").tap();
  await sheet.locator(".s15-receipts").waitFor();
  assert.match(await sheet.innerText(),/PC & desktop[\s\S]*Confirmed this copy/);
  await shot("receipts");
  await tap("options");await sheet.locator("#s15-limit").fill("3");await tap("save");
  await sheet.locator(".s15-receipts").waitFor();
  assert.equal((await requests("settings")).at(-1).reviewAt15,3);
  await tap("run");await bulk("remote");
  assert.match(await sheet.innerText(),/Collect prints <11>/);
  await tap("applyAll15");
  assert.equal(await sheet.locator("input[value=remote]:checked").count(),2);
  await bulk("local");
  assert.match(await sheet.innerText(),/1 selected for removal/);
  await tap("cancelAll15");
  assert.equal(await sheet.locator("input[value=remote]:checked").count(),2);
  await bulk("local");await shot("bulk");
  await tap("applyAll15");
  assert.equal((await requests("sync")).length,1);
  await sheet.locator("input[value=both]").check();
  await tap("resolve");await sheet.locator(".s15-receipts").waitFor();
  assert.deepEqual((await requests("sync")).at(-1).choices,{a:"local",b:"both"});
  await tap("previewUndo15");await tap("laterUndo15");
  assert.equal((await requests("undo15")).length,0);
  await tap("previewUndo15");
  await sheet.locator(".s15-summary").waitFor();
  await shot("undo");
  assert.ok(await sheet.evaluate(s=>s.scrollWidth<=s.clientWidth+1));
  await tap("undo15");await sheet.locator(".s15-receipts").waitFor();
  assert.equal((await requests("undo15")).at(-1).proof,"preview-a");
  assert.match(await sheet.innerText(),/Sync paused/);
  assert.deepEqual(issues,[]);
  console.log("Passed review threshold, receipt time, per-device bulk previews, individual overrides and explicit local sync undo.");
}
(async()=>{const browser=await chromium.launch({channel:"chrome",headless:true});try{await run(browser);}finally{await browser.close();}})()
  .catch(e=>{console.error(e);process.exitCode=1;});
