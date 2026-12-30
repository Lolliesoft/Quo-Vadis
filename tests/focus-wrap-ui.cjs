// Exercise the actual SVG and fitted handwriting with an in-memory diary.
const assert = require("node:assert/strict");
const {resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright-core");

async function check(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const now=+new Date(2026,11,29,13,0);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
    const entries=[
      ["2026-12-28","Pick up the skating passes after work"],
      ["2026-12-29","Winter Capital Cup",{highlight:2}],
      ["2026-12-29","Read",{done:true}],
      ["2026-12-29","Run",{done:true}],
      ["2026-12-29","Coffee",{done:true}],
      ["2026-12-30","Call the design team",{done:true}],
      ["2026-12-31","ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"],
      ["2027-01-01","Dinner at the lake house with friends"],
      ["2027-01-03","Confirm the Sunday booking"]
    ].map(([day,text,attrs],i)=>({key:day+"/priority",id:String(i+1),text,...attrs}));
    window.DiaryNative={async request(){return {ok:true,entries:structuredClone(entries),prefs:"{}"};}};
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const paper=page.locator("#paper");
  const first=paper.locator(".focus-entry").first();
  const tap=action=>page.locator('[data-action="'+action+'"]:visible').first().tap();
  const shot=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,name+".png")});
  };
  await first.waitFor();
  const entry=word=>paper.locator(".focus-entry").filter({hasText:word}).first();
  const verify=async (word,expected)=>{
    const ink=entry(word).locator(".hand");
    const lines=await ink.allTextContents();
    assert.ok(lines.length>1,expected);
    assert.equal(lines.join("").replaceAll(" ",""),expected.replaceAll(" ",""));
    assert.ok(await ink.evaluateAll(nodes=>nodes.every((n,i)=>
      n.getComputedTextLength()<=Number(n.dataset.width)+1 &&
      (!i||+n.getAttribute("y")>+nodes[i-1].getAttribute("y")))));
  };
  await shot("focus25-portrait");
  await verify("Pick","Pick up the skating passes after work");
  await verify("Winter","Winter Capital Cup");
  await verify("Call","Call the design team");
  await verify("ABC","ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");
  assert.equal(await entry("Winter").locator(".qw-mark").count(),2);
  assert.equal(await entry("Read").locator(".mark").textContent(),"+2");
  assert.equal(await entry("Call").locator(".crossed .hand").count(),2);
  await tap("edit/2026-12-29/priority");
  await page.locator("#sheet .edit-item").first().waitFor();
  assert.equal(await page.locator("#sheet .edit-item").count(),4);
  assert.match(await page.locator("#sheet").innerText(),/Winter Capital Cup/);
  await page.evaluate(()=>window.diaryBack());
  await tap("tab/1");
  await shot("focus25-weekend");
  await verify("Dinner","Dinner at the lake house with friends");
  await page.setViewportSize({width:844,height:390});
  await paper.locator(".sunday-strip .focus-entry").waitFor();
  await shot("focus25-landscape");
  await verify("Confirm","Confirm the Sunday booking");
  await verify("Winter","Winter Capital Cup");
  const holiday=await paper.locator(".holiday").first().boundingBox();
  const lastLine=await entry("Dinner").locator(".hand").last().boundingBox();
  assert.ok(lastLine.y+lastLine.height<=holiday.y+1,"Focus should leave holiday labels clear");
  assert.deepEqual(errors,[]);
  console.log("Passed wrapped Focus, complete entries, overflow count, markers, Sunday and holidays.");
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {await check(browser);} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
