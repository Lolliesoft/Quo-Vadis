// Isolated WebView contract and synthetic paper. No phone data.
const { chromium }=require("playwright-core");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
async function exercise(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e);});
  page.setDefaultTimeout(14000);page.setDefaultNavigationTimeout(40000);
  await page.addInitScript(()=>{
    const now=+new Date(2027,1,16,8,35);
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now;}};
    let entries=[{id:"1",key:"2027-02-16/10:00",text:"Unlisted appointment",detail:{private:true,notes:"Private visit"}}];
    let prefs=JSON.stringify({pages:[{kind:"notebook",title:"Secret page",private:true,id:"p",body:"Private draft"}]});
    window.sent=[];
    window.DiaryNative={async request(c){
      window.sent.push(c);
      if(c.prefs)prefs=c.prefs;
      if(c.op==="private8")return {ok:true};
      if(c.op==="save")entries=[{...entries[0],text:c.text,detail:c.detail}];
      return {ok:true,entries:structuredClone(entries),prefs,deleted:[],available:1200000000,bytes:20000};
    }};
  });
  const tap=q=>page.locator(q).first().tap();
  const act=id=>tap('[data-action="'+id+'"]:visible');
  const menu=async id=>{await act("menu");await act(id);};
  const prefs=()=>page.evaluate(()=>JSON.parse(window.sent.filter(c=>!!c.prefs).at(-1).prefs));
  const close=()=>page.locator("#overlay").waitFor({state:"hidden"});
  const shot=async name=>{
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"8-"+name+".png")});
    assert.ok(await page.locator("#sheet").evaluate(el=>el.scrollWidth<=el.clientWidth+2),"overflow "+name);
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);await close();
  assert.ok(!(await page.content()).includes("Unlisted appointment"));
  await act("writeNow/notebook");assert.ok(!(await page.innerText("#sheet")).includes("Secret page"));
  await act("dismiss");await close();
  await act("edit/2027-02-16/10:00");
  await page.waitForSelector("#f8-entry");assert.equal(await page.inputValue('[aria-label="Entry"]'),"Unlisted appointment");
  await tap("#f8-entry summary");await page.fill("#f8-stamp","Paid");await tap("form .save");await close();
  assert.ok((await page.innerText("#paper")).includes("Paid"));
  await menu("folio/private");await act("folio/auth");await close();assert.ok(!(await page.content()).includes("Unlisted appointment"));
  await menu("folio/shortcuts");await page.selectOption("#f8-key1","p8/compare");await shot("shortcuts");
  await act("folio/apply");await close();assert.equal((await prefs()).paper8.buttons[1],"p8/compare");
  assert.equal(await page.locator('.writing-shortcuts [data-action="p8/compare"]').count(),1);
  await menu("folio/dates");await page.selectOption("#f8-ca","CA-ON");await page.selectOption("#f8-us","off");await shot("regional");
  await page.fill("#f8-name","Family adventure");await page.fill("#f8-day","2027-02-17");await act("folio/saveDates");await close();
  assert.match(await page.evaluate(()=>DiaryDecor.holidayLabel("2027-02-15")),/Family Day/);
  assert.match(await page.evaluate(()=>DiaryDecor.holidayLabel("2027-02-17")),/Family adventure/);
  await menu("folio/ink");await page.fill('[data-margin="2027-02-16"]',"Bring tickets");await act("folio/start");await close();
  const area=await page.locator('rect[data-action="edit/2027-02-16/09:00"]').first().boundingBox();
  await page.mouse.move(area.x+12,area.y+3);await page.mouse.down();await page.mouse.move(area.x+41,area.y+12,{steps:6});await page.mouse.up();
  await tap(".f8-ink button:last-child");await page.waitForSelector(".f8-margin");
  assert.equal((await prefs()).paper8.margins["2027-02-16"],"Bring tickets");
  assert.equal((await prefs()).paper8.drawings["2027-02-15"][0].id,"2027-02-16/09:00");
  await page.setViewportSize({width:844,height:390});await page.waitForSelector(".f8-layer");await page.setViewportSize({width:390,height:844});
  await menu("folio/storage");await page.waitForSelector(".f8 h3");await shot("storage");
  assert.equal(await page.locator(".f8-layer").evaluate(el=>getComputedStyle(el).visibility),"hidden");
  assert.deepEqual(errors,[]);
  console.log("Passed private row and notebook, authenticated stamp, relock, shortcuts, province, personal holiday, margins, weekly handwriting and storage.");
}
(async()=>{const browser=await chromium.launch({channel:"chrome",headless:true});try{await exercise(browser);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
