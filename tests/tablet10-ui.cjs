// Exercises the real writing and layout controls with a throwaway diary.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1366,height:830},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e);});
    await page.route(/^https?:/,r=>r.abort());
    await page.addInitScript(()=>{
      const now=+new Date(2027,10,10,10,20);
      window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now;}};
      const entries=["One","Two","Three","Four"].map((text,i)=>({id:String(i+1),key:"2027-11-09/priority",text,priority:true}));
      window.prefs={pages:[
        {id:"a",kind:"notebook",title:"Packing list",body:"Clean brushes",updated:4},
        {id:"b",kind:"notebook",title:"Kiln",body:"<b>Price tags</b>",updated:2},
        {id:"c",kind:"notebook",title:"Private page",body:"Secret",private:true,updated:6},
        {id:"d",kind:"notebook",title:"Deleted page",body:"Save for later",deleted:now,updated:3}
      ]};
      window.DiaryNative={async request(c){
        if(c.prefs)window.prefs=JSON.parse(c.prefs);
        return {ok:true,entries,prefs:JSON.stringify(window.prefs)};
      }};
    });
    const open=()=>page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
    const tap=selector=>page.locator(selector).first().tap();
    const resize=async(width,height,n)=>{
      await page.setViewportSize({width,height});
      await page.waitForFunction(n=>document.querySelectorAll("#paper > svg.page").length===n,n);
      assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth && document.querySelector("#phone-header").scrollWidth<=innerWidth),true);
    };
    await open();
    await page.waitForSelector(".tablet10 #phone-header");
    assert.equal(await page.locator("#paper>svg.page").count(),2);
    assert.match(await page.locator("#paper").textContent(),/Four/);
    await tap('[data-t10="dock"]');
    assert.equal(await page.locator("#t10-pages option").count(),2);
    assert.match(await page.locator("#t10-pages article").innerText(),/Clean brushes/);
    await page.selectOption("#t10-pages select","1");
    assert.match(await page.locator("#t10-pages article").innerText(),/<b>Price tags/);
    await tap("#t10-edit");
    assert.equal(await page.inputValue("#s6-body"),"<b>Price tags</b>");
    assert.ok(await page.locator("#t10-pages").evaluate(el=>el.inert));
    await tap('#sheet [data-action="dismiss"]');
    if(await page.locator("#overlay").isVisible())await tap('#sheet [data-action="dismiss"]');
    await page.locator("#overlay").waitFor({state:"hidden"});
    await tap('#t10-pages [data-t10="dock"]');
    await resize(760,1024,1);
    await tap('[data-t10="options"]');
    await page.selectOption("#t10-view","spread");
    await page.locator("#t10-fold").fill("58");
    await tap("#t10-stylus"); await tap("#t10-apply");
    assert.equal(await page.locator("#paper>svg.page").count(),2);
    const ratio=await page.locator("#paper").evaluate(el=>el.firstElementChild.getBoundingClientRect().width/el.clientWidth);
    assert.ok(Math.abs(ratio-.58)<.003,ratio);
    await resize(1220,840,2);
    await tap('#phone-header [data-action="folio/ink"]');
    await tap('[data-action="folio/start"]');
    await page.waitForSelector(".f8-edit");
    const box=await page.locator('[data-action="edit/2027-11-09/priority"]').boundingBox();
    const x=box.x+box.width*.45,y=box.y+box.height*.6;
    const pixels=()=>page.locator(".f8-edit").evaluate(el=>el.getContext("2d").getImageData(0,0,el.width,el.height).data.some(v=>v));
    await page.touchscreen.tap(x,y);
    assert.equal(await pixels(),false);
    const cdp=await page.context().newCDPSession(page);
    for(const [type,delta] of [["mousePressed",0],["mouseMoved",20],["mouseReleased",20]])
      await cdp.send("Input.dispatchMouseEvent",{type,pointerType:"pen",button:"left",x:x+delta,y,buttons:type==="mouseReleased"?0:1,clickCount:1});
    assert.equal(await pixels(),true);
    await tap(".f8-ink button:last-child");
    await page.waitForSelector(".f8-edit",{state:"detached"});
    assert.equal(await page.evaluate(()=>prefs.paper8.drawings["2027-11-08"][0].id),"2027-11-09/priority");
    await resize(360,790,1);
    assert.equal(await page.locator("[data-t10]").count(),0);
    await resize(850,394,2);
    assert.equal(await page.locator("#phone-header").isVisible(),false);
    await resize(655,798,2);
    await tap('[data-t10="options"]');
    await page.selectOption("#t10-view","auto");
    await tap("#t10-apply");
    await resize(600,900,1);
    await resize(1000,650,2);
    await tap('[data-t10="dock"]');
    assert.equal(await page.locator("#paper>svg.page").count(),1);
    assert.deepEqual(errors,[]);
    console.log("Passed tablet layout, fold, split, dock privacy, ink, palm filtering and handset fallback.");
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
