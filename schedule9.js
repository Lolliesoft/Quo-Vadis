// Movement, shared-time layout and weekly reports use the same diary rows as the paper.
globalThis.Schedule9=(()=>{
  const D=DiaryDates, P=Paper, key=D.key, esc=P.escape;
  const date=x=>new Date(x+"T00:00:00Z");
  const mins=t=>60*Number(t.slice(0,2))+Number(t.slice(3));
  const clock=m=>Planning6.clock(m);
  const day=r=>r.key.slice(0,10);
  const at=r=>mins(r.key.slice(11));
  const length=r=>r.duration||Planning6.defaultLength(r.key.slice(11));
  const end=r=>at(r)+length(r);
  const locked=r=>r.locked||r.detail?.private&&!window.DiaryPrivateOpen;
  const name=r=>locked(r)?"Private entry":r.text;
  const short=d=>P.name(d).slice(0,3)+" "+d.getUTCDate();
  const stamp=d=>P.label(d)+" "+d.getUTCFullYear();
  const hours=m=>m%60?(m>=60?Math.floor(m/60)+" h ":"")+m%60+" min":m/60+" h";
  const busyAt=360;
  // Give each group of overlapping times its own lane count. Adjacent
  // appointments can reuse a lane. Count each occupied minute once.
  function layout(dayRows){
    const lanes=new Map(), ends=[];
    let group=[],booked=0,until=0;
    function finish(){
      for(const cell of group)cell.width=ends.length;
      ends.length=0;group=[];
    }
    for(const r of dayRows){
      const from=at(r),to=end(r);
      if(from>=until)finish();
      let lane=ends.findIndex(m=>m<=from);
      if(lane===-1)lane=ends.length;
      ends[lane]=to;
      const cell={lane,width:1,row:r};
      lanes.set(r.key,cell);
      group.push(cell);
      booked+=Math.max(0,to-Math.max(from,until));
      until=Math.max(to,until);
    }
    finish();
    return {lanes,booked,busy:booked>=busyAt};
  }
  function appointmentsFor(id,rows){
    // Blank printouts and filtered PDF exports provide their own row reader.
    // Never substitute the live diary's index for those restricted readers.
    return Planning6.appointments(id,rows);
  }
  function dayLayout(id,rows){
    return layout(appointmentsFor(id,rows));
  }
  // Include the adjoining dates when an arrival or departure can cross
  // midnight. Use the reader passed by the caller, including its privacy mask.
  function occupied(id,rows){
    const result=[];
    for(const offset of [-1,0,1]){
      const dayKey=key(D.add(date(id),offset));
      for(const row of appointmentsFor(dayKey,rows)){
        const start=at(row)+1440*offset,finish=start+length(row);
        const from=start-(row.detail?.bufferBefore||0),to=finish+(row.detail?.bufferAfter||0);
        if(from<2160 && to>-720)result.push({row,from,to,start,finish,offset});
      }
    }
    return result.sort((a,b)=>a.from-b.from);
  }
  function attach(api){
    const {ui,sheet,state,openSheet,closeSheet,showError,first,last,request,revealTime}=api;
    const {rows,settings}=ui;
    const grid=Planning6.times(), min=key(first),max=key(D.add(last,6));
    const archived=d=>DiaryRefill.isArchived(settings,d);
    const $=q=>sheet.querySelector(q),all=q=>[...sheet.querySelectorAll(q)];
    const disabled=x=>x?" disabled":"";
    const isTask=r=>/\/note[0-3]$/.test(r.key);
    const movable=r=>!!r&&!locked(r)&&!archived(r.key)&&!r.repeat&&
      (r.key.includes(":")||isTask(r)&&!r.carried&&!r.done);
    const navigation=anchor=>`<div class="s9-week">
      <button type="button" data-week9="-1" aria-label="Previous week"${disabled(+anchor<=+first)}>‹</button>
      <span>${ui.range(anchor)} · ${D.add(anchor,3).getUTCFullYear()}</span>
      <button type="button" data-week9="1" aria-label="Next week"${disabled(+anchor>=+last)}>›</button>
      </div>`;
    function bindWeek(anchor,fn){
      for(const b of all("[data-week9]"))b.onclick=()=>fn(D.add(anchor,7*Number(b.dataset.week9)));
    }
    const dates=anchor=>Array.from({length:7},(_,i)=>D.add(anchor,i));
    const on=d=>dayLayout(key(d),rows);
    const visible=d=>appointmentsFor(key(d),rows).filter(r=>!locked(r));
    const panel=(title,body,back=ui.menu)=>openSheet(title,'<div class="q-inner q5 p8 s9-report">'+body+'</div>',back,"panel");

    // One start per minute is enforced by the store. Other overlaps
    // can be kept, or moved to a neighbouring free slot after confirmation.
    async function check(cmd,row){
      const [id,slot]=cmd.dest.split("/");
      if(archived(id)||row&&archived(row.key))return showError("Reopen the archived year before changing its appointments.");
      if(row&&locked(row))return showError("Unlock private items before changing this entry.");
      const from=mins(slot),duration=cmd.duration||row?.duration||Planning6.defaultLength(slot);
      if(api.appointments14 && !api.appointments14.readBuffers(cmd))return false;
      const pre=cmd.detail?.bufferBefore??row?.detail?.bufferBefore??0;
      const post=cmd.detail?.bufferAfter??row?.detail?.bufferAfter??0;
      const intervals=occupied(id,rows).filter(r=>!row||cmd.op==="copy"||r.row.key!==row.key);
      const clashes=(r,m)=>r.from<m+duration+post && r.to>m-pre;
      const overlap=m=>intervals.some(r=>clashes(r,m));
      const exact=intervals.some(r=>r.row.key===cmd.dest);
      const fits=from+duration<=1440;
      const same=cmd.op!=="copy"&&row?.key===cmd.dest&&length(row)===duration &&
        pre===(row.detail?.bufferBefore||0) && post===(row.detail?.bufferAfter||0);
      if(same)return cmd;
      if(fits&&!exact&&(!settings.overlapWarning||!overlap(from))){
        cmd.allowOverlap=overlap(from);
        return cmd;
      }
      const candidates=new Set([...grid.map(mins),...intervals.flatMap(r=>[r.to+pre,r.from-duration-post])]);
      const free=[...candidates].filter(m=>m>=300&&m+duration<=1440&&!overlap(m)).sort((a,b)=>a-b);
      const before=free.filter(m=>m<from).pop();
      const after=free.find(m=>m>from);
      const suggested=[before,after].filter(Number.isFinite);
      const alternate=await new Promise(resolve=>{
        const dlg=document.createElement("dialog");
        dlg.className="q6-dialog s9-conflict";
        const collisions=intervals.filter(r=>clashes(r,from));
        const bufferOnly=collisions.length>0&&collisions.every(r=>r.start>=from+duration||r.finish<=from);
        const conflicts=collisions.map(({row:r,start,finish,offset})=>{
          const travel=start>=from+duration||finish<=from;
          const when=offset?short(date(day(r)))+" · ":"";
          return '<li><b>'+when+clock(at(r))+'–'+clock(end(r))+'</b> '+esc(name(r))+
            (travel?" · Travel buffer":"")+'</li>';
        }).join("");
        dlg.innerHTML=`<h3>${!fits?"Ends after midnight":exact?"Start time occupied":bufferOnly?"Travel time overlaps":"Appointments overlap"}</h3>
          <p>${esc(P.label(date(id)))} · ${esc(slot)} · ${hours(duration)}</p>
          ${!fits?"<p>Choose a time that ends by midnight.</p>":'<ul class="a14-overlaps">'+conflicts+'</ul>'}
          <form method="dialog">
          ${suggested.length?"<b>Move to an open time</b>":"<p>No opening of this length remains today.</p>"}
          ${suggested.map(m=>`<button value="${clock(m)}">${clock(m)} – ${clock(m+duration)}</button>`).join("")}
          <div><button value="cancel" autofocus>Cancel</button>${!exact&&fits?'<button value="keep">Keep both</button>':""}</div></form>`;
        dlg.onclose=()=>{dlg.remove();resolve(dlg.returnValue);};
        document.body.append(dlg);
        dlg.showModal();
      });
      if(alternate==="keep"){cmd.allowOverlap=true;return cmd;}
      if(!suggested.map(clock).includes(alternate))return false;
      cmd.dest=id+"/"+alternate;
      if(!row&&cmd.op==="save")cmd.key=cmd.dest;
      cmd.duration=duration;
      cmd.allowOverlap=false;
      return cmd;
    }

    function balance(anchor){
      const totals=new Map();
      let booked=0,sum=0;
      const cards=dates(anchor).map(d=>{
        const entries=visible(d),stats=layout(entries);
        booked+=stats.booked;
        for(const r of entries){
          const tag=globalThis.Organise9?.tags(r)?.[0];
          const category=r.detail?.category||(tag?"#"+tag:"Uncategorised");
          totals.set(category,(totals.get(category)||0)+length(r));
          sum+=length(r);
        }
        return `<button class="s9-bar" data-open9="${key(d)}"><strong>${short(d)}</strong>
          <span class="p8-track"><i style="width:${stats.booked/11.4}%"></i></span>
          <span>${stats.busy?'<b class="s9-busy">Busy</b> ':""}${hours(stats.booked)}</span></button>`;
      }).join("");
      panel("Weekly balance",navigation(anchor)+
        `<div class="p8-lead"><h3>${hours(booked)} booked</h3><small>Shared time counts once. Busy days have at least six hours booked.</small></div>
        <div class="q5-group">${cards}</div>
        <h3>By appointment category</h3>
        <div class="q5-group">${[...totals].sort((a,b)=>b[1]-a[1]).map(([label,n])=>
          `<div class="s9-bar"><strong>${esc(label)}</strong><span class="p8-track"><i style="width:${n*100/sum}%;background:${Planning6.palette[label]||"var(--q-ink)"}"></i></span><span>${hours(n)}</span></div>`).join("")||"<p>No categorised time this week.</p>"}</div>
        <small>Each appointment contributes its full duration to its category, or its first tag if it has no category. Locked items are omitted.</small>`);
      bindWeek(anchor,balance);
      for(const b of all("[data-open9]"))b.onclick=()=>api.act("dayView/"+b.dataset.open9);
    }

    function lastYear(anchor){
      const prior=D.add(anchor,3).getUTCFullYear()-1;
      const offset=D.week(anchor)-1;
      const week=D.add(D.monday(D.date(prior,0,4)),offset*7);
      const previous=D.week(week)===1&&offset===52?D.add(week,-7):week;
      const valid=previous>=first;
      function column(d){
        const daily=visible(d);
        const dominants=rows(key(d)+"/priority").filter(r=>!locked(r));
        const row=(r,when)=>`<span class="s9-memory"><b>${when}</b> ${esc(r.text)}</span>`;
        return `<button type="button" data-past9="${key(d)}"><b>${short(d)}</b>
          ${dominants.map(r=>row(r,"Focus")).join("")}${daily.map(r=>row(r,r.key.slice(11))).join("")}
          ${daily.length||dominants.length?"":"<small>—</small>"}</button>`;
      }
      const header=a=>`<div><strong>Week ${D.week(a)} · ${D.add(a,3).getUTCFullYear()}</strong><small>${ui.range(a)}</small></div>`;
      panel("This time last year",navigation(anchor)+
        (valid?`<div class="p8-weeks s9-history">${header(previous)}${header(anchor)}
          ${dates(anchor).map((d,i)=>column(D.add(previous,i))+column(d)).join("")}</div>
          <small>Weeks are paired Monday to Sunday by week number. ${+week!==+previous?"The previous year ended with week 52. ":""}Tap a date to open that page. Locked items are omitted.</small>`:
          `<div class="p8-lead"><h3>No earlier week in this diary</h3><p>Your first week begins on ${esc(stamp(first))}. Choose a later week to compare.</p></div>`));
      bindWeek(anchor,lastYear);
      for(const b of all("[data-past9]"))b.onclick=()=>ui.navigate(date(b.dataset.past9));
    }
    // A wider timeline supplies accessible drag handles without covering
    // handwriting, hour gestures or the slim Sunday strip on the paper.
    const quarter=25, firstMinute=300;
    const top=m=>(m-firstMinute)/15*quarter;
    function open(row){
      const focus=row?date(day(row)):state.selectedDate&&+D.monday(date(state.selectedDate))===+state.start
        ?date(state.selectedDate):D.add(state.start,state.side?4:0);
      let anchor=D.monday(focus),drag,records=[];
      openSheet("Move & resize",`<div class="s9-board">
        <div id="s9-heading"></div>
        <div id="s9-tray"></div>
        <div class="s9-scroll" tabindex="0" aria-label="Seven days from 5 am to midnight" role="region"></div>
        <div class="s9-help" role="status">Drag a block to move it or its bottom edge to resize. Hold over a week arrow to turn. Tap for exact times.</div>
        </div>`,()=>{stop();if(row)closeSheet();else ui.menu();},"panel s9-panel");
      const board=$(".s9-board"),view=$(".s9-scroll"),help=$(".s9-help");
      const tasks=$("#s9-tray");
      const guide=help.textContent;
      const index=r=>records.push(r)-1;
      function drawWeek(left,up){
        records=[];
        $("#s9-heading").innerHTML=navigation(anchor);
        bindWeek(anchor,next=>{anchor=next;drawWeek(view.scrollLeft,view.scrollTop);});
        const todo=rows(key(anchor)+"/note2").filter(movable);
        tasks.hidden=!todo.length;
        tasks.innerHTML=todo.length?'<b>To do</b><div>'+todo.map(r=>
          `<button type="button" data-row9="${index(r)}" aria-label="Schedule ${esc(name(r))}">${esc(name(r))}</button>`).join("")+'</div>':"";
        const week=dates(anchor), days=week.map(on);
        const header=week.map((d,i)=>`<div class="s9-head" data-busy="${days[i].busy}"><b>${short(d)}</b>
          <small>${days[i].busy?"Busy · ":""}${hours(days[i].booked)}</small></div>`).join("");
        const blocks=days.map(({lanes},i)=>`<div class="s9-col" data-col9="${key(week[i])}">
          ${[...lanes.values()].map(({row:r,lane,width})=>{
            const taskId=index(r), colour=Planning6.palette[r.detail?.category]||"var(--q-ink)";
            const title=name(r)+" · "+clock(at(r))+" – "+clock(end(r));
            const can=movable(r);
            return `<button type="button" class="s9-event" data-row9="${taskId}" data-dense="${width>1&&length(r)>=60}" aria-label="${esc(title)}"
              ${disabled(!can)} style="top:${top(at(r))}px;height:${length(r)/15*quarter-1}px;left:${100*lane/width}%;width:${100/width}%;--s9-ink:${colour}">
              <strong>${esc(name(r))}</strong>${length(r)>=30?"<small>"+clock(at(r))+(width>1&&length(r)<60?"":(width>1?"<br>":" – ")+clock(end(r)))+"</small>":""}
              ${can?'<i data-bottom9></i>':""}</button>`;
          }).join("")}</div>`).join("");
        view.innerHTML=`<div class="s9-grid">
          <div class="s9-head s9-corner">Time</div>${header}
          <div class="s9-ruler">${Array.from({length:19},(_,i)=>"<span>"+clock((5+i)*60)+"</span>").join("")}</div>${blocks}</div>`;
        view.scrollLeft=left;
        view.scrollTop=up;
      }
      const task=row&&isTask(row);
      const initial=row&&!task?at(row):Math.max(300,DiaryDecor.hourOffset(state)*60);
      drawWeek(0,Math.max(0,top(initial)-quarter));
      view.scrollLeft=Math.max(0,(focus-anchor)/86400000-1)*$(".s9-col").getBoundingClientRect().width;
      function stop(){
        if(!drag)return;
        cancelAnimationFrame(drag.frame);clearTimeout(drag.timer);
        drag.ghost?.remove();drag.mark?.remove();
        help.textContent=guide;
        drag=null;
      }
      function target(){
        if(!drag||!board.isConnected||document.hidden)return stop();
        const {x,y,r,edge,grab}=drag, bounds=view.getBoundingClientRect();
        const arrow=document.elementFromPoint(x,y)?.closest("[data-week9]:enabled");
        if(!edge&&arrow&&drag.arrow!==arrow){
          clearTimeout(drag.timer);
          drag.arrow=arrow;
          drag.timer=setTimeout(()=>{
            if(drag?.arrow!==arrow||!board.isConnected)return;
            anchor=D.add(anchor,7*Number(arrow.dataset.week9));
            drawWeek(view.scrollLeft,view.scrollTop);
            drag.arrow=null;
            drag.dest=null;
          },600);
        }
        if(!arrow){clearTimeout(drag.timer);drag.arrow=null;}
        const columns=all("[data-col9]");
        const column=columns.find(el=>{
          const b=el.getBoundingClientRect();
          return edge?el.dataset.col9===day(r):x>=b.left&&x<b.right;
        });
        drag.mark.remove();
        drag.dest=null;
        const valid=column&&x>=bounds.left&&x<=bounds.right&&y>=bounds.top&&y<=bounds.bottom;
        if(valid){
          const offset=isTask(r)?0:(edge?end(r):at(r))%15;
          const m=firstMinute+offset+Math.round((y-column.getBoundingClientRect().top-grab)/quarter-offset/15)*15;
          const from=edge?at(r):Math.max(firstMinute,Math.min(1440-length(r),m));
          const to=edge?Math.min(1440,Math.max(from+Math.min(15,length(r)),m)):from+length(r);
          drag.dest={id:column.dataset.col9,from,to};
          const badge=clock(from)+" – "+clock(to);
          drag.mark.style.top=top(from)+"px";drag.mark.style.height=((to-from)/15*quarter)+"px";
          column.append(drag.mark);
          drag.mark.textContent=badge;
          drag.ghost.textContent=short(date(column.dataset.col9))+" · "+badge;
          help.textContent=stamp(date(column.dataset.col9))+" · "+badge;
          const dx=edge?0:x<bounds.left+56?-7:x>bounds.right-20?7:0;
          const dy=y<bounds.top+55?-8:y>bounds.bottom-20?8:0;
          // Crossing a scrolling edge on the way from the tray should leave
          // the ruler stationary. Scroll only after deliberately holding there.
          if(dx||dy){
            drag.dwell??=performance.now();
            const before=[view.scrollLeft,view.scrollTop];
            const waiting=performance.now()-drag.dwell<280;
            if(!waiting)view.scrollBy(dx,dy);
            if(waiting||before[0]!==view.scrollLeft||before[1]!==view.scrollTop)drag.frame=requestAnimationFrame(target);
          }else drag.dwell=null;
        }else{
          drag.dwell=null;
          drag.ghost.textContent=arrow?"Hold to turn week":"Drop on a day";
        }
        drag.ghost.style.left=Math.min(innerWidth-90,Math.max(90,x))+"px";
        drag.ghost.style.top=Math.max(52,y-48)+"px";
      }
      let suppress=0;
      board.onpointerdown=e=>{
        const b=e.target.closest("[data-row9]:enabled");
        if(!b||!e.isPrimary||e.button!==0)return;
        const r=records[+b.dataset.row9];
        if(!movable(r))return;
        const edge=!!e.target.closest("[data-bottom9]"),rect=b.getBoundingClientRect();
        drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,id:e.pointerId,r,edge,
          grab:isTask(r)?0:e.clientY-(edge?rect.bottom:rect.top)};
      };
      board.onpointermove=e=>{
        if(!drag||drag.id!==e.pointerId)return;
        drag.x=e.clientX;drag.y=e.clientY;
        if(!drag.ghost){
          if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<6)return;
          board.setPointerCapture(e.pointerId);
          drag.ghost=document.createElement("div");drag.ghost.className="s9-ghost";
          board.append(drag.ghost);
          drag.mark=document.createElement("div");drag.mark.className="s9-mark";
        }
        cancelAnimationFrame(drag.frame);target();
      };
      board.onpointercancel=()=>stop();
      // Touch implicitly captures on the pressed button. Taking capture on
      // the board emits a bubbling lost event for that button, not the drag.
      board.onlostpointercapture=e=>{if(e.target===board)stop();};
      board.onpointerup=e=>{
        if(!drag||drag.id!==e.pointerId)return;
        const {r,dest,ghost}=drag;
        stop();
        if(!ghost)return;
        suppress=performance.now()+350;
        if(dest)apply(r,dest.id,dest.from,dest.to);
      };
      board.onclick=e=>{
        if(e.detail&&suppress>performance.now())return;
        const b=e.target.closest("[data-row9]:enabled");
        if(b)precise(records[+b.dataset.row9]);
      };
      async function apply(r,id,from,to){
        if(!movable(r)||!board.isConnected||!rows(r.key).includes(r))return showError("This item has changed. Open the week again.");
        if(id<min||id>max||from<300||to>1440||to<=from)return showError("Choose a time between 5 am and midnight.");
        const cmd={op:isTask(r)?"convert":"save",key:r.key,seriesId:r.seriesId,id:r.id,
          dest:id+"/"+clock(from),duration:to-from,text:r.text};
        if(cmd.dest===r.key&&length(r)===cmd.duration)return;
        if(isTask(r)&&r.text.length>80){
          cmd.detail={...r.detail,notes:[r.text,r.detail?.notes].filter(Boolean).join("\n")};
          cmd.text=Planning6.shortTitle(r.text);
        }
        if(!await check(cmd,r)||!board.isConnected||!movable(r))return;
        if(!await request(cmd))return;
        const [next,t]=cmd.dest.split("/");
        ui.navigate(date(next));revealTime(t);api.draw();
        ui.recovery.showBar();
      }
      function precise(r){
        if(!movable(r))return;
        const d=day(r),t=isTask(r)?540:at(r);
        const dlg=document.createElement("dialog");
        dlg.className="q6-dialog s9-precise";
        dlg.innerHTML=`<h3>${isTask(r)?"Schedule weekly item":"Move & resize"}</h3><p>${esc(name(r))}</p>
          <form method="dialog">
          <label>Day<input type="date" name="day" required min="${min}" max="${max}" value="${d}"></label>
          ${Planning6.clockPanel("s9-start")}
          <label>End<select name="end"></select></label>
          ${r.seriesId?"<small>Only this occurrence will change.</small>":""}
          ${isTask(r)?"<small>This item becomes an appointment."+(r.detail?.waiting?" Its waiting reminder ends.":"")+"</small>":""}
          <div><button value="cancel" formnovalidate>Cancel</button><button value="save">Save</button></div></form>`;
        const {end:finish,day:when}=dlg.querySelector("form").elements;
        const start=dlg.querySelector("#s9-start");
        start.name="start";
        start.required=true;
        let duration=length(r);
        Planning6.bindClock(start,clock(t));
        const read=start.onchange;
        start.onchange=()=>{
          read();
          if(!start.value){finish.replaceChildren();return;}
          const n=mins(start.value);
          finish.innerHTML=Planning6.endOptions(n,Math.min(1440-n,duration));
        };
        finish.onchange=()=>duration=mins(finish.value)-mins(start.value);
        start.onchange();
        dlg.onclose=()=>{
          dlg.remove();
          if(dlg.returnValue==="save")apply(r,when.value,mins(start.value),mins(finish.value));
        };
        board.append(dlg);dlg.showModal();
      }
      if(row&&task)precise(row);
    }

    function handle(kind){
      if(kind==="schedule9")open();
      else if(kind==="balance9")balance(state.start);
      else if(kind==="lastyear9")lastYear(state.start);
      else return false;
      return true;
    }
    return {handle,open,movable,check};
  }
  return {attach,dayLayout,occupied};
})();
