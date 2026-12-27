// Extra paper settings are kept with the existing diary snapshot. A placed
// signature has its own strokes, so deleting a template cannot alter past weeks.
globalThis.Paper9=(()=>{
  const esc=Paper.escape;
  const text=(s,n)=>typeof s==="string"?s.slice(0,n).trim():"";
  const bound=(n,max=1000)=>Math.min(max,Math.max(0,Math.round(n)));
  const markTypes=["Signature","Initials","Stamp"];
  const select=(id,title,values,val)=>'<label>'+title+'<select id="f9-'+id+'">'+values.map(x=>
    '<option'+(x===val?" selected":"")+'>'+esc(x)+'</option>').join("")+'</select></label>';
  const button=(id,label,cls="q-secondary")=>'<button type="button" id="f9-'+id+'" class="'+cls+'">'+label+'</button>';
  function load(f,v){
    const o=v.owner;
    f.owner={name:text(o?.name,60),contact:text(o?.contact,120),message:text(o?.message,150)};
    f.marks=(Array.isArray(v.marks)?v.marks:[]).filter(m=>m&&text(m.name,30)&&markTypes.includes(m.kind)&&
      Number.isInteger(m.pen)&&m.pen>=0&&m.pen<=3&&Array.isArray(m.lines)&&m.lines.length&&m.lines.every(a=>
        Array.isArray(a)&&a.length>=2&&a.length%2===0&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)));
  }
  function frame(line,cell){
    const p=line.placed;
    if(!Number.isFinite(p?.x)||!Number.isFinite(p?.y))return cell;
    const w=Math.min(cell.w*.87,cell.h*2.94),h=w/3.2;
    const x=cell.x+Math.max(cell.w*.09,Math.min(cell.w*.96-w,cell.w*p.x/1000-w/2));
    const y=cell.y+Math.max(cell.h*.04,Math.min(cell.h*.96-h,cell.h*p.y/1000-h/2));
    return {x,y,w,h};
  }
  function attach(api,start,palette){
    const {ui,sheet,openSheet,closeSheet,showError}=api;
    const {settings:s,persist,menu}=ui;
    const $=id=>sheet.querySelector("#f9-"+id);
    const f=()=>s.paper8;
    const show=(heading,body,back=menu)=>openSheet(heading,'<div class="q-inner s6 f9">'+body+'</div>',back,"panel");
    function inside(){
      const o=f().owner;
      show("Inside cover",`
        <section class="f9-binding">
          <div class="f9-liner">
            <div class="f9-rosette" aria-hidden="true">✧</div>
            <header>This diary belongs to</header>
            <strong id="f9-owner">${esc(o.name||"Your name")}</strong>
            <header>If found, please contact</header>
            <span id="f9-return">${esc(o.contact||"Email or phone")}</span>
            <em id="f9-note">${esc(o.message)}</em>
            <small>PlanMyWeek</small>
          </div>
        </section>
        <section class="q-group">
          <label>Name<input id="f9-name" maxlength="60" autocomplete="off" value="${esc(o.name)}"></label>
          <label>Email, phone or contact details<input id="f9-contact" maxlength="120" autocomplete="off" value="${esc(o.contact)}"></label>
          <label>Message<textarea id="f9-message" rows="2" maxlength="150" placeholder="A note for the finder">${esc(o.message)}</textarea></label>
        </section>
        <small>These details are visible inside the unlocked diary and included in backups. Clear the fields and save to remove them.</small>
        ${button("save","Save inside cover","q-primary")}`);
      for(const [source,target,hint] of [["name","owner","Your name"],["contact","return","Email or phone"],["message","note",""]])
        $(source).oninput=e=>$(target).textContent=e.target.value.trim()||hint;
      $("save").onclick=async()=>{
        f().owner={name:$("name").value.trim(),contact:$("contact").value.trim(),message:$("message").value.trim()};
        if(await persist(null))closeSheet();
      };
    }
    function draw(canvas,lines,colour){
      const ctx=canvas.getContext("2d");
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.strokeStyle=colour;ctx.lineCap="round";ctx.lineJoin="round";ctx.lineWidth=6;
      for(const points of lines){
        ctx.beginPath();
        ctx.moveTo(points[0]-.1,points[1]*.3125);
        for(let j=0;j<points.length;j+=2)ctx.lineTo(points[j],points[j+1]*.3125);
        ctx.stroke();
      }
    }
    const pad=(id,title)=>'<canvas id="f9-'+id+'" width="1000" height="313" aria-label="'+esc(title)+'"></canvas>';
    function signs(){
      const list=f().marks;
      show("Signatures & stamps",button("new","Draw a new mark","q-primary")+
        '<p>Choose a mark, then tap a Dominant box or time slot to place it. Use Undo to remove it before saving your week.</p>'+
        list.map((m,i)=>`<section class="q-group">
          <h3>${esc(m.name)}</h3><small>${m.kind}</small>${pad("sample"+i,m.name)}
          <div class="q-line">${button("place"+i,"Use this week")}${button("drop"+i,"Remove")}</div>
        </section>`).join("")+
        '<small>Saved marks are available in the weekly ink toolbar. Anyone with the unlocked diary or a plain backup can see them. Use an encrypted backup to transfer your collection.</small>');
      $("new").onclick=newMark;
      list.forEach((m,i)=>{
        draw($("sample"+i),m.lines,palette[m.pen]);
        $("place"+i).onclick=()=>start(6+i);
        $("drop"+i).onclick=()=>{
          show("Remove this mark?",'<p>Remove <strong>'+esc(m.name)+'</strong> from the collection? Copies on diary pages stay in place.</p>'+
            button("delete","Remove from collection","q-primary")+button("cancel","Keep mark"),signs);
          $("cancel").onclick=signs;
          $("delete").onclick=async()=>{list.splice(i,1);if(await persist(null))signs();};
        };
      });
    }
    function newMark(){
      const lines=[];
      show("Draw a new mark",`
        <section class="q-group">
          <div class="s6-pair">${select("kind","Type",markTypes)}${select("pen","Ink",["Ocean","Berry","Teal","Violet"])}</div>
          <label>Label<input id="f9-label" maxlength="30" placeholder="Work initials" autocomplete="off"></label>
        </section>
        <section class="q-group">
          <p>Draw your mark inside the box.</p>${pad("pad","Drawing area for your mark")}
          <div class="q-line">${button("undo","Undo stroke")}${button("clear","Clear")}</div>
        </section>${button("store","Save to collection","q-primary")}${button("back","Cancel")}`,signs);
      const canvas=$("pad");
      const refresh=()=>draw(canvas,lines,palette[$("pen").selectedIndex]);
      $("pen").onchange=refresh;
      $("undo").onclick=()=>{lines.pop();refresh();};
      $("clear").onclick=()=>{lines.length=0;refresh();};
      $("back").onclick=signs;
      let current=null;
      function track(e){
        const r=canvas.getBoundingClientRect();
        const x=bound((e.clientX-r.left)*1000/r.width), y=bound((e.clientY-r.top)*1000/r.height);
        if(current.at(-2)!==x||current.at(-1)!==y){current.push(x,y);refresh();}
      }
      canvas.onpointerdown=e=>{
        if(!e.isPrimary)return;
        canvas.setPointerCapture(e.pointerId);
        current=[];lines.push(current);track(e);
      };
      canvas.onpointermove=e=>{if(current&&canvas.hasPointerCapture(e.pointerId))track(e);};
      canvas.onpointercancel=canvas.onpointerup=()=>{current=null;};
      $("store").onclick=async()=>{
        const kind=$("kind").value, pen=$("pen").selectedIndex;
        const name=$("label").value.trim()||kind+" "+(f().marks.length+1);
        if(!lines.length)return showError("Draw something in the box before saving.");
        if(f().marks.some(m=>m.name===name))return showError("Choose another label for this mark.");
        f().marks.push({kind,name,pen,lines});
        if(await persist(null))signs();
      };
    }
    return {inside,signs};
  }
  // Use the same slot hit areas for the vector ink and the live canvas. The
  // Sunday slots can cross the gutter, so each SVG gets its own coordinates.
  function printInk(page,st){
    const week=DiaryDates.key(st.start), lines=st.settings?.paper8?.drawings?.[week];
    if(!Array.isArray(lines)||!lines.length)return;
    const ns="http://www.w3.org/2000/svg",cells=new Map();
    for(const svg of page.querySelectorAll("svg.page")){
      for(const r of svg.querySelectorAll('rect.hit[data-action^="edit/"]')){
        const [,day,slot]=r.dataset.action.split("/");
        const id=day+"/"+slot.replace(":15",":00").replace(":45",":30");
        let x=+r.getAttribute("x"),y=+r.getAttribute("y"),w=+r.getAttribute("width"),h=+r.getAttribute("height");
        // Printed headings have no day-view button. Restore its space so
        // Dominant ink sits below the date, and beside the Sunday heading.
        if(slot==="priority"){
          if(w>300){w/=2;x+=w;}
          else if(y<79){h-=79-y;y=79;}
        }
        const prev=cells.get(id);
        if(prev)prev.h=Math.max(prev.h,y+h-prev.y);
        else cells.set(id,{svg,x,y,w,h});
      }
    }
    for(const line of lines){
      const cell=cells.get(line?.id);
      if(!cell||!Array.isArray(line.points)||!line.points.length||line.points.length%2||!line.points.every(Number.isFinite))continue;
      const box=frame(line,cell), pts=line.points, marker=line.pen===4;
      const p=document.createElementNS(ns,"path");
      const xy=(n,i)=>Math.round((i%2?box.y+bound(n)*box.h/1000:box.x+bound(n)*box.w/1000)*10)/10;
      const values=pts.map(xy).join(" ");
      p.setAttribute("class","f9-ink");
      p.setAttribute("d","M"+values+(pts.length===2?"l.1 0":""));
      p.setAttribute("stroke",Paper8.palette[line.pen]||Paper8.palette[0]);
      p.setAttribute("stroke-width",marker?9:2.6);
      p.setAttribute("opacity",marker?.4:1);
      p.setAttribute("fill","none");p.setAttribute("stroke-linecap","round");p.setAttribute("stroke-linejoin","round");
      cell.svg.append(p);
    }
  }

  const sizes={"4 × 6 in":[101.6,152.4],"A6":[105,148],"Personal":[95,171],"Custom":[101.6,152.4]};
  function printOptions(p){
    return `<section class="s6 f9 f9-options">
      <div class="q-group">
        ${select("trim","Finished size per page",Object.keys(sizes),p.trim)}
        <div class="s6-pair" id="f9-dimensions" ${p.trim==="Custom"?"":"hidden"}>
          <label>Width (mm)<input type="number" id="f9-width" min="70" max="130" step=".1" value="${p.width}"></label>
          <label>Height (mm)<input type="number" id="f9-height" min="105" max="185" step=".1" value="${p.height}"></label>
        </div>
        <strong id="f9-size" role="status"></strong>
        <small>Use landscape at actual size (100%). Cut at the four corner marks, then fold at the centre ticks. Check one sheet before printing a year.</small>
      </div>
    </section>`;
  }
  function trim(page,p){
    if(!page||!p.refill)return;
    const width=(p.width*2).toFixed(1), height=p.height;
    const sheet=p.size==="A4"?297:279.4;
    const unit=mm=>100*mm/sheet+"cqw";
    page.classList.add("f9-refill");
    for(const [name,val] of Object.entries({w:width,h:height})){
      page.style.setProperty("--f9-mm-"+name,val+"mm");
      page.style.setProperty("--f9-"+name,unit(val));
    }
    if(!page.querySelector(".f9-guide")){
      const guide=document.createElement("div");guide.className="f9-guide";
      guide.innerHTML='<i></i><i></i><i></i><i></i>';
      page.querySelector(".spread").append(guide);
    }
  }
  function bindPrint(sheet,p){
    const $=id=>sheet.querySelector("#f9-"+id);
    const submit=sheet.querySelector('[data-action="print"]');
    function resize(){
      const w=$("width"),h=$("height"),status=$("size");
      const valid=w.value&&h.value&&w.validity.valid&&h.validity.valid;
      submit.disabled=!valid;
      if(!valid){
        status.textContent="Use a width of 70–130 mm and a height of 105–185 mm.";
        return;
      }
      p.width=w.valueAsNumber;p.height=h.valueAsNumber;
      status.textContent=p.width+" × "+p.height+" mm per page";
      trim(sheet.querySelector("#pdf-preview .print-page"),p);
    }
    $("trim").onchange=e=>{
      p.trim=e.target.value;
      $("dimensions").hidden=p.trim!=="Custom";
      if(p.trim!=="Custom")[$("width").value,$("height").value]=sizes[p.trim];
      resize();
    };
    $("width").oninput=$("height").oninput=resize;resize();
  }
  return {load,attach,frame,printInk,printOptions,trim,bindPrint};
})();
