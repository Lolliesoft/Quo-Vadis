// Week layout is local to a screen. No sizing gesture writes to the diary or syncs.
globalThis.Week14=(()=>{
  const D=DiaryDates, esc=Paper.escape, clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  const storage="pmw.week14.layout";
  function space(st,sections,bar){
    const l=st.layout14, h=st.h, unit=h/(st.paperHeight||h/2);
    const header=clamp(innerHeight*.04,29,39)+1;
    const lists=sections.filter(i=>i<4).map(i=>l.counts[i]&&!st.collapsedSections.has(i)?l.counts[i]:0)
      .concat(l.extra.map(l=>l.open?l.items.length:0));
    const open=lists.filter(Boolean);
    const compact=l.auto && !open.length;
    const headers=lists.length*header;
    const min=(headers+open.length*clamp(innerHeight*.042,29,40))*unit;
    const normal=l.portrait?h*l.portrait/100:Math.min(540,h*.34);
    const preferred=compact?headers*unit+1:Math.max(min,normal);
    return {height:Math.ceil(Math.min(h-bar-560,preferred)),compact};
  }
  function attach(api){
    const {state:st,paper,ui,overlay,openSheet,closeSheet,act,draw,sheet}=api;
    const defaults={auto:true,progress:false,focus:true,portrait:0,calendar:260,weights:{}};
    let prefs={...defaults,weights:{}};
    try {
      const v=JSON.parse(localStorage.getItem(storage));
      if(v){
        for(const k of ["auto","progress","focus"])if(typeof v[k]==="boolean")prefs[k]=v[k];
        if(v.portrait)prefs.portrait=clamp(+v.portrait||34,18,52);
        prefs.calendar=clamp(+v.calendar||260,260,356);
        for(const k of ["p","l"])for(let i=0;i<4;i++)
          prefs.weights[k+i]=clamp(+v.weights?.[k+i]||1,1,4);
      }
    }catch{}
    function save(){
      try{localStorage.setItem(storage,JSON.stringify(prefs));}catch{api.showError("Layout changed for this session only. Check device storage.");}
      draw();
    }
    function prepare(){
      if(st.annual){st.layout14=null;return;}
      const week=D.key(st.start);
      // One read and sort per list for the entire paint, including the size
      // calculation, writing, counts, progress, and completion details.
      const lists=Paper.categories.map((_,i)=>{
        const all=ui.rows(week+"/note"+i);
        return {all,shown:globalThis.Organise14?.rows(st,i,all)??all};
      });
      st.layout14={...prefs,lists,counts:lists.map(l=>l.shown.length),extra:globalThis.Organise14?.custom(st)??[]};
    }
    function options(){
      const names=DiaryDecor.sectionOrder.map(i=>{
        const key=(st.portrait?"p":"l")+i;
        return '<label>'+esc(globalThis.Organise14?.name(st,i)||Paper.categories[i])+
          '<select data-weight="'+key+'">'+["Normal","Double","Triple","Four times"].map((s,n)=>
          '<option value="'+(n+1)+'"'+((prefs.weights[key]||1)===n+1?' selected':'')+'>'+s+'</option>').join("")+'</select></label>';
      }).join("");
      const toggle=(key,name)=>'<label><span>'+name+'</span><input type="checkbox" data-option="'+key+'"'+(prefs[key]?' checked':'')+'></label>';
      openSheet("Weekly layout",'<div class="q-inner settings14"><div class="q-group">'+
        toggle("auto","Give unused list space to the timetable")+
        toggle("progress","Show To do progress beside the week")+
        toggle("focus","Double-tap Focus to enlarge")+
        '</div><div class="q-group"><h3>'+(st.portrait?'Portrait':'Landscape')+' list sizes</h3>'+
        '<p>Drag the small handle above the lists to resize this view. These settings stay on this device.</p>'+
        '<label>'+(st.portrait?'List height':'Calendar height')+'<input type="range" id="size14" '+
        (st.portrait?'min="18" max="52" value="'+(prefs.portrait||34):'min="260" max="356" value="'+prefs.calendar)+'"></label>'+
        '<p>Choose how to share extra space between open lists.</p>'+names+'</div>'+
        ui.btn("week14/reset","Restore layout defaults","q-secondary")+ui.primary("week14/save","Save layout")+'</div>',ui.menu,"panel");
    }
    function handle(action){
      if(action==="week14/options")return options();
      if(action==="week14/reset"){prefs={...defaults,weights:{}};save();return options();}
      if(action==="week14/save"){
        for(const el of sheet.querySelectorAll("[data-option]"))prefs[el.dataset.option]=el.checked;
        for(const el of sheet.querySelectorAll("[data-weight]"))prefs.weights[el.dataset.weight]=+el.value;
        prefs[st.portrait?"portrait":"calendar"]=+sheet.querySelector("#size14").value;
        closeSheet();save();
      }
    }
    function resizeGrip(stack){
      const bar=paper.querySelector(".writing-shortcuts");
      const anchor=bar||stack;
      const grip=document.createElement("button");
      grip.type="button";grip.className="divider14";
      grip.setAttribute("aria-label","Resize weekly lists. Drag, use arrow keys or open layout settings.");
      grip.title="Drag to resize · Tap for weekly layout";
      grip.style.left=(anchor.offsetLeft+anchor.offsetWidth/2)+"px";
      grip.style.top=anchor.offsetTop+"px";
      let active;
      const size=st.portrait?(prefs.portrait||34):prefs.calendar;
      function update(n){
        if(st.portrait)prefs.portrait=clamp(Math.round(n),18,52);
        else prefs.calendar=clamp(Math.round(n),260,356);
        save();
      }
      grip.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        e.stopPropagation();grip.setPointerCapture(e.pointerId);
        active={id:e.pointerId,y:e.clientY};
      };
      grip.onpointermove=e=>{
        if(e.pointerId!==active?.id)return;
        grip.style.transform="translate(-50%,calc(-50% + "+(e.clientY-active.y)+"px))";
      };
      grip.onpointercancel=()=>{active=null;grip.style.transform="";};
      grip.onpointerup=e=>{
        if(e.pointerId!==active?.id)return;
        const delta=e.clientY-active.y;
        active=null;grip.style.transform="";
        if(Math.abs(delta)<5)return;
        const ratio=delta/paper.clientHeight;
        update(size+ratio*(st.portrait?-100:st.h));
      };
      grip.onclick=options;
      grip.onkeydown=e=>{
        if(!["ArrowUp","ArrowDown"].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        update(size+(e.key==="ArrowUp"?-1:1)*(st.portrait?-3:12));
        paper.querySelector(".divider14")?.focus();
      };
      paper.append(grip);
    }
    function progress(){
      document.querySelector(".percent14")?.remove();
      if(!prefs.progress||st.annual)return;
      const rows=st.layout14.lists[2].all.filter(r=>!r.locked&&!r.detail?.private&&!r.carried);
      if(!rows.length)return;
      const done=rows.filter(r=>r.done).length;
      const number=Math.round(100*done/rows.length);
      const badge=document.createElement("span");
      badge.className="percent14";
      badge.title=done+" of "+rows.length+" non-private weekly tasks complete";
      badge.setAttribute("aria-label",badge.title);
      badge.textContent=number+"%";
      if(st.portrait)document.querySelector("#phone-header .heading strong")?.append(badge);
      else {
        const stack=paper.querySelector(".weekly-stack");
        const book=paper.querySelector(".wf-book");
        if(!book)return;
        badge.style.left=(stack?.offsetLeft||paper.clientWidth*.75)+3+"px";
        badge.style.top=paper.clientHeight*18/st.h+"px";
        paper.append(badge);
      }
    }
    function paint(){
      progress();
      const stack=paper.querySelector(".weekly-stack");
      if(!stack)return;
      for(const el of stack.querySelectorAll(".week-list:not(.folded-list)"))
        el.style.flexGrow=prefs.weights[(st.portrait?"p":"l")+el.dataset.list]||1;
      resizeGrip(stack);
    }
    let queued;
    function tapFocus(el,event){
      if(!prefs.focus||!event.detail||!overlay.hidden||!paper.contains(el)||!/^edit\/\d{4}-\d\d-\d\d\/priority$/.test(el.dataset.action))return false;
      const action=el.dataset.action;
      if(queued)clearTimeout(queued.timer);
      if(queued?.action===action){
        queued=null;
        const date=action.split("/")[1],key=date+"/priority",rows=st.priorityItems(key);
        const list=rows.map(r=>'<p'+(r.done?' class="crossed14"':'')+'>'+esc(globalThis.Focus16?.title(r)??r.text)+'</p>').join("");
        openSheet("Focus · "+Paper.label(new Date(date+"T00:00:00Z")),
          '<div class="q-inner"><div class="q-group expanded14">'+(list||'<p>No Focus items yet.</p>')+'</div>'+
          ui.primary(action,rows.length?"Open Focus items":"Add Focus item")+ui.btn("dismiss","Close","q-secondary")+'</div>',null,"panel");
        return true;
      }
      queued={action,timer:setTimeout(()=>{
        queued=null;
        if(el.isConnected&&overlay.hidden&&!document.hidden)act(action);
      },250)};
      return true;
    }
    return {draw:paint,prepare,tapFocus,handle};
  }
  // Device-local only. An entry stays out of the diary and sync until Save.
  // Each shortcut and each newly typed entry has its own id.
  function quickDraft(form,field,clock,showError,phrase){
    const key="pmw.quick14";
    let id,restoring=false,warned=false;
    const warn=()=>{
      if(!warned)showError("Couldn’t update local drafts. Save your entry before closing.");
      warned=true;
    };
    const read=()=>{
      try{
        const list=JSON.parse(localStorage.getItem(key)??"[]");
        if(Array.isArray(list)&&list.every(d=>typeof d?.id==="string"&&typeof d.text==="string"&&d.values))
          return list;
      }catch{}
      warn();
      return null;
    };
    const fields=["qa-type","qa-date","p7-quick-length","p7-quick-lead","qa-urgent","contact-phoneNumber","contact-emailAddress"];
    const find=id=>form.querySelector("#"+id);
    const panel=clock.closest(".pm-clock"),[hour,minute]=panel.querySelectorAll("input");
    const box=document.createElement("div");
    box.className="quickdraft14";
    form.prepend(box);
    function write(target,draft){
      const current=read();
      if(!current)return;
      const list=current.filter(r=>r.id!==target);
      if(draft)list.unshift(draft);
      try {
        if(list.length)localStorage.setItem(key,JSON.stringify(list));
        else localStorage.removeItem(key);
        warned=false;
      }catch{warn();}
    }
    function changed(e){
      if(restoring||box.contains(e.target)||!form.isConnected)return;
      const original=phrase.get();
      if(!field.value.trim()&&!original&&!form.querySelector("[data-contact-slot] input:enabled")?.value){
        if(id){write(id);id=null;offer();}
        return;
      }
      box.hidden=true;
      id??=crypto.randomUUID?.()??crypto.getRandomValues(new Uint32Array(4)).join("-");
      const values={};
      for(const name of fields){
        const input=find(name);
        if(input&&!input.disabled)values[name]=input.type==="checkbox"?input.checked:input.value;
      }
      // A partially entered time must remain incomplete, never silently
      // change to the default time when this form is reopened.
      const partial=clock.value?null:{hour:hour.value,minute:minute.value,
        period:panel.querySelector("[data-period][aria-pressed=true]")?.dataset.period};
      write(id,{id,text:field.value,at:clock.value,partial,values,time:Date.now(),original});
    }
    function offer(){
      const list=read();
      box.hidden=!list?.length;
      box.replaceChildren();
      if(box.hidden)return;
      const select=document.createElement("select");
      select.setAttribute("aria-label","Unfinished quick entries");
      // Never preview entry text, a contact name, or an address in this picker.
      list.forEach((d,i)=>select.add(new Option("Draft "+(i+1)+" · "+new Date(d.time).toLocaleString(),d.id)));
      const resume=document.createElement("button"),remove=document.createElement("button");
      resume.type=remove.type="button";resume.textContent="Resume";remove.textContent="Discard";
      box.append(select,resume,remove);
      resume.onclick=()=>{
        if(id||form.inert)return;
        const d=read()?.find(item=>item.id===select.value);
        if(!d)return offer();
        restoring=true;
        try{
          id=d.id;field.value=d.text;
          for(const name of fields){
            const input=find(name),v=d.values[name];
            if(!input||v==null)continue;
            if(input.type==="checkbox")input.checked=!!v;
            else if(name==="p7-quick-length"||name==="p7-quick-lead")Planning6.chooseValue(input,v,v+" min");
            else input.value=v;
          }
          clock.setClock(d.at);
          if(!d.at&&d.partial){
            hour.value=d.partial.hour;
            minute.value=d.partial.minute;
            panel.querySelector(d.partial.period==="PM"?"[data-period=PM]":"[data-period=AM]").click();
          }
          if(d.original)phrase.restore(d.original);
          field.dispatchEvent(new Event("input",{bubbles:true}));
          box.hidden=true;field.focus();
        }finally{restoring=false;}
      };
      remove.onclick=()=>{
        if(id||form.inert)return;
        if(remove.textContent==="Discard"){remove.textContent="Confirm discard";return;}
        write(select.value);offer();
      };
      select.onchange=()=>{remove.textContent="Discard";};
    }
    offer();
    form.addEventListener("input",changed);
    form.addEventListener("change",changed);
    return {clear:()=>{if(id)write(id);}};
  }
  return {attach,space,quickDraft};
})();
