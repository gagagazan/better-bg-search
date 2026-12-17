import {cartonParts,clamp,dimensions,faces,rad} from "./draw-geometry.js";

export function random(seed) {
  let s=seed;
  return ()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296);
}
export function node(tag,cls,parent) {
  const e=document.createElement(tag);e.className=cls;parent?.append(e);return e;
}
export function sheet(w,h) {
  const c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));
  const ctx=c.getContext("2d");
  return ctx;
}
const inks=[
  ["#264959","#c09858","#f1dfb6"],["#843d32","#d59761","#f8e9c9"],
  ["#28362e","#b49e72","#f8ecd3"],["#dbb472","#9f623b","#342724"],
  ["#245853","#6fa49b","#f4e4b8"],["#5b3030","#b56d48","#efdfbd"],
  ["#293447","#8899a5","#e4d6ad"],["#dbcba9","#aa8052","#293a42"],
  ["#475346","#c29e71","#fff2cf"],["#442e42","#8c5f69","#f1d8b0"],
  ["#b77545","#713d2c","#ffebc4"],["#32373b","#aa8344","#fff3ce"],
  ["#793c22","#cd9351","#f7e4bd"]
];
const palette={224517:11,342942:4,161936:1,174430:5,397598:10,316554:6,233078:0,115746:8,167791:3,187645:9,162886:2,291457:12,220308:7};
const roman='"Baskerville","Georgia","Times New Roman","Songti SC",serif';
const song='"Songti SC","STSong","Noto Serif SC",serif';
// Reuse the cover's vertical colour profile without reading pixels from
// cross-origin images. Keep the central artwork and border out of the blend.
const cached=new Map();
const tones=new Map();
function sampleTone(img,hex) {
  const strip=sheet(1,9);
  if(img) {
    const w=img.naturalWidth,h=img.naturalHeight;
    strip.imageSmoothingQuality="medium";
    strip.fillStyle="#dcd7c7";strip.fillRect(0,0,1,9);
    strip.drawImage(img,w*.77,h*.02,w*.2,h*.96,0,0,1,9);
    strip.globalAlpha=.4;
    strip.drawImage(img,w*.03,h*.02,w*.2,h*.96,0,0,1,9);
    strip.globalAlpha=1;
  } else {
    for(let y=0;y<9;y++) {
      strip.fillStyle="#"+hex.slice(y*6,y*6+6);
      strip.fillRect(0,y,1,1);
    }
  }
  // Give the printed colours some depth after averaging the two edges.
  // Apply the curve only to the nine samples, never to the cover or paper.
  strip.globalCompositeOperation="multiply";strip.globalAlpha=.29;
  strip.drawImage(strip.canvas,0,0);
  strip.globalCompositeOperation="overlay";strip.globalAlpha=.22;
  strip.drawImage(strip.canvas,0,0);
  strip.globalAlpha=1;

  // The mark, title and year can sit on very different backgrounds.
  // Average each third and choose the ink for all three in one pass.
  const c=sheet(1,3),pixel=sheet(1,1);
  c.imageSmoothingQuality="medium";
  c.drawImage(strip.canvas,0,0,1,3);
  function paintRow(y) {
    pixel.drawImage(c.canvas,0,-y);
    return pixel.createPattern(pixel.canvas,"repeat");
  }
  const paint=paintRow(1);
  // Convert a copy to greyscale. Inverting the saturated sum gives
  // max(132 - luminance, 0); doubling it eight times selects light or
  // dark ink, even for a mid-grey cover. No pixel readback.
  c.globalCompositeOperation="color";
  c.fillStyle="#888";c.fillRect(0,0,1,3);
  c.globalCompositeOperation="lighter";
  c.fillStyle="#7b7b7b";c.fillRect(0,0,1,3);
  c.globalCompositeOperation="difference";
  c.fillStyle="#fff";c.fillRect(0,0,1,3);
  c.globalCompositeOperation="lighter";
  for(let pass=0;pass<8;pass++)c.drawImage(c.canvas,0,0);
  // Temporarily flip light-on-dark titles to dark-on-light. Lift just
  // the low-contrast areas, then restore the original ink polarity.
  const titleInk=paintRow(1),shade=sheet(1,7);
  shade.drawImage(strip.canvas,0,-1);
  shade.globalCompositeOperation="color";
  shade.fillStyle="#888";shade.fillRect(0,0,1,7);
  shade.globalCompositeOperation="difference";
  shade.fillStyle=titleInk;shade.fillRect(0,0,1,7);
  shade.globalCompositeOperation="lighten";shade.globalAlpha=.76;
  shade.fillStyle="#919191";shade.fillRect(0,0,1,7);
  shade.globalCompositeOperation="difference";shade.globalAlpha=1;
  shade.fillStyle=titleInk;shade.fillRect(0,0,1,7);
  strip.globalCompositeOperation="luminosity";
  strip.drawImage(shade.canvas,0,1);
  c.globalCompositeOperation="source-over";
  c.fillStyle="#9b856c37";c.fillRect(0,0,1,3);
  return {paint,strip:strip.canvas,mark:paintRow(0),ink:paintRow(1),year:paintRow(2)};
}
function colours(id,img) {
  const previous=tones.get(id),source=img?.currentSrc;
  if(previous && (!img || previous.source===source))return previous;
  if(!img && !cached.get(id))return;
  try {
    const tone={source,...sampleTone(img,cached.get(id))};
    tones.delete(id);
    tones.set(id,tone);
    if(tones.size>112)tones.delete(tones.keys().next().value);
    return tone;
  } catch {
    return previous;
  }
}
// Keep a full-resolution image only for the box on the table. A previous
// decode may finish after a second selection, a redraw or a closed dialog.
function accept(it,img) {
  if(!img?.complete || !img.naturalWidth || !img.naturalHeight) return;
  if(it.image && img.naturalWidth<=it.image.naturalWidth) return;
  it.tone=colours(it.row.id,img);
  it.image=img;
  it.ratio=img.naturalWidth/img.naturalHeight;
  it.onImage?.();
  return true;
}
const coverSelector="#results .cover img, #reader .cover img";
const gameID=img=>Number(img.closest("[data-id]")?.dataset.id);
export function watchCovers(items,changed) {
  const byID=new Map(items.map(it=>[it.row.id,it]));
  function loaded({target}) {
    if(!target.matches?.(coverSelector))return;
    const it=byID.get(gameID(target));
    if(it && accept(it,target) && !it.onImage)changed();
  }
  document.addEventListener("load",loaded,true);
  return ()=>document.removeEventListener("load",loaded,true);
}
export function releaseCover(it) {
  it.request=null;
  if(it.image?.naturalWidth>256)it.image=null;
}
export function loadCover(it,coverURL) {
  if(it.request)return;
  const {id,pack}=it.row;
  const token=it.request={};
  const existing=document.querySelector('#results [data-id="'+id+'"] .cover img');
  accept(it,existing);
  const reader=document.querySelector("#reader .cover img");
  if(reader && gameID(reader)===id)accept(it,reader);
  if(it.image?.classList.contains("sharp"))return;
  async function decode(url) {
    if(it.request!==token || !url || url===it.image?.currentSrc)return;
    const img=new Image();
    img.referrerPolicy="no-referrer";img.decoding="async";img.src=url;
    await img.decode();
    if(it.request===token)accept(it,img);
  }
  async function fetchArt() {
    if(cached.has(id)) {
      if(it.image?.naturalWidth>=256)return;
      await decode(new URL("print-"+id+".webp",import.meta.url).href).catch(()=>{});
      if(it.image || it.request!==token)return;
    }
    if(!it.image) {
      const thumb=existing?.currentSrc || coverURL(id,pack,it.row.thumb);
      Promise.resolve(thumb).then(decode).catch(()=>{});
    }
    await decode(await coverURL(id,pack,"","large"));
  }
  fetchArt().catch(()=>{});
}
export function prepare(rows,coverURL) {
  const available=new Map();
  for(const img of document.querySelectorAll(coverSelector)) {
    const id=gameID(img);
    if(img.complete && img.naturalWidth>(available.get(id)?.naturalWidth||0))available.set(id,img);
  }
  const items=rows.map(row=>{
    const it={row,name:row.display||row.name,ink:inks[palette[row.id]??row.id%inks.length]};
    accept(it,available.get(row.id));
    it.tone??=colours(row.id);
    return it;
  });
  loadCover(items[0],coverURL);
  // Keep the winner at index zero. For long shelves, avoid showing the same
  // titles on every pass. The order stays stable on replay and resize.
  if(items.length>24) {
    const next=random(items[0].row.id);
    for(let i=items.length-1;i>1;i--) {
      const j=1+Math.floor(next()*i);
      [items[i],items[j]]=[items[j],items[i]];
    }
  }
  return items;
}
function line(ctx,x,y,to,y2,color,n=1){
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(to,y2);ctx.lineWidth=n;ctx.strokeStyle=color;ctx.stroke();
}
function print(ctx,text,x,y,font,color,max) {
  ctx.font=font;ctx.textBaseline="middle";ctx.textAlign="center";ctx.fillStyle=color;
  ctx.fillText(text,x,y,max);
}
function rosette(ctx,x,y,r,color,style=0){
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=color;ctx.fillStyle=color;
  if(style%3===1){
    ctx.lineWidth=Math.max(.8,r*.07);
    for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(0,0,r,r*.36,i*Math.PI/3,0,Math.PI*2);ctx.stroke()}
    ctx.beginPath();ctx.arc(0,0,r*.16,0,Math.PI*2);ctx.fill();
  }else{
    const n=style%3===2?8:4;
    ctx.beginPath();
    for(let i=0;i<2*n;i++){
      const a=i*Math.PI/n,dist=i%2?r*.27:i%4?r*.72:r;
      ctx.lineTo(Math.cos(a)*dist,Math.sin(a)*dist);
    }
    ctx.closePath();ctx.fill();
  }
  ctx.restore();
}
function landscape(ctx,w,h,it) {
  const rand=random(it.row.id),[dark,midtone,cream]=it.ink;
  ctx.fillStyle=dark;ctx.fillRect(0,0,w,h);
  ctx.fillStyle=cream;ctx.globalAlpha=.78;
  for(let i=0;i<60;i++) {
    const x=rand()*w,y=rand()*h*.7;
    if(i%14===0)rosette(ctx,x,y,w*.014,cream);
    else ctx.fillRect(x,y,1.4,1.4);
  }
  ctx.globalAlpha=1;
  const x=w*(.33+rand()*.34),y=h*.45;
  ctx.fillStyle=midtone;ctx.beginPath();ctx.arc(x,y,Math.min(w,h)*.162,0,2*Math.PI);ctx.fill();
  ctx.fillStyle=cream;ctx.globalAlpha=.73;ctx.beginPath();ctx.arc(x,y,Math.min(w,h)*.113,0,2*Math.PI);ctx.fill();
  ctx.globalAlpha=1;
  for(let i=0;i<5;i++) {
    const phase=rand()*6.28;
    ctx.fillStyle=i%2?dark:midtone;ctx.beginPath();ctx.moveTo(0,h);
    for(let u=0;u<=w+4;u+=4)
      ctx.lineTo(u,h*(.56+.11*i+.078*Math.sin(u/w*5+phase)+.036*Math.sin(u/w*11+phase)+rand()*.017));
    ctx.lineTo(w,h);ctx.fill();
    ctx.globalAlpha=.25;ctx.strokeStyle=cream;ctx.stroke();ctx.globalAlpha=1;
  }
}
function fallback(it,w,h) {
  const c=sheet(w*1.5,h*1.5),[bg,mid,ink]=it.ink;
  c.scale(1.5,1.5);landscape(c,w,h,it);
  c.strokeStyle=ink+"aa";c.lineWidth=.85;
  c.strokeRect(10,10,w-20,h-20);c.strokeRect(13,13,w-26,h-26);
  const s=Math.min(h*.11,w*.102);
  const title=it.name.length>24?it.name.slice(0,22)+"…":it.name;
  print(c,title,w/2,h*.197,"900 "+s+"px "+song,ink,w*.82);
  if(it.name!==it.row.name)print(c,it.row.name,w/2,h*.296,"italic "+h*.047+"px "+roman,ink,w*.74);
  c.fillStyle=bg;c.fillRect(w*.365,h*.839,w*.27,h*.113);
  print(c,"BBGS",w/2,h*.9,"italic "+h*.052+"px "+roman,ink,w*.22);
  stock(c,w,h,it.row.id,.56);
  return c.canvas;
}
// One small tile of printed paper, fixed in box coordinates. Build the
// flecks once; panning, turning and replay only move finished textures.
let grain,mark;
function paperGrain() {
  if(grain)return grain;
  const n=184,c=sheet(n,n),image=c.createImageData(n,n),p=image.data;
  const rand=random(314159);
  const row=new Float32Array(n);
  for(let y=0;y<n;y++) {
    let last=0;
    for(let x=0;x<n;x++) {
      const i=4*(x+y*n);
      const r=rand()+rand()-1;
      last=.18*last+r;
      row[x]=.42*row[x]+.58*last;
      const v=.56*last+.44*row[x];
      const pigment=v>0 ? 250 : 23;
      p[i]=pigment;p[i+1]=pigment-3;p[i+2]=pigment-9;
      p[i+3]=Math.abs(v)*(v>0?21:28);
    }
  }
  c.putImageData(image,0,0);
  for(let i=0;i<275;i++){
    const x=rand()*n,y=rand()*n;
    line(c,x,y,x+rand()*6-3,y+rand()*2-1,rand()<.5?"#fffce426":"#20180822",.65);
  }
  return grain=c.createPattern(c.canvas,"repeat");
}
function stock(c,w,h,id,amount=1) {
  const u=id%149,v=(id*17)%151;
  c.save();c.scale(.8,.8);c.translate(-u,-v);c.globalAlpha=amount;
  c.fillStyle=paperGrain();c.fillRect(u,v,w/.8,h/.8);c.restore();
}
// The lid paper is turned over the edges and tucked in at the corners.
function folds(c,w,h) {
  const tuck=Math.min(5.8,h*.075);
  c.fillStyle="#2116114a";c.fillRect(0,0,w,1.05);
  c.fillStyle="#fffdf233";c.fillRect(0,1,w,.85);
  c.fillStyle="#fffced45";c.fillRect(0,h-1.2,w,1.15);
  for(const [x,sign] of [[0,1],[w,-1]]) {
    c.fillStyle=sign>0?"#fff8e33d":"#180d0a30";
    c.fillRect(x,0,sign*1.35,h);
    for(const [y,dy] of [[0,1],[h,-1]]) {
      line(c,x,y,x+sign*tuck,y+dy*tuck,"#100b0840",.9);
      line(c,x+sign,y,x+sign*(tuck+1),y+dy*tuck,"#fff9e539",.75);
    }
  }
}
function spine(it,w,h,vertical) {
  const density=vertical ? 1.6 : 1;
  const c=sheet(w*density,h*density);
  c.scale(c.canvas.width/w,c.canvas.height/h);
  const tone=it.tone;
  if(tone)c.drawImage(tone.strip,0,0,1,vertical?tone.strip.height:1,0,0,w,h);
  else {c.fillStyle=it.ink[0];c.fillRect(0,0,w,h)}
  if(vertical) {c.translate(w,0);c.rotate(Math.PI/2);[w,h]=[h,w]}
  const ink=tone?.ink || it.ink[2],size=Math.min(h,w*.33);
  if(!vertical) {
    c.globalAlpha=.74;
    print(c,it.name,w*.5,h*.5,"700 "+Math.min(size*.32,w*.08)+"px "+song,tone?.mark||ink,w*.72);
    c.globalAlpha=1;
    folds(c,w,h);
    stock(c,w,h,it.row.id);
    return c.canvas;
  }
  const left=w*.102,right=w*.9;
  const stamp=Math.min(size*.26,w*.069);
  mark??=new Path2D(document.querySelector("#i-meeple path")?.getAttribute("d")||"");
  c.save();c.translate(left,h*.5);
  c.rotate(-Math.PI/2);
  c.scale(stamp/32,stamp/32);c.translate(-16,-16);
  c.fillStyle=tone?.mark||ink;c.fill(mark);c.restore();
  const s=Math.min(size*.43,w*.105);
  const short=it.name.split(/（|: | – | \(/)[0];
  const title=Array.from(short).slice(0,18).join("");
  const double=it.name!==it.row.name && size>48;
  const spacing=Math.min(h*.31,s*.87);
  if(/[\u4e00-\u9fff]/.test(title)) {
    const letters=Array.from(title.replace(/[\s：]/g,"")).slice(0,9);
    const step=Math.min(s*1.16,(right-left-size*.48)/letters.length);
    const x=(right+left-step*(letters.length-1))/2;
    for(const [i,glyph] of letters.entries()) {
      c.save();c.translate(x+i*step,h*.5-(double?.32*spacing:0));c.rotate(-Math.PI/2);
      print(c,glyph,0,0,"800 "+step*.88+"px "+song,ink,step);c.restore();
    }
  } else print(c,title,(left+right)/2,h*.5-(double?.32*spacing:0),"800 "+s+"px "+song,ink,right-left-size*.5);
  if(double)print(c,it.row.name,(left+right)/2,h*.5+spacing*.68,"500 "+Math.min(13,size*.182)+"px "+roman,ink,right-left-size*.54);
  print(c,String(it.row.year||"BBGS"),right,h*.5,"600 "+Math.min(14,size*.18)+"px "+roman,tone?.year||ink,size*.53);
  folds(c,w,h);
  stock(c,w,h,it.row.id);
  return c.canvas;
}

// Fit by a single scale. A different edition's aspect ratio may leave a thin
// border, but neither the illustration nor the physical box is reshaped.
export function fitCover(w,h,naturalWidth,naturalHeight) {
  const s=Math.min(w/naturalWidth,h/naturalHeight);
  const iw=naturalWidth*s,ih=naturalHeight*s;
  return [(w-iw)/2,(h-ih)/2,iw,ih];
}
function cover(it,w,h) {
  if(!it.image) return fallback(it,w,h);
  const img=it.image, k=720/Math.max(w,h);
  const c=sheet(w*k,h*k),{width,height}=c.canvas;
  if(it.tone)c.drawImage(it.tone.strip,0,0,width,height);
  else {c.fillStyle=it.ink[0];c.fillRect(0,0,width,height)}
  c.imageSmoothingQuality="high";
  const [x,y,iw,ih]=fitCover(width,height,img.naturalWidth,img.naturalHeight);
  // Allow a little print bleed at the cut line. Extend only the outermost
  // pixels, keeping the original artwork at a single undistorted scale.
  const sw=img.naturalWidth,sh=img.naturalHeight;
  if(x>0 && x<width*.035) {
    c.drawImage(img,0,0,1,sh,0,0,x+1,height);
    c.drawImage(img,sw-1,0,1,sh,width-x-1,0,x+1,height);
  }
  if(y>0 && y<height*.035) {
    c.drawImage(img,0,0,sw,1,0,0,width,y+1);
    c.drawImage(img,0,sh-1,sw,1,0,height-y-1,width,y+1);
  }
  c.drawImage(img,x,y,iw,ih);
  c.fillStyle="#fffced45";c.fillRect(0,0,width,2);c.fillRect(0,0,1.6,height);
  c.fillStyle="#180f0b33";c.fillRect(0,height-1.5,width,1.5);c.fillRect(width-1.5,0,1.5,height);
  stock(c,width,height,it.row.id,.56);
  return c.canvas;
}

export function makeBox(it,hero=false) {
  const box=dimensions(it),parts=cartonParts(box);
  const k=360/Math.max(box.w,box.h,box.d);
  const w=box.w*k,h=box.h*k,d=parts.lid.d*k;
  const front=hero ? cover(it,w,h) : null;
  // Only paint a spine when it enters the camera's field of view.
  return {...box,...parts,id:it.row.id,hero,ink:it.ink,get tone(){return it.tone},print(face) {
    if(face===1||face===2) {
      const side=it.side;
      if(!side || side.tone!==it.tone || side.d!==d || side.h!==h)
        it.side={d,h,tone:it.tone,canvas:spine(it,d,h,true)};
      return it.side.canvas;
    }
    if(face===3 || (hero && face===4)) {
      const edge=it.edge;
      if(!edge || edge.tone!==it.tone || edge.w!==w || edge.d!==d)
        it.edge={w,d,tone:it.tone,canvas:spine(it,w,d,false)};
      return it.edge.canvas;
    }
    return face===0?front:null;
  }};
}

function polygon(c,points) {
  c.beginPath();
  for(const p of points)c.lineTo(p.x,p.y);
  c.closePath();
}

// A canvas transform is affine. Subdivide only foreshortened faces and
// reproject each sample in camera space so all edges meet at shared corners.
// This also works with cross-origin covers: no pixel access or WebGL upload.
function texture(c,image,[a,b,d,e]) {
  const w=image.width,h=image.height;
  if(Math.abs(a.depth-b.depth)+Math.abs(a.depth-e.depth)<.001) {
    c.save();
    c.transform((b.x-a.x)/w,(b.y-a.y)/w,(e.x-a.x)/h,(e.y-a.y)/h,a.x,a.y);
    c.drawImage(image,0,0);
    c.restore();
    return;
  }
  const nearest=Math.min(a.depth,b.depth,d.depth,e.depth);
  const range=Math.max(a.depth,b.depth,d.depth,e.depth)-nearest;
  const along=Math.hypot(b.x-a.x,b.y-a.y),down=Math.hypot(e.x-a.x,e.y-a.y);
  const n=clamp(Math.ceil(Math.sqrt(Math.max(along,down)*range/nearest*.42)),2,8);
  const tw=w/n,th=h/n;
  function sample(i,j){
    const u=i*b.depth, v=j*e.depth, t=(n-i-j)*a.depth;
    return {x:(a.x*t+b.x*u+e.x*v)/(t+u+v),y:(a.y*t+b.y*u+e.y*v)/(t+u+v)};
  }
  function triangle(A,B,C,x,y,sign) {
    const ux=sign*(B.x-A.x)/tw,uy=sign*(B.y-A.y)/tw;
    const vx=sign*(C.x-A.x)/th,vy=sign*(C.y-A.y)/th;
    // Overlap internal edges by a fraction of a pixel to avoid AA seams.
    // The outer face is clipped exactly once, to its projected outline.
    const cx=(A.x+B.x+C.x)/3,cy=(A.y+B.y+C.y)/3;
    const pad=clamp(3*n/Math.min(along,down),.03,.42);
    c.save();
    c.beginPath();
    for(const p of [A,B,C]) c.lineTo(p.x+(p.x-cx)*pad,p.y+(p.y-cy)*pad);
    c.closePath();c.clip();
    c.transform(ux,uy,vx,vy,A.x-ux*x-vx*y,A.y-uy*x-vy*y);
    c.drawImage(image,0,0);
    c.restore();
  }
  let row=Array.from({length:n+1},(_,i)=>sample(i,0));
  for(let j=0;j<n;j++) {
    const next=Array.from({length:n+1},(_,i)=>sample(i,j+1));
    for(let i=0;i<n;i++) {
      triangle(row[i],row[i+1],next[i],i*tw,j*th,1);
      triangle(next[i+1],next[i],row[i+1],(i+1)*tw,(j+1)*th,-1);
    }
    row=next;
  }
}

// Warm diffuse light from above and slightly to the left. Both side
// panels receive the same light when turned towards the viewer.
function illumination(pitch,yaw) {
  const z=.71*Math.cos(pitch)+.67*Math.sin(pitch);
  const top=.67*Math.cos(pitch)-.71*Math.sin(pitch);
  const front=z*Math.cos(yaw)-.23*Math.sin(yaw);
  const side=-z*Math.sin(yaw)-.23*Math.cos(yaw);
  return [front,side,-side,top,-top,-front];
}
const shelfLight=illumination(0,rad(-90));
function visible([a,b,,e]) {
  return (b.x-a.x)*(e.y-a.y)-(b.y-a.y)*(e.x-a.x)>=.01;
}
export function paintBox(c,box,points,tray,pose) {
  const base=box.tone?.paint||box.ink[0];
  const light=pose ? illumination(rad(pose[3]),rad(pose[4])) : shelfLight;
  // The insert fits inside the lid; only a sliver at the back is exposed.
  c.beginPath();
  for(let i=1;i<faces.length;i++) {
    const face=faces[i].map(k=>tray[k]);
    if(!visible(face))continue;
    c.moveTo(face[0].x,face[0].y);
    for(let j=1;j<4;j++)c.lineTo(face[j].x,face[j].y);
    c.closePath();
  }
  c.fillStyle=base;c.fill();c.fillStyle="#150f0c65";c.fill();
  for(let i=0;i<faces.length;i++) {
    const face=faces[i].map(k=>points[k]);
    if(!visible(face))continue;
    const [a,b,,e]=face;
    const print=box.print(i);
    c.save();
    polygon(c,face);
    c.fillStyle=base;c.fill();
    if(print) {
      if(Math.abs(a.depth-b.depth)+Math.abs(a.depth-e.depth)>=.001)c.clip();
      if(!box.hero && i===3) {
        // Shelf tops are strongly foreshortened. Use the long front edge
        // and the midpoint of the far edge in one clipped affine pass.
        const d=face[2];
        c.save();
        c.transform((d.x-e.x)/print.width,(d.y-e.y)/print.width,
          (d.x+e.x-a.x-b.x)/(2*print.height),(d.y+e.y-a.y-b.y)/(2*print.height),
          (a.x+b.x+e.x-d.x)/2,(a.y+b.y+e.y-d.y)/2);
        c.drawImage(print,0,0);
        c.restore();
      } else texture(c,print,face);
      polygon(c,face);
    }
    c.globalAlpha=clamp(.32-.41*light[i],0,.4);
    c.fillStyle="#1a1109";c.fill();
    c.globalAlpha=1;c.lineWidth=.8;c.strokeStyle="#160f0a38";c.stroke();
    c.restore();
  }
}
