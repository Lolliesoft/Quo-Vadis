// A Focus is a view of its source. Never store the display title as an entry.
globalThis.Focus16=(()=>{
  const D=DiaryDates,P=Paper,esc=P.escape,day=s=>new Date(s+"T00:00:00Z");
  const note=r=>/^note[0-3]$/.test(r.key.slice(11));
  const shown=r=>Number.isInteger(r?.detail?.focusDay)&&r.detail.focusDay>=0&&r.detail.focusDay<7;
  const label=d=>d.toLocaleDateString("en",{weekday:"long",month:"short",day:"numeric",timeZone:"UTC"});
  const linked=(r,key)=>r.key!==key&&!r.eventKind;
  const prefix=r=>r.key.includes(":")?r.key.slice(11)+" · ":"";
  const title=r=>prefix(r)+r.text;
  const weekday=d=>(d.getUTCDay()+6)%7;

  // Daily/monthly items keep their own rows. The appointment index resolves
  // exceptions and repeating appointments exactly as the timetable does.
  function additions(rows,id){
    const d=day(id),monday=D.key(D.monday(d)),offset=weekday(d);
    const appointments=(rows.timed?.(id)||[]).filter(r=>r.priority&&!r.locked);
    const weekly=[2,3,0,1].flatMap(n=>rows(monday+"/note"+n).filter(r=>r.detail?.focusDay===offset&&!r.locked));
    return [...appointments,...weekly];
  }
  function attach(api){
    const {ui,sheet,openSheet,closeSheet,draw,request,editor,state,showError}=api;
    const $=q=>sheet.querySelector(q);
    const name=r=>note(r)?globalThis.Organise14?.name(state,+r.key.at(-1))||P.categories[+r.key.at(-1)]:
      r.key.includes(":")?"Appointment · "+r.key.slice(11):"Focus";
    const selection=(week,value)=>{
      const monday=day(week);
      const now=D.localDate();
      const chosen=value??(+D.monday(now)===+monday?weekday(now):0);
      return Array.from({length:7},(_,i)=>'<option value="'+i+'" '+(chosen===i?'selected':'')+'>'+label(D.add(monday,i))+'</option>').join("");
    };
    function fields(row,key){
      $("#focus16-fields")?.remove();
      const weekly=/\/note[0-3]$/.test(key);
      if(!weekly&&!key.endsWith("/priority"))return;
      const box=document.createElement("div");
      box.id="focus16-fields";
      box.innerHTML=(weekly?'<label class="f16-check"><input id="focus16-flag" type="checkbox" '+(shown(row)?'checked':'')+'>Show in Focus</label>'+
        '<label id="focus16-day-label">Focus day<select id="focus16-day">'+selection(key.slice(0,10),row?.detail?.focusDay)+'</select></label>':'')+
        '<label>Category<select id="focus16-category"><option value="">No colour</option>'+
        Object.keys(Planning6.palette).map(cat=>'<option '+(cat===row?.detail?.category?'selected':'')+'>'+cat+'</option>').join("")+'</select></label>';
      const field=$("form textarea,form input[aria-label=Entry]");
      const container=field?.closest(".contact-entry13");
      const anchor=(container||field);
      if(anchor)anchor.after(box);else $("form .actions")?.before(box);
      const check=$("#focus16-flag");
      if(check){
        check.onchange=()=>$("#focus16-day-label").hidden=!check.checked;
        check.onchange();
      }
    }
    function update(command){
      const cat=$("#focus16-category");
      if(!cat)return;
      command.detail??={};
      command.detail.category=cat.value||null;
      const checkbox=$("#focus16-flag");
      if(checkbox)command.detail.focusDay=checkbox.checked?+$("#focus16-day").value:-1;
    }
    // Changes made from a grip or shortcut go through a normal, undoable
    // metadata update, with no rewriting of text, reminders or attachments.
    async function place(row,value){
      if(!note(row)||row.locked||row.carried||DiaryRefill.isArchived(ui.settings,row.key))return;
      if(!ui.rows(row.key).includes(row))return showError("This entry changed. Open the list again.");
      if((row.detail?.focusDay??-1)===value){closeSheet();return;}
      if(!await request({op:"organise8",key:row.key,id:row.id,seriesId:row.seriesId,detail:{focusDay:value}}))return;
      closeSheet();
      if(value>=0&&state.portrait)state.side=Number(value>=4);
      draw();ui.recovery.showBar();
    }
    function choose(row){
      if(row.locked)return api.folio.openRow(row);
      if(row.carried||DiaryRefill.isArchived(ui.settings,row.key))return editor(...row.key.split("/"),row);
      openSheet("Show in Focus",'<div class="q-inner f16"><h3>'+esc(row.text)+'</h3><p>'+esc(name(row))+' · One entry in both places</p>'+
        '<label>Focus day<select id="focus16-choose">'+selection(row.key.slice(0,10),row.detail?.focusDay)+'</select></label>'+
        '<button type="button" class="q-primary" id="focus16-link">'+(shown(row)?'Update Focus day':'Show in Focus')+'</button>'+
        (shown(row)?'<button type="button" class="q-secondary" id="focus16-unlink">Remove from Focus only</button>':'')+
        '<p>The original list item and its reminders stay in place.</p></div>',closeSheet,"panel");
      $("#focus16-link").onclick=()=>place(row,+$("#focus16-choose").value);
      if($("#focus16-unlink"))$("#focus16-unlink").onclick=()=>place(row,-1);
    }
    function drop(row,slot){
      const target=day(slot.slice(0,10));
      if(D.key(D.monday(target))!==row.key.slice(0,10)){
        api.render();
        openSheet("Choose a day this week",'<div class="q-inner"><p>You can link a list item to a day in its own week. The original item is unchanged.</p>'+ui.btn("dismiss","Close","q-secondary")+'</div>',closeSheet,"panel");
        return;
      }
      return place(row,weekday(target));
    }
    function decorate(el,row,key){
      const colour=Planning6.palette[row.detail?.category];
      if(colour)el.style.setProperty("--focus16-mark",colour);
      el.classList.add("f16-source");
      const caption=[linked(row,key)?name(row):"",row.detail?.category].filter(Boolean).join(" · ");
      if(caption){
        const sub=document.createElement("small");sub.className="q5-caption";sub.textContent=caption;
        el.append(sub);
      }
    }
    function review(){
      const id=D.key(D.localDate());
      const left=state.priorityItems(id+"/priority").filter(r=>!r.locked&&!r.detail?.private&&!r.eventKind&&!r.done&&!r.carried);
      openSheet("Unfinished Focus",'<div class="q-inner f16"><h3>'+esc(label(day(id)))+'</h3>'+
        (left.length?'<div class="item-list"></div><p>Check an item to complete the original or open it to change the date. Nothing moves automatically.</p>':
        '<p>No unfinished Focus items for today.</p>')+ui.btn("day12/evening","Evening wrap-up","q-secondary")+'</div>',ui.menu,"panel");
      const list=$(".item-list");
      left.forEach(row=>{
        const div=document.createElement("div");div.className="note-item";
        div.innerHTML='<button class="check-item" aria-label="Complete '+esc(row.text)+'"><span></span></button><button class="edit-item">'+esc(row.text)+'</button>';
        const edit=div.querySelector(".edit-item");
        decorate(edit,row,id+"/priority");
        edit.onclick=()=>editor(...row.key.split("/"),row);
        div.querySelector(".check-item").onclick=async()=>{
          if(await api.toggleDone(row)){review();ui.recovery.inlineBar()}
        };
        list.append(div);
      });
    }
    return {fields,update,choose,drop,decorate,review};
  }
  return {attach,additions,linked,shown,title};
})();
