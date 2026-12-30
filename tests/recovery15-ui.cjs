// Synthetic mobile bridge. No cloud, credentials or device data.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");

async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(16000);
  page.setDefaultNavigationTimeout(40000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    const now=+new Date(2027,10,10,9,15);
    window.Date=class extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
    const entries=[{key:"2027-11-08/note2",id:"1",text:"Seedlings"}];
    const prefs={organise14:{sections:[{id:"garden",name:"Garden"}],
      customItems:[{id:"check",text:"Compost",week:"2027-11-08",section:"garden"}]},
      organise9:{inbox:[{id:"idea",text:"Order parts",added:now}]}};
    let removed=[];
    window.commands=[];
    window.DiaryNative={async request(c){
      window.commands.push(c);
      if(c.op==="recovery15"){
        if(c.action==="overview"||c.action==="point")return {ok:true,scheduled:true,automatic:[],verified:true,
          copies:[{id:"point15-2",when:now}],events:[{action:"Edited",when:now,amount:2}]};
        if(c.action==="compare")return {ok:true,currentRevision:"live",sourceRevision:"old",rows:[
          {id:"1",key:"2027-11-08/note2",text:"Seedlings",status:"same"},
          {id:"2",key:"2027-11-09/14:15",text:"Order supplies",status:"missing",canAdd:true},
          {id:"3",key:"2027-11-02/10:30",text:"<img src=x>",status:"changed",current:"Plan garden"}]};
        if(c.action==="restore"){entries.push({id:c.id,key:c.key,text:"Order supplies"});return {ok:true,changed:true};}
        if(c.action==="bin")return {ok:true,removed};
        if(c.action==="discard"){
          const rows=c.kind==="list"?prefs.organise14.customItems:prefs.organise9.inbox;
          const [old]=rows.splice(rows.findIndex(r=>r.id===c.id),1);
          removed.push({...old,kind:c.kind,token:c.id,name:"Garden",when:now,days:30});
          return {ok:true,changed:true};
        }
        if(c.action==="recover"){
          const [old]=removed.splice(removed.findIndex(r=>r.token===c.token),1);
          const rows=old.kind==="list"?prefs.organise14.customItems:prefs.organise9.inbox;
          rows.push(old);
          return {ok:true,changed:true};
        }
        return {ok:false,error:"Unknown request"};
      }
      return {ok:true,entries:structuredClone(entries),prefs:JSON.stringify(prefs),deleted:[]};
    }};
  });
  const tap=s=>page.locator(s).first().tap();
  const go=id=>tap('[data-action="'+id+'"]:visible');
  const choose=id=>tap('[data-h15="'+id+'"]:visible');
  const back=()=>page.evaluate(()=>window.diaryBack());
  const check=async label=>{
    const overflow=await page.locator("#sheet").evaluate(s=>s.scrollWidth-s.clientWidth);
    assert.ok(overflow<3,label+" overflow "+overflow);
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"recovery15-"+label+".png")});
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  await go("menu");await go("safe/history15");await check("home");
  await choose("events");
  assert.match(await page.innerText("#sheet"),/Edited/);
  await back();await choose("copy-0");await check("week");
  assert.equal(await page.locator(".r15-row").count(),2);
  await choose("previous");assert.equal(await page.locator("#sheet img").count(),0);
  assert.match(await page.innerText("#sheet"),/Plan garden/);
  await choose("next");
  await choose("add-1");await choose("cancel");await choose("add-1");await choose("restore");
  const restore=await page.evaluate(()=>commands.find(c=>c.action==="restore"));
  assert.equal(restore.sourceRevision,"old");
  assert.equal(restore.currentRevision,"live");
  assert.equal(restore.id,"2");await go("safe/close");
  await go("menu");await go("o9/inbox");await tap("[data-o9]");
  await tap("#o9-discard");await tap("#o9-discard");await back();await go("safe/bin");
  await go("safe/bin15/0");await choose("recover");
  assert.equal(await page.locator('[data-action^="safe/bin15"]').count(),0);
  await go("safe/close");
  await go("o14/edit/check");await tap("#o14-remove");await tap("#o14-remove");
  await go("menu");await go("safe/bin");await check("bin");
  assert.match(await page.innerText("#sheet"),/Compost/);
  await go("safe/bin15/0");await choose("recover");
  await go("safe/close");
  assert.equal(await page.locator('[data-action="o14/edit/check"]').count(),1);
  assert.deepEqual(errors,[]);
  console.log("Passed activity history, backup comparison, previous week, selective restore, Inbox and checklist recovery.");
}
(async()=>{const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
