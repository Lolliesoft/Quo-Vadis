// Chrome proxy for the Android planner UI. Never opens a phone database.
// Run with playwright-core and Chrome: node tests/profile9.cjs
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require("playwright-core");

function fixture(){
  const start=Date.UTC(2027,0,4),now=+new Date(2027,0,6,10,30);
  window.Date=class extends Date{
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  };
  const entries=[],pages=[];
  const date=d=>new Date(start+d*86400000).toISOString().slice(0,10);
  const add=(offset,slot,text,extra={})=>entries.push({
    id:String(entries.length+1),key:date(offset)+"/"+slot,text,done:false,carried:false,...extra
  });
  // Five years of bookings, weekly tasks and intermittent recurring series.
  // Multiple templates share start times, including expired repeats.
  for(let week=0;week<260;week++){
    const d=week*7;
    add(d,"note2","Shopping");
    add(d,"note3","Call the library");
    for(let i=0;i<5;i++)add(d+i,"13:00","Lunch", {duration:30});
    if(week%2===0){
      const time=String(6+week/2%12).padStart(2,"0")+":30";
      add(d,time,"Weekly appointment",{repeat:"Weekly",detail:{until:date(d+84)}});
      add(d+1,"priority","Review budget",{repeat:"Monthly",detail:{until:date(d+180)}});
    }
  }
  // Deterministic textured JPEGs, created before starting the app timer.
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext("2d"),pixels=ctx.createImageData(256,256);
  let seed=42;
  for(let i=0;i<96;i++){
    for(let n=0;n<pixels.data.length;n+=4){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      pixels.data[n]=seed>>>24;pixels.data[n+1]=seed>>>16&255;
      pixels.data[n+2]=seed>>>8&255;pixels.data[n+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    pages.push({id:"p"+i,kind:"notebook",title:"Trip "+i,body:"Notes from the trip.",updated:now-i,
      week:date(14*i),photoIds:["photo"],photos:{photo:canvas.toDataURL("image/jpeg",.75)}});
  }
  const prefs=JSON.stringify({pages});
  window.fixture9={entries:entries.length,photos:pages.length,prefsBytes:new Blob([prefs]).size};
  window.DiaryNative={async request(cmd){
    if(cmd.op==="load")window.fixture9.loadStarted=performance.now();
    return {ok:true,entries,prefs};
  }};
  window.fixture9.started=performance.now();
}

async function run(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(fixture);
  const cdp=await page.context().newCDPSession(page);
  const heap=async()=>{
    await cdp.send("HeapProfiler.collectGarbage");
    return Math.round((await cdp.send("Runtime.getHeapUsage")).usedSize/1048576*10)/10;
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await page.waitForSelector('#phone-header [data-action="nextWeek"]');
  const data=await page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const {started,loadStarted,...stats}=window.fixture9;
    return {...stats,startMs:Math.round(performance.now()-started),loadMs:Math.round(performance.now()-loadStarted)};
  });
  const initial=await heap();
  const nav=await page.evaluate(()=>{
    // Time synchronous tap handling and layout, excluding animation and round trips.
    function turn(action){
      const before=performance.now();
      const target=document.querySelector(':is(#phone-header,#phone-footer) button[data-action="'+action+'"]');
      target.click();document.getElementById("paper").getBoundingClientRect();
      return performance.now()-before;
    }
    function measure(n,action){
      const times=Array.from({length:n},()=>turn(action)).sort((a,b)=>a-b);
      const ms=i=>Math.round(times[i]*10)/10;
      return {count:n,medianMs:ms(Math.floor(n/2)),p95Ms:ms(Math.ceil(.95*n)-1)};
    }
    const turns=measure(104,"nextWeek"),weekAfter=localStorage.getItem("lastWeek");
    const firstYearMs=Math.round(turn("year")),years=measure(5,"nextWeek");
    const yearAfter=document.querySelector("#phone-header .heading strong").textContent;
    turn("week");turn("today");
    return {turns,weekAfter,firstYearMs,years,yearAfter};
  });
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const after=await heap();
  assert.deepEqual(errors,[]);
  assert.equal(nav.weekAfter,"2029-01-01/0");assert.equal(nav.yearAfter,"2034");
  assert.equal(data.entries,2080);assert.equal(data.photos,96);
  assert.ok(Number.isFinite(data.loadMs));
  console.log(JSON.stringify({...data,...nav,initialJsMiB:initial,afterJsMiB:after}));
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
