// Run from the project root with playwright-core on NODE_PATH and Chrome installed.
// All captures use the shipped diary UI and a fresh browser context per screen.
// No Android device, user storage or external services are used.
const {chromium}=require("playwright-core");
const {readFileSync,writeFileSync,mkdirSync}=require("node:fs");
const {resolve,join}=require("node:path");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
const folder=join(__dirname,"art");
const project=resolve(__dirname,"..");
const fixture=require("./fixture.js");

async function screenshot(page,name,w,h){
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(i=>i.decode()));
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  });
  const png=await page.screenshot({path:join(folder,name+".png"),animations:"disabled"});
  assert.equal(png.readUInt32BE(16),w);
  assert.equal(png.readUInt32BE(20),h);
  assert.equal(png[25],2,"Expected an RGB image for "+name);
  console.log(name,w+"x"+h,png.length+" bytes");
  return png;
}
async function screen(browser,name,preferences={},actions=[],tablet=false){
  const viewport=tablet?{width:1440,height:900}:{width:360,height:640};
  const deviceScaleFactor=tablet?2:3;
  const page=await browser.newPage({viewport,deviceScaleFactor,isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  const data=fixture();
  Object.assign(data.preferences,preferences);
  if(name==="04-review"){
    for(const entry of data.entries){
      if(["Open kiln","Photos","Pack van","Pack ceramics","Print tags","Tea with Jo at 11"].includes(entry.text))
        entry.done=true;
      if(["Blue bowls for Mum","Bring cloth"].includes(entry.text))
        Object.assign(entry,{carried:true,carriedTo:"2027-11-15"});
    }
    data.preferences.forward=true;
  }
  await page.addInitScript(({entries,preferences})=>{
    const now=+new Date(2027,10,preferences.forward?14:10,10,20);
    window.Date=class extends Date{
      constructor(...args){super(...(args.length?args:[now]));}
      static now(){return now;}
    };
    window.DiaryNative={async request(command){
      if(command.op!=="load")throw new Error("Capture fixture is read-only");
      return {ok:true,entries,prefs:JSON.stringify(preferences)};
    }};
  },data);
  await page.goto(pathToFileURL(join(project,"index.html")).href);
  await page.locator(tablet?".tablet10 #phone-header":".writing-shortcuts").waitFor();
  await page.evaluate(()=>document.fonts.ready);
  if(tablet)await page.locator("#phone-header [data-t10=dock]").tap();
  for(const action of actions)await page.locator('[data-action="'+action+'"]:visible').first().tap();
  if(name==="04-review"){
    await page.locator('[data-review="0"]').selectOption("done");
    await page.locator('[data-review="1"]').selectOption("leave");
  }
  await page.waitForTimeout(450);
  assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
  const png=await screenshot(page,name,viewport.width*deviceScaleFactor,viewport.height*deviceScaleFactor);
  await page.close();
  return png;
}
async function art(browser,week){
  const page=await browser.newPage({viewport:{width:512,height:512}});
  // Google Play adds the launcher mask. Use the full-bleed Weekfold background.
  const logo=readFileSync(join(project,"mockups/iteration6/weekfold.svg"),"utf8").replace(' rx="40"','');
  const encoded=await page.evaluate(async source=>{
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=512;
    const art=new Image();
    art.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(source);
    await art.decode();
    canvas.getContext("2d").drawImage(art,0,0,512,512);
    return canvas.toDataURL("image/png").split(",")[1];
  },logo.replace("<svg ",'<svg width="512" height="512" '));
  const icon=Buffer.from(encoded,"base64");
  assert.equal(icon[25],6,"Expected an RGBA icon");
  assert.ok(icon.length<=1048576);
  writeFileSync(join(folder,"icon.png"),icon);
  console.log("icon 512x512",icon.length+" bytes");
  await page.setViewportSize({width:1024,height:500});
  const font=name=>readFileSync(join(project,"fonts",name+".woff")).toString("base64");
  await page.setContent(`
    <style>
      @font-face{font-family:Title;src:url(data:font/woff;base64,${font("Roboto-Bold")})}
      @font-face{font-family:Ink;src:url(data:font/woff;base64,${font("Caveat-Regular")})}
      *{box-sizing:border-box}
      body{margin:0;background:radial-gradient(ellipse at 82% 6%,#3a9e9c,transparent 58%),linear-gradient(118deg,#092f45,#104c69 60%,#094f62);
        width:1024px;height:500px;color:#fffbef;overflow:hidden}
      .leather{position:absolute;inset:0;mix-blend-mode:soft-light;opacity:.45}
      .seam{position:absolute;inset:14px;border:1.5px dashed #b6f5ec91;border-radius:20px;box-shadow:0 0 7px #001e322d}
      main{position:absolute;left:84px;top:161px;transform:rotate(-2deg)}
      h1{margin:0;font:77px/1 Title;letter-spacing:-3px}
      h1 span{color:#96f1df}
      p{margin:26px 0 0 4px;font:37px/1.1 Ink}
      .mark{position:absolute;left:265px;top:71px}
      .week{position:absolute;left:661px;top:34px;width:243px;transform:rotate(5deg);
        background:#082338;box-shadow:0 2px 0 #789093,0 16px 22px #02192a6e,0 44px 45px #05283d80;
        outline:1px solid #253a48;border-radius:20px;padding:6px}
      img{display:block;width:100%;border-radius:14px}
    </style>
    <svg class="leather" width="1024" height="500"><filter id="grain">
      <feTurbulence type="fractalNoise" baseFrequency=".68" numOctaves="3" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
    </filter><rect width="1024" height="500" filter="url(#grain)"/></svg>
    <div class="seam"></div>
    <main><h1>PlanMy<span>Week</span></h1>
    <svg class="mark" width="205" height="27" viewBox="0 0 205 27"><path d="M4 13Q81 1 201 8Q88 7 45 19" stroke="#ffb671" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <p>A paper planner on your phone.</p></main>
    <div class="week"><img src="data:image/png;base64,${week.toString("base64")}"></div>
  `);
  await screenshot(page,"feature",1024,500);
  await page.close();
}
(async()=>{
  mkdirSync(folder,{recursive:true});
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chrome",headless:true});
  try{
    if(!process.argv.includes("--tablet")){
      const week=await screen(browser,"01-week");
      await screen(browser,"02-journal",{scheme:3,pen:0,letterSize:19},["writeNow/journal"]);
      await screen(browser,"03-weekend",{mode:"Dark",scheme:5,cover:5},["tab/1"]);
      await screen(browser,"04-review",{scheme:3},["menu","weeklyReview"]);
      await screen(browser,"05-year",{scheme:0,vacationTint:2},["year","tab/1"]);
      await art(browser,week);
    }
    await screen(browser,"06-tablet",{scheme:3},[],true);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
