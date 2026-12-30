// Generate a small real font in memory. No personal font, file picker or diary needed.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");
async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  await page.addInitScript(()=>{
    const entries=[{id:"1",text:"Do not change",key:"2027-11-08/note2"}];
    window.DiaryNative={async request(c){
      if(c.op==="writing16"){
        if(c.action==="worksheet"){window.worksheet=atob(c.base64).slice(0,5);return {ok:true,saved:true}}
        return {ok:true,base64:window.sample};
      }
      if(c.prefs)localStorage.writePrefs=c.prefs;
      return {ok:true,entries,prefs:localStorage.writePrefs||"{}"};
    }};
  });
  const tap=s=>page.locator(s).first().tap();
  const act=a=>tap('[data-action="'+a+'"]:visible');
  const open=async()=>{for(const a of ["menu","themes","tab/Writing","w16"])await act(a)};
  const prefs=()=>page.evaluate(()=>JSON.parse(localStorage.writePrefs));
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await open();
  await tap("#w16-make");
  await tap('[data-hw="paper"]');await tap('[data-hw="pdf"]');
  assert.equal(await page.evaluate(()=>window.worksheet),"%PDF-");
  await tap('[data-hw="write"]');
  const pad=page.locator("#hw-pad");
  await pad.scrollIntoViewIfNeeded();
  const box=await pad.boundingBox();
  const point=(x,y)=>page.mouse.move(box.x+x*box.width,box.y+y*box.height,{steps:6});
  await point(.35,.2);await page.mouse.down();await point(.54,.45);await point(.65,.2);await point(.48,.75);await page.mouse.up();
  await tap('[data-hw="review"]');
  await page.fill("#hw-name","Studio lettering");
  await tap('[data-hw="save"]');
  await page.locator("[data-remove16]").waitFor();
  const saved=await prefs(), face=saved.personalFonts[0];
  assert.equal(face.name,"Studio lettering");assert.equal(face.id,saved.writing16.active);
  assert.equal(face.hand,true);assert.ok(face.data.length>100);
  await tap('[data-star16="'+face.id+'"]');
  assert.deepEqual((await prefs()).writing16.stars,[face.id]);
  await page.reload();
  await page.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue("--q-font").includes("PMW_"));
  await open();
  await page.evaluate(()=>{const src=JSON.parse(localStorage.writePrefs).personalFonts[0];
    window.sample=src.data;});
  await tap('[data-face16="pen3"]');
  assert.equal((await prefs()).writing16.active,"");
  await tap('[data-remove16]');await tap("#w16-remove");
  assert.equal((await prefs()).personalFonts.length,0);
  await tap("#w16-import");await page.fill("#w16-name","My imported pen");
  await tap('#w16-import-form button');
  await page.locator("[data-remove16]").waitFor();
  assert.equal((await prefs()).personalFonts[0].name,"My imported pen");
  await page.setViewportSize({width:875,height:410});
  assert.equal(await page.locator(".w16").evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await tap("#w16-back");await act("pen/1");
  assert.equal((await prefs()).writing16.active,"");
  assert.equal((await prefs()).pen,1);
  assert.deepEqual(errors,[]);
  console.log("Passed native worksheet bridge, actual drawn glyph, save, favourite, restart, font import, removal and built-in fallback.");
}
(async()=>{const b=await chromium.launch({channel:"chrome",headless:true});try{await test(b)}finally{await b.close()}})()
  .catch(e=>{console.error(e);process.exitCode=1});
