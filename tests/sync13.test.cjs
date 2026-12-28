const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../sync10.js"),"utf8");

function harness(options={}){
  let now=1000000,sequence=0,screen="";
  const timers=new Map(),events={},calls=[];
  const listen=(name,fn)=>events[name]=fn;
  const document={hidden:false,documentElement:{dataset:{}},querySelector:()=>null,getElementById:()=>null,addEventListener:listen};
  const link={name:"Phone",provider:"Google Drive",wifi:true,direct:true,auto:true,history:[],peers:[],scope:{},...options};
  const profile={ok:true,connected:true,googleAvailable:true,online:true,onWifi:true,link};
  async function request(cmd){
    calls.push(cmd);
    if(cmd.action==="driveConnect")Object.assign(link,{problem:"",retry:0,retryReason:""});
    return structuredClone({...profile,completed:cmd.action==="sync"});
  }
  const context={document,navigator:{onLine:true},addEventListener:listen,
    setTimeout:(fn,ms)=>{timers.set(++sequence,{fn,at:now+ms});return sequence;},
    clearTimeout:id=>timers.delete(id),Date:class extends Date{static now(){return now;}},
    DiaryDates:{key:()=>"2027-02-01"},DiaryNative:{request},DiaryBuild:{version:"0.13.5"}};
  context.window=context;
  vm.runInNewContext(source,context);
  const sync=context.Sync10.attach({request,state:{side:0},sheet:{querySelector:selector=>selector===".s10"?{}:null},
    canSync11:()=>true,openSheet:(title,html)=>screen=html,
    ui:{icon:()=>"",primary:(action,label)=>label,entryRow:()=>"",btn:()=>""}});
  async function advance(duration){
    const until=now+duration;
    for(let i=0;i<100;i++){
      const [first]=Array.from(timers.entries()).sort((a,b)=>a[1].at-b[1].at);
      if(!first||first[1].at>until){now=until;return;}
      timers.delete(first[0]);
      now=first[1].at;
      await first[1].fn();
    }
    throw Error("unexpected timer loop");
  }
  return {sync,events,advance,document,context,profile,calls,screen:()=>screen,count:()=>calls.filter(c=>c.action==="sync").length};
}
test("Idle checks slow down, coalesce local edits, and stop in a hidden app",async()=>{
  const a=harness();
  a.sync.resume(true);
  await a.advance(2000);
  assert.equal(a.count(),1);
  await a.advance(60000);
  assert.equal(a.count(),1);
  await a.advance(31000);
  assert.equal(a.count(),2);
  a.sync.changed();a.sync.changed();
  await a.advance(3200);
  assert.equal(a.count(),3);
  a.document.hidden=true;
  a.events.visibilitychange();
  await a.advance(600000);
  assert.equal(a.count(),3);
});
test("Reconnection wakes a network retry but respects a provider cooldown",async()=>{
  const a=harness({retryReason:"offline",retry:1300000});
  a.sync.resume();
  await a.advance(2000);
  assert.equal(a.count(),0);
  a.events.online();a.events.online();
  await a.advance(1000);
  assert.equal(a.count(),1);
  assert.equal(a.calls.find(c=>c.action==="sync").networkRestored,true);
  a.profile.link.rateUntil=1300000;
  a.events.online();
  await a.advance(50000);
  assert.equal(a.count(),1);
});
test("Only an explicit reconnect can open sign-in after an authorization failure",async()=>{
  const a=harness({retryReason:"auth",problem:"Access expired"});
  a.sync.resume();
  await a.advance(600000);
  assert.equal(a.count(),0);
  await a.sync.handle("s10/home");
  assert.match(a.screen(),/Reconnect Google Drive/);
  assert.equal(a.calls.some(c=>c.action==="driveConnect"),false);
  await a.sync.handle("s10/retrySignIn");
  assert.equal(a.calls.filter(c=>c.action==="driveConnect").length,1);
  assert.equal(a.count(),1);
});
