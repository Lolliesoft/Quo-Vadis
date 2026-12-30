// Device-only weather controls. Diary data and sync preferences never enter
// the forecast, geocoder or location calls.
globalThis.Weather16=(()=>{
  const esc=Paper.escape;
  const hazards={thunder:"Thunderstorms",wind:"Strong winds",snow:"Heavy snow",rain:"Heavy rain",heat:"High temperatures",cold:"Low temperatures"};
  const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
  const rounded=n=>Number(n.toFixed(2));
  const format=(p,f)=>Math.round(f?p.temp*1.8+32:p.temp)+"°"+(f?"F":"C");
  const same=(a,b)=>valid(a)&&valid(b)&&a.lat===b.lat&&a.lon===b.lon;
  const place=p=>String(p.label||p.name||"").slice(0,190);
  function risk(p){
    const symbol=p.symbol||"";
    if(symbol.includes("thunder"))return "thunder";
    if(p.wind>=17)return "wind";
    if(/heavysnow|heavysleet/.test(symbol))return "snow";
    if(p.mm>=10||symbol.includes("heavyrain"))return "rain";
    if(p.temp>=35)return "heat";
    if(p.temp<=-25)return "cold";
    return "";
  }
  function warnings(config,cache){
    const now=Date.now(),events=[];
    if(!config.enabled||!config.alerts||cache.city!==config.lat+","+config.lon||!Array.isArray(cache.points)
      ||!(Math.abs(now-cache.at)<6*3600000))return events;
    for(const p of cache.points){
      if(!p||p.time<now-3600000||p.time>now+24*3600000)continue;
      const kind=risk(p);
      if(kind&&!events.some(e=>e.kind===kind))events.push({kind,time:p.time});
    }
    return events;
  }
  const request=async(action,extra={})=>{
    try{return await window.DiaryNative.request({op:"weather16",action,...extra});}
    catch{return {ok:false};}
  };
  function attach({api,cities,panel,select,check,read,write,condition,symbols}){
    const {showError,sheet,ui}=api, $=q=>sheet.querySelector(q);
    let selection=null,busy=false,active="",lastAttempt="",alertText="";
    function status(config,cache){
      const current=$("#w16-current"),points=cache.points;
      if(!current)return;
      const now=Date.now();
      if(!config.enabled||cache.city!==config.lat+","+config.lon||!Array.isArray(points)||
         !(Math.abs(now-cache.at)<36*3600000)){current.hidden=true;return;}
      const p=points.find(p=>p.time>=now-30*60000&&Number.isFinite(p.temp));
      if(!p){current.hidden=true;return;}
      const kind=condition(p.symbol||""),items=warnings(config,cache);
      current.hidden=false;
      current.innerHTML='<div class="w16-row"><div><b>'+esc(place(config))+'</b><small>'+
        esc(new Date(p.time).toLocaleString(undefined,{weekday:"short",hour:"numeric",minute:"2-digit"}))+
        '</small></div><svg aria-hidden="true" viewBox="-2 -2 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5">'+
        symbols[kind]+'</svg></div><strong>'+format(p,config.f)+' · '+kind+'</strong>'+
        (items.length?'<div class="w16-notice"><b>Next 24 hours</b><br>'+items.map(e=>hazards[e.kind]+" · "+
          esc(new Date(e.time).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}))).join("<br>")+'</div>':'')+
        (items.length&&alertText?'<small>'+esc(alertText)+'</small>':'');
    }
    async function alert(config,cache){
      if(!config.enabled||!config.alerts||document.hidden||busy)return;
      const list=warnings(config,cache);
      const now=new Date(),s=ui.settings,minute=now.getHours()*60+now.getMinutes();
      if(!list.length)return;
      if(s.quietHours&&(s.quietFrom<s.quietUntil?minute>=s.quietFrom&&minute<s.quietUntil:minute>=s.quietFrom||minute<s.quietUntil))return;
      const day=now.toDateString(),prior=read("weatherNotice",{});
      const key=config.lat+","+config.lon,seen=prior.day===day&&prior.city===key&&Array.isArray(prior.kinds)?prior.kinds:[];
      const item=list.find(e=>!seen.includes(e.kind));
      if(!item||lastAttempt===key+day+item.kind&&active===cache.at)return;
      active=cache.at;lastAttempt=key+day+item.kind;
      busy=true;
      const out=await request("alert",{kind:item.kind});
      busy=false;
      if(lastAttempt!==key+day+item.kind)return;
      if(out?.ok)write("weatherNotice",{day,city:key,kinds:[...seen,item.kind]});
      alertText=out?.ok?"":"For system alerts, enable notifications and device reminders.";
      status(config,cache);
    }
    function clearAlert(){
      lastAttempt=active=alertText="";
      write("weatherNotice",{});
      request("clear");
    }
    function show(config,cache){
      let saved=Array.isArray(config.saved)?config.saved.filter(valid).slice(0,12).map(p=>({lat:p.lat,lon:p.lon,label:place(p)})):[];
      const chosen=config.enabled&&valid(config)?config:null;
      const known=cities.map(([name,lat,lon])=>({name,label:name,lat,lon}));
      const old=known.find(p=>p.name===chosen?.name&&same(p,chosen));
      let remote=chosen&&!old&&chosen.name!=="custom"?chosen:null;
      panel("Weather strip",
        '<div id="w16-current" hidden></div><small role="status" id="w13-status"></small>'+
        '<label>Forecast location<select id="w13-city">'+select([["off","Off"],...known.map(p=>[p.name,p.name]),["custom","Other coordinates"]],chosen?chosen.name:"off")+'</select></label>'+
        '<div id="w13-position"><label>Latitude<input type="number" id="w13-lat" step="0.01" min="-90" max="90"></label>'+
        '<label>Longitude<input type="number" id="w13-lon" step="0.01" min="-180" max="180"></label></div>'+
        '<div class="w16-place"><label for="w16-query">City, postal code or ZIP code</label>'+
        '<div class="w16-row"><input type="search" id="w16-query" placeholder="City or postal area" autocomplete="off" maxlength="80">'+
        '<button type="button" id="w16-search">Search</button></div>'+
        '<small>Search sends your query to Open-Meteo. Canadian codes use the first three characters.</small>'+
        '<div id="w16-results"></div>'+
        '<button type="button" id="w16-locate">◎ &nbsp; Use current area once</button>'+
        '<small>Requests an approximate position for this forecast. No background tracking.</small>'+
        '<div id="w16-msg" role="status"></div></div>'+
        '<div class="w16-place"><h3>Favourite places</h3><div id="w16-saved"></div>'+
        '<label class="w16-label" for="w16-label">Name for the selected place</label>'+
        '<div class="w16-row"><input id="w16-label" placeholder="Home, Cottage, Vacation" autocomplete="off" maxlength="40">'+
        '<button type="button" id="w16-add">☆ Save</button></div></div>'+
        '<label>Temperature<select id="w13-unit">'+select([["c","Celsius · °C"],["f","Fahrenheit · °F"]],config.f?"f":"c")+'</select></label>'+
        check("headings","Show the noon forecast under each weekday",config.headings!==false)+
        check("alerts","Alert me to significant weather in the next 24 hours",!!config.alerts)+
        '<small>Checked while the diary is open. For alerts outside the diary, enable device reminders and notifications. Check official warnings separately.</small>'+
        '<small>Saving a location sends its approximate coordinates and your IP to MET Norway. Turning weather off removes the active forecast. Favourites stay here until removed.</small>'+
        ui.primary("w13/saveWeather","Save on this device")+
        '<button class="w16-reset" type="button" id="w16-reset">Clear locations and turn off</button>'+
        '<small>Forecasts adapted from MET Norway Locationforecast · api.met.no<br>Places from Open-Meteo and GeoNames · open-meteo.com · geonames.org<br>Canadian areas use simplified GeoNames labels and rounded coordinates<br>CC BY 4.0 · creativecommons.org/licenses/by/4.0/</small>');
      const picker=$("#w13-city"),info=$("#w16-msg"),query=$("#w16-query"),results=$("#w16-results"),label=$("#w16-label");
      const feedback=t=>{info.textContent=t;};
      function custom(){
        const lat=$("#w13-lat").valueAsNumber,lon=$("#w13-lon").valueAsNumber;
        if(!valid({lat,lon}))return null;
        return {name:"custom",label:rounded(lat)+", "+rounded(lon),lat:rounded(lat),lon:rounded(lon)};
      }
      function selected(){
        return picker.value==="other16"?remote:picker.value==="custom"?custom():known.find(p=>p.name===picker.value);
      }
      function update(){
        $("#w13-position").hidden=picker.value!=="custom";
        const p=selected();
        $("#w16-add").disabled=picker.value==="off";
        $("#w16-current").hidden=!same(p,chosen);
        if(same(p,chosen))status(config,cache);
        feedback("");
      }
      function choose(p){
        if(!valid(p))return;
        const old=picker.querySelector("option[value=other16]");
        if(old)old.remove();
        remote={name:"other16",label:place(p),lat:rounded(p.lat),lon:rounded(p.lon)};
        picker.prepend(new Option(remote.label,"other16"));picker.value="other16";update();
        feedback(remote.label+" selected. Save on this device to apply.");
      }
      function button(label,action){
        const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=action;return b;
      }
      function favourites(){
        const box=$("#w16-saved");box.replaceChildren();
        saved.forEach((p,i)=>{
          const row=document.createElement("div");row.className="w16-row";
          const remove=button("Remove",()=>{saved.splice(i,1);favourites();});
          remove.setAttribute("aria-label","Remove "+p.label);
          row.append(button(p.label,()=>choose(p)),remove);box.append(row);
        });
      }
      $("#w16-add").onclick=()=>{
        const p=selected();
        if(!valid(p))return showError("Choose a location first.");
        if(saved.length>=12&&!saved.some(s=>same(s,p)))return showError("Remove a favourite before adding another.");
        const entry={label:label.value.trim()||place(p),lat:p.lat,lon:p.lon};
        if(saved.some(s=>!same(s,p)&&entry.label.toLowerCase()===s.label.toLowerCase()))return showError("Use a different place name.");
        saved=[entry,...saved.filter(q=>!same(q,p))];label.value="";favourites();choose(entry);
      };
      const find=$("#w16-search"),locate=$("#w16-locate");
      let revision=0;
      async function lookup(action){
        const value=query.value.trim();
        if(action==="search"&&value.length<2)return feedback("Enter a city, postal code or ZIP code.");
        const token=++revision;
        find.disabled=locate.disabled=true;results.replaceChildren();
        feedback(action==="locate"?"Checking approximate location…":"Finding places…");
        const data=await request(action,action==="locate"?{}:{query:value});
        if(!picker.isConnected)return;
        find.disabled=locate.disabled=false;
        if(revision!==token)return;
        if(!data?.ok)return feedback(data?.error||"Couldn’t find a location. Choose a city or enter coordinates.");
        if(action==="locate"){
          if(valid(data))choose({...data,label:"Current area · "+data.lat+", "+data.lon});
          else feedback("Location unavailable. Choose a city.");
          return;
        }
        const places=(data.places||[]).filter(valid);
        feedback(places.length?"Choose a result to use its forecast.":"No match. Try the nearest city or enter coordinates.");
        for(const p of places)results.append(button(place(p),()=>{choose(p);query.value="";results.replaceChildren();}));
      }
      find.onclick=()=>lookup("search");
      query.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();if(!find.disabled)lookup("search");}};
      query.oninput=()=>{revision++;results.replaceChildren();feedback("");};
      locate.onclick=()=>lookup("locate");
      picker.onchange=()=>{revision++;update();};
      if(config.name==="custom"){$("#w13-lat").value=config.lat;$("#w13-lon").value=config.lon;}
      if(remote)choose(remote);
      favourites();update();
      $("#w16-reset").onclick=()=>{
        saved=[];picker.value="off";revision++;update();favourites();
        $("#w13-alerts").checked=false;$("#w13-headings").checked=true;
        $("#w13-unit").value="c";$("#w13-city").querySelector("option[value=other16]")?.remove();
        query.value=label.value=$("#w13-lat").value=$("#w13-lon").value="";
        remote=null;results.replaceChildren();
        feedback("Save on this device to clear all locations.");
      };
      selection=()=>{
        if(!picker.isConnected)return null;
        if(picker.value==="off")return saved.length?{saved}:{};
        const p=selected();
        if(!valid(p)){showError("Enter a latitude from −90 to 90 and longitude from −180 to 180.");return null;}
        return {enabled:true,name:p.name,lat:p.lat,lon:p.lon,label:place(p),saved,
          alerts:$("#w13-alerts").checked,headings:$("#w13-headings").checked,f:$("#w13-unit").value==="f"};
      };
    }
    return {show,status,alert,clearAlert,readSelection:()=>selection?.()};
  }
  function warningOn(config,cache,d){
    if(!config.alerts)return "";
    const match=warnings(config,cache).find(e=>{
      const t=new Date(e.time);
      return t.getFullYear()===d.getUTCFullYear()&&t.getMonth()===d.getUTCMonth()&&t.getDate()===d.getUTCDate();
    });
    return match?hazards[match.kind]:"";
  }
  return {attach,warnings,warningOn};
})();
