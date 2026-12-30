// PlanMyWeek handwriting studio. Only the user's ink goes into a font.
// A partial alphabet deliberately omits missing codepoints for normal CSS fallback.
globalThis.Handwriting16=(()=>{
  "use strict";
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const symbols=Array.from({length:94},(_,i)=>String.fromCharCode(i+33)).filter(c=>!alphabet.includes(c)).join("");
  const chars=alphabet+symbols, groups=[alphabet.slice(0,26),alphabet.slice(26,52),alphabet.slice(52),symbols];
  const round=Math.round, clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
  const size=180;
  // Remove close points along a curve before exporting TrueType outline points.
  function simplify(p,eps){
    const last=p.length-1,keep=new Uint8Array(p.length),work=[[0,last]];
    keep[0]=keep[last]=1;
    while(work.length){
      const [a,b]=work.pop(),[x,y]=p[a],dx=p[b][0]-x,dy=p[b][1]-y;
      let best=eps*eps,mid=-1;
      for(let i=a+1;i<b;i++){
        const u=p[i][0]-x,v=p[i][1]-y,t=clamp((dx*u+dy*v)/(dx*dx+dy*dy||1),0,1);
        const d=(u-t*dx)**2+(v-t*dy)**2;
        if(d>best){best=d;mid=i;}
      }
      if(mid!==-1){keep[mid]=1;work.push([a,mid],[mid,b]);}
    }
    return p.filter((_,i)=>keep[i]);
  }
  // A boundary edge belongs to exactly one filled pixel. Keeping the ink
  // on the left as we walk gives holes the opposite winding automatically.
  function outline(mask,w,h){
    const stride=w+1,edges=new Map(),paths=[];
    const add=(a,b)=>{if(!edges.has(a))edges.set(a,[]);edges.get(a).push(b);};
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const j=y*w+x;
      if(!mask[j])continue;
      const a=y*stride+x,b=a+1,c=a+stride,d=c+1;
      if(!y||!mask[j-w])add(b,a);
      if(!x||!mask[j-1])add(a,c);
      if(x===w-1||!mask[j+1])add(d,b);
      if(y===h-1||!mask[j+w])add(c,d);
    }
    let total=0;
    while(edges.size){
      const start=edges.keys().next().value;
      let a=start,p=[[a%stride,Math.floor(a/stride)]];
      do{
        const options=edges.get(a),b=options.pop();
        if(!options.length)edges.delete(a);
        p.push([b%stride,Math.floor(b/stride)]);a=b;
      }while(a!==start);
      p=simplify(p,.86);p.pop();
      if(p.length>=3){total+=p.length;paths.push(p);}
      if(total>2500||paths.length>80)throw Error("Too much detail. Use a cleaner sample.");
    }
    return paths;
  }
  function trace(strokes,pen){
    const mask=new Uint8Array(size*size),r=pen/2;
    function dot(x,y){
      for(let v=Math.max(0,Math.ceil(y-r));v<=Math.min(size-1,y+r);v++)
        for(let u=Math.max(0,Math.ceil(x-r));u<=Math.min(size-1,x+r);u++)
          if((x-u)**2+(y-v)**2<=r*r)mask[v*size+u]=1;
    }
    for(const line of strokes){
      for(let i=0;i<line.length;i++){
        const [x,y]=line[i],[x0,y0]=line[i-1]||line[i];
        const n=Math.max(1,Math.ceil(Math.hypot(x-x0,y-y0)));
        for(let j=1;j<=n;j++)dot(x0+(x-x0)*j/n,y0+(y-y0)*j/n);
      }
    }
    return outline(mask,size,size);
  }
  function measure(paths){
    const points=paths.flat(),x=points.map(p=>p[0]),y=points.map(p=>p[1]);
    return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
  }
  function metrics(c){
    if(".,:;".includes(c))return c==="."?[0,102]:c===","?[-105,112]:c===":"?[0,480]:[-95,493];
    if("'\"\x60".includes(c))return [510,731];
    if("-~=+".includes(c))return c==="-"?[265,334]:c==="~"?[248,377]:c==="="?[210,438]:[76,576];
    if(c==="_")return [-107,-40];
    if(c==="*")return [310,730];
    if(c==="^")return [462,729];
    if("gjpqy".includes(c))return [-181,c==="j"?704:516];
    if("(){}[]|$".includes(c))return [-92,746];
    return [0,"aceimnorsuvwxz".includes(c)?519:c==="t"?628:733];
  }
  function shape(c,paths){
    const [left,top,right,bottom]=measure(paths),[low,high]=metrics(c);
    const wide="wWmM%@&".includes(c),narrow="Ilit'!|.:;,\x60".includes(c);
    const width=round(clamp((right-left)*(high-low)/Math.max(1,bottom-top),narrow?68:130,narrow?315:wide?915:758));
    const contours=paths.map(p=>p.map(([x,y])=>[49+round((x-left)*width/(right-left||1)),low+round((bottom-y)*(high-low)/(bottom-top||1))]));
    return {contours,advance:width+98};
  }
  // Big-endian SFNT writer. All offsets are relative to their owning
  // table. The font is unhinted and contains simple outlines only.
  class Bytes{
    constructor(){this.data=[];}
    get length(){return this.data.length}
    b(...args){for(const x of args)this.data.push(x&255);return this}
    u(...args){for(const x of args)this.b(x>>8,x);return this}
    d(...args){for(const x of args)this.u(x>>>16,x);return this}
    text(s){for(const c of s)this.b(c.charCodeAt(0));return this}
    append(t){for(const n of t.data)this.data.push(n);return this}
    align(){while(this.length%4)this.b(0);return this}
    checksum(){
      let sum=0;
      for(let i=0;i<this.length;i+=4)sum=(sum+((this.data[i]<<24)|(this.data[i+1]<<16)|(this.data[i+2]<<8)|this.data[i+3]))>>>0;
      return sum;
    }
  }
  const buf=()=>new Bytes();
  function names(name){
    const ps=name.replace(/[^a-zA-Z0-9]/g,"").slice(0,39)||"Handwriting";
    const strings=[[1,name],[2,"Regular"],[3,"PlanMyWeek-"+ps],[4,name],[5,"Version 1.0"],[6,"PMW-"+ps]];
    const table=buf().u(0,strings.length,6+strings.length*12),text=buf();
    for(const [id,value] of strings){
      table.u(3,1,0x409,id,value.length*2,text.length);
      for(let i=0;i<value.length;i++)text.u(value.charCodeAt(i));
    }
    return table.append(text);
  }
  function cmap(codepoints){
    const n=codepoints.length+1,k=Math.floor(Math.log2(n)),search=2*(2**k);
    const t=buf().u(4,16+8*n,0,n*2,search,k,n*2-search);
    t.u(...codepoints,65535,0,...codepoints,65535);
    codepoints.forEach((ch,i)=>t.u(i+1-ch));
    t.u(1,...Array(n).fill(0));
    return buf().u(0,1,3,1).d(12).append(t);
  }
  // Contextual alternates vary repeated letters and letters after a subset
  // of ordinary neighbours. The second sample is an actual second drawing.
  // calt -> chaining substitution (format 3) -> single substitution (format 2).
  function alternates(pairs,preceding){
    const coverage=ids=>buf().u(1,ids.length,...ids);
    const prev=coverage(preceding),originals=coverage(pairs.map(a=>a[0]));
    const chain=buf().u(3,1,18,1,18+prev.length,0,1,0,1);
    chain.append(prev).append(originals);
    const single=buf().u(2,6+2*pairs.length,pairs.length,...pairs.map(a=>a[1])).append(originals);
    const lookups=buf().u(2,6,14+chain.length).u(6,0,1,8).append(chain).u(1,0,1,8).append(single);
    const scripts=buf().u(2).text("DFLT").u(14).text("latn").u(26);
    for(let i=0;i<2;i++)scripts.u(4,0,0,65535,1,0);
    const features=buf().u(1).text("calt").u(8,0,1,0);
    return buf().d(65536).u(10,10+scripts.length,10+scripts.length+features.length).append(scripts).append(features).append(lookups);
  }
  function font(label,drawings){
    const name=String(label).trim();
    if(!name||name.length>40)throw Error("Choose a name with 1 to 40 characters.");
    const used=[...chars].filter(c=>drawings[c]?.[0]?.length).sort();
    if(!used.length)throw Error("Write at least one letter or import a filled worksheet first.");
    const glyphs=[{contours:[[[50,0],[50,700],[450,700],[450,0]],[[100,50],[400,50],[400,650],[100,650]]],advance:500},
      {contours:[],advance:305},...used.map(c=>shape(c,drawings[c][0]))];
    const pairs=[],context=[];
    for(const [i,c] of used.entries()){
      if(drawings[c][1]?.length){pairs.push([i+2,glyphs.length]);glyphs.push(shape(c,drawings[c][1]));}
      if(c.charCodeAt(0)%2||drawings[c][1]?.length)context.push(i+2);
    }
    const glyf=buf(),loca=buf(),hmtx=buf();
    let maxP=0,maxC=0,maxA=0,maxExtent=0,minY=0,maxY=0,sum=0;
    for(const {contours,advance} of glyphs){
      loca.d(glyf.length);maxA=Math.max(maxA,advance);sum+=advance;
      if(!contours.length){hmtx.u(advance,0);continue;}
      const points=contours.flat(),bounds=measure(contours);
      minY=Math.min(minY,bounds[1]);maxY=Math.max(maxY,bounds[3]);maxExtent=Math.max(maxExtent,bounds[2]);
      hmtx.u(advance,bounds[0]);maxP=Math.max(maxP,points.length);maxC=Math.max(maxC,contours.length);
      glyf.u(contours.length,...bounds);
      let end=-1;
      for(const path of contours)glyf.u(end+=path.length);
      glyf.u(0).b(...points.map(()=>1));
      for(let axis=0;axis<2;axis++){
        let prev=0;
        for(const pt of points){glyf.u(pt[axis]-prev);prev=pt[axis];}
      }
      glyf.align();
    }
    loca.d(glyf.length);
    const n=glyphs.length,codepoints=[32,...used.map(c=>c.charCodeAt(0))],ascent=815,descent=-225;
    const tables={
      head:buf().d(65536,65536,0,0x5f0f3cf5).u(3,1000).d(0,3850070400,0,3850070400)
        .u(0,minY,maxExtent,maxY,0,8,2,1,0),
      hhea:buf().d(65536).u(ascent,descent,0,maxA,0,49,maxExtent,1,0,0,0,0,0,0,0,n),
      maxp:buf().d(65536).u(n,maxP,maxC,0,0,1,0,0,0,0,0,0,0,0),
      "OS/2":buf().u(4,round(sum/n),400,5,0,650,600,0,75,650,600,0,350,50,270,0)
        .b(3,0,5,2,0,0,0,0,0,0).d(1,0,0,0).text("PMWK")
        .u(0xc0,32,codepoints.at(-1),ascent,descent,0,ascent,-descent).d(1,0).u(519,733,0,32,pairs.length?2:1),
      hmtx,cmap:cmap(codepoints),loca,glyf,name:names(name),
      post:buf().d(0x30000,0).u(-98,55).d(0,0,0,0,0),
      gasp:buf().u(1,1,65535,10)
    };
    if(pairs.length)tables.GSUB=alternates(pairs,context);
    const tags=Object.keys(tables).sort(),count=tags.length,k=Math.floor(Math.log2(count)),search=16*(2**k);
    const header=buf().d(65536).u(count,search,k,16*count-search),body=buf();
    const offset=12+16*count;
    let pos;
    for(const tag of tags){
      const table=tables[tag];
      if(tag==="head")pos=offset+body.length+8;
      header.text(tag).d(table.checksum(),offset+body.length,table.length);
      body.append(table).align();
    }
    header.append(body);
    const bytes=new Uint8Array(header.data);
    new DataView(bytes.buffer).setUint32(pos,(0xb1b0afba-header.checksum())>>>0);
    return bytes;
  }
  // One US Letter page. All drawing and sampling geometry is in points
  // measured from the top left. The corner marks define the grid plane.
  const grid={x:42,y:76,w:66,h:56,columns:8,rows:12};
  function worksheet(){
    const g=grid,x1=g.x+g.w*g.columns,y1=g.y+g.h*g.rows;
    let content="";
    const text=(x,y,s,str)=>content+="0 g BT /L "+s+" Tf "+x+" "+(792-y)+" Td ("+
      str.replace(/[\\()]/g,"\\$&")+") Tj ET\n";
    const line=(x,y,u,v,grey)=>content+=grey+" G "+x+" "+(792-y)+" m "+u+" "+(792-v)+" l S\n";
    text(42,32,17,"PlanMyWeek   /   My handwriting");
    text(42,49,10,"Use a dark pen. Write below each label, on the pale baseline, leaving space at the sides.");
    text(42,62,10,"Leave unused cells blank. Keep the four black squares in your photo.");
    content+="0.5 w\n";
    for(let y=g.y;y<=y1;y+=g.h)line(g.x,y,x1,y,.76);
    for(let x=g.x;x<=x1;x+=g.w)line(x,g.y,x,y1,.76);
    [...chars].forEach((c,i)=>{
      const x=g.x+i%g.columns*g.w,y=g.y+Math.floor(i/g.columns)*g.h;
      text(x+7,y+9,9,c);
      line(x+4,y+44,x+g.w-4,y+44,.88);
    });
    for(const y of [g.y,y1])for(const x of [g.x,x1])content+="0 g "+(x-5)+" "+(792-y-5)+" 10 10 re f\n";
    text(42,769,9,"PlanMyWeek   /   Print another copy to create alternative letter shapes.");
    const objects=[
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /L 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
      "<< /Length "+content.length+" >>\nstream\n"+content+"endstream"
    ];
    let pdf="%PDF-1.4\n",xref="xref\n0 6\n0000000000 65535 f \n";
    objects.forEach((body,i)=>{
      xref+=String(pdf.length).padStart(10,"0")+" 00000 n \n";
      pdf+=(i+1)+" 0 obj\n"+body+"\nendobj\n";
    });
    return new TextEncoder().encode(pdf+xref+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+pdf.length+"\n%%EOF\n");
  }
  // A four-corner projective mapping compensates for angled photographs.
  function project(corners){
    const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=corners;
    const dx1=x1-x2,dx2=x3-x2,sx=x0-x1+x2-x3;
    const dy1=y1-y2,dy2=y3-y2,sy=y0-y1+y2-y3;
    const det=dx1*dy2-dx2*dy1;
    if(Math.abs(det)<1||corners.some(([x,y],i)=>{
      const [u,v]=corners[(i+1)%4],[s,t]=corners[(i+2)%4];
      return (u-x)*(t-v)-(v-y)*(s-u)<1;
    }))throw Error("Move the corner dots so the grid is upright and does not cross itself.");
    const g=(sx*dy2-dx2*sy)/det,h=(dx1*sy-sx*dy1)/det;
    const a=x1-x0+g*x1,b=x3-x0+h*x3,d=y1-y0+g*y1,e=y3-y0+h*y3;
    return (u,v)=>[(a*u+b*v+x0)/(g*u+h*v+1),(d*u+e*v+y0)/(g*u+h*v+1)];
  }
  function cornersOf(grey,w,h){
    const a=grid.x/612,b=grid.y/792,corners=[[a,b],[1-a,b],[1-a,(grid.y+grid.rows*grid.h)/792],[a,(grid.y+grid.rows*grid.h)/792]];
    const seen=new Uint8Array(w*h),candidates=[];
    // Compare darkness and area at the page corners only, to avoid using
    // handwritten marks as registration targets in a well-aligned image.
    const search=Math.floor(Math.min(w,h)*.023);
    for(let v=1;v<h-1;v++){
      if(v>h*.27&&v<h*.73)continue;
      for(let u=1;u<w-1;u++){
        const start=v*w+u;
        if((u>w*.27&&u<w*.73)||seen[start]||grey[start]>105)continue;
        const todo=[start];seen[start]=1;
        let x0=u,y0=v,x1=u,y1=v,count=0;
        while(todo.length){
          const j=todo.pop(),x=j%w,y=Math.floor(j/w);
          count++;
          x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
          for(const i of [j-1,j+1,j-w,j+w])if(i>=0&&i<w*h&&grey[i]<=105&&!seen[i]){seen[i]=1;todo.push(i);}
        }
        const tw=x1+1-x0,th=y1+1-y0;
        if(tw<3||th<3||Math.max(tw,th)>search*1.55||Math.min(tw,th)<Math.min(w,h)*.005)continue;
        if(tw/th<.58||tw/th>1.65||count<tw*th*.67)continue;
        candidates.push([(x0+x1)*.5,(y0+y1)*.5,count]);
      }
    }
    return corners.map(([u,v])=>{
      const defaults=[u*w,v*h];
      const pick=candidates.filter(c=>Math.abs(c[0]/w-u)<.21&&Math.abs(c[1]/h-v)<.21);
      const score=c=>c[2]/(1+4*Math.hypot(c[0]/w-u,c[1]/h-v));
      pick.sort((a,b)=>score(b)-score(a));
      return pick.length?pick[0].slice(0,2):defaults;
    });
  }
  function readPhoto(grey,w,h,corners,contrast=.68){
    const map=project(corners),drawn={},fail=[],g=grid;
    const pw=116,ph=84,patch=new Uint8Array(pw*ph),histogram=new Uint16Array(256);
    for(let i=0;i<chars.length;i++){
      const col=i%g.columns,row=Math.floor(i/g.columns);
      histogram.fill(0);
      for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){
        const [u,v]=map((col+(4+x/2)/g.w)/g.columns,(row+(12+y/2)/g.h)/g.rows);
        const j=clamp(round(v),0,h-1)*w+clamp(round(u),0,w-1);
        patch[y*pw+x]=grey[j];histogram[grey[j]]++;
      }
      // Local light level ignores shadows, pencil lines, and printer paper tint.
      let sum=0,white=0;
      while(white<255&&(sum+=histogram[white])<patch.length*.78)white++;
      // The lower left registration square shares the corner of the
      // underscore cell. Never decode the square itself as handwriting.
      const ink=patch.map((v,j)=>v<white*contrast&&
        !(row===g.rows-1&&col===0&&j%pw<12&&j/pw>ph-11)?1:0);
      const seen=new Uint8Array(ink.length);
      let count=0;
      for(let j=0;j<ink.length;j++){
        if(!ink[j]||seen[j])continue;
        const comp=[j];seen[j]=1;
        for(let k=0;k<comp.length;k++){
          const a=comp[k],x=a%pw;
          for(const b of [x>0?a-1:-1,x+1<pw?a+1:-1,a-pw,a+pw])
            if(ink[b]&&!seen[b]){seen[b]=1;comp.push(b);}
        }
        if(comp.length<5)for(const k of comp)ink[k]=0;else count+=comp.length;
      }
      if(count<9)continue;
      if(count>ink.length*.65){fail.push(chars[i]);continue;}
      try{
        const paths=outline(ink,pw,ph);
        if(paths.length)drawn[chars[i]]=paths;
      }catch{fail.push(chars[i]);}
    }
    return {drawn,fail};
  }
  async function imageData(data,turn){
    const img=new Image();
    img.src=data;await img.decode();
    const scale=Math.min(1,1900/Math.max(img.naturalWidth,img.naturalHeight));
    const w=round(img.naturalWidth*scale),h=round(img.naturalHeight*scale);
    if(Math.min(w,h)<240)throw Error("Choose a larger photo with all four corner marks in view.");
    const canvas=document.createElement("canvas");
    canvas.width=turn%2?h:w;canvas.height=turn%2?w:h;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(turn*Math.PI/2);ctx.drawImage(img,-w/2,-h/2,w,h);
    const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,grey=new Uint8Array(rgba.length/4);
    for(let j=0;j<grey.length;j++)grey[j]=round((rgba[j*4]+rgba[j*4+1]*2+rgba[j*4+2])*.25);
    return {canvas,grey,w:canvas.width,h:canvas.height};
  }
  const storage="PMW.handwriting16.";
  const tabs=["Yoga",...groups],tabNames=["Try it","A–Z","a–z","0–9","!?"];
  const key=(c,v)=>storage+c.charCodeAt(0)+"."+v;
  function restored(value){
    if(!value)return null;
    const lines=value.lines||value.paths;
    if(!Array.isArray(lines)||lines.length>80||!lines.length)return null;
    let n=0;
    for(const row of lines){
      if(!Array.isArray(row)||!row.length||(n+=row.length)>4800)return null;
      if(!row.every(p=>Array.isArray(p)&&p.length===2&&p.every(t=>Number.isInteger(t)&&t>=0&&t<=180)))return null;
    }
    if(value.paths)return lines.every(p=>p.length>=3)?{paths:lines}:null;
    if(!Number.isInteger(value.pen)||value.pen<3||value.pen>14)return null;
    return {lines,pen:value.pen};
  }
  const pathData=p=>"M"+p.map(v=>v.join(" ")).join("L")+"Z";
  function thumbnail(paths){
    if(!paths?.length)return "";
    const [x,y,r,b]=measure(paths);
    return '<svg class="hw-glyph" aria-hidden="true" viewBox="'+[x-1,y-1,r-x+2,b-y+2].join(" ")+'"><path fill="currentColor" fill-rule="nonzero" d="'+paths.map(pathData).join("")+'"/></svg>';
  }
  function open(api,{save,back=api.ui.menu,pickImage,saveWorksheet}){
    const samples=Object.create(null),shapes=Object.create(null);
    let memoryError=false,draft={name:"My handwriting",index:0,char:"Y",variation:0,pen:7};
    function retrieve(id){
      try{return JSON.parse(localStorage.getItem(id));}catch{memoryError=true;return null;}
    }
    function store(id,v){
      try{
        if(v)localStorage.setItem(id,JSON.stringify(v));
        else localStorage.removeItem(id);
      }catch{memoryError=true;}
    }
    let host,mode,lastUndo,previewFont,previewSerial=0,customText="",loading=false;
    const prev=retrieve(storage+"studio");
    if(prev){
      if(typeof prev.name==="string")draft.name=prev.name.slice(0,40);
      if(Number.isInteger(prev.pen)&&prev.pen>=3&&prev.pen<=14)draft.pen=prev.pen;
      if(Number.isInteger(prev.index)&&typeof prev.char==="string"&&prev.char.length===1&&tabs[prev.index]?.includes(prev.char)){
        draft.index=prev.index;draft.char=prev.char;draft.variation=prev.variation===1?1:0;
      }
    }
    for(const c of chars){
      samples[c]=[null,null];shapes[c]=[null,null];
      for(let v=0;v<2;v++){
        const sample=restored(retrieve(key(c,v)));
        if(!sample)continue;
        try{
          const paths=sample.paths||trace(sample.lines,sample.pen);
          if(paths.length){samples[c][v]=sample;shapes[c][v]=paths;}
        }catch{memoryError=true;}
      }
    }
    const ready=()=>[...chars].filter(c=>shapes[c][0]);
    const variants=()=>ready().filter(c=>shapes[c][1]);
    const msg="This device could not keep every draft. Save your font before leaving.";
    const find=s=>host.querySelector(s);
    function note(s,error=false){
      const el=find(".hw-info");
      if(el){el.textContent=s;el.classList.toggle("hw-error",error);}
    }
    function record(){
      store(storage+"studio",draft);
      if(memoryError&&host)note(msg,true);
    }
    function keep(c,v,sample,paths){
      samples[c][v]=sample;shapes[c][v]=paths;store(key(c,v),sample);
    }
    function replace(sample){
      const c=draft.char,v=draft.variation,paths=sample&&(sample.paths||trace(sample.lines,sample.pen));
      if(sample&&!paths.length)throw Error("Make a slightly larger mark inside the pad.");
      lastUndo={c,v,item:samples[c][v],paths:shapes[c][v]};
      keep(c,v,sample,paths);
    }
    const button=(cmd,text,cls="hw-btn",attrs="")=>'<button type="button" class="'+cls+'" data-hw="'+cmd+'" '+attrs+'>'+text+'</button>';
    const active=on=>' aria-pressed="'+!!on+'"';
    const label=()=>'<label class="hw-name">Font name<input id="hw-name" type="text" maxlength="40" autocomplete="off" value="'+esc(draft.name)+'"></label>';
    const preview=()=>'<div class="hw-sample"><div class="hw-script" dir="auto"></div></div>';
    function freeFont(){previewSerial++;if(previewFont){document.fonts.delete(previewFont);previewFont=null;}}
    function updatePreview(){
      const el=find(".hw-script");
      if(!el)return;
      const set=ready(),test=(customText||defaultText()),seq=++previewSerial;
      el.textContent=test;
      if(!set.length){freeFont();el.style.fontFamily="";return;}
      const face="PMW_Trial_"+seq;
      let f;
      try{
        const bytes=font("Handwriting preview",shapes);
        f=new FontFace(face,bytes);
      }catch{note("This sample could not be previewed. Try drawing it again.",true);return;}
      f.load().then(()=>{
        if(!el.isConnected||seq!==previewSerial)return;
        if(previewFont)document.fonts.delete(previewFont);
        document.fonts.add(f);previewFont=f;
        el.style.fontFamily=face+",var(--body, sans-serif)";
      }).catch(()=>{if(el.isConnected&&seq===previewSerial)note("This device could not preview the font.",true);});
    }
    function defaultText(){
      if(mode==="write"&&draft.index===0)return "Yoga";
      const all=ready();
      if(mode==="write"&&all.length&&all.length<16)return all.join(" ");
      return all.length>0&&all.length<8?all.join(" "):"Meet Jo at 1:15 pm";
    }
    function panel(view,body,handler,previous){
      mode=view;freeFont();
      const nav='<div class="hw-nav">'+[["write","Write"],["paper","Worksheet"],["review","Review"]]
        .map(([cmd,s])=>button(cmd,s,"hw-btn",active(view===cmd))).join("")+'</div>';
      const leave=()=>{freeFont();if(loading)return;if(previous)previous();else back();};
      api.openSheet("My handwriting",'<div class="q-inner hw16">'+nav+body+
        '<div role="status" aria-live="polite" class="hw-info'+(memoryError?' hw-error':'')+'">'+(memoryError?msg:"")+'</div></div>',leave,"panel");
      host=api.sheet.querySelector(".hw16");
      const page=host;
      if(find("#hw-name"))find("#hw-name").oninput=e=>{draft.name=e.target.value;record();};
      page.onclick=async e=>{
        const b=e.target.closest("[data-hw]");
        if(!b||loading||b.disabled)return;
        const cmd=b.dataset.hw;
        try{
          if(cmd==="write")write();
          else if(cmd==="paper")paper();
          else if(cmd==="review")review();
          else await handler(cmd,b);
        }catch(error){loading=false;if(page.isConnected)note(error.message||"Could not complete this action.",true);}
      };
    }
    function choose(c,v,index){
      draft.char=c;draft.variation=v;draft.index=index;
      record();write();
    }
    function write(){
      customText="";
      const c=draft.char,v=draft.variation,group=tabs[draft.index],idx=group.indexOf(c);
      const tabsHtml=tabNames.map((t,i)=>button("group"+i,t,"hw-btn",active(draft.index===i))).join("");
      const trial=draft.index===0;
      const chooser=trial?'<div class="hw-row">'+[...group].map(ch=>button("ch"+chars.indexOf(ch),ch,"hw-letter",active(ch===c))).join("")+'</div>':
        '<div class="hw-row">'+button("prev","Previous","hw-btn",idx?"":"disabled")+
        '<select aria-label="Letter to write" id="hw-select">'+[...group].map(x=>'<option value="'+esc(x)+'" '+(c===x?"selected":"")+'>'+esc(x)+(shapes[x][v]?" ✓":"")+'</option>').join("")+'</select>'+
        button("missing","Next blank")+'</div>';
      const tools='<div class="hw-row"><strong>Write '+esc(c)+'</strong>'+
        button("base","First","hw-btn",active(!v))+button("second","Variation","hw-btn",active(v))+'</div>';
      const pad='<div class="hw-pad"><svg id="hw-pad" viewBox="0 0 180 180" role="img" aria-label="Letter pad for '+esc(c)+'">'+
        '<path class="hw-rules" d="M1 24H179 M1 82H179 M1 145H179"/>'+
        '<text x="90" y="145" text-anchor="middle">'+esc(c)+'</text><g></g></svg></div>';
      panel("write",'<div class="hw-nav hw-tabs">'+tabsHtml+'</div>'+chooser+tools+pad+
        '<div class="hw-row"><label for="hw-nib">Pen</label><input id="hw-nib" type="range" min="3" max="14" value="'+(samples[c][v]?.pen||draft.pen)+'">'+button("undo","Undo")+button("clear","Clear")+'</div>'+
        '<div class="hw-between"><strong class="hw-progress"></strong><span class="hw-saved"></span></div>'+preview()+
        '<div class="hw-row">'+button("review","Review & save","q-secondary")+button("next",idx<group.length-1?"Next letter":trial?"Start A–Z":draft.index<4?"Next set":"Review","q-primary")+'</div>'+
        '<small class="hw-tip"></small>',async cmd=>{
          if(cmd.startsWith("group")){const k=+cmd.slice(5);return choose(tabs[k][0],0,k);}
          if(cmd.startsWith("ch"))return choose(chars[+cmd.slice(2)],v,0);
          if(cmd==="prev")return choose(group[idx-1],v,draft.index);
          if(cmd==="next"){
            if(idx<group.length-1)return choose(group[idx+1],v,draft.index);
            if(draft.index<4)return choose(tabs[draft.index+1][0],v,draft.index+1);
            return review();
          }
          if(cmd==="missing"){
            const ch=[...(group.slice(idx+1)+group.slice(0,idx+1))].find(t=>!shapes[t][v]);
            if(ch)return choose(ch,v,draft.index);
            return note("This set is complete.");
          }
          if(cmd==="base"||cmd==="second")return choose(c,cmd==="base"?0:1,draft.index);
          if(cmd==="clear")replace(null);
          if(cmd==="undo"){
            if(lastUndo?.c===c&&lastUndo.v===v){keep(c,v,lastUndo.item,lastUndo.paths);lastUndo=null;}
            else{
              const saved=samples[c][v],lines=saved?.lines?.slice(0,-1);
              replace(lines?.length?{lines,pen:saved.pen}:null);
              lastUndo=null;
            }
          }
          refresh();
        });
      const padEl=find("#hw-pad"),pen=find("#hw-nib"),selector=find("#hw-select");
      if(selector)selector.onchange=()=>choose(selector.value,v,draft.index);
      const draw=lines=>{
        const sample=samples[c][v],photo=!lines&&sample?.paths;
        padEl.querySelector("text").style.display=lines||sample?"none":"";
        padEl.querySelector("g").innerHTML=photo?
          '<path fill="currentColor" transform="translate(9 30) scale(1.4)" d="'+photo.map(pathData).join("")+'"/>':
          (lines||sample?.lines||[]).map(pts=>'<path d="M'+pts.map(p=>p.join(" ")).join("L")+'l.01 .01" stroke="currentColor" stroke-width="'+pen.value+'" stroke-linejoin="round" stroke-linecap="round" fill="none"/>').join("");
      };
      function refresh(){
        const sample=samples[c][v];
        if(sample?.pen)pen.value=sample.pen;
        draw();
        find(".hw-progress").textContent=ready().length+" / "+chars.length+" characters";
        find(".hw-saved").textContent=memoryError?"Check storage":"Draft on this device";
        find(".hw-tip").textContent=sample?.paths?"Worksheet sample. Drawing here replaces it. Undo restores the scan.":v?
          "A second drawing gives this letter a natural variation. It needs a first sample to appear in your font.":
          "Write with a finger, pen or mouse. Use the lower line as the baseline. Missing letters use the regular font.";
        if(selector)selector.options[idx].textContent=c+(shapes[c][v]?" ✓":"");
        for(const n of host.querySelectorAll(".hw-letter"))n.classList.toggle("hw-filled",!!shapes[n.textContent][v]);
        find('[data-hw="undo"]').disabled=!sample&&!(lastUndo?.c===c&&lastUndo.v===v);
        find('[data-hw="clear"]').disabled=!sample;
        if(memoryError)note(msg,true);
        else note("");
        updatePreview();
      }
      pen.oninput=()=>{draft.pen=+pen.value;draw();};
      pen.onchange=()=>{
        record();
        const s=samples[c][v];
        if(s?.lines){replace({lines:s.lines,pen:draft.pen});refresh();}
      };
      let pointer=null,lines,pointCount;
      function point(e){
        if(pointer!==e.pointerId||pointCount>=4800)return;
        const transform=padEl.getScreenCTM();if(!transform)return;
        const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());
        const x=clamp(round(p.x),0,179),y=clamp(round(p.y),0,179),line=lines.at(-1),last=line.at(-1);
        if(last&&x===last[0]&&y===last[1])return;
        line.push([x,y]);pointCount++;draw(lines);
      }
      padEl.onpointerdown=e=>{
        if(pointer!==null||e.button!==0||loading)return;
        lines=[...(samples[c][v]?.lines||[])];
        pointCount=lines.reduce((sum,line)=>sum+line.length,0);
        if(lines.length>=64||pointCount>=4800)return note("This letter is full. Undo or clear to redraw.",true);
        e.preventDefault();pointer=e.pointerId;padEl.setPointerCapture(pointer);lines.push([]);point(e);
      };
      padEl.onpointermove=point;
      padEl.onpointerup=padEl.onlostpointercapture=e=>{
        if(e.pointerId!==pointer)return;
        point(e);pointer=null;
        try{
          if(!padEl.isConnected||!lines.at(-1).length)return;
          lines[lines.length-1]=simplify(lines.at(-1),.7);
          replace({lines,pen:+pen.value});record();refresh();
        }catch(error){draw();note(error.message,true);}
      };
      padEl.onpointercancel=e=>{if(e.pointerId===pointer){pointer=null;draw();}};
      refresh();
    }
    function review(){
      const drawn=ready(),alternates=variants().length;
      const gallery=groups.map((letters,i)=>'<details '+(letters.includes(draft.char)?"open":"")+'><summary>'+
        esc(tabNames[i+1])+" · "+[...letters].filter(c=>shapes[c][0]).length+" / "+letters.length+'</summary><div class="hw-gallery">'+
        [...letters].map(c=>button("edit"+chars.indexOf(c),'<span>'+esc(c)+'</span>'+thumbnail(shapes[c][0])+
          (shapes[c][1]?'<small>2</small>':""),"hw-tile",'aria-label="Edit '+esc(c)+'"')).join("")+'</div></details>').join("");
      const countLabel=alternates===1?"1 variation":alternates+" variations";
      panel("review",label()+'<label>Try your font<input id="hw-text" type="text" maxlength="100" autocomplete="off" value="'+esc(customText)+'" placeholder="'+esc(defaultText())+'"></label>'+
        preview()+'<div class="hw-between"><strong>'+drawn.length+' / 94 characters</strong><span>'+countLabel+'</span></div>'+
        '<small>Tap a letter below to edit it. Missing characters use the regular font. Variations alternate in supported text.</small>'+
        button("save","Save handwriting font","q-primary",drawn.length?"":"disabled")+gallery+
        button("blank","Start a new alphabet","q-secondary"),
        async(cmd,b)=>{
          if(cmd.startsWith("edit")){
            const c=chars[+cmd.slice(4)];
            return choose(c,0,groups.findIndex(g=>g.includes(c))+1);
          }
          if(cmd==="blank"){
            return panel("review",'<h3>Clear this draft?</h3><p>All of this device’s letter samples will be erased. Saved fonts and diary entries stay in place.</p>'+
              button("cancel","Keep draft","q-secondary")+button("confirm","Clear draft","q-primary"),async action=>{
                if(action!=="confirm")return review();
                for(const c of chars)for(let v=0;v<2;v++)if(samples[c][v])keep(c,v,null,null);
                draft={name:"My handwriting",index:0,char:"Y",variation:0,pen:7};lastUndo=null;record();write();
              },review);
          }
          if(cmd==="save"){
            const label=find("#hw-name").value.trim();draft.name=label;record();
            const bytes=font(label,shapes);
            if(bytes.length>4*1024*1024)throw Error("Font exceeds 4 MB. Try simplifying a detailed scan.");
            b.disabled=true;loading=true;note("Checking your font…");
            try{
              await new FontFace("PMW_Verify",bytes).load();
              if(!b.isConnected)return;
              const ok=await save(label,bytes);
              if(ok===false){if(b.isConnected)note("Font was not saved. Your draft is still here.");return;}
              freeFont();loading=false;
              if(b.isConnected)back();
            }finally{b.disabled=false;loading=false;}
          }
        },write);
      find("#hw-text").oninput=e=>{customText=e.target.value;updatePreview();};
      updatePreview();
    }
    function paper(){
      panel("paper",'<h3>Write on paper</h3><small>Print the one-page worksheet. Use dark ink under each letter and leave unfamiliar characters blank. Fill a second sheet for variations.</small>'+
        '<div class="hw-paper" aria-hidden="true">'+[..."ABCDEFGH"].map((c,i)=>'<span><small>'+c+'</small><b>'+(i<6?c:"")+'</b></span>').join("")+'</div>'+
        button("pdf","Save printable worksheet · PDF","q-secondary")+
        '<h3>Use a photo</h3><small>Photograph the whole upright page in even light. Include the four black corners. You can adjust the grid and review each character before applying it.</small>'+
        button("photo","Choose worksheet photo","q-primary")+
        '<small>Recognition runs on this device. Only selected letter shapes enter your draft. The original photo stays out of the diary.</small>',async(cmd,b)=>{
          loading=true;b.disabled=true;
          try{
            if(cmd==="pdf"){
              const saved=await saveWorksheet("PlanMyWeek-Handwriting.pdf",worksheet());
              if(b.isConnected)note(saved?"Worksheet saved. Print it at actual size or fit to page.":"");
            }
            if(cmd==="photo"){
              const data=await pickImage();if(!data||!b.isConnected)return;
              if(!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(data))throw Error("Choose a JPG, PNG or WebP worksheet photo up to 12 MB.");
              note("Reading the photo on this device…");
              const source=await imageData(data,0);
              if(b.isConnected)align(data,0,source);
            }
          }finally{loading=false;b.disabled=false;}
        },write);
    }
    function align(data,turn,source,prior,contrast=68){
      const {canvas,grey,w,h}=source;
      const corners=prior||cornersOf(grey,w,h);
      const marks=["Top left","Top right","Bottom right","Bottom left"];
      let selected=0,pointer=null;
      panel("paper",'<div class="hw-between"><strong>Align the corners</strong>'+button("rotate","Rotate 90°")+'</div>'+
        '<small>Drag each circle onto a black square. Check that the lines follow the printed boxes.</small>'+
        '<canvas id="hw-grid" width="'+w+'" height="'+h+'" aria-label="Worksheet alignment"></canvas>'+
        '<div class="hw-row"><select id="hw-corner" aria-label="Adjust corner">'+marks.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join("")+'</select>'+
        ["←","↑","↓","→"].map((symbol,i)=>button("move"+i,symbol,"hw-nudge",'aria-label="Move '+["left","up","down","right"][i]+'"')).join("")+'</div>'+
        '<div class="hw-row"><label for="hw-contrast">Ink sensitivity</label><input id="hw-contrast" type="range" min="40" max="84" value="'+contrast+'"></div>'+
        button("scan","Read letter shapes","q-primary"),async(cmd,b)=>{
          if(cmd==="rotate"){
            loading=true;b.disabled=true;
            try{
              const next=(turn+1)%4,pic=await imageData(data,next);
              if(b.isConnected)align(data,next,pic,null,contrast);
            }finally{loading=false;b.disabled=false;}
          }else if(cmd.startsWith("move")){
            const [x,y]=corners[selected],delta=[[ -1,0],[0,-1],[0,1],[1,0]][+cmd.slice(4)];
            setCorner(x+delta[0]*w/450,y+delta[1]*h/450);
          }else if(cmd==="scan"){
            const result=readPhoto(grey,w,h,corners,contrast/100);
            if(!Object.keys(result.drawn).length)throw Error("No letters found. Align all four corners and raise the ink sensitivity or use darker ink.");
            candidates(result,()=>align(data,turn,source,corners,contrast));
          }
        },paper);
      const layer=find("#hw-grid"),ctx=layer.getContext("2d"),choice=find("#hw-corner");
      function redraw(){
        ctx.drawImage(canvas,0,0);
        const px=w/(layer.getBoundingClientRect().width||320);
        ctx.lineWidth=px;ctx.strokeStyle="#09647cbb";
        try{
          const gridpoint=project(corners);
          ctx.beginPath();
          for(let x=0;x<=grid.columns;x++){ctx.moveTo(...gridpoint(x/grid.columns,0));ctx.lineTo(...gridpoint(x/grid.columns,1));}
          for(let y=0;y<=grid.rows;y++){ctx.moveTo(...gridpoint(0,y/grid.rows));ctx.lineTo(...gridpoint(1,y/grid.rows));}
          ctx.stroke();
        }catch{/* A dragged corner may briefly overlap a neighbour. */}
        corners.forEach(([x,y],i)=>{
          ctx.beginPath();ctx.arc(x,y,10*px,0,Math.PI*2);ctx.strokeStyle="#fff";ctx.lineWidth=5*px;ctx.stroke();
          ctx.strokeStyle=i===selected?"#b83212":"#005dab";ctx.lineWidth=3*px;ctx.stroke();
        });
      }
      function setCorner(x,y){
        corners[selected]=[clamp(x,0,w-1),clamp(y,0,h-1)];redraw();
      }
      function pos(e){
        const bounds=layer.getBoundingClientRect();
        return [(e.clientX-bounds.left)*w/bounds.width,(e.clientY-bounds.top)*h/bounds.height];
      }
      layer.onpointerdown=e=>{
        if(pointer!==null)return;
        const [x,y]=pos(e);
        const distances=corners.map(([u,v])=>Math.hypot(u-x,v-y));
        selected=distances.indexOf(Math.min(...distances));choice.value=selected;
        pointer=e.pointerId;layer.setPointerCapture(pointer);setCorner(x,y);
      };
      layer.onpointermove=e=>{if(e.pointerId===pointer)setCorner(...pos(e));};
      layer.onpointerup=layer.onpointercancel=layer.onlostpointercapture=e=>{if(e.pointerId===pointer)pointer=null;};
      choice.onchange=()=>{selected=+choice.value;redraw();};
      find("#hw-contrast").oninput=e=>{contrast=+e.target.value;};
      redraw();
    }
    function candidates({drawn,fail},again){
      const found=Object.keys(drawn);
      let selected=new Set(),v=0;
      panel("paper",'<h3>Review '+found.length+' shapes</h3><small>Select the letters to import. Existing samples are unselected. Selecting one replaces that drawing in your draft.</small>'+
        (fail.length?'<small class="hw-error">Skipped unclear samples · '+esc(fail.join(" "))+'</small>':"")+
        '<div class="hw-nav">'+button("base","First sample","hw-btn",active(true))+button("alt","Variation","hw-btn",active(false))+'</div>'+
        '<div class="hw-between">'+button("empty","Missing only")+button("none","Select none")+'</div>'+
        '<div id="hw-prescan" class="hw-gallery"></div><div class="hw-total"></div>'+
        button("apply","Add to draft","q-primary")+button("realign","Adjust photo","q-secondary"),
        async cmd=>{
          if(cmd==="apply"){
            if(!selected.size)return;
            for(const c of selected)keep(c,v,{paths:drawn[c]},drawn[c]);
            lastUndo=null;record();review();
          }else if(cmd==="realign")again();
          else if(cmd==="base"||cmd==="alt"){v=cmd==="alt"?1:0;defaults();}
          else if(cmd==="empty")defaults();
          else if(cmd==="none"){selected.clear();update();}
          else if(cmd.startsWith("pick")){
            const c=chars[+cmd.slice(4)];
            if(selected.has(c))selected.delete(c);else selected.add(c);
            update();
          }
        },again);
      find("#hw-prescan").innerHTML=found.map(c=>button("pick"+chars.indexOf(c),'<span>'+esc(c)+'</span>'+thumbnail(drawn[c])+'<small></small>',"hw-tile")).join("");
      function defaults(){selected=new Set(found.filter(c=>!samples[c][v]&&(!v||samples[c][0])));update();}
      function update(){
        find('[data-hw="base"]').setAttribute("aria-pressed",!v);
        find('[data-hw="alt"]').setAttribute("aria-pressed",!!v);
        const replaced=[...selected].filter(c=>!!samples[c][v]).length;
        find(".hw-total").textContent=selected.size+" selected · "+replaced+" replacements"+(v?" · First sample required":"");
        find('[data-hw="apply"]').disabled=!selected.size;
        for(const b of find("#hw-prescan").children){
          const c=b.querySelector("span").textContent;
          b.setAttribute("aria-pressed",selected.has(c));b.disabled=!!v&&!samples[c][0];
          b.querySelector("small").textContent=selected.has(c)?"✓":samples[c][v]?"•":"";
          b.setAttribute("aria-label",c+(samples[c][v]?" · Existing drawing":""));
        }
      }
      defaults();
    }
    write();
  }
  return Object.freeze({open,font,trace,worksheet,cornersOf,readPhoto,chars});
})();
