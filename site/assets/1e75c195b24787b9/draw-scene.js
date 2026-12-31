import {makeBox,node,paintBox,sheet,watchCovers} from "./draw-box.js";
import {bounds,camera,clamp,faces,landing,project} from "./draw-geometry.js";
import {surface,upright,joints} from "./draw-surface.js";

const mix=(a,b,t)=>a+(b-a)*t;
const unit=(t,a,b)=>clamp((t-a)/(b-a));
function step(t,a,b) {
  const u=unit(t,a,b);
  return u*u*(3-2*u);
}
const wave=(t,a,b)=>Math.sin(Math.PI*unit(t,a,b));
const between=(a,b,u)=>a.map((v,i)=>mix(v,b[i],u));

function shadow(c,x,y,rx,ry,opacity,angle=0) {
  c.save();
  c.translate(x,y);c.rotate(angle);c.scale(rx,ry);
  const fill=c.createRadialGradient(0,0,0,0,0,1);
  fill.addColorStop(0,"#0b0301");fill.addColorStop(.45,"#100500b8");fill.addColorStop(1,"#12070000");
  c.fillStyle=fill;c.globalAlpha=opacity;c.fillRect(-1,-1,2,2);
  c.restore();
}

// The result count (not the capped number of spines) controls browsing.
// A logarithmic ramp keeps the difference between 2 and 5 more noticeable
// than the difference between 1,000 and 2,000. Taking a box is independent.
export function timing(count,again=false) {
  const browse=Math.min(2600,650*Math.log1p(.38*Math.max(0,count-1)));
  const basePan=Math.round(browse*(again ? .68 : 1));
  // Speed up the same sweep. Ease in the trim so a short nudge stays legible.
  const pan=basePan-Math.round(400*step(basePan,300,1500));
  const take=again?970:1340;
  return {basePan,pan,take,total:pan+take};
}

// Keep the length of the sweep but put almost all of it before the winner.
export function layout(boxes,cam,motion) {
  const {w,h}=cam;
  const slots=boxes.map((box,i)=>{
    const scale=Math.min(h*.505/300,h*.54/box.h,Math.min(w*.64,h*.78)/box.w,h*.38/box.d);
    return {box,i,scale,span:box.d*scale,x:0};
  });
  const gap=Math.max(1.6,h*.006),post=h*.039;
  const length=slots.reduce((sum,s)=>sum+s.span+gap,0);
  const zoom=1+clamp((slots.length-2)/8)*(.06+.28*clamp(1.92-length/w));
  const limit=Math.min(w*1.66,h*2.62,motion.basePan*Math.min(w*.00086,h*.00134));
  const sweep=Math.min(limit,Math.max(length-w*.92/zoom,length*.42));
  const reserve=Math.min(slots[0].span*.72,sweep*.043);
  const overshoot=reserve*clamp((slots.length-6)/9);
  const bay=Math.max(h*1.15,Math.min(w,h*2.25));
  const posts=[];
  let left=slots[0].span/2,right=left;
  const next=[bay*.51,bay*.51];
  for(const s of slots.slice(1)) {
    const onLeft=motion.onLeft?.[s.i] ?? (left<=right || right>=w*.52+overshoot);
    const sign=onLeft?-1:1,side=onLeft?0:1;
    let edge=onLeft?left:right;
    if(edge+s.span/2>next[side]) {
      posts.push({x:sign*(edge+gap+post/2),span:post});
      edge+=gap+post;
      next[side]=edge+bay;
    }
    s.x=sign*(edge+gap+s.span/2);
    if(onLeft)left=edge+gap+s.span;else right=edge+gap+s.span;
  }
  const start=slots.length===1?0:Math.min(sweep-overshoot,Math.max(left-w*.46/zoom,left*.48));
  const end=Math.min(overshoot,Math.max(right-.49*w,right*.31));
  // A two-game shelf keeps both titles in place between draws. Larger
  // shelves vary their approach, but replays of a draw follow the same path.
  const reverse=boxes.length===2 ? boxes[0].id<boxes[1].id : (boxes[0].id&1)===1;
  if(reverse) {
    for(const s of slots)s.x=-s.x;
    for(const post of posts)post.x=-post.x;
  }
  const direction=reverse?-1:1;
  return {slots,posts,start,end,direction,zoom,finish:landing(cam,boxes[0])};
}

// Offset of a mass approaching its rest position. Use the analytic response
// so a dropped frame, a replay or a resize follows exactly the same shot.
function residual(t,frequency,damping,x=1,v=0) {
  const decay=damping*frequency;
  const w=frequency*Math.sqrt(1-damping*damping);
  return Math.exp(-decay*t)*(x*Math.cos(w*t)+(v+decay*x)*Math.sin(w*t)/w);
}

