// A fictional ceramicist prepares for the Oak Street art fair.
// Both the interactive demo and store screenshot generator start here.
const fixture=()=>{
  const entries=[];
  const add=(key,text,extra={})=>entries.push({id:String(entries.length+1),key,text,done:false,carried:false,...extra});
  const day=n=>"2027-11-"+String(n).padStart(2,"0");
  ["Mix glaze","Fire pots","Open kiln","Photos","Pack van","Art fair","Day off"].forEach((t,i)=>
    add(day(8+i)+"/priority",t,{priority:true,done:i<2,ink:i===2?3:1,highlight:i===2?2:1}));
  for(const [n,h,t,c] of [
    [8,"09:30","Sketch","Creative"],[8,"11:00","Studio","Work"],[8,"13:30","Dentist","Health"],
    [9,"09:00","Clay","Work"],[9,"10:30","Yoga","Fitness"],[9,"12:00","Lunch","Social"],[9,"14:30","Kiln","Creative"],
    [10,"09:00","Walk","Fitness"],[10,"10:00","Glaze","Creative"],[10,"11:30","Coffee","Social"],
    [10,"13:00","Gallery","Work"],[10,"14:30","Swim","Fitness"],
    [11,"09:30","Shoot","Work"],[11,"12:30","Soup","Family"],[11,"14:00","Prints","Creative"],
    [12,"09:00","Boxes","Work"],[12,"10:30","Van keys","Travel"],[12,"12:30","Picnic","Social"],
    [12,"14:00","Set up","Creative"],[13,"09:30","Open stall","Work"],[13,"11:00","Tea break","Social"],
    [13,"13:30","Pottery demo","Creative"],[14,"10:00","Brunch","Family"],[14,"12:00","Bike trail","Fitness"],
    [14,"14:30","Visit Mum","Family"]
  ])add(day(n)+"/"+h,t,{duration:30,detail:{category:c}});
  for(const [text,done] of [["Pick up clay",true],["Pack ceramics"],["Print tags"],["Bring cloth"]])
    add(day(8)+"/note2",text,{done:!!done});
  for(const text of ["Stall number 14","Oak Street Hall","Tea with Jo at 11","Blue bowls for Mum"])add(day(8)+"/note3",text);
  for(const [i,t] of ["Cottage","Sketches","Classes","Glazing","Art fair","Family"].entries())
    add("2027-"+String(i+7).padStart(2,"0")+"/month",t,{priority:true});
  for(const id of ["07-03","07-17","08-10","08-19","09-07","09-19","10-03","10-22","11-27","12-05","12-29"])
    add("2027-"+id+"/10:00","Studio time");
  const preferences={mode:"Light",scheme:0,cover:8,pen:0,letterSize:21,ink:1,pageTurn:false,
    weekendShade:true,startHour:9,visibleHours:6,followClock:false,showNow:false,
    breaks:[["2027-07-11","2027-07-18"],["2027-09-23","2027-09-26"],["2027-12-22","2027-12-28"]],
    pages:[{id:"memory",kind:"journal",day:day(10),title:"The blue bowls",body:
      "We opened the kiln this morning.\nThe bowls came out the colour of the lake after rain.\n\nI saved the one with the crooked rim for Mum.",
      folder:"Studio days",paper:"Ruled",fav:true,strokes:[],updated:1}]};
  const page={kind:"notebook",paper:"Ruled",folder:"Art fair",strokes:[]};
  preferences.pages.push(
    {...page,id:"stall",title:"Stall 14 · Oak Street",updated:3,pinned:true,
      body:"Set the blue bowls by the window.\nUse the linen cloth as a backdrop.\n\nBring\n• Wooden stands\n• Wrapping paper and twine\n• Tea for the early start\n\nJo will cover the stall during the pottery demo at 1:30."},
    {...page,id:"colour",title:"Glaze tests",updated:2,
      body:"Lake blue · Two coats over white.\nFern · Try a thinner rim.\n\nPhotograph both in morning light."},
    {...page,id:"week",kind:"scratch",week:day(8),title:"Week of "+day(8),updated:1,
      body:"Ask Jo about the winter market.\nSave two matching mugs for the raffle."}
  );
  return {entries,preferences};
};
if (typeof module!=="undefined" && module.exports) module.exports=fixture;
else globalThis.FictionalDiary=fixture;
