// Personal planner tools. All suggestions are derived from the open diary.
// Unavailable or private records never enter the people or progress views.
globalThis.Diary15=(()=>{
  const D=DiaryDates,{key,add,monday}=D,esc=x=>Paper.escape(String(x??""));
  const date=s=>new Date(s+"T00:00:00Z"),today=()=>key(D.localDate()),week=()=>key(monday(D.localDate()));
  const pad=x=>String(x).padStart(2,"0"), hm=m=>pad(Math.floor(m/60))+":"+pad(m%60);
  const time=t=>{if(!t)return "";const d=new Date(t);return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes());};
  const span=m=>m<60?m+" min":Math.floor(m/60)+"h"+(m%60?" "+m%60+"m":"");
  const visible=r=>!!r&&!r.locked&&!r.detail?.private&&!r.carried;
  const brief=r=>r.detail?.person || r.detail?.waitingFor || r.detail?.emailAddress || r.detail?.phoneNumber || "";
  const identity=name=>name.trim().replace(/\s+/g," ").toLowerCase();
  const kinds=["Phone","Email","To do","Notes"];
  const slot=r=>r.key.slice(11),kind=r=>kinds[+slot(r).slice(4)]&&slot(r).startsWith("note")?kinds[+slot(r).slice(4)]:slot(r)==="priority"?"Focus":slot(r);
  const option=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
  const rowText=(title,note)=>'<div class="d15-line"><b>'+esc(title)+'</b><small>'+esc(note)+'</small></div>';
  const metric=(n,t)=>'<div><strong>'+esc(n)+'</strong><small>'+esc(t)+'</small></div>';
  const stat=(metrics)=>'<div class="d15-stats">'+metrics.map(([n,t])=>metric(n,t)).join("")+'</div>';
  const team=rs=>{
    const people=new Map();
    for(const r of rs){
      const name=brief(r),id=identity(name);
      if(!id)continue;
      if(!people.has(id))people.set(id,{name,rows:[]});
      people.get(id).rows.push(r);
    }
    return [...people.values()].sort((a,b)=>a.name.localeCompare(b.name));
  };
  function attach(api){
    const {ui,items,sheet,editor,state,request,act,showError,openSheet,closeSheet,draw}=api;
    const {entryRow,primary,btn,rows,settings:s,menu}=ui;
    const q=selector=>sheet.querySelector(selector),all=()=>[...items.values()].flat().filter(visible);
    const panel=(title,html,back=menu)=>openSheet(title,'<div class="q-inner s10 d15">'+html+'</div>',back,"panel");
    const wrap=body=>'<div class="q-list">'+body+'</div>';
    const go=(r)=>editor(r.key.slice(0,10),slot(r),r);
    const label=(r)=>r.key.slice(0,10)+" · "+kind(r)+(r.done?" · Completed":"");
    const contactRows=()=>all().filter(r=>/^note[01]$/.test(slot(r))||brief(r));
    function overview(){
      const d=D.localDate(),id=key(d),dt=new Date(),now=dt.getHours()*60+dt.getMinutes();
      const a=globalThis.Schedule15?.availability(d,rows,s);
      const calls=rows(week()+"/note0").filter(r=>visible(r)&&!r.done);
      const due=all().filter(r=>!r.done&&r.detail?.deadline).sort((a,b)=>a.detail.deadline.localeCompare(b.detail.deadline));
      const windows=(a?.free||[]).map(([l,h])=>[Math.max(l,now),h]).filter(([l,h])=>h>l);
      const available=windows.reduce((sum,[l,h])=>sum+h-l,0);
      return stat([[calls.length,"Calls left"],[due.filter(r=>r.detail.deadline<id).length,"Overdue"],[a?.away?"Away":a?.off?"Day off":span(available),"Free today"]])+
       (windows.length?'<p class="d15-window">Open today · '+windows.map(([l,h])=>hm(l)+"–"+hm(h)).join(" · ")+'</p>':"")+
       (due.length?'<h3>Deadlines</h3>'+wrap(due.slice(0,4).map(r=>rowText(r.text,(r.detail.deadline<id?"Overdue · ":r.detail.deadline===id?"Today · ":"Due · ")+r.detail.deadline)).join("")+entryRow("p8/tasks","todo","All tasks & deadlines")):"");
    }
    function fields(r,k,title){
      q("#diary15-fields")?.remove();
      if(k.endsWith("/month")||r?.locked||r?.detail?.private&&!window.DiaryPrivateOpen)return;
      const timed=k.includes(":"),contact=/\/note[01]$/.test(k),phone=k.endsWith("/note0");
      const d=r?.detail||{},host=document.createElement("div");
      host.id="diary15-fields";
      const names=team(contactRows()).map(p=>p.name);
      host.innerHTML='<details><summary>'+(contact?"Person & follow-up":"Link a person")+'</summary>'+
        '<label>Person<input id="d15-person" maxlength="100" autocomplete="off" list="people15" placeholder="Name or contact label"></label>'+
        '<datalist id="people15">'+names.map(n=>option(n,n)).join("")+'</datalist>'+
        '<small>Use the same name across calls, email, notes and appointments to see their history together.</small>'+
        (contact?'<label>'+(phone?"Call outcome":"Email outcome")+'<textarea rows="2" maxlength="500" id="d15-outcome"></textarea></label>'+
          '<label>Preferred follow-up · days<input id="d15-days" type="number" min="1" max="365" placeholder="3"></label>'+
          '<button type="button" class="d15-button" id="d15-wait">Mark waiting and set follow-up</button><small role="status" id="d15-hint"></small>':"")+'</details>'+
        (timed?'<details><summary>Appointment check-in</summary>'+
          '<label>Actual start<input type="datetime-local" id="d15-start"></label><button class="d15-button" id="d15-now" type="button">Start now</button>'+
          '<label>Actual finish<input type="datetime-local" id="d15-end"></label><button class="d15-button" id="d15-stop" type="button">Finish now</button>'+
          '<small id="d15-elapsed" role="status"></small></details>':"");
      const anchor=q("#a14-editor")||q(".q6-edit")||title.closest("label")||title;
      anchor.after(host);
      const person=q("#d15-person");
      person.value=d.person||"";
      if(contact){
        q("#d15-outcome").value=d.outcome||"";
        const days=q("#d15-days");
        const prior=()=>all().filter(x=>x.detail?.followInterval&&identity(brief(x))===identity(person.value.trim()||brief(r||{}))).sort((a,b)=>b.since-a.since)[0]?.detail.followInterval;
        days.value=d.followInterval||prior()||"";
        person.addEventListener("change",()=>{if(!days.value)days.value=prior()||"";});
        q("#d15-wait").onclick=()=>{
          if(!days.checkValidity())return days.reportValidity();
          const wait=q("#q6-wait"),from=q("#q6-since"),to=q("#q6-follow");
          if(!wait||!to)return;
          if(!wait.checked)wait.click();
          const when=key(add(D.localDate(),Number(days.value)||3));
          if(to.max&&when>to.max)return showError("This date falls beyond the diary.");
          from.value=today();to.value=when;
          for(const el of [from,to])el.dispatchEvent(new Event("input",{bubbles:true}));
          q("#d15-hint").textContent="Follow up "+when+" · Save to keep this change.";
        };
      }
      if(timed){
        const a=q("#d15-start"),b=q("#d15-end");a.value=time(d.actualStart);b.value=time(d.actualEnd);
        const compare=()=>{
          const elapsed=Math.round((Date.parse(b.value)-Date.parse(a.value))/60000);
          const planned=Number(q("#q5-duration")?.value)||r?.duration||30;
          q("#d15-elapsed").textContent=span(planned)+" planned"+(Number.isFinite(elapsed)&&elapsed>=0?" · "+span(elapsed)+" actual · "+(elapsed===planned?"On time":span(Math.abs(elapsed-planned))+(elapsed>planned?" over":" under")):a.value?" · In progress":"")+" · Save to record.";
        };
        for(const f of [a,b,q("#q5-duration")])f?.addEventListener("input",compare);
        q("#d15-now").onclick=()=>{a.value=time(Date.now());b.value="";a.dispatchEvent(new Event("input",{bubbles:true}));};
        q("#d15-stop").onclick=()=>{
          if(!a.value)return showError("Record the actual start first.");
          b.value=time(Date.now());b.dispatchEvent(new Event("input",{bubbles:true}));
          const done=q("#q5-complete");if(done&&!done.checked)done.click();
        };
        compare();
      }
    }
    function update(c){
      const person=q("#d15-person");if(!person)return true;
      const d=c.detail??={};d.person=person.value.trim();
      if(q("#d15-outcome")){
        d.outcome=q("#d15-outcome").value.trim();
        d.followInterval=Number(q("#d15-days").value);
      }
      if(q("#d15-start")){
        d.actualStart=Date.parse(q("#d15-start").value)||0;
        d.actualEnd=Date.parse(q("#d15-end").value)||0;
        if(d.actualEnd&&(!d.actualStart||d.actualStart>d.actualEnd)){showError("Choose an actual finish on or after the start.");return false;}
      }
      return true;
    }
    function people(filter="all"){
      const source=contactRows(),named=team(source),pending=source.filter(r=>!r.done&&r.detail?.waiting&&slot(r)==="note1");
      const loose=source.filter(r=>!brief(r));
      const inbox=filter==="mail"?pending:loose;
      const list=rs=>rs.map((r,i)=>entryRow("d15/loose/"+i,"pen",r.text,label(r)+(r.detail?.follow?" · Follow up "+r.detail.follow:""))).join("");
      panel("People & follow-ups",stat([[named.length,"People"],[pending.length,"Awaiting email"],[source.filter(r=>!r.done&&r.detail?.follow&&r.detail.follow<=today()).length,"Due now"]])+
        '<div class="q-segments d15-tabs">'+btn("d15/people","People","","",filter==="all")+btn("d15/mail","Awaiting email","","",filter==="mail")+'</div>'+
        (filter==="all"?'<label>Find a person<input id="d15-find" type="search" autocomplete="off" placeholder="Name, phone or email"></label>'+
         wrap(named.map((p,i)=>entryRow("d15/profile/"+i,"people",p.name,p.rows.length+" linked · "+p.rows.filter(r=>!r.done&&r.detail?.waiting).length+" waiting")).join("")||
         '<p>Open a diary entry and add a person. Use the same name to connect their history across weeks.</p>')+'<h3>Calls and email to link</h3>':"")+
        wrap(list(inbox)||'<p>No open items here.</p>')+entryRow("waiting","clock","Waiting for","All outstanding follow-ups"));
      for(const el of sheet.querySelectorAll('[data-action^="d15/profile/"]')){
        const p=named[+el.dataset.action.split("/")[2]];
        el.onclick=()=>profile(p.name);
      }
      for(const el of sheet.querySelectorAll('[data-action^="d15/loose/"]'))el.onclick=()=>go(inbox[+el.dataset.action.split("/")[2]]);
      if(q("#d15-find"))q("#d15-find").oninput=e=>{
        const term=identity(e.target.value);
        sheet.querySelectorAll('[data-action^="d15/profile/"]').forEach((el,i)=>{
          el.hidden=![named[i].name,...named[i].rows.flatMap(r=>[r.detail?.phoneNumber,r.detail?.emailAddress])].some(v=>v&&identity(v).includes(term));
        });
      };
    }
    function profile(name){
      const entries=contactRows().filter(r=>identity(brief(r))===identity(name)).sort((a,b)=>b.key.localeCompare(a.key));
      const interval=entries.filter(r=>r.detail?.followInterval).sort((a,b)=>b.since-a.since)[0]?.detail.followInterval||3;
      const contacts=entries.filter(r=>/^note[01]$/.test(slot(r)));
      panel("Contact history",'<h3>'+esc(name)+'</h3>'+stat([[entries.length,"Entries"],[interval+" days","Follow-up"],[entries.filter(r=>!r.done&&r.detail?.waiting).length,"Waiting"]])+
        (contacts.length?primary("d15/follow","New follow-up"):"")+
        wrap(entries.map((r,i)=>entryRow("d15/history/"+i,r.key.includes(":")?"clock":"pen",r.text,[label(r),r.detail?.outcome,!r.done&&r.detail?.follow&&"Follow up "+r.detail.follow].filter(Boolean).join(" · "))).join("")),()=>people());
      sheet.querySelectorAll('[data-action^="d15/history/"]').forEach((button,i)=>button.onclick=()=>go(entries[i]));
      const b=q('[data-action="d15/follow"]');
      if(b)b.onclick=()=>follow(contacts[0],interval,()=>profile(name));
    }
    function follow(src,interval,back){
      const name=brief(src)||src.text,desc=src.detail||{};
      panel("New follow-up",'<form id="d15-follow"><h3>'+esc(name)+'</h3>'+
        '<label>Reminder<input id="d15-action" required maxlength="240"></label><label>Follow up on<input required type="date" min="'+today()+'" max="'+key(add(api.last,6))+'" value="'+key(add(D.localDate(),interval))+'"></label>'+
        '<p>Save a new '+kind(src)+' item for the week of this date. The original stays in your history. No message or call is sent.</p>'+
        '<button class="q-primary" type="submit">Add follow-up</button></form>',back);
      q("#d15-action").value=("Follow up · "+name).slice(0,240);
      q("#d15-follow").onsubmit=async e=>{
        e.preventDefault();
        const due=q("#d15-follow input[type=date]").value,text=q("#d15-action").value.trim();
        const k=key(monday(date(due)))+"/"+slot(src);
        if(!text)return showError("Enter the reminder.");
        if(rows(k).some(r=>r.text===text&&r.detail?.follow===due&&brief(r)===brief(src)))return showError("This follow-up already exists.");
        if(await request({op:"save",key:k,text,detail:{person:desc.person,phoneNumber:desc.phoneNumber,emailAddress:desc.emailAddress,
          waiting:today(),follow:due,followInterval:interval,private:desc.private}})){
          closeSheet();draw();
        }
      };
    }
    function afterSave(c,result){
      if(c.op!=="save"||!c.done||!/^\d{4}-\d\d-\d\d\/note[01]$/.test(c.key)||!c.detail?.outcome||c.detail.private)return false;
      const src=rows(c.key).find(r=>visible(r)&&r.done&&r.text===c.text&&r.detail?.outcome===c.detail.outcome&&(!c.id||c.id===r.id));
      if(!src)return false;
      panel("Outcome saved",wrap(rowText(src.text,src.detail.outcome))+primary("d15/follow","Create a follow-up")+btn("dismiss","Done","q-secondary"),closeSheet);
      q('[data-action="d15/follow"]').onclick=()=>follow(src,src.detail.followInterval||3,closeSheet);
      return true;
    }
    const rangeText=()=>ui.range?.(state.start)||key(state.start)+" – "+key(add(state.start,6));
    function batch(){
      const lo=key(state.start),hi=key(add(state.start,6));
      const source=all().filter(r=>r.id&&r.key.slice(0,10)>=lo&&r.key.slice(0,10)<=hi&&!r.repeat&&!r.eventKind&&!r.calendarUid&&slot(r)!=="month")
        .sort((a,b)=>a.key.localeCompare(b.key));
      if(!source.length)return panel("Select multiple entries","<p>No eligible entries this week. Private, carried, repeating and imported items stay in their original locations.</p>");
      const actions=[["done","Mark complete"],["group","Set category"],["move","Move to another week"],["copy","Copy to another week"]];
      panel("Select multiple entries",'<h3>'+esc(rangeText())+'</h3><form id="d15-batch"><label>Action<select id="d15-op">'+actions.map(a=>option(...a)).join("")+'</select></label>'+
        '<label hidden id="d15-cat">Category<select>'+Object.keys(Planning6.palette).map(v=>option(v,v)).join("")+'</select></label>'+
        '<label hidden id="d15-dest">Week containing<input type="date" min="'+key(api.first)+'" max="'+key(add(api.last,6))+'" value="'+key(add(state.start,7))+'"></label>'+
        '<p>Private, carried, repeating and imported items are excluded. Moving or copying shifts dates by whole weeks.</p>'+
        '<label class="d15-choice"><input type="checkbox" id="d15-all">Select all</label>'+
        wrap(source.map((r,i)=>'<label class="d15-choice"><input type="checkbox" data-pick15="'+i+'">'+rowText(r.text,label(r))+'</label>').join(""))+
        '<section id="d15-preview"></section><button class="q-primary" type="submit">Preview changes</button></form>');
      const picks=()=>[...sheet.querySelectorAll("[data-pick15]")];
      q("#d15-all").onchange=e=>picks().forEach(el=>el.checked=e.target.checked);
      const form=q("#d15-batch"),button=form.querySelector("button[type=submit]"),status=q("#d15-preview");
      let prior="";
      form.onchange=()=>{
        prior="";status.innerHTML="";button.textContent="Preview changes";
        q("#d15-cat").hidden=q("#d15-op").value!=="group";q("#d15-dest").hidden=!["move","copy"].includes(q("#d15-op").value);
        q("#d15-all").checked=picks().every(el=>el.checked);
      };
      form.onsubmit=async e=>{
        e.preventDefault();
        const op=q("#d15-op").value,shifting=op==="move"||op==="copy",target=q("#d15-dest input").value;
        const selected=picks().filter(el=>el.checked).map(el=>source[+el.dataset.pick15]).filter(r=>op!=="done"||!r.done);
        if(!selected.length)return showError("Select at least one eligible entry.");
        if(shifting&&(!target||key(monday(date(target)))===lo))return showError("Choose a different week.");
        const cmd={op:"batch15",key:op,confirmed:true,start:lo,dest:shifting?key(monday(date(target))):null,
          text:op==="group"?q("#d15-cat select").value:null,selection:selected.map(r=>({key:r.key,id:r.id,expected:r.text}))};
        if(prior!==JSON.stringify(cmd)){
          prior=JSON.stringify(cmd);
          status.innerHTML='<h3>'+esc(q("#d15-op").selectedOptions[0].textContent)+'</h3><p>'+selected.length+' selected'+(cmd.dest?" · Week of "+cmd.dest:cmd.text?" · "+esc(cmd.text):"")+
            '. One Undo restores the batch.</p>'+selected.map(r=>rowText(r.text,shifting?key(add(date(r.key.slice(0,10)),Math.round((date(cmd.dest)-date(lo))/86400000)))+" · "+kind(r):label(r))).join("");
          button.textContent="Apply to "+selected.length+" entries";status.scrollIntoView({block:"nearest"});return;
        }
        if(await request(cmd)){closeSheet();draw();}
      };
    }
    function reflection(){
      const days=Array.from({length:7},(_,i)=>key(add(state.start,i)));
      const tasks=[...days.flatMap(d=>rows(d+"/priority")), ...[0,1,2].flatMap(i=>rows(days[0]+"/note"+i))]
        .filter(r=>visible(r)&&!r.eventKind);
      const closed=tasks.filter(r=>r.done),open=tasks.filter(r=>!r.done);
      const visits=days.flatMap(id=>rows.timed?.(id)||[]).filter(visible);
      const logged=visits.filter(r=>r.detail?.actualEnd&&r.detail?.actualStart);
      const highlights=window.DiaryJournalLocked?[]:days.map(day=>[day,s.journal8?.reflections?.[day]]).filter(([,r])=>r&&(r.text||r.mood));
      const details=(name,rs)=>'<details><summary>'+esc(name)+' · '+rs.length+'</summary>'+rs.map(r=>rowText(r.text,label(r))).join("")+'</details>';
      const journal=window.DiaryJournalLocked?[]:(s.pages||[]).filter(p=>!p.private&&!p.locked&&!p.deleted&&!p.deletedAt&&p.kind==="journal"&&days.includes(p.day));
      panel("Weekly reflection",'<h3>'+esc(rangeText())+'</h3>'+stat([[closed.length,"Completed"],[open.length,"Still open"],[visits.length,"Appointments"]])+
        (logged.length?rowText("Checked-in appointments",span(logged.reduce((a,b)=>a+(b.duration||30),0))+" planned · "+span(Math.round(logged.reduce((a,b)=>a+(b.detail.actualEnd-b.detail.actualStart),0)/60000))+" actual"):"")+
        details("Accomplishments",closed.concat(visits.filter(r=>r.done)))+details("Unfinished items",open)+
        '<h3>Journal highlights</h3>'+wrap((window.DiaryJournalLocked?"<p>Unlock your journal to see highlights.</p>":
        journal.map(p=>entryRow("journal/"+p.day,"pen",p.day+" · "+(p.title||"Journal"),(p.body||"").slice(0,135))).join("")+
        highlights.map(([day,r])=>entryRow("j8/reflection/"+day,"pen",day+(r.mood?" · "+r.mood:""),r.text?.slice(0,170)||"Open reflection")).join("")||
        "<p>Add a daily reflection to see it here.</p>")+entryRow("j8/reflection/"+(days.includes(today())?today():days[0]),"pen","Write a reflection"))+
        entryRow("w13/start/"+days[0],"week","Plan the following week")+entryRow("s15/start","clock","Find time for open tasks"));
    }
    function quiet(value){
      state.quiet15=value;
      document.documentElement.classList.toggle("quiet15",value);
      document.querySelector("#exit15")?.remove();
      if(value){
        state.annual=false;
        const exit=document.createElement("button");
        exit.id="exit15";exit.type="button";exit.textContent="Show controls";
        exit.onclick=()=>quiet(false);
        document.querySelector(".screen").append(exit);
      }
      closeSheet();api.render();
    }
    // Long-press is strictly additive. Short taps follow the normal Today action.
    let holding,blocked=0;
    const stop=()=>{if(holding)clearTimeout(holding.timer);holding=null;};
    document.addEventListener("pointerdown",e=>{
      if(!e.target.closest('#phone-footer [data-action="today"]')||!e.isPrimary||e.button!==0)return;
      stop();
      holding={x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
        stop();blocked=performance.now()+850;act("day12/today");
      },550)};
    },true);
    document.addEventListener("pointermove",e=>{if(holding&&Math.hypot(holding.x-e.clientX,holding.y-e.clientY)>12)stop();},true);
    for(const event of ["pointercancel","pointerup"])document.addEventListener(event,stop,true);
    window.addEventListener("blur",stop);
    document.addEventListener("click",e=>{
      if(performance.now()<blocked&&e.target.closest('#phone-footer [data-action="today"]')){
        e.preventDefault();e.stopImmediatePropagation();blocked=0;
      }
    },true);
    document.addEventListener("contextmenu",e=>{if(e.target.closest('#phone-footer [data-action="today"]'))e.preventDefault();},true);
    document.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&state.quiet15&&api.overlay.hidden){e.preventDefault();quiet(false);}
    });
    function handle(action){
      switch(action.split("/")[1]){
        case "people":return people();
        case "mail":return people("mail");
        case "reflect":return reflection();
        case "quiet":return quiet(!state.quiet15);
        case "batch":return batch();
        case "saved":act("search");if(q("#d15-searches"))q("#d15-searches").open=true;break;
      }
    }
    return {handle,fields,update,overview,afterSave};
  }
  return {attach};
})();
