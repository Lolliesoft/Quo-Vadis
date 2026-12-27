// The original year stays in SQLite. A refill copies only the selected open entries.
// Recurring items keep a single template and their existing skipped dates.
globalThis.DiaryRefill = (() => {
  const isArchived = (s, key) => Number.isInteger(s?.archives?.[String(key).slice(0,4)]);
  function load(s, raw) {
    s.archives = {};
    s.refillIds = {};
    for (let yr = 2026; yr < 2099; yr++) {
      const c = raw.archives?.[yr], ids = raw.refillIds?.[yr];
      if (Number.isInteger(c) && c >= 0 && c < 10) s.archives[yr] = c;
      if (Array.isArray(ids)) s.refillIds[yr] = ids.filter(x => typeof x === "string" && /^\d+$/.test(x));
    }
  }
  function attach(api) {
    const {items,state,settings,request,openSheet,menu,entryRow,covers,primary,btn,show,persist,render,hydrate,navigate,openYear} = api;
    const D=DiaryDates, esc=Paper.escape;
    let yr, nextCover, candidates, selected, repeating;
    const action = (op,text,style="q-secondary") => btn("refill/"+op,text,style);
    const section=(title,html,back=menu) => openSheet(title,'<div class="q-inner yr6">'+html+'</div>',back,"panel");
    const mon = () => D.monday(D.date(yr+1,0,7));
    const destination = () => Paper.label(mon())+" "+(yr+1);
    const cap = () => selected.size+" of "+candidates.length+" selected";
    const eligible = row => +row.key.slice(0,4)===yr && /\/(priority|note[0-3])$/.test(row.key) &&
      !row.done && !row.carried && !row.eventKind && !row.repeat;
    const pair = () => '<div class="yr6-pair">'+
      [yr,yr+1].map((y,i)=>{
        const index = i ? nextCover : (settings.archives[y] ?? settings.cover);
        const book=Notebook6.book({...settings,cover:index},y).replace(/<strong>\d{4}<\/strong>/, "<strong>"+y+"</strong>");
        return '<div><div class="yr6-leather" style="--q-leather:'+covers[index][1]+'">'+
          book+'</div><span>'+covers[index][0]+'</span></div>';
      }).join('<b aria-hidden="true">→</b>')+'</div>';
    function start(y) {
      yr = y || state.year;
      if (yr >= 2099) return section("Year-end refill","<p>2099 is the last supported diary year.</p>"+action("previous","Prepare an earlier year"));
      const entries=[...items.values()].flat();
      const carried = new Set(settings.refillIds[yr]);
      nextCover=settings.cover;
      candidates=entries.filter(row=>eligible(row) && !carried.has(row.id)).sort((a,b)=>a.key.localeCompare(b.key));
      selected=new Set();
      repeating=entries.filter(row=>row.repeat && +row.key.slice(0,4)<=yr &&
        (!row.detail?.until || +row.detail.until.slice(0,4)>yr));
      options();
    }
    function options() {
      const archived=isArchived(settings,yr);
      const previous=yr>2026?action("previous","‹ "+(yr-1),"q-textact"):"";
      const next=yr<2098?action("next",(yr+1)+" ›","q-textact"):"";
      const yearPicker='<div class="q-line">'+previous+'<h3>'+yr+' diary</h3>'+next+'</div>';
      if(archived) {
        return section("Year-end refill", yearPicker+pair()+
          "<p>"+yr+" is archived for reading. Your entries remain in the diary.</p>"+
          primary("refill/read","Read "+yr)+action("open","Reopen for editing"));
      }
      const birthdays = repeating.filter(r=>r.eventKind==="Birthday").length;
      const palette = covers.map(([name,color],i)=>btn("refill/cover/"+i,
        '<i style="background:'+color+'">'+(i===nextCover?'✓':'')+'</i>',"",name,i===nextCover)).join("");
      section("Prepare "+(yr+1),yearPicker+pair()+
        '<div class="q-line"><h3>New cover</h3><span>'+covers[nextCover][0]+'</span></div>'+
        '<div class="yr6-palette">'+palette+'</div>'+
        entryRow("refill/select","moveNext","Carry unfinished items",cap())+
        '<p>Continuing automatically · '+birthdays+(birthdays===1?' birthday':' birthdays')+' and '+(repeating.length-birthdays)+' other repeating series. Existing entries in '+(yr+1)+' stay in place.</p>'+
        '<p>The old diary becomes read-only. Reopen it here if you need to make changes.</p>'+
        primary("refill/preview","Review "+(yr+1)));
    }
    function pick(review=false) {
      const rows = candidates.filter(row=>!review || selected.has(row.id));
      const markup=rows.map(row=>{
        const [day,slot]=row.key.split("/");
        const type=slot==="priority"?"Dominant":slot==="note2"?"To do":"Notes";
        return '<label class="q-row"><span>'+esc(row.text)+'<small class="q-caption">'+esc(day)+' · '+type+'</small></span>'+
          (review ? "" : '<input type="checkbox" data-refill="'+esc(row.id)+'" '+(selected.has(row.id)?"checked":"")+'>')+'</label>';
      }).join("");
      section(review?"Review "+(yr+1):"Unfinished items",
        (review?pair():'<div class="q-line"><b id="yr6-count">'+cap()+'</b>'+
          action("all",selected.size===candidates.length?"Clear all":"Select all","q-textact")+'</div>')+
        '<p>'+(review?selected.size+' selected. '+yr+' will be archived. A private backup is saved first. ':'')+
        'Selected items go to '+destination()+'. The originals remain in '+yr+'.</p>'+
        (markup||'<p>No items to carry.</p>')+
        (review ? primary("refill/confirm","Archive "+yr+" and open "+(yr+1)) : primary("refill/options","Done")),options);
    }
    const sheet=api.sheet;
    sheet.addEventListener("change", e=>{
      const id=e.target.dataset.refill;
      if(!id)return;
      if(e.target.checked)selected.add(id);else selected.delete(id);
      sheet.querySelector("#yr6-count").textContent=cap();
      sheet.querySelector('[data-action="refill/all"]').textContent=selected.size===candidates.length?"Clear all":"Select all";
    });
    function cloud() {
      section("Encrypted cloud copy",
        "<h3>OneDrive or Google Drive</h3><p>Save an encrypted .qvb copy using Android’s file picker. Choose your cloud drive or a local folder. If the drive is missing, use Share and choose the drive app.</p>"+
        "<p>Uses your automatic backup password. If none is set, choose a password for this copy and keep it safe.</p>"+
        primary("refill/save","Save encrypted copy")+action("share","Share encrypted copy")+
        '<p role="status" class="yr6-result"></p>'+
        '<p>For scheduled copies, select a folder in Automatic backups. Only providers that support persistent folder access appear there.</p>'+
        entryRow("safe/auto","backup","Automatic backups"),()=>show("backup"));
    }
    function calendar() {
      section("Export calendar","<h3>"+state.year+" appointments</h3>"+
        "<p>Save a readable .ics file containing appointment titles, times, notes and locations. Repeats become individual dates in local time. Choose a private destination.</p>"+
        primary("refill/ics","Save "+state.year+" calendar")+'<p role="status" class="yr6-result"></p>',()=>show("tools"));
    }
    async function dispatch(op,arg) {
      switch(op){
        case "cloud": return cloud();
        case "calendar": return calendar();
        case "save":case "share":case "ics":{
          const status=sheet.querySelector(".yr6-result");
          const result=await request(op==="ics"?{op:"calendarExport",year:state.year}:{op:"cloudCopy",share:op==="share"},false);
          if(result && status)status.textContent=op==="ics"?"Calendar saved.":op==="share"?"Check the receiving app to confirm the upload.":"Encrypted copy written. Check your drive to confirm sync.";
          return;
        }
        case "year":return start(+arg);
        case "previous":return start(yr-1);
        case "next":return start(yr+1);
        case "options":return options();
        case "cover":nextCover=+arg;return options();
        case "select":return pick();
        case "all":selected=selected.size===candidates.length?new Set():new Set(candidates.map(e=>e.id));return pick();
        case "preview":return pick(true);
        case "read":return openYear(yr);
        case "open":return section("Reopen "+yr,"<p>You’ll be able to edit archived entries again. Items copied to "+(yr+1)+" stay there.</p>"+primary("refill/reopen","Allow editing"),options);
        case "reopen":
          delete settings.archives[yr];
          if(await persist(null))openYear(yr);
          return;
        case "confirm":{
          const result=await request({op:"refill",year:yr,cover:nextCover,ids:[...selected]});
          if(!result)return;
          hydrate(result.prefs);
          render();
          return section("Welcome to "+(yr+1),pair()+'<p>'+result.changed+' items copied to '+destination()+'. '+yr+' remains available from Diary years.</p>'+
            primary("refill/visit","Open first full week")+action("read","Read "+yr));
        }
        case "visit":return navigate(mon());
        default:return start();
      }
    }
    return {dispatch};
  }
  return {attach,load,isArchived};
})();
