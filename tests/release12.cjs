// Rebuild the store artwork from a fictional diary, without a native profile.
const {chromium}=require("playwright-core"),assert=require("node:assert/strict");
const {resolve}=require("node:path"), {pathToFileURL}=require("node:url");
const out=resolve(__dirname,"../release/iteration12");
async function capture(browser){
  const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(()=>{
    const time=+new Date(2027,11,22,10,32);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[time]));}static now(){return time;}};
    const data=[
      ...["Send cards","Gift list","Print album","Pack bags","Bake bread","Family","Call home"].map((text,i)=>["2027-12-"+(20+i)+"/priority",text]),
      ["2027-12-22/priority","Call Jo"],["2027-12-20/11:30","Post office",30],["2027-12-21/14:00","Photo lab",45],
      ["2027-12-22/12:30","Lunch with Jo",60],["2027-12-22/15:30","Gift wrap",60],["2027-12-23/17:00","Train",90],
      ["2027-12-24/16:00","Dinner",120],["2027-12-25/13:00","Skating",90],["2027-12-26/15:00","Trail walk",75],
      ...["Buy stamps","Order prints","Wrap gifts","Write cards","Find skates","Book tickets"].map(s=>["2027-12-20/note2",s]),
      ...["Dinner at six","Bring album","Train tickets","Call bakery"].map(s=>["2027-12-20/note3",s]),
      ...["Read","Hike","Paint","Plant","Travel","Camp","Swim","Family","Study","Write","Photos","Celebrate"].map((t,i)=>["2027-"+String(i+1).padStart(2,"0")+"/month",t])
    ];
    const entries=data.map(([key,text,duration],i)=>({key,text,duration,id:String(i+1),done:text==="Write cards"}));
    window.DiaryNative={async request(c){return {ok:true,entries:structuredClone(entries),prefs:"{}"};}};
  });
  const shot=async id=>{
    await p.evaluate(()=>document.fonts.ready);
    await p.screenshot({path:resolve(out,id+".png")});
  };
  const act=a=>p.locator('[data-action="'+a+'"]:visible').first().tap();
  await p.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await p.locator("#paper .wf-heading").first().waitFor();
  await shot("portrait");
  await act("tab/1");await shot("weekend");
  await act("menu");await act("day12/today");await shot("today");
  await p.locator('#sheet [data-action="today"]').tap();await p.setViewportSize({width:867,height:410});
  await p.locator(".wf-book").first().waitFor();
  await shot("spread");
  await p.locator('#paper [data-action^="year/"]').first().tap();
  await p.locator(".year12-month").first().waitFor();
  assert.equal(await p.locator(".day-link").count(),365);
  assert.equal(await p.locator('[data-action$="/month"]').count(),12);
  await shot("year");
  assert.deepEqual(errors,[]);
  console.log("Captured fictional phone spreads, My Day and all 365 dates.");
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await capture(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
