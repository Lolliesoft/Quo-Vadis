// Loaded only by the standalone demonstration. Give every reload a new diary.
// Never pass a command to a platform bridge, even on an unsupported operation.
(() => {
  if (window.DiaryNative || window.HybridWebView) throw Error("Use a standalone browser for the sample diary.");
  for (const name of ["localStorage","sessionStorage"]) {
    const memory = new Map();
    Object.defineProperty(window,name,{value:{
      setItem:(key,value)=>memory.set(String(key),String(value)),
      getItem:key=>memory.get(String(key)) ?? null,
      removeItem:key=>memory.delete(String(key)),clear:()=>memory.clear(),
      key:index=>Array.from(memory.keys())[index] ?? null,
      get length(){return memory.size;}
    }});
  }
  const data=FictionalDiary();
  const now=+new Date(2027,10,10,10,20);
  window.Date=class extends Date {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  };
  let nextId=data.entries.length+1;
  let prefs=JSON.stringify(data.preferences);
  window.DiaryNative={async request(command){
    const {op,id,key,dest, ...entry}=structuredClone(command);
    switch(op) {
      case "load": case "haptic": break;
      case "save":{
        const row=data.entries.find(e=>e.id===id);
        if (row) Object.assign(row,entry,{key:dest||key});
        else data.entries.push({...entry,key:dest||key,id:String(nextId++)});
        break;
      }
      case "delete": data.entries=data.entries.filter(e=>e.id!==id); break;
      case "prefs": prefs=command.prefs; break;
      case "sync10":
        if(command.action==="status")return {ok:true,connected:false,device:"Studio tablet",manualAvailable:true};
        return {ok:false,error:"Use the installed app to link a device. The demo keeps all edits in memory."};
      default: return {ok:false,error:"This action needs the installed app. Your sample diary is still here."};
    }
    return {ok:true,entries:structuredClone(data.entries),prefs};
  }};
})();
