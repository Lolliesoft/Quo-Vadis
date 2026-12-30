// Appointments keep their actual start/end times. Travel changes the
// availability calculation, never the calendar event or reminder time.
globalThis.Appointments14=(()=>{
  const D=DiaryDates,P=Paper,esc=P.escape;
  const mins=t=>60*Number(t.slice(0,2))+Number(t.slice(3));
  const date=id=>new Date(id+"T00:00:00Z");
  const input=el=>el.dispatchEvent(new Event("input",{bubbles:true}));
  const locked=r=>r.locked||r.detail?.private&&!window.DiaryPrivateOpen;
  const colour=r=>Planning6.palette[r.detail?.category]||"var(--q-ink,#006494)";

  function bands(st,entries,x,col,from,through,y,stats){
    if(!st.settings || !entries.length)return "";
    let ink="";
    for(const r of entries){
      if(locked(r))continue;
      const start=mins(r.key.slice(11)),end=start+(r.duration||30);
      const lane=stats?.lanes.get(r.key),w=col/(lane?.width||1);
      const left=x+w*(lane?.lane||0)+3;
      const band=(a,b)=>{
        const top=y(Math.max(a,from)),bottom=y(Math.min(b,through));
        if(bottom<=top)return "";
        const colourValue=colour(r);
        return `<g class="a14-buffer" pointer-events="none" fill="${colourValue}">
          <rect x="${left}" y="${top}" width="${Math.max(1,w-6)}" height="${bottom-top}" rx="3" opacity=".075"/>
          <path d="M${left+2} ${top} V${bottom}" fill="none" stroke="${colourValue}" stroke-width="3" stroke-dasharray="4 3"/>
        </g>`;
      };
      if(r.detail?.bufferBefore)ink+=band(start-r.detail.bufferBefore,start);
      if(r.detail?.bufferAfter)ink+=band(end,end+r.detail.bufferAfter);
      if(lane?.width>1 && start<through && end>from){
        const top=y(Math.max(start,from)),bottom=y(Math.min(end,through));
        ink+=`<rect class="a14-shared" pointer-events="none" x="${left}" y="${top}" width="${Math.max(1,w-6)}" height="${bottom-top}" rx="4" fill="none" stroke="${colour(r)}" stroke-width="1.6"/>`;
      }
    }
    return ink;
  }

  function attach(api){
    const {sheet,request,showError,ui}=api;
    const q=s=>sheet.querySelector(s);
    const first=D.key(api.first),last=D.key(D.add(api.last,6));
    const showValue=n=>n||"";

    // Do not replace existing titles or write the selected contact until
    // the owner saves the normal editor. Quick add has both fields in its DOM.
    function contactFields(title){
      for(const label of title.form?.querySelectorAll(".contact-field13")||[]){
        if(label.nextElementSibling?.classList.contains("a14-contact"))continue;
        const field=label.querySelector("input");
        const email=field.type==="email";
        const button=document.createElement("button");
        button.type="button";button.className="a14-contact";
        button.textContent=email?"Choose email from Contacts":"Choose number from Contacts";
        label.after(button);
        button.onclick=async()=>{
          const result=await request({op:"android8",action:email?"contactEmail":"contact"},false);
          if(!field.isConnected||field.disabled||result?.cancelled||!result)return;
          const values=result.choices||[email?result.email:result.phone];
          if(!values[0])return;
          const choose=value=>{
            if(!value||!field.isConnected||field.disabled)return;
            field.value=value;input(field);
            if(!title.value.trim()&&result.name){
              title.value=result.name.slice(0,Math.min(title.maxLength>0?title.maxLength:240,240));
              input(title);
            }
          };
          if(values.length===1&&!field.value.trim()){choose(values[0]);return;}
          const dialog=document.createElement("dialog");
          dialog.className="q6-dialog a14-choose";
          dialog.innerHTML='<h3>'+esc(result.name||"Choose a contact field")+'</h3>'+
            (field.value.trim()?'<p>Replace the current '+(email?"email address":"phone number")+'?</p>':"")+
            '<form method="dialog">'+values.map((v,i)=>'<button value="v'+i+'">'+esc(v)+'</button>').join("")+
            '<button value="cancel">Cancel</button></form>';
          dialog.onclose=()=>{const picked=dialog.returnValue;dialog.remove();if(/^v\d+$/.test(picked))choose(values[+picked.slice(1)]);};
          document.body.append(dialog);dialog.showModal();
        };
      }
    }

    function noteVoice(field,title){
      if(!field?.isConnected||field.readOnly||field.disabled)return;
      const target=field.closest("label")||field;
      if(target.nextElementSibling?.classList.contains("a14-speech"))return;
      const button=document.createElement("button");
      button.type="button";button.className="a14-speech";button.textContent=title;
      target.after(button);
      button.onclick=async()=>{
        const response=await request({op:"androidTool",tool:"voice"},false);
        if(!response?.text||!field.isConnected||field.readOnly||field.disabled)return;
        const text=[field.value.trimEnd(),response.text].filter(Boolean).join(" ");
        if(field.maxLength>0&&text.length>field.maxLength)return showError("The text is too long. Try a shorter phrase.");
        field.value=text;input(field);
      };
    }

    function fields(row,k,title){
      q("#a14-editor")?.remove();
      if(!k.includes(":")||!q("#q6-location")||row&&locked(row))return;
      const detail=row?.detail||{},start=k.slice(0,10);
      const options=q("#q6-location").closest("details");
      const category=q("#q6-category");
      const swatches=document.createElement("div");
      swatches.className="a14-swatches";
      swatches.innerHTML=Object.entries(Planning6.palette).map(([name,value])=>
        '<button type="button" data-category14="'+name+'" aria-label="Colour · '+name+'" title="'+name+'" style="--a14-swatch:'+value+'"><i></i></button>').join("");
      const sync=()=>{
        for(const b of swatches.children)b.setAttribute("aria-pressed",b.dataset.category14===category.value);
      };
      category.closest("label").after(swatches);
      swatches.onclick=e=>{
        const name=e.target.closest("button")?.dataset.category14;
        if(!name)return;
        category.value=category.value===name?"":name;
        category.dispatchEvent(new Event("change",{bubbles:true}));input(category);
      };
      category.addEventListener("change",sync);sync();
      noteVoice(q("#q6-notes"),"Dictate notes");
      const host=document.createElement("div");
      host.id="a14-editor";host.dataset.source=k;
      const next=D.key(D.add(date(start),7));
      host.innerHTML=`<details ${detail.bufferBefore||detail.bufferAfter?"open":""}>
        <summary>Travel buffers</summary>
        <div class="a14-grid"><label>Before · min<input type="number" id="a14-before" inputmode="numeric" min="0" max="720" placeholder="0" value="${showValue(detail.bufferBefore)}"></label>
        <label>After · min<input type="number" id="a14-after" inputmode="numeric" min="0" max="720" placeholder="0" value="${showValue(detail.bufferAfter)}"></label></div>
        <small id="a14-span" role="status"></small>
        <small>Dashed bands reserve travel time. Set a separate Leave now alert under reminders.</small>
        </details>
        <details id="a14-completion" ${detail.completionNote?"open":""}><summary>Completion note</summary>
        <label>Outcome<textarea id="a14-outcome" maxlength="4000" rows="3" placeholder="Decisions or next steps"></textarea></label></details>
        ${row?`<details><summary>Schedule a follow-up</summary>
        <label>New appointment<input id="a14-follow-title" type="text" maxlength="80"></label>
        <div class="a14-grid"><label>Date<input type="date" id="a14-follow-date" min="${first}" max="${last}" value="${next<=last?next:last}"></label>
        <label>Time<input type="time" id="a14-follow-time" min="05:00" max="23:59" value="${k.slice(11)}"></label></div>
        <small>Creates a separate appointment with the same duration, location, colour and travel buffers. Save any other edits separately.</small>
        <button type="button" id="a14-follow">Create follow-up</button>
        <small role="status" id="a14-result"></small>
        </details>`:""}`;
      options.after(host);
      q("#a14-outcome").value=detail.completionNote||"";
      noteVoice(q("#a14-outcome"),"Dictate completion note");
      q("#q5-complete")?.addEventListener("change",e=>{
        if(e.target.checked)q("#a14-completion").open=true;
      });
      const interval=()=>{
        const t=q("#appointment-time")?.value;
        if(!t)return;
        const pre=+q("#a14-before").value,post=+q("#a14-after").value;
        const begin=mins(t)-pre,end=mins(t)+Number(q("#q5-duration").value)+post;
        const clock=m=>Planning6.clock((m+1440)%1440)+(m<0?" (previous day)":m>=1440?" (next day)":"");
        q("#a14-span").textContent=pre||post?"Reserved "+clock(begin)+" – "+clock(end):"";
      };
      for(const id of ["a14-before","a14-after","appointment-time","q6-end","q5-duration"]){
        const control=q("#"+id);
        if(control)control.addEventListener(id.startsWith("a14")?"input":"change",()=>{
          if(host.isConnected)interval();
        });
      }
      interval();
      if(row){
        q("#a14-follow-title").value=title.value.length<=68?"Follow-up · "+title.value:title.value;
        q("#a14-follow").onclick=()=>follow(row);
      }
    }

    function readBuffers(cmd){
      const host=q("#a14-editor");
      if(!host || cmd.key!==host.dataset.source || !cmd.dest?.includes(":"))return true;
      const before=q("#a14-before"),after=q("#a14-after");
      if(!before.checkValidity()||!after.checkValidity()){
        showError("Use whole minutes from 0 to 720 for travel buffers.");return false;
      }
      cmd.detail??={};
      if(before.value||after.value||ui.rows(cmd.key)[0]?.detail?.bufferBefore||ui.rows(cmd.key)[0]?.detail?.bufferAfter){
        cmd.detail.bufferBefore=+before.value;
        cmd.detail.bufferAfter=+after.value;
      }
      return true;
    }
    function update(cmd){
      if(!q("#a14-editor")||!cmd.dest?.includes(":"))return true;
      if(!readBuffers(cmd))return false;
      const outcome=q("#a14-outcome").value.trim();
      if(outcome||ui.rows(cmd.key)[0]?.detail?.completionNote){
        cmd.detail??={};
        cmd.detail.completionNote=cmd.op==="copy"?"":outcome;
      }
      return true;
    }

    async function follow(row){
      const button=q("#a14-follow");
      const day=q("#a14-follow-date").value,time=q("#a14-follow-time").value,text=q("#a14-follow-title").value.trim();
      if(!day||day<first||day>last||!Planning6.validTime(time)||!text)
        return showError("Choose a follow-up date, time and title.");
      if(day+"/"+time<=row.key)return showError("Choose a time after the original appointment.");
      const privateEntry=!!row.detail?.private||!!q("#f8-private")?.checked;
      if(privateEntry&&!await api.folio?.unlock())return;
      if(!button.isConnected)return;
      const cmd={op:"save",createOnly:true,key:day+"/"+time,dest:day+"/"+time,text,
        duration:+q("#q5-duration").value,detail:{category:q("#q6-category").value||null,
          location:q("#q6-location").value.trim()||null,bufferBefore:+q("#a14-before").value,
          bufferAfter:+q("#a14-after").value,project:row.detail?.project,private:privateEntry}};
      if(!q("#a14-before").checkValidity()||!q("#a14-after").checkValidity())
        return showError("Check the travel buffers before creating a follow-up.");
      button.disabled=true;
      try{
        if(!await ui.planning.check(cmd,null)||!button.isConnected)return;
        if(cmd.dest<=row.key)return showError("Choose a time after the original appointment.");
        if(!await request(cmd)||!button.isConnected)return;
        api.draw();
        q("#a14-result").textContent="Added "+P.label(date(cmd.dest.slice(0,10)))+" · "+cmd.dest.slice(11);
        button.dataset.created="true";button.textContent="Follow-up added";
      }finally{button.disabled=button.dataset.created==="true";}
    }

    function draw(){
      for(const hit of api.paper.querySelectorAll(".booked-slot")){
        const row=ui.rows(hit.dataset.action.slice(5))[0];
        if(!row||locked(row))continue;
        const note=[row.detail?.bufferBefore&&row.detail.bufferBefore+" minutes before",
          row.detail?.bufferAfter&&row.detail.bufferAfter+" minutes after"].filter(Boolean).join(", ");
        if(note)hit.setAttribute("aria-label",hit.getAttribute("aria-label")+" · Travel "+note);
      }
    }
    return {fields,draw,update,readBuffers,contactFields,noteVoice};
  }
  return {attach,bands};
})();