// Only let inertia carry us a fraction of the selected spine past centre.
// Match both velocity and acceleration when the camera starts braking.
export function viewpoint(path,t) {
  const {start,end,zoom}=path;
  if(!end) return {pan:path.direction*start*(1-step(t,0,1)),zoom:mix(zoom,1,step(t,0,1))};
  const ramp=.17,brake=.43,frequency=10.4,damping=.68;
  const timeConstant=2*damping/frequency;
  const speed=start/(brake-ramp/2+timeConstant);
  let x;
  if(t<brake) {
    // Integral of a smooth velocity ramp, then constant speed.
    const u=t/ramp;
    const distance=t<ramp ? ramp*u**3*(1-.5*u) : t-ramp/2;
    x=start-speed*distance;
  } else {
    x=residual(t-brake,frequency,damping,speed*timeConstant,-speed);
    if(x<0) x=end*Math.tanh(x/end);
    x*=1-step(t,.84,1);
  }
  return {pan:path.direction*x,zoom:mix(zoom,1,step(t,.17,lock))};
}

const turn=.275,contact=.815,lock=.69;
export const handTiming={total:1100,contact:.91};
export function animationTime(phase,elapsed,delta) {
  // A stall while changing covers must not consume the whole hand pick.
  // Keep the random draw and the return on wall time.
  return elapsed+clamp(delta,0,phase==="taking" ? 1000/15 : Infinity);
}
function onShelf(slot,h,x,peek) {
  const {box:b,scale:s}=slot;
  return [x,.65*h-b.h*s/2-h*.008*peek,-b.w*s/2+Math.min(h*.128,b.w*s*.45)*peek,0,-90,s];
}
export function dampedTravel(t,slot,finish,h,peek=0,byHand=false) {
  const land=byHand ? handTiming.contact : contact;
  if(t>=1)return finish;
  const {box:b,scale:s}=slot;
  const start=onShelf(slot,h,0,peek);
  const pull=step(t,0,turn),move=step(t,turn,land);
  const p=between(start,finish,move);
  // Pull straight out until all four corners can rotate safely. The box has
  // stronger damping than the camera and settles on its base without a hop.
  const reach=Math.max(h*.325,Math.hypot(b.w,b.d)*s*.54);
  p[2]=mix(mix(start[2],reach,pull),finish[2],move);
  const u=unit(t,turn,1);
  // A hand-picked game turns throughout the carry. A random draw keeps
  // the faster, spring-damped reveal after the camera has come to rest.
  const angle=byHand ? 1-move : residual(u,7.6,.82)*(1-step(u,.86,1));
  p[4]=mix(finish[4],start[4],angle);
  const lift=pull*(1-step(t,.45,land));
  p[1]-=h*(byHand ? .066 : .038)*lift;
  p[0]+=h*.028*wave(t,turn,land)**2;
  p[3]=-3.5*wave(t,turn,land)**2;
  return p;
}

// The near side of every spine is at z=0 when browsing, so its projected
// rectangle in CSS pixels is independent of the canvas pixel density.
export function shelfView(slots,w,h) {
  const spines=slots.map(({i,x,span,scale,box})=>({
    i,x:x+w/2-span/2,y:.65*h-box.h*scale,width:span,height:box.h*scale
  })).sort((a,b)=>a.x-b.x);
  const first=spines[0],last=spines[spines.length-1],pad=Math.min(32,w*.065);
  return {spines,w,min:Math.min(0,w-pad-last.x-last.width),max:Math.max(0,pad-first.x)};
}

// Pick the last painted face under the pointer, including the sloping top of
// a box. Wooden dividers occlude boxes behind them but aren't selectable.
export function hitAt(visible,x,y) {
  for(let n=visible.length-1;n>=0;n--) {
    const {pts,tray,i}=visible[n];
    for(const points of tray?[pts,tray]:[pts])for(const face of faces) {
      let inside=true;
      for(let k=0;k<4;k++) {
        const a=points[face[k]],b=points[face[(k+1)%4]];
        if((b.x-a.x)*(y-a.y)<(b.y-a.y)*(x-a.x)){inside=false;break}
      }
      if(inside)return i;
    }
  }
}

// Start pulling at the clicked spine. Track it while it clears the shelf so
// an off-centre pick has just as much time to turn as a centred one.
export function handPick(slot,finish,h,pan,t) {
  const follow=.45;
  const offset=t<follow ? mix(pan,-slot.x,step(t,0,follow)) : -slot.x;
  const pose=dampedTravel(t,slot,finish,h,0,true);
  if(t<follow)pose[0]+=slot.x+offset;
  return {offset,pose};
}

