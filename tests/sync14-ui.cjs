// Isolated in-memory bridge only. No real accounts, authorisations or devices.
const {chromium}=require("playwright-core");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");

async function test(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    window.DiaryBuild={version:"0.14.0",build:26};
    const now=Date.now();
    window.commands14=[];
    window.profile14={ok:true,online:true,onWifi:true,connected:true,googleAvailable:true,
      link:{direct:true,auto:false,last:now,wifi:true,name:"Phone",id:"p",provider:"Google Drive",
        history:[],review:true,scope:{journal:true},peers:[{id:"w",name:"PC & Studio",when:now-60000}],seen:[]}};
    window.DiaryNative={async request(cmd) {
      if (cmd.op!=="sync10") return {ok:true,entries:[],prefs:"{}"};
      commands14.push(cmd);
      if (cmd.action==="compare14") return {ok:true,source:cmd.saved?"saved":"upload",
        name:cmd.saved?"Last sync":"PC & Studio",when:now,localCount:22,otherCount:21,matching:19,
        onlyHere:2,onlyOther:1,different:1,total:4,offset:0,hereRepeats:1,otherRepeats:0,
        collections:[{group:"pages",differences:2}],
        items:[{key:"2027-05-12/14:05",here:"Meet <Jo>",other:"Meet Jo",changed:now,kind:"different",localChange:true,otherChange:true},
          {key:"2027-05-10/note2",here:"Order supplies",kind:"here",localChange:true},
          {key:"2027-05-10/priority",other:"Call the studio",kind:"other",otherChange:true},
          {hidden:true,kind:"here",localChange:true}]};
      if (cmd.action==="sync") return {ok:true,otherDevice:"PC & Studio",published:now,total:1,
        conflicts:[{kind:"Diary entry",id:"fixture",local:"Phone edit",remote:"PC edit",both:true}]};
      return structuredClone(profile14);
    }};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const badge=page.locator("#phone-header .s14-badge");
  const screen=page.locator("#sheet");
  const tap=action=>screen.locator('[data-action="s10/'+action+'"]').first().tap();
  const back=()=>page.evaluate(()=>window.diaryBack());
  const close=()=>page.locator("#overlay").waitFor({state:"hidden"});
  const snap=async name=>{
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"sync14-"+name+".png")});
  };
  await badge.waitFor();
  assert.equal(await badge.innerText(),"Review");
  await snap("header");
  await badge.tap();
  await tap("compare14");await tap("read14/0");
  await screen.locator(".s14-change").first().waitFor();
  const details=await screen.innerText();
  assert.match(details,/Meet <Jo>/);
  assert.match(details,/PC & Studio/);
  assert.match(details,/14:05/);
  assert.match(details,/Private entry/);
  assert.match(details,/Possible repeats/);
  assert.equal(await page.evaluate(()=>commands14.find(c=>c.action==="compare14").peer),"w");
  await snap("comparison");
  await page.setViewportSize({width:320,height:710});
  await page.emulateMedia({colorScheme:"dark"});
  assert.ok(await screen.evaluate(s=>s.scrollWidth<=s.clientWidth+1));
  await snap("narrow");
  await back();await tap("read14/saved");
  await screen.locator(".s14-change").first().waitFor();
  assert.ok(await page.evaluate(()=>commands14.filter(c=>c.action==="compare14").at(-1).saved));
  assert.ok(await page.evaluate(()=>commands14.every(c=>["status","compare14"].includes(c.action))));
  await tap("run");
  await screen.locator("input[value=both]").check();
  assert.match(await screen.innerText(),/1 of 1 selected/);
  await tap("later");
  assert.equal(await page.evaluate(()=>commands14.filter(c=>c.action==="sync").length),1);
  await back();await close();
  assert.ok(await page.locator("#phone-header").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.evaluate(()=>Object.assign(profile14.link,{review:false,seen:["p","w"]}));
  await badge.tap();await screen.locator('[data-action="s10/compare14"]').waitFor();await back();await close();
  assert.equal(await badge.innerText(),"Synced");
  await page.evaluate(()=>{profile14.online=false;window.dispatchEvent(new Event("offline"));});
  assert.equal(await badge.innerText(),"Offline");
  await badge.tap();await tap("compare14");
  assert.equal(await screen.locator('[data-action="s10/read14/0"]').count(),0);
  assert.ok(await screen.locator('[data-action="s10/read14/saved"]').isVisible());
  assert.deepEqual(errors,[]);
  console.log("Passed sync status control, escaped read-only comparison, offline copy, narrow screen and conflict choices.");
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try { await test(browser); } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
