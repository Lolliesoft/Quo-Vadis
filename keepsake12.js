// The keepsake is an in-memory print job. Nothing here updates the diary,
// writes journal selections to preferences, or adds data to sync.
globalThis.Keepsake12 = (() => {
  const esc=Paper.escape;
  const stamp=d=>new Date(d+"T00:00:00Z").toLocaleDateString("en-CA",
    {timeZone:"UTC",month:"long",day:"numeric",year:"numeric"});
  const visible=r=>!!r && !r.private && !r.detail?.private && !r.locked && !r.deleted && !r.deletedAt;
  const check=(key,caption,value)=>'<label class="k12-check"><input type="checkbox" '+
    'data-k12="'+key+'" '+(value?'checked':'')+'><span>'+esc(caption)+'</span></label>';

  function create(s,year,covers) {
    const coverIndex=s.diaryCovers?.[year]?.cover??s.archives?.[year]??s.cover;
    const choices={owner:"",memory:"",reflection:"",entries:false,ink:false,goals:false,
      cover:Number.isInteger(coverIndex)&&covers[coverIndex]?coverIndex:0};
    const inYear=d=>String(d).startsWith(year+"-");
    const savedName=s.diaryCovers?.[year]?.six?.name || s.paper8?.owner?.name || s.six?.name;
    const journal=()=>!window.DiaryJournalLocked
      ? (s.pages||[]).filter(p=>visible(p)&&p.kind==="journal"&&inYear(p.day))
        .sort((a,b)=>a.day.localeCompare(b.day))
      : [];
    const goals=()=>(s.journal8?.goals||[]).filter(g=>visible(g)&&inYear(g.completed));
    const milestones=()=>(s.journal8?.milestones||[]).filter(m=>visible(m)&&inYear(m.day));
    // Stable page IDs, never a list index, identify all requested content.
    const picks=new Set(), pictures=new Set();
    const pictureId=(p,k)=>JSON.stringify([p.id,k]);
    const selected=()=>journal().filter(p=>picks.has(p.id));
    const photos=()=>journal().flatMap(p=>Notebook7.photos(p).map(k=>({p,k,id:pictureId(p,k)})));
    const chosenPhotos=()=>photos().filter(r=>pictures.has(r.id));
    const allowed=()=>selected().length===picks.size && chosenPhotos().length===pictures.size;

    function options(){
      const pages=journal(), shots=photos();
      const owner=savedName?'<button type="button" id="k12-name">Use saved name</button>':"";
      const colours=covers.map(([name],i)=>'<option value="'+i+'" '+
        (i===choices.cover?'selected':'')+'>'+esc(name)+'</option>').join("");
      const journalList=pages.map((p,i)=>check("page-"+i,stamp(p.day)+" · "+(p.title||"Untitled"),picks.has(p.id))).join("");
      const gallery=shots.map(({p,k,id},i)=>'<label><img alt="Journal photograph '+(i+1)+'" '+
        'loading="lazy" src="'+p.photos[k]+'"><span><input type="checkbox" data-k12="photo-'+i+'" '+
        (pictures.has(id)?'checked':'')+'>'+esc(stamp(p.day))+'</span></label>').join("");
      return '<div class="k12-options"><p>'+year+' · A leather cover, Year in View and every weekly spread. '+
        'Private entries are excluded. Choose what else goes into this PDF.</p>'+
        '<label>Cover colour<select data-k12="cover">'+colours+'</select></label>'+
        '<label>Name on cover<input data-k12="owner" maxlength="60" value="'+esc(choices.owner)+'" placeholder="Optional"></label>'+owner+
        '<div id="pdf-preview"></div>'+
        check("entries","Include non-private diary entries",choices.entries)+
        check("ink","Include handwritten marks on weekly pages",choices.ink)+
        '<p>Handwriting may contain personal details. Check the print preview before saving.</p>'+
        (goals().length+milestones().length?check("goals","Include achieved goals and milestones",choices.goals):"")+
        (pages.length?'<details><summary>Journal pages · '+pages.length+'</summary>'+journalList+'</details>':"")+
        (shots.length?'<details><summary>Journal photographs · '+shots.length+'</summary><div class="k12-photos">'+gallery+'</div></details>':"")+
        (window.DiaryJournalLocked?'<p>Unlock your journal before opening this screen to select pages and photos.</p>':"")+
        '<label>Accomplishments and memories<textarea rows="3" data-k12="memory" maxlength="1600" placeholder="Moments worth remembering">'+
        esc(choices.memory)+'</textarea></label>'+
        '<label>Year-end reflection<textarea rows="3" data-k12="reflection" maxlength="1600" placeholder="What will you carry into next year?">'+
        esc(choices.reflection)+'</textarea></label>'+
        '<p>These notes and selections are for this export only. Closing the screen or switching formats clears them.</p></div>';
    }
    function bind(sheet){
      const root=sheet.querySelector(".k12-options");
      const pages=journal(), shots=photos(), preview=root.querySelector("#pdf-preview");
      const update=()=>{preview.innerHTML=cover();};
      root.oninput=e=>{
        const input=e.target, key=input.dataset.k12;
        if(!key)return;
        const [kind,i]=key.split("-");
        if(kind==="page"||kind==="photo"){
          const set=kind==="page"?picks:pictures;
          const item=kind==="page"?pages[i]:shots[i];
          if(item)set[input.checked?"add":"delete"](item.id);
        } else if(Object.hasOwn(choices,key)){
          choices[key]=key==="cover"?Number(input.value):input.type==="checkbox"?input.checked:input.value;
        }
        update();
      };
      const use=root.querySelector("#k12-name");
      if(use)use.onclick=()=>{
        const owner=root.querySelector('[data-k12="owner"]');
        owner.value=choices.owner=savedName;update();
      };
      update();
    }
    function cover(){
      const colour=covers[choices.cover]?.[1]||covers[0][1];
      const chapters=["Year in View","Weekly diary"];
      if(choices.goals||choices.memory.trim())chapters.push("Accomplishments & memories");
      if(picks.size)chapters.push("From my journal");
      if(pictures.size)chapters.push("Photographs");
      if(choices.reflection.trim())chapters.push("Year-end reflection");
      return '<div class="print-page k12-cover" style="--k12-leather:'+colour+'"><div class="k12-jacket">'+
        '<span>PlanMyWeek</span><strong>'+year+'</strong><em>'+esc(choices.owner.trim())+'</em></div>'+
        '<div class="k12-contents"><small>Diary keepsake</small><h2>'+year+'</h2><ol>'+
        chapters.map(t=>'<li>'+esc(t)+'</li>').join("")+'</ol></div></div>';
    }
    function spread(st){
      // Construct a view of the original records. Avoid showing even a
      // day marker or a recurring instance from a private appointment.
      const onlyPublic=source=>k=>choices.entries&&inYear(k) ? (source?.(k)||[]).filter(visible) : [];
      const rows=onlyPublic(st.rows);
      if(st.rows?.timed)rows.timed=onlyPublic(st.rows.timed);
      const ink=st.settings.paper8.drawings;
      const key=DiaryDates.key(st.start);
      const lines=choices.ink?(ink[key]||[]).filter(l=>inYear(l.id)):[];
      return {...st,rows,noteItems:onlyPublic(st.noteItems),priorityItems:onlyPublic(st.priorityItems),
        eventsFor:onlyPublic(st.eventsFor),read:k=>rows(k)[0]?.text||"",isPriority:k=>!!rows(k)[0]?.priority,
        hasDay:()=>false,markDates7:()=>"",settings:{...st.settings,breaks:choices.entries?st.settings.breaks:[],
          paper8:{...st.settings.paper8,drawings:{[key]:lines}}}};
    }
    function append(host){
      const chapter=(name,content)=>{
        host.insertAdjacentHTML("beforeend",'<article class="k12-chapter"><header>PlanMyWeek · '+year+
          '</header><h1>'+esc(name)+'</h1>'+content+'</article>');
        return host.lastElementChild;
      };
      const paragraph=t=>t.trim()?"<p>"+esc(t.trim())+"</p>":"";
      const list=choices.goals?[...goals().map(g=>[g.completed,g.label]),...milestones().map(m=>[m.day,m.label])]
        .sort(([a],[b])=>a.localeCompare(b)).map(([date,title])=>'<li><time>'+esc(stamp(date))+'</time>'+esc(title)+'</li>').join(""):"";
      if(list||choices.memory.trim())chapter("Accomplishments & memories",(list?"<ul>"+list+"</ul>":"")+paragraph(choices.memory));
      for(const p of selected()){
        const page=chapter("From my journal",'<time>'+esc(stamp(p.day))+'</time>'+Notebook7.preview({...p,photoIds:[]}));
        Notebook7.drawPreview(page,p);
      }
      if(pictures.size)chapter("Photographs",chosenPhotos().map(({p,k})=>
        '<figure><img src="'+p.photos[k]+'" alt="Selected journal photograph"><figcaption>'+esc(stamp(p.day))+'</figcaption></figure>').join(""));
      if(choices.reflection.trim())chapter("Year-end reflection",paragraph(choices.reflection));
    }
    return {options,bind,cover,spread,append,allowed,choices};
  }
  return {create};
})();
