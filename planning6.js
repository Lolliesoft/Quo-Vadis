// Quarter-hour shortcuts and exact appointments share the paper grid and undo journal.
globalThis.Planning6 = (() => {
  const dayMs=86400000;
  // Weekly contact fields are separate from the private wording of the reminder.
  const contacts={
    note0:{field:"phoneNumber",label:"Phone number",type:"tel",limit:40,action:"dial",verb:"Open dialer for",placeholder:"Add a phone number",
      path:"M4 3h4l2 5-2.5 2A15 15 0 0 0 14 16l2-2.5 5 2V20q0 2-2 2C10 21 3 14 2 5q0-2 2-2Z"},
    note1:{field:"emailAddress",label:"Email address",type:"email",limit:254,action:"email",verb:"Compose email to",placeholder:"name@example.com",
      path:"M2 10L22 2l-8 20-3.5-8.5ZM10.5 13.5 22 2"}
  };
  const contactFor=slot=>contacts[slot];
  function contactValue(row){
    if(!row || row.locked || row.detail?.private && !window.DiaryPrivateOpen)return "";
    const spec=contactFor(row.key?.split("/")[1]);
    return spec ? row.detail?.[spec.field]?.trim() || "" : "";
  }
  function itemIdentity(r){
    return JSON.stringify([r.text.trim().toLowerCase(),r.detail?.phoneNumber?.trim()||"",
      r.detail?.emailAddress?.trim().toLowerCase()||""]);
  }
  const contactIcon=path=>'<svg aria-hidden="true" class="q-icon" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  function contactField(slot,row){
    const c=contactFor(slot);
    if(!c)return "";
    const path=slot==="note1"?"M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM3 6l9 7 9-7":c.path;
    return '<label class="contact-field13" data-contact-slot="'+slot+'"><span>'+c.label+' <small>(optional)</small></span>'+
      '<span>'+contactIcon(path)+'<input type="'+c.type+'" id="contact-'+c.field+'" autocomplete="off" autocapitalize="none" spellcheck="false" '+
      'inputmode="'+c.type+'" maxlength="'+c.limit+'" placeholder="'+c.placeholder+'" value="'+Paper.escape(contactValue(row))+'"></span></label>';
  }
  function contactButton(row){
    const value=contactValue(row);
    if(!value)return "";
    const c=contactFor(row.key.split("/")[1]);
    const ref=row.id??"s"+row.seriesId;
    return '<button type="button" class="contact-go13" data-action="contact13/'+Paper.escape(row.key+"/"+ref)+
      '" aria-label="'+c.verb+' '+Paper.escape(value)+'">'+contactIcon(c.path)+'</button>';
  }
  const date=id=>new Date(id+"T00:00:00Z");
  const clock=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
  const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  const times=Array.from({length:76},(_,i)=>clock(300+i*15));
  const validTime=t=>/^(?:0[5-9]|1\d|2[0-3]):[0-5]\d$/.test(t);
  const defaultLength=t=>validTime(t)?Math.min(30,1440-mins(t)):30;
  // The quarter-hour options are suggestions only. Read actual times through
  // the diary index, including recurring occurrences and private placeholders.
  const appointments=(id,rows)=>rows.timed?rows.timed(id):times.flatMap(t=>rows(id+"/"+t));
  const pad=n=>String(n).padStart(2,"0");
  const meridian=m=>(Math.floor(m/60)%12||12)+":"+pad(m%60)+(m%1440<720?" AM":" PM");
  function chooseValue(select,value,label=value){
    if(value&&!Array.from(select.options).some(o=>o.value===String(value)))select.add(new Option(label,value));
    select.value=value;
  }
  // A compact 24-hour dropdown keeps the existing shortcuts and serves as
  // the single value used for drafts, alarms and appointment commands.
  function clockPanel(id){
    return `<div class="pm-clock" role="group" aria-label="Custom start time">
      <div class="pm-clock-head"><strong>Custom time</strong><select id="${id}" aria-label="Start time in 24 hours"></select></div>
      <div class="pm-clock-fields">
        <label><input type="text" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Start hour">Hour</label>
        <b aria-hidden="true">:</b>
        <label><input type="text" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Start minute">Minute</label>
        <div class="pm-period">${["AM","PM"].map(p=>`<button type="button" data-period="${p}">${p}</button>`).join("")}</div>
      </div>
      <div class="pm-shortcuts">${["00","10","15","30","45"].map(t=>`<button type="button" data-minute="${t}">:${t}</button>`).join("")}</div>
      <small class="pm-clock-error" role="status"></small>
    </div>`;
  }
  function bindClock(select,initial){
    const box=select.closest(".pm-clock"),[hour,minute]=box.querySelectorAll("input");
    const buttons=box.querySelectorAll("button"),error=box.querySelector(".pm-clock-error");
    let period="AM",typing=false;
    select.replaceChildren(...times.map(t=>new Option(t,t)));
    function mark(){
      for(const b of buttons)b.setAttribute("aria-pressed",String(b.dataset.period===period||
        (minute.value!==""&&b.dataset.minute===pad(minute.value))));
      error.textContent=select.value?"":"Enter a time from 5:00 AM through 11:59 PM.";
    }
    function read(){
      if(typing)return;
      const value=select.value;
      hour.value=value?pad(+value.slice(0,2)%12||12):"";
      minute.value=value.slice(3);
      period=value>="12:00"?"PM":"AM";
      mark();
    }
    function write(){
      const h=Number(hour.value),m=Number(minute.value);
      const value=clock((h%12+(period==="PM"?12:0))*60+m);
      const valid=/^\d\d?$/.test(hour.value)&&h>=1&&h<=12&&/^\d\d?$/.test(minute.value)&&m<60&&validTime(value);
      chooseValue(select,valid?value:"");
      mark();
      typing=true;
      try{select.dispatchEvent(new Event("change",{bubbles:true}));}finally{typing=false;}
    }
    for(const input of [hour,minute]){
      input.onfocus=()=>input.select();
      input.onblur=()=>{if(/^\d$/.test(input.value))input.value=pad(input.value);};
      input.oninput=write;
    }
    for(const b of buttons)b.onclick=()=>{
      if(b.dataset.period)period=b.dataset.period;
      else minute.value=b.dataset.minute;
      write();
    };
    select.oninput=select.onchange=read;
    select.setClock=value=>{chooseValue(select,validTime(value)?value:"");read();};
    select.setClock(initial);
  }
  function endOptions(start,length){
    const end=start+length;
    const choices=new Set(times.map(mins).filter(m=>m>start));
    for(let m=start+15;m<1440;m+=15)choices.add(m);
    choices.add(1440);choices.add(end);
    return [...choices].sort((a,b)=>a-b).map(m=>`<option value="${clock(m)}"${m===end?" selected":""}>${meridian(m)}</option>`).join("");
  }
  const ordinals=["First","Second","Third","Fourth","Last"];
  function shortTitle(text){
    let title="";
    for(const c of text.replaceAll(/\s+/g," ")){
      if(title.length+c.length>79)break;
      title+=c;
    }
    return title+"…";
  }
  const palette={Personal:"#3583cf",Work:"#8c50ba",Family:"#ca4d78",Health:"#078878",Travel:"#c27126",
    Finance:"#3c8631",School:"#485dc1",Home:"#a75332",Social:"#b24199",Fitness:"#168da4",Creative:"#966c04",Other:"#707688"};
  const ordered=items=>items.length>1 && items.some(r=>r.detail?.order!=null)
    ? [...items].sort((a,b)=>(a.detail?.order??Infinity)-(b.detail?.order??Infinity)) : items;
  const skipSets=new WeakMap();
  function skipped(list,id){
    if(!list||list.length<32)return list?.includes(id);
    let set=skipSets.get(list);
    if(!set||set.size!==list.length){set=new Set(list);skipSets.set(list,set);}
    return set.has(id);
  }
  function occurs(r,id,d=date(id)) {
    const start=r.key.slice(0,10);
    if(!r.repeat || start>=id || skipped(r.skip,id) || (r.detail?.until && r.detail.until<id)) return false;
    const origin=date(start);
    switch(r.repeat) {
      case "Daily": return true;
      case "Weekly": return origin.getUTCDay()===d.getUTCDay();
      case "Fortnightly": return (d-origin)%(14*dayMs)===0;
      case "Monthly": return id.slice(8)===start.slice(8);
      case "Yearly": return id.slice(5)===start.slice(5);
      default: return ordinals.includes(r.repeat) && origin.getUTCDay()===d.getUTCDay() &&
        (r.repeat==="Last"?new Date(+d+7*dayMs).getUTCMonth()!==d.getUTCMonth():
          Math.floor((d.getUTCDate()-1)/7)===ordinals.indexOf(r.repeat));
    }
  }
  function create(api){
    const {ui,sheet,state,items,request,openSheet,editor,draw,showError,first,last}=api;
    const {settings,entryRow,rows,navigate}=ui;
    const D=DiaryDates,P=Paper,esc=P.escape,key=D.key;
    const $=s=>sheet.querySelector(s), all=s=>Array.from(sheet.querySelectorAll(s));
    const options=(values,selected)=>values.map(v=>`<option${v===selected?" selected":""}>${v}</option>`).join("");
    const checked=v=>v?" checked":"";
    const min=key(first), max=key(D.add(last,6));
    const today=()=>[min,key(D.localDate()),max].sort()[1];
    const dateInput=(id,value="")=>`<input type="date" id="${id}" min="${min}" max="${max}" value="${esc(value||"")}">`;
    const identity=row=>({id:row.id,seriesId:row.seriesId,key:row.key});
    const actual=()=>Array.from(items.values()).flat();
    const term=r=>r.key.split("/")[1];
    const entered=r=>r.key.slice(0,10);
    const days=(a,b)=>Math.round((date(b)-date(a))/dayMs);
    const stamp=id=>P.label(date(id))+" "+id.slice(0,4);
    const alertOptions=[[0,"At start"],[5,"5 min"],[10,"10 min"],[15,"15 min"],[30,"30 min"],[60,"1 hour"],[120,"2 hours"],[1440,"1 day"],[2880,"2 days"],[10080,"1 week"]];
    const tick=(id,label,value)=>`<label class="q6-check"><input type="checkbox" id="${id}"${checked(value)}>${label}</label>`;
    const group=x=>'<div class="q5-group">'+x+'</div>';
    const panel=(title,body)=>openSheet(title,'<div class="q-inner q5 q6-panel">'+body+'</div>',ui.menu,"panel");
    function timing(){
      const start=$("#appointment-time"), duration=$("#q5-duration"), end=$("#q6-end");
      let preferred=Number(duration.value);
      const update=()=>{
        if(!validTime(start.value)){end.replaceChildren();return;}
        const m=mins(start.value);
        const remaining=1440-m;
        const length=Math.min(preferred,remaining);
        chooseValue(duration,length,length+" min");
        for(const option of duration.options) option.disabled=+option.value>remaining;
        end.innerHTML=endOptions(m,length);
      };
      update();
      const read=start.onchange;
      start.onchange=()=>{read();update();};
      duration.onchange=()=>{preferred=Number(duration.value);update();};
      end.onchange=()=>{
        preferred=mins(end.value)-mins(start.value);
        chooseValue(duration,preferred,preferred+" min");
      };
    }
    function repeats(k,row,select){
      if(!select || row?.seriesId) return;
      const day=$("#appointment-date") && k.includes(":")?$("#appointment-date"):null;
      const box=$("#q6-limit");
      const update=()=>{
        const id=day?.value||k.slice(0,10);
        const weekday=P.name(date(id));
        for(const op of select.options) if(ordinals.includes(op.value))
          op.textContent=op.value+" "+weekday+" of the month";
        box.hidden=select.value==="Never";
        $("#q6-until").disabled=box.hidden;
        $("#q6-until").min=id;
      };
      select.addEventListener("change",update);
      day?.addEventListener("change",update);
      $("#q5-kind")?.addEventListener("change",update);
      update();
    }
    function fields(row,k,box){
      const slot=k.split("/")[1],timed=slot.includes(":"),daily=slot==="priority",weekly=slot.startsWith("note");
      const detail=row?.detail||{}, start=k.slice(0,10);
      const el=document.createElement("div");
      el.className="q6-edit";
      const repeat=timed?$("#appointment-repeat"):$("#q5-repeat");
      const leads=detail.alerts||[];
      const choices=[...alertOptions,...leads.filter(n=>Number.isInteger(n)&&!alertOptions.some(([lead])=>lead===n))
        .map(n=>[n,n+" min"])];
      const canConvert=row && !row.carried && !row.eventKind && !row.repeat && (daily||weekly);
      const history=detail.trail || [];
      const showDetails=detail.notes||detail.location||leads.length||detail.category;
      const wait=detail.waiting||today();
      el.innerHTML=(repeat && !row?.seriesId?`<label id="q6-limit">Repeat until${dateInput("q6-until",detail.until)}</label>`:"")+
        (timed?`<details ${showDetails?"open":""}><summary>Place, notes, colour & reminders</summary>
          <div class="q6-options"><label>Location<input id="q6-location" maxlength="240" placeholder="Place or address"></label>
          <button type="button" id="q6-map">Get directions</button>
          <label>Notes<textarea id="q6-notes" rows="3" maxlength="4000" placeholder="Appointment details"></textarea></label>
          <label>Category<select id="q6-category"><option value="">No colour</option>${options(Object.keys(palette),detail.category)}</select></label>
          <b>Remind me</b>
          <div class="q6-leads">${choices.map(([n,label])=>tick("q6-lead"+n,label,leads.includes(n))).join("")}</div>
          <small>Choose one or more reminders. With none selected, marked appointments use the usual Focus reminder. Enable Focus reminders in Reminders.</small></div></details>`:"")+
        (daily||timed ? tick("q6-count","Show in Countdowns",detail.countdown??!!row?.eventKind) : "")+
        (!timed?`${tick("q6-wait",/^note[01]$/.test(slot)?"Waiting for a response":"Waiting for",detail.waiting)}
          <div id="q6-dates" ${detail.waiting?"":"hidden"}><label>Waiting since${dateInput("q6-since",wait)}</label>
          <label>Follow up${dateInput("q6-follow",detail.follow)}</label>
          <small>Optional morning alert using your Focus reminder settings.</small></div>`:"")+
        (history.length?`<details><summary>Carried from ${esc(stamp(history[0]))}</summary>
          <ol>${history.map(x=>`<li>${esc(stamp(x))} · Week ${D.week(date(x))}</li>`).join("")}</ol></details>`:"")+
        (row && !timed?`<details><summary>${canConvert?"Convert or duplicate":"Duplicate"}</summary><div class="q6-options">
          ${canConvert?`<label>Move to<select id="q6-kind"><option value="time">Appointment</option>
            ${DiaryDecor.sectionChoices().filter(([k])=>k!==slot).map(([k,title])=>'<option value="'+k+'">'+title+'</option>').join("")}
            ${weekly?'<option value="priority">Focus</option>':""}</select></label>
            <label>Date${dateInput("q6-date",start)}</label><label id="q6-when">Time<input type="time" id="q6-time" value="09:00" min="05:00" max="23:59"></label>
            <button type="button" id="q6-convert">Move item</button>`:""}
          <button type="button" id="q6-duplicate">Duplicate this item</button></div></details>`:"");
      box.append(el);
      if(timed){
        durationEnd();
        $("#q6-location").value=detail.location||"";
        $("#q6-notes").value=detail.notes||"";
        const map=$("#q6-map");
        const mapState=()=>map.disabled=!$("#q6-location").value.trim();
        $("#q6-location").addEventListener("input",mapState);
        mapState();
        map.onclick=()=>request({op:"androidTool",tool:"map",value:$("#q6-location").value.trim()},false);
      }
      function durationEnd(){
        $("#q5-duration").closest("label").insertAdjacentHTML("afterend",'<label>End time<select id="q6-end"></select></label>');
        timing();
      }
      if($("#q6-wait")) $("#q6-wait").onchange=()=>$("#q6-dates").hidden=!$("#q6-wait").checked;
      if(/^note[01]$/.test(slot)){
        const choices=document.createElement("div");
        choices.className="o14-follow";
        for(const [n,title] of [[1,"Tomorrow"],[3,"In 3 days"],[7,"In a week"]]){
          const b=document.createElement("button");
          b.type="button";b.textContent=title;
          b.onclick=()=>{
            const from=$("#q6-since").value||today();
            const next=key(D.add(date(from>today()?from:today()),n));
            if(next>max)return showError("The follow-up is beyond the diary.");
            const input=$("#q6-follow");
            input.value=next;input.dispatchEvent(new Event("input",{bubbles:true}));
          };
          choices.append(b);
        }
        $("#q6-follow").closest("label").after(choices);
      }
      if($("#q6-kind")) $("#q6-kind").onchange=()=>$("#q6-when").hidden=$("#q6-kind").value!=="time";
      if(daily) $("#q5-kind").addEventListener("change",()=>$("#q6-count").checked=!!$("#q5-kind").value);
      for(const action of ["convert","duplicate"]){
        const b=$("#q6-"+action);
        if(b) b.onclick=()=>{
          b.type="submit";
          try{b.form.requestSubmit(b);}finally{b.type="button";}
        };
      }
      repeats(k,row,repeat);
    }
    function conflict(cmd,row){
      if(!cmd.dest?.includes(":")) return false;
      const [id,t]=cmd.dest.split("/");
      const from=mins(t),to=from+(cmd.duration||row?.duration||30);
      if(cmd.dest===cmd.key && row && (row.duration||30)===(cmd.duration||30)) return false;
      for(const entry of appointments(id,rows)){
        const forKey=entry.key,other=term(entry);
        if(forKey===cmd.key && cmd.op!=="copy" && row) continue;
        if(from<mins(other)+(entry.duration||30) && mins(other)<to) return entry;
      }
      return false;
    }
    function approveOverlap(booked){
      return new Promise(resolve=>{
        const dlg=document.createElement("dialog");
        dlg.className="q6-dialog";
        dlg.innerHTML='<h3>Appointments overlap</h3><p></p><form method="dialog"><button value="cancel">Cancel</button><button value="keep">Keep both</button></form>';
        dlg.querySelector("p").textContent=booked.text+" starts at "+term(booked)+". The two appointments will share some of this time.";
        dlg.onclose=()=>{dlg.remove();resolve(dlg.returnValue==="keep");};
        document.body.append(dlg);
        dlg.showModal();
      });
    }
    async function check(cmd,row){
      if(api.schedule9 && cmd.dest?.includes(":"))return api.schedule9.check(cmd,row);
      const booked=conflict(cmd,row);
      if(booked && booked.key===cmd.dest) return showError("This start time is occupied. Choose a different time.");
      if(booked && settings.overlapWarning && !await approveOverlap(booked)) return false;
      cmd.allowOverlap=!!booked;
      return cmd;
    }
    function values(cmd,row,trigger){
      const d={};
      const contact=contactFor(cmd.key.split("/")[1]);
      if(contact){
        const field=$("#contact-"+contact.field);
        if(field && (field.value.trim() || row?.detail?.[contact.field])) d[contact.field]=field.value.trim();
        if($("#contact-completed"))cmd.done=$("#contact-completed").checked;
      }
      if(["Anniversary","Birthday"].includes(cmd.eventKind)&&$("#p7-year")?.value) d.originYear=Number($("#p7-year").value);
      if(cmd.repeat && cmd.repeat!=="Never" && $("#q6-until")?.value) d.until=$("#q6-until").value;
      if(cmd.key.includes(":")){
        d.location=$("#q6-location").value.trim()||null;
        d.notes=$("#q6-notes").value.trim()||null;
        d.category=$("#q6-category").value||null;
        const leads=all(".q6-leads input:checked").map(el=>Number(el.id.slice("q6-lead".length)));
        if(leads.length) d.alerts=leads;
      }
      if($("#q6-count")) d.countdown=$("#q6-count").checked;
      if($("#q6-wait")?.checked){
        d.waiting=$("#q6-since").value;
        if(!d.waiting) return showError("Choose when you started waiting.");
        d.follow=$("#q6-follow").value||null;
        if(d.follow && d.follow<d.waiting) return showError("Choose a follow-up date on or after the waiting date.");
      }
      if(trigger?.id==="q6-duplicate") cmd.op="duplicate";
      if(trigger?.id==="q6-convert"){
        const id=$("#q6-date").value,k=$("#q6-kind").value;
        if(!id) return showError("Choose the new date.");
        if(k==="time"&&!validTime($("#q6-time").value))return showError("Choose a start time from 5 am to midnight.");
        cmd.op="convert";
        cmd.dest=(k.startsWith("note")?key(D.monday(date(id))):id)+"/"+(k==="time"?$("#q6-time").value:k);
        if(k==="time" && cmd.text.length>80){
          d.notes=cmd.text;
          cmd.text=shortTitle(cmd.text);
        }
      }
      cmd.detail=d;
      return check(cmd,row);
    }

    function list(host,entries,k,refresh){
      api.organise14?.enhanceList(host,entries,k,refresh);
      const cells=Array.from(host.querySelectorAll(".note-item:not(.f16-linked)"));
      if(entries.length>1){
        const toggle=document.createElement("button");
        toggle.type="button";
        toggle.className="q6-reorder";
        toggle.textContent="Reorder items";
        toggle.onclick=()=>{
          const showing=host.classList.toggle("q6-sorting");
          toggle.textContent=showing?"Finish reordering":"Reorder items";
          toggle.setAttribute("aria-pressed",String(showing));
        };
        host.before(toggle);
        if(reordering) toggle.click();
        reordering=false;
      }
      for(const [i,row] of entries.entries()){
        const cell=cells[i],edit=cell.querySelector(".edit-item");
        const lines=[];
        if(row.detail?.waiting && !row.done && !row.carried) lines.push(waitStatus(row));
        if(row.detail?.trail?.length) lines.push("↗ "+row.detail.trail.length+" · From "+stamp(row.detail.trail[0]));
        if(Plan7.age(row))lines.push(Plan7.age(row).slice(3));
        if(lines.length){
          const sub=document.createElement("small");
          sub.className="q5-caption";
          sub.textContent=lines.join(" · ");
          edit.append(sub);
        }
        if(entries.length<2) continue;
        for(const step of [-1,1]){
          const swap=document.createElement("button"),j=i+step;
          swap.type="button";
          swap.className="q6-shift";
          swap.setAttribute("aria-label","Move "+row.text+(step<0?" up":" down"));
          swap.textContent=step<0?"↑":"↓";
          swap.disabled=j<0 || j>=entries.length;
          swap.onclick=async()=>{
            const selection=entries.map(identity);
            [selection[i],selection[j]]=[selection[j],selection[i]];
            if(await request({op:"reorder",key:k,selection})){
              draw();
              reordering=true;
              refresh();
            }
          };
          cell.append(swap);
        }
      }
    }
    let reordering=false,results=[];
    function waitStatus(r){
      const count=Math.max(0,days(r.detail.waiting,today()));
      return count?count+(count===1?" day":" days")+" waiting":"Waiting today";
    }
    function waiting(){
      results=actual().filter(r=>r.detail?.waiting && !r.done && !r.carried)
        .sort((a,b)=>(a.detail.follow||"z").localeCompare(b.detail.follow||"z") || a.detail.waiting.localeCompare(b.detail.waiting));
      if(api.waiting9)return api.waiting9(results);
      panel("Waiting for",group(results.map((r,i)=>entryRow("plan6/go/"+i,"clock",r.text,
        waitStatus(r)+(r.detail.follow?" · Follow up "+stamp(r.detail.follow):""))).join("") ||
        "<p>No open follow-ups. Mark a Focus item or weekly list item as Waiting for to see it here.</p>")+
        ui.primary("plan6/newWait","Add a follow-up","q-end"));
    }
    function upcoming(id){
      const out=[];
      for(const r of actual()){
        if(r.locked || r.detail?.private && !window.DiaryPrivateOpen ||
          !(r.detail?.countdown??r.eventKind) || term(r)==="month" || term(r).startsWith("note")) continue;
        if(entered(r)>=id && !r.done && !r.carried){out.push(r); continue;}
        if(!r.repeat) continue;
        const from=id>entered(r)?id:key(D.add(date(entered(r)),1)), until=r.detail?.until||max;
        let d=date(from);
        for(;key(d)<=until;d=D.add(d,1)){
          const at=key(d);
          if(!occurs(r,at,d)) continue;
          const occurrence=rows(at+"/"+term(r)).find(a=>a.seriesId===r.id);
          if(occurrence){out.push(occurrence);break;}
        }
      }
      for(const [from,to] of settings.breaks) if(to>=id) out.push({vacation:true,key:from+"/priority",text:"Vacation",to});
      return out.sort((a,b)=>a.key.localeCompare(b.key));
    }
    function diff(id,r){
      const n=days(id,entered(r));
      return n<0?"Underway":n===0?"Today":n===1?"Tomorrow":n+" days";
    }
    function countdowns(){
      const id=key(D.localDate());
      results=upcoming(id);
      const cards=results.map((r,i)=>entryRow("plan6/go/"+i,r.vacation?"week":"year",r.text+Plan7.age(r),
        (settings.countdowns?diff(id,r)+" · ":"")+stamp(entered(r))+(r.vacation?" – "+stamp(r.to):""))).join("");
      panel("Countdowns",`<h3>Important dates</h3>${group(cards||"<p>No upcoming dates selected.</p>")}
        ${group('<label class="q5-choice"><span>Show countdowns<small>In Day view and on this page</small></span><input type="checkbox" id="q6-show"'+checked(settings.countdowns)+'></label>')}
        <small>Turn on Show in Countdowns in any appointment or Focus entry. Your vacations and special dates are included automatically.</small>
        ${entryRow("t13/countdowns","clock","Weekly countdowns","Choose which dates show days remaining on the spread")}
        ${ui.primary("events","Add a special date","q-end")}`);
      $("#q6-show").onchange=async e=>{settings.countdowns=e.target.checked;await ui.persist(null);if($("#q6-show"))countdowns();};
    }
    function daySummary(day){
      if(!settings.countdowns) return "";
      const id=key(day),next=upcoming(id)[0];
      return next?ui.btn("countdowns",esc(next.text)+" · "+diff(id,next),"q6-next"):"";
    }
    function open(r){
      if(!r) return;
      const day=entered(r);
      navigate(date(day));
      if(!r.vacation) editor(day,term(r),r);
    }
    function handle(kind,arg,n) {
      if(kind==="waiting") waiting();
      else if(kind==="countdowns") countdowns();
      else if(kind==="plan6"){
        if(arg==="go") open(results[n]);
        if(arg==="newWait"){
          const id=key(D.monday(date(today())));
          navigate(date(id));
          editor(id,"note2",null);
          $("#q6-wait")?.click();
        }
      }else return false;
      return true;
    }
    function notification(k){
      const token=/^(\d{4}-\d\d-\d\d)\/(alert|follow)(\d+)(?:-(\d\d)(\d\d)-\d+)?$/.exec(k);
      if(!token)return false;
      const [,day,t,id,h,m]=token;
      if(t==="follow") waiting();
      else {
        const row=rows(day+"/"+h+":"+m).find(r=>(r.id||r.seriesId)===id);
        if(row) open(row);else navigate(date(day));
      }
      return true;
    }
    return {list,fields,values,handle,notification,daySummary,check,upcoming};
  }
  return Object.assign(create,{times:()=>times,validTime,defaultLength,appointments,clockPanel,bindClock,chooseValue,endOptions,ordinals,ordered,occurs,palette,clock,shortTitle,
    contactFor,contactField,contactValue,contactButton,itemIdentity});
})();
