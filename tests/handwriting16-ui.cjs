// The fake bridge returns a synthetic worksheet. No gallery, print service,
// persistent profile, calendar data, account or Android device is accessed.
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const assert=require("node:assert/strict");
require("../handwriting16.js");

function checks(){
  const h=Handwriting16;
  const a=h.trace([[[25,130],[70,28],[130,130]],[[49,83],[99,83]]],8);
  const b=h.trace([[[35,129],[117,35],[60,125],[94,101]]],7);
  const bytes=h.font("All glyphs",Object.fromEntries([...h.chars].map(c=>[c,[a,b]])));
  const view=new DataView(bytes.buffer);
  assert.equal(view.getUint32(0),65536);
  const tables={};let sum=0;
  for(let pos=0;pos<bytes.length;pos+=4)sum=(sum+view.getUint32(pos))>>>0;
  assert.equal(sum,0xb1b0afba);
  for(let i=0;i<view.getUint16(4);i++){
    const j=12+i*16,tag=String.fromCharCode(...bytes.slice(j,j+4));
    const offset=view.getUint32(j+8);
    tables[tag]=offset;
    assert.ok(offset+view.getUint32(j+12)<=bytes.length);
  }
  assert.ok(tables.GSUB&&tables.head&&tables.name&&tables.glyf);
  assert.equal(view.getUint16(tables.maxp+4),190);
  assert.throws(()=>h.font("Blank",{}));
  const pdf=Buffer.from(h.worksheet()).toString("ascii");
  assert.ok(pdf.startsWith("%PDF-1.4")&&pdf.includes("Helvetica-Bold"));
  assert.equal(pdf.indexOf("xref"),Number(pdf.match(/startxref\n(\d+)/)[1]));
  const empty=new Uint8Array(612*792).fill(255);
  assert.deepEqual(h.readPhoto(empty,612,792,h.cornersOf(empty,612,792)).drawn,{});
  assert.throws(()=>h.readPhoto(empty,612,792,[[0,0],[0,0],[20,20],[30,50]]));
  // Oblique synthetic worksheet, including a dark sample in the last full cell.
  const w=1060,height=1280,pixels=new Uint8Array(w*height).fill(222);
  function mark(x,y,r){
    for(let j=Math.round(y-r);j<=Math.round(y+r);j++)
      for(let i=Math.round(x-r);i<=Math.round(x+r);i++)pixels[j*w+i]=25;
  }
  const project=(u,v)=>[(59+820*u+72*v)/(1-.05*u+.08*v),(80+72*u+1130*v)/(1-.05*u+.08*v)];
  for(let v=0;v<=1;v++)for(let u=0;u<=1;u++)mark(...project(u,v),7);
  for(let k=0;k<94;k++)for(let j=-15;j<=15;j++)
    mark(...project((k%8+.5+.009*j)/8,(Math.floor(k/8)+.55+.013*j)/12),2);
  const scan=h.readPhoto(pixels,w,height,h.cornersOf(pixels,w,height));
  assert.equal(Object.keys(scan.drawn).length,94);
  assert.deepEqual(scan.fail,[]);
}
async function test(browser){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(16000);
  page.setDefaultNavigationTimeout(45000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  await page.addInitScript(()=>{
    const entries=[{key:"2027-01-04/note2",id:"1",text:"Keep original"}];
    let prefs=localStorage.prefs||"{}";
    function image(){
      const canvas=document.createElement("canvas");canvas.width=612;canvas.height=792;
      const c=canvas.getContext("2d");c.fillStyle="white";c.fillRect(0,0,612,792);
      c.fillStyle="black";
      for(const x of [42,570])for(const y of [76,748])c.fillRect(x-5,y-5,10,10);
      c.strokeStyle="#111";c.lineWidth=3;
      c.beginPath();c.moveTo(55,118);c.lineTo(69,91);c.lineTo(82,118);c.moveTo(62,106);c.lineTo(76,106);c.stroke();
      c.beginPath();c.rect(121,95,21,21);c.stroke();
      return canvas.toDataURL("image/png");
    }
    window.calls=[];
    window.DiaryNative={async request(c){
      window.calls.push(c.op);
      if(c.op==="writing16"){
        if(c.action==="worksheet"){window.pdf=atob(c.base64);return {ok:true,saved:true};}
        if(c.action==="image")return {ok:true,image:image()};
      }
      if(c.prefs)prefs=localStorage.prefs=c.prefs;
      return {ok:true,entries:structuredClone(entries),prefs};
    }};
  });
  const tap=s=>page.locator(s).first().tap();
  const action=id=>tap('[data-action="'+id+'"]:visible');
  const hw=id=>tap('[data-hw="'+id+'"]');
  const screen=async id=>{
    if(process.env.DIARY_CAPTURES)await page.screenshot({path:resolve(process.env.DIARY_CAPTURES,"studio16-"+id+".png")});
    assert.equal(await page.evaluate(()=>{const e=document.querySelector("#sheet");return e.scrollWidth<=e.clientWidth+1;}),true,"horizontal overflow at "+id);
  };
  const open=async()=>{
    await action("menu");await action("themes");await action("tab/Writing");await action("w16");await tap("#w16-make");
    await page.locator("#hw-pad").waitFor();
  };
  await page.goto(pathToFileURL(resolve(__dirname,"../index.html")).href);
  const load=await page.evaluate(async()=>{
    const h=Handwriting16,first=h.trace([[[90,20],[90,160]]],6);
    const other=h.trace([[[10,30],[170,160]]],10);
    const bytes=h.font("Alpha",Object.fromEntries([...h.chars].map(c=>[c,[first,other]])));
    const face=await new FontFace("MockLetters",bytes).load();
    document.fonts.add(face);
    const ctx=document.createElement("canvas").getContext("2d");ctx.font="55px MockLetters";
    const one=ctx.measureText("A").width;
    return [face.status,one,ctx.measureText("AA").width];
  });
  assert.equal(load[0],"loaded");
  assert.ok(load[2]>2*load[1]+5,"Repeated letters should receive the wider second sample");
  await open();
  await screen("initial");
  const draw=async coords=>{
    const pad=page.locator("#hw-pad");
    await pad.scrollIntoViewIfNeeded();
    const box=await pad.boundingBox();
    const move=([x,y])=>page.mouse.move(box.x+x*box.width,box.y+y*box.height);
    await move(coords[0]);await page.mouse.down();
    for(const xy of coords.slice(1))await move(xy);
    await page.mouse.up();
  };
  await draw([[.25,.2],[.5,.45],[.75,.2]]);
  await draw([[.5,.45],[.5,.8]]);
  assert.match(await page.innerText(".hw-progress"),/^1 \/ 94/);
  await hw("second");
  await draw([[.33,.2],[.46,.48],[.77,.2],[.4,.8]]);
  await hw("clear");await hw("undo");await hw("review");
  assert.match(await page.innerText(".hw-between"),/1 variations?/);
  await page.fill("#hw-name","Test italic");
  await page.reload();await open();await hw("review");
  assert.equal(await page.inputValue("#hw-name"),"Test italic");
  assert.match(await page.innerText(".hw-between"),/1 variations?/);
  await hw("paper");
  await hw("pdf");
  await page.waitForFunction(()=>!!window.pdf);
  assert.equal(await page.evaluate(()=>window.pdf.startsWith("%PDF-1.4")),true);
  await hw("photo");
  await page.locator("#hw-grid").waitFor();
  await screen("scan");
  await hw("rotate");await page.waitForFunction(()=>document.querySelector("#hw-grid")?.width===792);
  await hw("rotate");await page.waitForFunction(()=>document.querySelector("#hw-grid")?.width===612);
  await hw("rotate");await page.waitForFunction(()=>document.querySelector("#hw-grid")?.width===792);
  await hw("rotate");await page.waitForFunction(()=>document.querySelector("#hw-grid")?.width===612);
  await hw("scan");
  assert.match(await page.innerText(".hw-total"),/2 selected/);
  await hw("none");assert.ok(await page.locator('[data-hw="apply"]').isDisabled());
  await hw("empty");await hw("apply");
  assert.match(await page.innerText(".hw-between"),/3 \/ 94/);
  await screen("review");
  await page.setViewportSize({width:844,height:390});
  await screen("landscape");
  await hw("paper");await hw("photo");await hw("scan");
  assert.match(await page.innerText(".hw-total"),/0 selected/);
  await hw("alt");assert.match(await page.innerText(".hw-total"),/2 selected/);
  await hw("apply");await page.setViewportSize({width:360,height:800});
  await hw("save");
  await page.locator("#w16-make").waitFor();
  const prefs=await page.evaluate(()=>JSON.parse(localStorage.prefs));
  assert.equal(prefs.personalFonts.length,1);
  assert.equal(prefs.personalFonts[0].name,"Test italic");
  assert.equal(prefs.personalFonts[0].hand,true);
  assert.equal(prefs.writing16.active,prefs.personalFonts[0].id);
  assert.ok(!JSON.stringify(prefs).includes("image/png"));
  assert.equal(await page.evaluate(()=>window.calls.includes("save")||window.calls.includes("delete")),false);
  assert.deepEqual(errors,[]);
  console.log("Passed native writing menu, TTF outlines, calt variants, durable draft, PDF and image alignment, manual edits, font selection and untouched diary.");
}
(async()=>{
  checks();
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{await test(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
