// Local suggestions only. Saving an approved proposal is a single native
// transaction. A template contains no files, contact fields or private rows.
globalThis.Schedule15=(()=>{
  const D=DiaryDates, key=D.key, add=D.add, esc=Paper.escape;
  const day=s=>new Date(s.slice(0,10)+"T00:00:00Z");
  const pad=n=>String(n).padStart(2,"0");
  const clock=m=>pad(Math.floor(m/60))+":"+pad(m%60);
  const minutes=h=>+h.slice(0,2)*60 + +h.slice(3,5);
  const span=m=>m<60?m+" min":Math.floor(m/60)+" h"+(m%60?" "+m%60+" min":"");
  const readable=r=>!r.locked&&!r.detail?.private;
  const unlocked=r=>readable(r)&&!r.eventKind&&!r.carried&&!r.repeat&&!r.seriesId&&!r.calendarUid&&!r.detail?.timeZone;
  const canPlan=r=>unlocked(r)&&r.id&&!r.done&&!r.detail?.waiting&&!r.detail?.actualStart&&r.text.length<=80;
  const title=d=>Paper.name(d).slice(0,3)+" "+d.getUTCDate();
  const weekDays=start=>Array.from({length:7},(_,i)=>add(start,i));
  const lead=d=>Math.max(d?.bufferBefore||0,d?.travelMinutes||0);
  const valid=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  const weekdays=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
  function hour(v,i){
    return v&&typeof v.enabled==="boolean"&&valid(v.from,300,1439)&&valid(v.to,v.from+1,1440)?
      {enabled:v.enabled,from:v.from,to:v.to}:{enabled:i<5,from:540,to:1020};
  }
  function load(s,v){
    const prefs=v?.schedule15;
    s.schedule15={
      hours:weekdays.map((_,i)=>hour(prefs?.hours?.[i],i)),
      templates:Array.isArray(prefs?.templates)?prefs.templates.filter(t=>t&&typeof t.id==="string"&&
        typeof t.title==="string"&&Array.isArray(t.items)):[]
    };
  }

  // Reserve both the time as printed in the diary and the phone's local
  // equivalent of a zoned booking. The native store makes the final DST check.
  const zoneFormat=new Map();
  function localStart(id,zone,m){
    try {
      if(!zoneFormat.has(zone))zoneFormat.set(zone,new Intl.DateTimeFormat("en-CA",{timeZone:zone,
        year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}));
      const target=+day(id)+m*60000;
      let instant=target;
      for(let pass=0;pass<3;pass++){
        const parts=Object.fromEntries(zoneFormat.get(zone).formatToParts(instant).map(t=>[t.type,+t.value]));
        const shift=target-Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute);
        instant+=shift;if(!shift)break;
      }
      const dt=new Date(instant);
      return (Date.UTC(dt.getFullYear(),dt.getMonth(),dt.getDate(),dt.getHours(),dt.getMinutes())-day(id))/60000;
    } catch {return m;}
  }
  function availability(date,rows,s){
    const idx=(date.getUTCDay()+6)%7;
    const {from,to,enabled}=hour(s?.schedule15?.hours?.[idx],idx);
    const away=DiaryDecor.isVacation(date,s),off=!enabled;
    const capacity=off||away?0:to-from;
    const intervals=[];
    for(let offset=-3;offset<=3;offset++){
      const id=key(add(date,offset));
      for(const row of Planning6.appointments(id,rows)){
        const m=minutes(row.key.slice(11)),d=row.detail;
        const reserve=time=>{
          const a=offset*1440+time-lead(d),b=offset*1440+time+(row.duration||30)+(d?.bufferAfter||0);
          if(a<1440&&b>0)intervals.push([a,b]);
        };
        reserve(m);
        if(d?.timeZone)reserve(localStart(id,d.timeZone,m));
      }
    }
    const free=[];
    let cursor=from;
    if(capacity){
      for(const [a,b] of intervals.sort((a,b)=>a[0]-b[0])){
        if(a>=to)break;
        if(a>cursor)free.push([cursor,a]);
        cursor=Math.max(cursor,b);
      }
      if(cursor<to)free.push([cursor,to]);
    }
    const booked=capacity-free.reduce((n,[a,b])=>n+b-a,0);
    return {from,to,away,off,capacity,booked,free,busy:!!capacity&&booked>=capacity*.8};
  }
  function fullWeek(start,rows,s,includePast=false){
    const today=key(D.localDate()),now=new Date(),clockNow=now.getHours()*60+now.getMinutes()+1;
    return weekDays(start).map((date,index)=>{
      const values=availability(date,rows,s),id=key(date);
      const after=includePast?0:today>id?1440:today===id?clockNow:0;
      const free=values.free.map(([a,b])=>[Math.max(a,after),b]).filter(([a,b])=>a<b);
      const blocked=DiaryRefill.isArchived(s,id);
      return {...values,id,date,index,free:blocked?[]:free,blocked};
    });
  }
  // Consume a gap for this proposal only. Never rely on space that would
  // become free if the user approved a different, optional move.
  function reserve(d,from,to){
    const i=d.free.findIndex(([a,b])=>a<=from&&b>=to);
    if(i<0)return false;
    const [a,b]=d.free[i];
    d.free.splice(i,1,...(from>a?[[a,from]]:[]),...(to<b?[[to,b]]:[]));
    d.booked+=to-from;
    return true;
  }
  function planWeek(days,tasks,move,soon){
    const result=[],missed=[];
    const addRow=({r,duration},action)=>{
      const d=r.detail,pre=lead(d),post=d?.bufferAfter||0,total=duration+pre+post;
      const origin=days.find(x=>x.id===r.key.slice(0,10)),due=d?.deadline;
      const available=[];
      for(const target of days){
        if(action==="move"&&(!origin||target===origin||!target.capacity ||
          (target.booked+total)/target.capacity>=origin.booked/origin.capacity))continue;
        if(due&&target.id>due&&action==="move")continue;
        for(const [from,to] of target.free){
          if(to-from<total)continue;
          const rounded=Math.ceil(from/5)*5;
          available.push({target,from:rounded+total<=to?rounded:from,
            late:!!due&&target.id>due,load:(target.booked+total)/target.capacity});
          break;
        }
      }
      available.sort((a,b)=>Number(a.late)-Number(b.late)||
        (soon||a.late?a.target.index-b.target.index:a.load-b.load)||a.target.index-b.target.index);
      if(!available.length){missed.push({text:r.text,action});return;}
      const {target,from,late}=available[0];
      reserve(target,from,from+total);
      result.push({action,source:r.key,id:r.id,key:target.id+"/"+clock(from+pre),
        duration,text:r.text,estimate:d?.estimateMinutes,before:d?.bufferBefore,
        after:d?.bufferAfter,travel:d?.travelMinutes,late});
    };
    for(const task of tasks.slice().sort((a,b)=>
      (a.r.detail?.deadline||"z").localeCompare(b.r.detail?.deadline||"z")||
      Number(!!b.r.pinned)-Number(!!a.r.pinned)||Number(!!b.r.priority)-Number(!!a.r.priority)||
      b.duration-a.duration))addRow(task,"book");
    for(const item of move)addRow(item,"move");
    return {result,missed};
  }
  function attach(api){
    const {ui,sheet,state,openSheet,request,first,last,showError}=api;
    const {rows,settings:s,entryRow,menu,persist}=ui;
    const $=q=>sheet.querySelector(q),all=q=>[...sheet.querySelectorAll(q)];
    const panel=(title,body,back=menu)=>openSheet(title,'<div class="q-inner s15">'+body+'</div>',back,"panel");
    const button=(id,label,minor=false)=>'<button type="button" id="s15-'+id+'" class="'+(minor?'q-secondary':'q-primary')+'">'+label+'</button>';
    const desc=id=>ui.range(id)+" · "+add(id,3).getUTCFullYear();
    const summary=(a,b)=>'<header><strong>'+esc(a)+'</strong><small>'+esc(b)+'</small></header>';
    const label=slot=>slot==="priority"?"Focus":globalThis.Organise14?.name(state,+slot[4])||Paper.categories[+slot[4]];
    const around=d=>'<input type="date" id="s15-target" min="'+key(first)+'" max="'+key(add(last,6))+'" value="'+key(d)+'">';
    const pick=(q,f)=>{
      $(q).onchange=e=>{
        const date=day(e.target.value);
        if(!Number.isFinite(+date)||date<first||date>add(last,6))return showError("Choose a day in this diary.");
        f(D.monday(date));
      };
    };
    const current=()=>s.schedule15||(load(s,{}),s.schedule15);
    async function save(next){
      s.schedule15=next;
      if(await persist(null,true))return true;
      showError("Couldn’t save these settings. Please try again.");return false;
    }
    function hours(back=menu){
      panel("Working hours",'<p>Choose when to suggest appointments, including time for travel. Hours use this device’s diary clock. Switch a day off to keep it clear.</p>'+
        current().hours.map((v,i)=>'<div class="s15-hours" data-s15-day="'+i+'">'+
          '<label><input type="checkbox" '+(v.enabled?"checked":"")+'>'+weekdays[i]+'</label>'+
          '<div><label>From<input type="time" step="60" min="05:00" value="'+clock(v.from)+'"></label>'+
          '<label>Until<input type="time" step="60" value="'+clock(v.to%1440)+'"></label></div></div>').join("")+
        '<small>Use 00:00 as the end time for midnight. Hours stay on this device.</small>'+button("hours-save","Save working hours"),back);
      const fields=all("[data-s15-day]");
      fields.forEach(f=>{
        const check=f.querySelector("input");
        check.onchange=()=>{for(const input of f.querySelectorAll('input[type=time]'))input.disabled=!check.checked;};
        check.onchange();
      });
      $("#s15-hours-save").onclick=async()=>{
        const hours=fields.map((f,i)=>{
          const [check,a,b]=f.querySelectorAll("input");
          if(!check.checked)return {...current().hours[i],enabled:false};
          return {enabled:true,from:minutes(a.value),to:b.value==="00:00"?1440:minutes(b.value)};
        });
        const invalid=hours.findIndex(v=>v.enabled&&(!valid(v.from,300,1439)||!valid(v.to,v.from+1,1440)));
        if(invalid>=0)return showError("Check "+weekdays[invalid]+". Start at 05:00 or later and finish by midnight.");
        if(await save({...current(),hours}))back();
      };
    }

    function overview(days){
      const count=days.filter(d=>d.busy).length;
      const available=days.reduce((n,d)=>n+d.free.reduce((sum,[a,b])=>sum+b-a,0),0);
      const note=count?count+" busy "+(count===1?"day":"days")+" · 80% booked or more":"No overloaded workdays";
      return '<section class="s15-overview"><strong>'+span(available)+' available</strong><small>'+note+'</small>'+
        '<div class="s15-bars">'+days.map(d=>{
          const times=d.free.map(([a,b])=>clock(a)+"–"+clock(b)).join(", ");
          const text=d.blocked?"Archived":d.away?"Vacation":d.off?"Day off":times||"No time left";
          const pct=d.capacity?Math.round(100*d.booked/d.capacity):0;
          return '<button type="button" data-s15-pick="'+d.index+'" aria-label="'+title(d.date)+" · "+text+'" class="'+
            (d.busy?"s15-busy":"")+'"><i><b style="height:'+pct+'%"></b></i>'+
            '<span>'+title(d.date).slice(0,3)+'</span><small>'+(d.blocked?"—":d.away?"Away":d.off?"Off":pct+"%")+'</small></button>';
        }).join("")+'</div><small id="s15-details" role="status">Tap a day to check its open times.</small></section>';
    }
    function bindOverview(days){
      for(const node of all("[data-s15-pick]"))node.onclick=()=>{
        $("#s15-details").textContent=node.getAttribute("aria-label");
        for(const n of all("[data-s15-pick]"))n.setAttribute("aria-pressed",n===node?"true":"false");
      };
    }
    function tasks(start){
      const items=[];
      for(const [i,date] of weekDays(start).entries()){
        const id=key(date);
        if(DiaryRefill.isArchived(s,id))continue;
        for(const slot of (i?["priority"]:["note2","priority","note0","note1","note3"])){
          for(const r of rows(id+"/"+slot)){
            if(!canPlan(r))continue;
            items.push({r,checked:slot==="note2",duration:r.detail?.estimateMinutes||30,
              caption:(slot==="priority"?title(date)+" · ":"")+label(slot)});
          }
        }
      }
      return items.sort((a,b)=>Number((b.r.detail?.trail?.length||0)>=2)-Number((a.r.detail?.trail?.length||0)>=2));
    }
    function start(source=state.start,target=source,back=menu,stored=tasks(source),selected=new Set(),soon=false){
      const days=fullWeek(target,rows,s);
      const choices=days.filter(x=>x.busy&&!x.blocked).flatMap(d=>Planning6.appointments(d.id,rows)
        .filter(r=>canPlan(r)&&!r.priority&&!r.pinned&&r.key>key(D.localDate())+"/"+clock(new Date().getHours()*60+new Date().getMinutes()))
        .map(r=>({r,duration:r.duration||30})));
      const redraw=()=>start(source,target,back,stored,selected,soon);
      panel("Plan my time",summary(desc(target),"Suggested week · "+D.week(target))+
        (source<last?'<label>Schedule items from '+esc(ui.range(source))+'<select id="s15-dest">'+
          '<option value="0">This week · '+esc(ui.range(source))+'</option>'+
          '<option value="7" '+(+target>+source?"selected":"")+'>Following week · '+esc(ui.range(add(source,7)))+'</option></select></label>':"")+
        overview(days)+'<div class="s15-subnav">'+button("hours","Working hours",true)+button("templates","Week templates",true)+'</div>'+
        '<h3>Choose unfinished items</h3>'+
        '<small>Selected items become appointments. Everything else stays on its list.</small>'+
        '<details><summary>Which items can I schedule?</summary>Choose open items up to 80 characters. Private items, waiting items, calendar imports and repeating entries stay off this list.</details>'+
        (stored.length?stored.map(({r,checked,duration,caption},i)=>{
          const carry=r.detail?.trail?.length||0;
          return '<div class="s15-task"><label class="s15-choice"><input type="checkbox" data-s15-task="'+i+'" '+(checked?'checked':'')+'>'+
            '<span><small>'+esc(caption)+(r.detail?.deadline?" · Due "+esc(r.detail.deadline):"")+'</small>'+esc(r.text)+
            (carry>=2?'<small class="s15-carry">Carried '+carry+' times · Give it a time or defer</small>':'')+'</span></label>'+
            '<label>Minutes<input type="number" inputmode="numeric" min="5" max="720" data-s15-duration="'+i+'" value="'+duration+'"></label></div>';
        }).join(""):'<p>No eligible unfinished items in this week.</p>')+
        (choices.length?'<h3>Lighten busy days</h3><small>Select a flexible appointment to try a quieter day. Fixed events and pinned appointments stay put.</small>'+
          choices.map(({r},i)=>'<label class="s15-choice"><input data-s15-move="'+i+'" type="checkbox" '+(selected.has(r.id)?"checked":"")+'><span>'+
            '<small>'+title(day(r.key))+" · "+r.key.slice(11)+'</small>'+esc(r.text)+'</span></label>').join(""):"")+
        (stored.length||choices.length?'<label>Scheduling preference<select id="s15-strategy"><option value="balance">Balance my week</option>'+
          '<option value="first" '+(soon?"selected":"")+'>Earliest available time</option></select></label>'+
          '<small>Tasks with deadlines and pinned items take precedence. No entries change until you confirm.</small>'+
          button("propose","Preview suggestions"):""),back);
      bindOverview(days);
      if($("#s15-dest"))$("#s15-dest").onchange=e=>start(source,add(source,+e.target.value),back,stored,new Set(),soon);
      $("#s15-hours").onclick=()=>hours(redraw);
      $("#s15-templates").onclick=()=>templates(source,redraw);
      all("[data-s15-task]").forEach((el,i)=>el.onchange=()=>{stored[i].checked=el.checked;});
      all("[data-s15-duration]").forEach((el,i)=>el.oninput=()=>{stored[i].duration=+el.value;});
      all("[data-s15-move]").forEach((el,i)=>el.onchange=()=>{
        const id=choices[i].r.id;if(el.checked)selected.add(id);else selected.delete(id);
      });
      if(!$("#s15-propose"))return;
      $("#s15-strategy").onchange=e=>{soon=e.target.value==="first";};
      $("#s15-propose").onclick=()=>{
        const chosen=stored.filter(t=>t.checked),moves=choices.filter(t=>selected.has(t.r.id));
        if(!chosen.length&&!moves.length)return showError("Choose at least one item to schedule.");
        if(chosen.length+moves.length>200)return showError("Choose up to 200 entries in one plan.");
        if(chosen.some(t=>!valid(t.duration,5,720)))return showError("Choose 5 to 720 whole minutes for each selected item.");
        preview(target,planWeek(fullWeek(target,rows,s),chosen,moves,soon),redraw);
      };
    }
    function preview(target,{result,missed},back,template=false){
      const titleText=template?"Preview week template":"Review suggestions";
      const labelRow=b=>{
        const [id,slot]=b.key.split("/");
        const what=b.action==="move"?"Move from "+title(day(b.source))+" "+b.source.slice(11):
          b.action==="book"?"Schedule "+label(b.source.slice(11)):"Add";
        return what+" · "+title(day(id))+" · "+(b.duration?slot+"–"+clock(minutes(slot)+b.duration):label(slot));
      };
      panel(titleText,summary(desc(target),result.length+" proposed · "+missed.length+" left out")+
        (result.length?'<p>Keep the changes you want. Saving creates one undoable plan.</p>'+
          result.map((b,i)=>'<label class="s15-choice"><input type="checkbox" data-s15-approve="'+i+'" '+(b.late?"":"checked")+'>'+
            '<span><small>'+esc(labelRow(b))+'</small>'+esc(b.text)+(b.late?'<small class="s15-carry">After the due date · choose to allow</small>':'')+
            '</span></label>').join(""):'<p>No suitable openings. Try another week or change your working hours.</p>')+
        (missed.length?'<h3>Left out</h3>'+missed.map(b=>'<p>'+esc(b.text)+'<small>'+
          esc(b.reason||(b.action==="move"?"No quieter day with room":"No continuous opening"))+'</small></p>').join(""):"")+
        (result.length?button("apply",template?"Add selected entries":"Save selected changes"):"")+button("back","Adjust my plan",true),back);
      $("#s15-back").onclick=back;
      if(!result.length)return;
      $("#s15-apply").onclick=async e=>{
        const blocks=all("[data-s15-approve]:checked").map(box=>{
          const {late,...block}=result[box.dataset.s15Approve];
          return block;
        });
        if(!blocks.length)return showError("Choose an entry or go back to adjust your plan.");
        const submit=e.currentTarget;
        submit.disabled=true;
        try{
          if(await request({op:"schedule15",start:key(target),confirmed:true,blocks}))ui.navigate(target);
        }finally{submit.disabled=false;}
      };
    }

    function templates(anchor=state.start,back=menu){
      const list=current().templates;
      const home=()=>templates(anchor,back);
      panel("Week templates",summary(desc(anchor),"This week in your diary")+
        '<p>Save selected appointments, To do items and Focus labels for reuse. Only titles, times, estimates and travel buffers are copied. Private entries, files, imported events and repeating series stay out.</p>'+
        button("new","Save this week as a template")+
        (list.length?'<h3>Saved templates</h3>'+list.map((t,i)=>'<section class="s15-template"><strong>'+esc(t.title)+'</strong><small>'+t.items.length+' entries</small>'+
          '<div class="s15-subnav"><button type="button" class="q-secondary" data-s15-use="'+i+'">Use template</button>'+
          '<button type="button" class="q-secondary" data-s15-delete="'+i+'">Remove</button></div></section>').join(""):""),back);
      $("#s15-new").onclick=()=>createTemplate(anchor,home);
      all("[data-s15-use]").forEach((b,i)=>b.onclick=()=>useTemplate(list[i],anchor<last?add(anchor,7):anchor,home));
      all("[data-s15-delete]").forEach((b,i)=>b.onclick=()=>{
        panel("Remove template",'<p>Remove “'+esc(list[i].title)+'” permanently? Existing diary entries will stay in place.</p>'+
          button("remove","Remove this template")+button("back","Cancel",true),home);
        $("#s15-back").onclick=home;
        $("#s15-remove").onclick=async()=>{
          if(await save({...current(),templates:current().templates.filter(t=>t.id!==list[i].id)}))home();
        };
      });
    }
    function createTemplate(anchor,back){
      const items=[];
      for(const [index,date] of weekDays(anchor).entries()){
        const id=key(date),daily=[...Planning6.appointments(id,rows),...rows(id+"/priority"),...(index?[]:rows(id+"/note2"))];
        for(const r of daily.filter(r=>unlocked(r)&&!r.detail?.waiting)){
          const slot=r.key.slice(11),d=r.detail,appointment=slot.includes(":");
          items.push({index,slot,text:r.text,estimate:d?.estimateMinutes,
            duration:appointment?r.duration||30:undefined,before:d?.bufferBefore,after:d?.bufferAfter,travel:d?.travelMinutes});
        }
      }
      if(!items.length)return panel("Save a week",'<p>No eligible items in this week. Begin with an appointment, To do or Focus.</p>',back);
      panel("Save a week",summary(desc(anchor),"Select the entries to reuse")+
        '<label>Template name<input type="text" id="s15-name" maxlength="64" required placeholder="A typical work week"></label>'+
        '<small>Completed items start fresh in the new week. Saved templates are included in your normal diary sync.</small>'+
        items.map((item,i)=>'<label class="s15-choice"><input type="checkbox" data-s15-select="'+i+'" checked><span><small>'+
          title(add(anchor,item.index))+" · "+esc(item.duration?item.slot:label(item.slot))+'</small>'+esc(item.text)+'</span></label>').join("")+
        button("store","Save template"),back);
      $("#s15-store").onclick=async e=>{
        const title=$("#s15-name").value.trim();
        const selected=all("[data-s15-select]:checked").map(b=>items[b.dataset.s15Select]);
        if(!title)return showError("Name this template first.");
        if(!selected.length||selected.length>200)return showError("Choose between 1 and 200 items.");
        if(current().templates.some(t=>t.title.toLowerCase()===title.toLowerCase()))return showError("That name is already in use.");
        const id=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
        const submit=e.currentTarget;
        submit.disabled=true;
        try{
          if(await save({...current(),templates:[...current().templates,{id,title,items:selected}]}))back();
        }finally{submit.disabled=false;}
      };
    }
    function useTemplate(t,target,back){
      const again=()=>useTemplate(t,target,back);
      panel("Use template",summary(t.title,desc(target))+
        '<label>Choose a day in the destination week'+around(target)+'</label>'+
        '<small>Appointments outside working hours, on vacation or already booked will be left out. Existing entries are never replaced.</small>'+
        button("preview","Preview this week"),back);
      pick("#s15-target",d=>useTemplate(t,d,back));
      $("#s15-preview").onclick=()=>{
        const days=fullWeek(target,rows,s,true),result=[],missed=[],seen=new Set();
        for(const item of t.items){
          if(!item||!valid(item.index,0,6)||typeof item.text!=="string"||typeof item.slot!=="string"||
              !/^(priority|note2|(?:0[5-9]|1\d|2[0-3]):[0-5]\d)$/.test(item.slot))
            return showError("Check this template before reusing it.");
          const d=days[item.index],slot=item.slot,timed=slot.includes(":"),dest=d.id+"/"+slot;
          let reason="";
          if(d.blocked)reason="Archived year";
          else if(d.away&&slot!=="note2")reason="Vacation";
          else if(timed){
            const m=minutes(slot),a=m-Math.max(item.before||0,item.travel||0),b=m+item.duration+(item.after||0);
            if(d.off||a<d.from||b>d.to)reason="Outside working hours";
            else if(!reserve(d,a,b))reason="Already booked";
          } else {
            const title=item.text.trim().toLowerCase(),id=dest+"/"+title;
            if(seen.has(id)||rows(dest).some(r=>r.text.trim().toLowerCase()===title))reason="Already on the page";
            seen.add(id);
          }
          if(reason)missed.push({text:item.text,reason});
          else result.push({action:"template",text:item.text,key:dest,estimate:item.estimate,
            duration:item.duration,before:item.before,after:item.after,travel:item.travel});
        }
        preview(target,{result,missed},again,true);
      };
    }
    function handle(action){
      if(action==="s15/start")start();
      else if(action==="s15/hours")hours();
      else if(action==="s15/templates")templates();
      else return false;
      return true;
    }
    const controls={handle,start,hours,templates};
    api.schedule15=controls;
    return controls;
  }
  return {attach,load,availability};
})();
