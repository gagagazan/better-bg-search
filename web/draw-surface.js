// One texture per table, drawn once. All movement is composited above it.
import {sheet, random} from "./draw-box.js";

let saved;
function fill(c,x,y,w,h,color) {
  c.fillStyle=color;c.fillRect(x,y,w,h);
}
function stops(g,colors) {
  for (const [t,color] of colors)g.addColorStop(t,color);
  return g;
}
function band(c,w,y0,y1,colors){
  fill(c,0,y0,w,y1-y0,stops(c.createLinearGradient(0,y0,0,y1),colors));
}
function brush(c,w,h) {
  const r=random(1459);
  // Render the low-frequency wood undulations at display resolution, leaving
  // the high-frequency fibres and the edge details for the second pass.
  const skin=sheet(w,h),img=skin.createImageData(w,h),p=img.data;
  const base=[142,87,54];
  const fibres=Array.from({length:h*6+120},()=>r()-.5);
  const wobble=Float32Array.from({length:w},(_,x)=>6*Math.sin(x*.0102)+1.8*Math.sin(x*.032));
  let offset=0;
  for(let j=0;j<h;j++){
    const k=j/h;
    const wave=Math.sin(j*.026),ribbon=8*Math.sin(j*.071)+4*Math.sin(j*.128);
    for(let i=0;i<w;i++){
      const yy=j*6+49 + wobble[i]*wave + (j<h*.74?1:4)*Math.sin(i*.016+wave*4+k*7)
        + 9*Math.sin(i*.004+k*20) + ribbon;
      const a=Math.trunc(yy),f=yy-a;
      const grain=(r()-.5)*14+16*(fibres[a]*(1-f)+fibres[a+1]*f)+7*Math.sin(yy*.167)+8*wave+3*Math.cos(yy*.82);
      p[offset++]=base[0]+grain;
      p[offset++]=base[1]+.71*grain;
      p[offset++]=base[2]+.44*grain;
      p[offset++]=255;
    }
  }
  skin.putImageData(img,0,0);c.drawImage(skin.canvas,0,0,w,h);
  const turns=2800;
  for(let i=0;i<turns;i++){
    const x=r()*w,y=r()*h;
    c.beginPath();c.moveTo(x,y);
    c.lineTo(x+4+r()*104,y+.24+r()*.4);
    c.lineWidth=.38;
    c.strokeStyle=r()>.43?"#ffefb424":"#16060224";c.stroke();
  }
}

function shelf(c,w,h) {
  const foot=h*.65,lip=h*.71,edge=h*.76;
  // Shadowed back of the bookcase, with a bevel at the top and a lit lip.
  band(c,w,0,foot,[[0,"#160900ed"],[.13,"#241209c3"],[.45,"#201108d5"],[1,"#110803fb"]]);
  band(c,w,0,h*.085,[[0,"#3219137a"],[.68,"#39180b81"],[.74,"#f4c38e8f"],[.81,"#241306e1"],[1,"#090403"]]);

  band(c,w,foot-h*.056,lip,[[0,"#170905aa"],[.31,"#100702e6"],[.49,"#1b0a049a"],[.85,"#efb37657"],[1,"#fdce9477"]]);
  band(c,w,lip,edge,[[0,"#ffd9a7c7"],[.042,"#c990599e"],[.123,"#5a2c13bb"],[.57,"#421d109d"],[.82,"#2c0e08bb"],[1,"#100805ed"]]);
  band(c,w,edge,h,[[0,"#1a0a04c2"],[.14,"#2f130868"],[.44,"#e29a5a0e"],[1,"#623c2307"]]);

  fill(c,0,0,w,h,stops(c.createRadialGradient(.33*w,.45*h,.04*h,.4*w,h*.39,.73*w),
    [[0,"#ffe2a626"],[.6,"#52231100"],[1,"#10060292"]]));
}


export function surface(art,w,h) {
  const density=clampDensity();
  if(!saved || saved.w!==w || saved.h!==h || saved.density!==density) {
    const c=sheet(w*density,h*density);
    c.scale(c.canvas.width/w,c.canvas.height/h);
    brush(c,w,h);
    shelf(c,w,h);
    c.canvas.className="draw-ground";
    saved={w,h,density,el:c.canvas};
  }
  art.append(saved.el);
  return saved.el;
}
function clampDensity(){
  return Math.min(1.5,Math.max(1,devicePixelRatio));
}

// The vertical members pass in front of the backboard and recede into
// the case just like the boxes. Their lit edge makes the camera travel legible.
export function upright(c,pts) {
  const l=pts[4],r=pts[5],bottom=pts[7];
  c.save();
  c.beginPath();
  const face=l.x>pts[0].x?[4,0,2,6]:[5,1,3,7];
  for(const i of face)c.lineTo(pts[i].x,pts[i].y);
  c.closePath();
  c.fillStyle="#341b0f";c.fill();
  const x=l.x,w=r.x-l.x,h=bottom.y-l.y;
  const wood=stops(c.createLinearGradient(x,0,r.x,0),[
    [0,"#36190d"],[.08,"#a06238"],[.19,"#774527"],[.55,"#60351c"],[.87,"#774225"],[1,"#37190c"]]);
  fill(c,x,l.y,w,h,wood);
  for(const t of [.24,.46,.5,.7])fill(c,x+w*t,l.y,.75,h,"#33160561");
  fill(c,x,l.y,w,h,stops(c.createLinearGradient(0,l.y,0,bottom.y),[
    [0,"#201205e6"],[.3,"#42190214"],[.8,"#e28e4918"],[1,"#180a03ad"]]));
  c.restore();
}

// These joints belong to the nearer tabletop, which moves a little faster
// than the game spines. The wood grain itself is drawn only once.
export function joints(c,w,h,pan) {
  const pitch=w*.53,offset=(1.09*pan)%pitch;
  c.save();
  for(let x=w*.26+offset-pitch;x<w+pitch*.25;x+=pitch) {
    const to=x+(x-w/2)*.105;
    c.beginPath();c.moveTo(x,h*.76);c.lineTo(to,h);
    c.lineWidth=1;c.strokeStyle="#32160680";c.stroke();
    c.translate(1.5,0);c.strokeStyle="#ffdcaa42";c.stroke();c.translate(-1.5,0);
  }
  c.restore();
}