export function createScene(art,items,w,h,tap,motion,active=0,onRefresh) {
  const land=contact;
  const cam=camera(w,h),density=clamp(devicePixelRatio,1.5,2);
  function layer(name) {
    const c=sheet(w*density,h*density);
    c.scale(c.canvas.width/w,c.canvas.height/h);
    c.canvas.className=name;art.append(c.canvas);
    return c;
  }
  art.replaceChildren();
  const ground=surface(art,w,h);
  ground.style.transformOrigin="50% 40%";
  const shelf=layer("draw-shelf");
  const dimmer=node("div","draw-dimmer",art);
  const hero=layer("draw-box");
  let boxes=items.map((it,i)=>makeBox(it,i===active));
  let path=layout(boxes,cam,motion);
  let finish=landing(cam,boxes[active]);
  let elapsed=0,nearest,lastTick=-Infinity,stillPan,stillSlot,drag,returnFrame,targets=[];
  // A thumbnail may arrive after the shelf opens. During a pan the next
  // frame already paints it. At rest repaint only the shelf, leaving hit
  // targets, the current drag and keyboard focus in place.
  let colourFrame,refreshOnTake=false;
  function repaintShelf() {
    if(stillPan===undefined || colourFrame!=null)return;
    colourFrame=requestAnimationFrame(()=>{
      colourFrame=null;
      if(stillPan===undefined)return;
      const pan=stillPan;
      stillPan=undefined;
      rack(1,false,0,{pan,zoom:1},stillSlot!==-1);
    });
  }
  const unwatch=watchCovers(items,repaintShelf);
  function activeCoverLoaded() {
    // A big cover can still be decoding when the user puts the box back.
    // Delay any change of proportions until the box is picked up again.
    if(stillSlot===-1 && stillPan!==undefined) {
      refreshOnTake=true;
      repaintShelf();
    } else refresh(false);
  }
  function rack(t,audible,ms,view,selected) {
    const {slots,posts}=path,{pan,zoom}=view;
    const omit=selected ? active : -1;
    if(t>=1 && stillPan===pan && stillSlot===omit)return;
    stillPan=t>=1 ? pan : undefined;
    stillSlot=omit;
    if(t<1) {
      const at=slots.reduce((best,s)=>Math.abs(s.x+pan)<Math.abs(best.x+pan)?s:best).i;
      if(audible && !selected && nearest!==undefined && at!==nearest && ms-lastTick>90) {
        tap("tick");lastTick=ms;
      }
      nearest=at;
    }
    shelf.clearRect(0,0,w,h);
    ground.style.transform=zoom===1?"":"scale("+zoom+")";
    shelf.save();
    shelf.translate(w*.5,h*.4);
    shelf.scale(zoom,zoom);
    shelf.translate(-w*.5,-h*.4);
    joints(shelf,w,h,pan);
    const visible=[];
    for(const s of slots) {
      if(s.i===omit)continue;
      const {box:b,scale:k}=s,x=s.x+pan;
      // The extended run has more games than the viewport can ever show.
      if(Math.abs(x)-s.span/2>w/(2*zoom)*(1+b.w*k/cam.lens))continue;
      const pose=onShelf(s,h,x,0);
      const pts=project(cam,b.lid,pose),extent=bounds(pts);
      const tray=project(cam,b.tray,pose);
      shadow(shelf,x+w/2,extent.bottom,s.span*.96,h*.028,.92);
      visible.push({b,pts,tray,i:s.i,dist:Math.abs(x)});
    }
    for(const post of posts) {
      const x=post.x+pan;
      if(Math.abs(x)>w*.64+post.span)continue;
      const b={w:post.span,h:h*.585,d:h*.54};
      const pts=project(cam,b,[x,.3575*h,-b.d/2,0,0,1]);
      shadow(shelf,x+w/2,.65*h,post.span*1.2,h*.025,.88);
      visible.push({pts,dist:Math.abs(x)});
    }
    visible.sort((a,b)=>b.dist-a.dist);
    if(t===1 && !selected)targets=visible;
    for(const {b,pts,tray} of visible) {
      if(b)paintBox(shelf,b,pts,tray);
      else upright(shelf,pts);
    }
    const glow=1-step(t,.4,path.end ? lock : 1);
    if(glow>0) {
      const cx=w*.5-clamp(pan,-w*.32,w*.32)*.32;
      const light=shelf.createRadialGradient(cx,.37*h,0,cx,.37*h,.51*h);
      light.addColorStop(0,"#ffe5ad0d");light.addColorStop(1,"#ffe5ad00");
      shelf.globalAlpha=glow;
      shelf.fillStyle=light;shelf.fillRect(0,0,w,h);
    }
    shelf.restore();
  }
  function paint(pose,t,peek=0,touchdown=land) {
    const box=boxes[active],pts=project(cam,box.lid,pose),b=bounds(pts);
    const coming=step(t,0,touchdown);
    hero.clearRect(0,0,w,h);
    const mid=(b.left+b.right)*.5;
    const soft=mix(peek*.31,1,step(t,0,turn));
    shadow(hero,mid,mix(.65,.827,coming)*h,b.width*mix(.96,.87,soft),h*mix(.028,.066,soft),mix(.92,.85,soft));
    if(coming>0) {
      const a=pts[6],z=pts[7];
      shadow(hero,(a.x+z.x)/2,(a.y+z.y)/2,b.width*.72,h*.025,coming*.88,Math.atan2(z.y-a.y,z.x-a.x));
    }
    paintBox(hero,box,pts,project(cam,box.tray,pose),pose);
  }
  function at(ms) {
    const audible=ms>elapsed && ms-elapsed<120;
    const search=motion.pan ? clamp(ms/motion.pan) : 1;
    const pull=clamp((ms-motion.pan)/motion.take);
    const impact=motion.pan+land*motion.take;
    if(audible && elapsed<motion.pan && ms>=motion.pan)tap("slide");
    if(audible && elapsed<impact && ms>=impact)tap("land");
    const view=viewpoint(path,search);
    const anticipate=path.end>0;
    const selected=search>=(anticipate ? lock : 1);
    const peek=anticipate ? step(search,.71,.96) : 0;
    rack(search,audible,ms,view,selected);
    if(selected) {
      const pose=search<1 ? onShelf(path.slots[0],h,view.pan,peek)
        : drag||dampedTravel(pull,path.slots[0],finish,h,peek);
      paint(pose,pull,peek);
    } else if(elapsed>ms)hero.clearRect(0,0,w,h);
    dimmer.style.opacity=String(mix(peek*.31,.94,step(pull,0,.59)));
    elapsed=ms;
  }
  function browse(pan) {
    // Don't reshuffle neighbours when a late cover changes the orientation
    // of an edition, or the user rotates a phone.
    motion.onLeft ??= path.slots.map(s=>s.x*path.direction<0);
    cancelAnimationFrame(returnFrame);
    drag=null;
    rack(1,false,0,{pan,zoom:1},false);
    hero.clearRect(0,0,w,h);
    dimmer.style.opacity="0";
  }
  function pick(pan,t) {
    cancelAnimationFrame(returnFrame);
    if(!t)drag=null;
    const {offset,pose}=handPick(path.slots[active],finish,h,pan,t);
    rack(1,false,0,{pan:offset,zoom:1},true);
    paint(drag ? between(pose,drag,step(t,.72,1)) : pose,t,0,handTiming.contact);
    dimmer.style.opacity=String(.94*step(t,0,.48));
  }
  function refresh(all=true) {
    refreshOnTake=false;
    if(all)boxes=items.map((it,i)=>makeBox(it,i===active));
    else boxes[active]=makeBox(items[active],true);
    path=layout(boxes,cam,motion);
    finish=landing(cam,boxes[active]);
    // Keep the user's viewing angle when a sharper print arrives mid-drag.
    if(drag)drag=[...finish.slice(0,3),drag[3],drag[4],finish[5]];
    stillPan=undefined;
    onRefresh();
  }
  function select(i) {
    if(i===active)return refreshOnTake && refresh(false);
    items[active].onImage=null;
    boxes[active]=makeBox(items[active]);
    active=i;
    items[active].onImage=activeCoverLoaded;
    refresh(false);
  }
  items[active].onImage=activeCoverLoaded;
  function inspect(dx,dy,end=false,immediate=false) {
    cancelAnimationFrame(returnFrame);
    if(!end) {
      drag=finish.slice();
      drag[3]+=clamp(-dy*86,-30,32);
      drag[4]+=clamp(dx*218,-60,94);
      paint(drag,1);return;
    }
    if(!drag)return;
    if(immediate){drag=null;paint(finish,1);return}
    const from=drag,start=performance.now();
    function settle(now) {
      const u=clamp((now-start)/330);
      drag=between(from,finish,1-(1-u)**3);
      paint(drag,1);
      if(u<1)returnFrame=requestAnimationFrame(settle);
      else drag=null;
    }
    returnFrame=requestAnimationFrame(settle);
  }
  return {at,refresh,turn:inspect,select,browse,pick,hit:(x,y)=>hitAt(targets,x,y),
    shelf:()=>shelfView(path.slots,w,h),dispose(){
    unwatch();
    cancelAnimationFrame(colourFrame);
    cancelAnimationFrame(returnFrame);
    items[active].onImage=null;
    art.replaceChildren();
  }};
}
