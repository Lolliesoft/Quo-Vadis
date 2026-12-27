// Run only with the synthetic WebView stand-in. Optional PDF goes into the
// requested test output directory, never the user's document provider.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e);});
    if(process.env.DIARY_CAPTURES)await page.exposeFunction("testPdf",async()=>{
      await page.pdf({path:resolve(process.env.DIARY_CAPTURES,"refill9.pdf"),preferCSSPageSize:true,printBackground:true});
    });
    await page.addInitScript(()=>{
      const now=+new Date(2027,1,16,8,35);
      window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now;}};
      const data=sessionStorage.getItem("fictional")||JSON.stringify({
        cover:8,six:{metal:"Silver",ribbon:"None"},
        paper8:{
          custom:[{day:"2027-02-16",category:"personal",name:"Meet the family"}],
          drawings:{"2027-02-15":[
            {id:"2027-02-16/09:00",pen:4,points:[135,410,840,460]},
            {id:"2027-02-21/23:30",pen:1,points:[240,550,600,600,820,130]}
          ]}
        }});
      window.prefs=JSON.parse(data);
      window.DiaryNative={async request(c){
        if(c.prefs){window.prefs=JSON.parse(c.prefs);sessionStorage.setItem("fictional",c.prefs);}
        if(c.op==="print"){
          const spread=document.querySelector("#print-pages .spread");
          const {width,height}=spread.getBoundingClientRect();
          window.dimensions=[width,height].map(n=>Math.round(n*254/96)/10);
          window.printText=spread.textContent;
          window.ink=[...spread.querySelectorAll(".f9-ink")].map(e=>e.getAttribute("d"));
          await window.testPdf?.();
          window.printed=true;
        }
        return {ok:true,entries:[{id:"1",key:"2027-02-16/09:00",text:"Call Pat"}],prefs:JSON.stringify(window.prefs)};
      }};
    });
    const hidden=()=>page.locator("#overlay").waitFor({state:"hidden"});
    const click=q=>page.locator(q).first().tap();
    const act=k=>click('[data-action="'+k+'"]:visible');
    const menu=async k=>{await act("menu");await act(k);};
    const prefs=()=>page.evaluate(()=>window.prefs);
    const shot=async name=>{
      assert.ok(await page.locator("#sheet").evaluate(el=>el.scrollWidth<=el.clientWidth+2),"overflow "+name);
      if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,name+".png")});
    };
    await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);await hidden();
    await menu("paperOptions");
    assert.equal(await page.inputValue("#s6-metal"),"Silver");
    await page.fill("#s6-name","Sam Lee");await page.fill("#s6-initials","SL");
    await click("#s6-elastic");
    for(const [id,choice] of Object.entries({metal:"Rose gold",grain:"Saffiano",stitch:"Saddle",edge:"Gilt",thickness:"Heavy"}))
      await page.selectOption("#s6-"+id,choice);
    await page.evaluate(()=>document.querySelector("#sheet").scrollTop=0);
    await page.waitForSelector('[data-metal="Rose gold"] .f9-elastic');
    await shot("paper9-cover");await act("nb/apply");
    assert.equal((await prefs()).six.edge,"Gilt");
    await act("folio/inside");await page.fill("#f9-name","Sam Lee");
    await page.fill("#f9-contact","sam@example.com");await page.fill("#f9-message","Thank you for looking after my diary.");
    await page.evaluate(()=>document.querySelector("#sheet").scrollTop=0);await shot("paper9-inside");
    await click("#f9-save");await hidden();
    await menu("folio/signs");await click("#f9-new");await page.selectOption("#f9-kind","Initials");
    await page.fill("#f9-label","SL");await page.selectOption("#f9-pen","Teal");
    const pad=await page.locator("#f9-pad").boundingBox();
    for(const line of [[[.43,.3],[.34,.22],[.23,.31],[.22,.44],[.36,.5],[.39,.62],[.32,.7],[.2,.65]],
      [[.59,.19],[.49,.7],[.78,.65]]]){
      const draw=([x,y])=>page.mouse.move(pad.x+x*pad.width,pad.y+y*pad.height,{steps:4});
      await draw(line[0]);await page.mouse.down();for(const pt of line.slice(1))await draw(pt);await page.mouse.up();
    }
    await click("#f9-store");await page.waitForSelector("#f9-place0");await shot("paper9-stamps");
    await click("#f9-place0");await hidden();
    const box=await page.locator('[data-action="edit/2027-02-17/priority"]').boundingBox();
    const stamp=()=>page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
    await stamp();await click(".f8-ink button:first-of-type");await stamp();await click(".f8-ink button:last-child");
    await page.locator(".f8-ink").waitFor({state:"hidden"});
    const paper=(await prefs()).paper8;
    assert.equal(paper.marks.length,1);
    assert.equal(paper.drawings["2027-02-15"].length,4);
    await page.reload();await hidden();
    await menu("folio/signs");await click("#f9-drop0");await click("#f9-delete");await page.waitForSelector("#f9-new");
    assert.equal((await prefs()).paper8.marks.length,0);
    assert.equal((await prefs()).paper8.owner.name,"Sam Lee");
    assert.equal((await prefs()).paper8.drawings["2027-02-15"].length,4);
    await act("dismiss");await act("folio/refill9");
    const preview=()=>page.locator("#pdf-preview").textContent();
    assert.doesNotMatch(await preview(),/Call Pat|MEET THE FAMILY|sam@example/);
    assert.equal(await page.locator("#pdf-preview .f9-ink").count(),0);
    await page.selectOption("#f9-trim","Custom");
    await page.fill("#f9-width","140");assert.ok(await page.locator('[data-action="print"]').isDisabled());
    await page.fill("#f9-width","100");await page.fill("#f9-height","161");
    assert.ok(await page.locator('[data-action="print"]').isEnabled());
    await page.selectOption("#f9-trim","4 × 6 in");
    await click('[data-feature="printEntries"]');
    assert.match(await preview(),/Call Pat/);assert.match(await preview(),/MEET THE FAMILY/);
    await click('[data-feature="printInk"]');assert.equal(await page.locator("#pdf-preview .f9-ink").count(),0);
    await click('[data-feature="printInk"]');await shot("paper9-refill");
    await act("print");await page.waitForFunction(()=>window.printed);
    assert.deepEqual(await page.evaluate(()=>window.dimensions),[203.2,152.4]);
    const paths=await page.evaluate(()=>window.ink);assert.equal(paths.length,4);
    assert.ok(paths.every(path=>path.startsWith("M")&&!path.includes("NaN")));
    assert.doesNotMatch(await page.evaluate(()=>window.printText),/sam@example/);
    await page.setViewportSize({width:320,height:680});await shot("paper9-narrow");
    assert.deepEqual(errors,[]);
    console.log("Passed cover, owner, grouped handwriting, stamp removal, private blank refill, Sunday ink, custom trim and 4 × 6 in physical size.");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
