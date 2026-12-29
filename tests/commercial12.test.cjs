const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const access=require("../store-preview/access.js");
const {gate}=require("../store-preview/commercial.js");
const {stage,previewId}=require("../tools/stage-commercial.cjs");

test("Native bridge preview gates respect trial, limited, read-only, annual and Plus",()=>{
  const s=access.start();
  const appointment={op:"save",key:"2027-01-04/07:30"};
  const list={op:"save",key:"2027-01-04/note2"};
  const contact={op:"contact13",action:"email",value:"jamie@example.com"};
  const sync={op:"sync10",action:"sync"};
  for(const command of [appointment,list,sync,contact])assert.equal(gate(s,command),"");
  access.open(s,5);
  for(const key of ["2027-01-04/priority","2027-01-04/note0","2027-01-04/note1","2027-01-04/note2","2027-01-04/note3","2027-01/month"])
    assert.equal(gate(s,{op:"save",key}),"limited");
  assert.equal(gate(s,{op:"convert",dest:list.key}),"limited");
  assert.equal(gate(s,{op:"weekPlan13"}),"limited");
  assert.equal(gate(s,contact),"limited");
  assert.equal(gate(s,appointment),"");
  assert.equal(gate(s,sync),"plus");
  access.open(s,35);
  for(const command of [appointment,list,contact,{op:"undo"},{op:"prefs"},{op:"delete"}])
    assert.equal(gate(s,command),"readOnly");
  for(const op of ["load","print","calendarExport","backup","journalAccess","weather13"])assert.equal(gate(s,{op}),"");
  access.begin(s,"annual");
  access.confirm(s,true);
  assert.equal(gate(s,list),"");
  assert.equal(gate(s,contact),"");
  assert.equal(gate(s,sync),"plus");
  access.beginUpgrade(s);
  access.upgrade(s,true);
  assert.equal(gate(s,sync),"");
  for(const action of ["driveStart","driveConnect","driveJoin","driveSwitch","relay"])
    assert.equal(gate(s,{op:"sync10",action}),"sandbox");
});

test("Staging isolates both identities and excludes private data, secrets and simulation from personal builds",()=>{
  const root=stage();
  const read=name=>fs.readFileSync(path.join(root,name),"utf8");
  const html="src/QuoVadis/Resources/Raw/wwwroot/index.html";
  assert.match(read(html),/bridge\.js[\s\S]*access12\.js[\s\S]*commercial12\.js/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname,"..",html),"utf8"),/commercial12|access12|StoreSimulation/);
  assert.ok(read("src/QuoVadis/QuoVadis.csproj").includes(previewId));
  assert.match(read("src/PlanMyWeek.Windows/Program.cs"),/LocalApplicationData\), "PlanMyWeekPreview"/);
  for(const file of fs.readdirSync(root,{recursive:true})){
    assert.doesNotMatch(file,/\.sqlite|\.dpapi|\.db\b|\.pmw|\.p12|\.jks|\.keystore|\.protected|\.link$|client_secret|credentials\.json|[\\/]obj[\\/]|[\\/]bin[\\/]/i);
    if(/\.(?:cs|csproj|xml|js)$/.test(file))assert.ok(!read(file).includes("com.lolliesoft.quovadis"),file);
  }
});

test("The staged bridge retains drafts and blocks expiry writes before they reach native storage",async()=>{
  const values=new Map(),received=[];
  let day=1;
  const load=()=>{
    const box={nodeName:"DIALOG",listeners:{},open:false,
      querySelector(){return {focus(){},insertAdjacentHTML(){}};},querySelectorAll(){return [];},showModal(){this.open=true;},setAttribute(){},
      addEventListener(event,callback){this.listeners[event]=callback;},
      tap(name){this.listeners.click({target:{closest:()=>({dataset:{billing:name}})}});}};
    const context=vm.createContext({
      document:{body:{append(){}},head:{append(){}},addEventListener(){},
        createElement(name){return name==="dialog"?box:{};}},
      localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},setTimeout:fn=>fn(),
      Date:{now:()=>day*86400000},StoreSimulation:access,
      DiaryNative:{request:async command=>{received.push(command.op);return {ok:true};}}
    });
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../store-preview/commercial.js"),"utf8"),context);
    return {box,call:context.DiaryNative.request};
  };
  let ui=load();
  const appointment={op:"save",key:"2027-02-01/06:30",text:"A sample"};
  await ui.call(appointment);
  day=5;
  ui=load();
  await ui.call({op:"load"});
  assert.equal(ui.box.open,true);
  assert.equal((await ui.call({op:"save",key:"2027-02-01/note2"})).ok,false);
  day=35;
  assert.equal((await ui.call(appointment)).ok,false);
  assert.equal((await ui.call({op:"print"})).ok,true);
  assert.deepEqual(received,["save","load","print"]);
  ui.box.tap("annual");
  ui.box.tap("confirm");
  assert.equal((await ui.call(appointment)).ok,true);
  assert.equal((await ui.call({op:"sync10",action:"sync"})).ok,false);
  ui.box.tap("upgrade");
  ui.box.tap("confirm");
  ui=load();
  assert.equal((await ui.call({op:"sync10",action:"sync"})).ok,true);
  assert.equal((await ui.call({op:"sync10",action:"driveConnect"})).ok,false);
  assert.ok(!Array.from(values.values()).join("").includes("A sample"));
});
