import test from "node:test";
import assert from "node:assert/strict";
import {bounds,camera,cartonParts,dimensions,faces,landing,project} from "../draw-geometry.js";
import {fitCover} from "../draw-box.js";
import {animationTime,dampedTravel,handPick,handTiming,hitAt,layout,shelfView,timing,viewpoint} from "../draw-scene.js";

const cartographers=[427590,17.8,12.7,3.8];
const castleCombo=[706211,18,13,4];
const close=(a,b)=>assert(Math.abs(a-b)<1e-6, a+" != "+b);

test("paper lid and inset tray preserve both outer planes while rotating",()=>{
  const cam=camera(805,450);
  for(const edition of [cartographers,castleCombo,[1,30,30,6],[2,8,4,.2],[3,50,30,19]]) {
    const box=dimensions({row:{box:edition},ratio:.73});
    const {lid,tray}=cartonParts(box);
    assert(tray.w>0 && tray.w<lid.w && tray.h>0 && tray.h<lid.h);
    assert(lid.d>0 && tray.d>0 && tray.offset<0 && lid.offset>0);
    close(lid.d/2+lid.offset,box.d/2);
    close(tray.offset-tray.d/2,-box.d/2);
    assert(tray.offset+tray.d/2>lid.offset-lid.d/2);
    for(const yaw of [-90,-83,-23,0,70]) {
      const pose=[16,192,100,12,yaw,.83];
      const outer=project(cam,box,pose),cover=project(cam,lid,pose),base=project(cam,tray,pose);
      for(let i=4;i<8;i++)for(const key of ["x","y","depth"])close(outer[i][key],cover[i][key]);
      const back=pts=>pts.slice(0,4).reduce((sum,p)=>sum+p.depth/4,0);
      close(back(outer),back(base));
    }
  }
});

test("poster art chooses orientation without changing the edition's dimensions",()=>{
  for(const [box,w,h,d] of [[cartographers,127,178,38],[castleCombo,130,180,40]]) {
    for(const ratio of [undefined,108/150,1507/2088,1084/1500,.4]) {
      assert.deepEqual(dimensions({row:{box},ratio}),{w,h,d});
    }
    assert.deepEqual(dimensions({row:{box},ratio:1.4}),{w:h,h:w,d});
    const swapped=[box[0],box[2],box[1],box[3]];
    assert.deepEqual(dimensions({row:{box:swapped},ratio:.7}),{w,h,d});
  }
  const estimate=dimensions({row:{},ratio:.72});
  close(estimate.w/estimate.h,.72);
});

test("different editions, thumbnails and late artwork all fit without cropping",()=>{
  for(const [w,h] of [[514,720],[520,720],[720,514],[720,720]]) {
    for(const [x,y] of [[108,150],[1507,2088],[1084,1500],[1800,700]]) {
      const [dx,dy,iw,ih]=fitCover(w,h,x,y);
      close(iw/ih,x/y);
      close(iw+2*dx,w);close(ih+2*dy,h);
      assert(dx>=-1e-6 && dy>=-1e-6 && Math.min(dx,dy)<1e-6);
    }
  }
});

test("six faces share twelve edges and keep right angles during rotation",()=>{
  const edges=new Map();
  for(const face of faces)for(let i=0;i<4;i++) {
    const key=[face[i],face[(i+1)%4]].sort().join("-");
    edges.set(key,(edges.get(key)||0)+1);
  }
  assert.equal(edges.size,12);
  assert([...edges.values()].every(n=>n===2));
  const cam=camera(805,450),box=dimensions({row:{box:cartographers},ratio:.72});
  for(const yaw of [-90,-72,-55,-23,0,56]) {
    const pose=[9,180,130,-3,yaw,1.25];
    const pts=project(cam,box,pose).map(({x,y,depth})=>
      [(x-cam.w/2)*depth/cam.lens,(y-cam.horizon)*depth/cam.lens,depth]);
    const axes=[1,2,4].map(i=>pts[i].map((v,j)=>v-pts[0][j]));
    for(const [i,a] of axes.entries()) {
      close(Math.hypot(...a),[box.w,box.h,box.d][i]*pose[5]);
      const b=axes[(i+1)%3];
      close(a.reduce((sum,x,j)=>sum+x*b[j],0),0);
    }
  }
});

test("upright landing, including narrow screens, deep boxes and long boxes",()=>{
  for(const [w,h] of [[805,450],[366,447],[296,284],[808,248]]) {
    const cam=camera(w,h);
    for(const size of [cartographers,castleCombo,[1,5.5,3.5,19],[2,178,12.5,3],[3,30,30,5]]) {
      for(const ratio of [.72,1.4]) {
        const box=dimensions({row:{box:size},ratio});
        const pts=project(cam,box,landing(cam,box)),b=bounds(pts);
        for(const i of [0,1,4,5])close(pts[i].x,pts[i+2].x);
        close(b.left+b.right,w);
        close(b.bottom,h*.842);
        assert(b.width<=w*.72+1e-6 && b.height<=h*.64+1e-6);
      }
    }
  }
});

test("browse time follows eligible games, independently of the take",()=>{
  for(const again of [false,true]) {
    const counts=[1,2,5,13,56,100,1000,19999];
    const times=counts.map(count=>timing(count,again));
    assert.equal(times[0].pan,0);
    assert(times[1].pan>0 && times[1].pan<300);
    assert(times[1].total<1600);
    assert(times[4].pan<times[5].pan);
    for(const [i,t] of times.entries()){
      assert(t.pan<=2200 && t.total<=3540);
      if(i)assert(t.pan>=times[i-1].pan);
      assert.equal(t.take,times[0].take);
      assert.equal(t.total,t.pan+t.take);
    }
  }
  assert(timing(100,true).total<timing(100).total);
});

test("two boxes keep their order, without a back-and-forth sweep",()=>{
  const pair=[cartographers,castleCombo].map(box=>({id:box[0],...dimensions({row:{box},ratio:.72})}));
  for(const games of [pair,pair.slice().reverse()]) {
    const path=layout(games,camera(805,450),timing(2));
    assert.equal(path.end,0);
    const left=path.slots.slice().sort((a,b)=>a.x-b.x)[0].box;
    assert.equal(left.id,cartographers[0]);
    for(let i=1;i<=20;i++) {
      assert(Math.abs(viewpoint(path,i/20).pan)<=Math.abs(viewpoint(path,(i-1)/20).pan));
    }
  }
});

test("manual selection starts at the visible spine and ends on the chosen box",()=>{
  const boxes=Array.from({length:56},(_,id)=>({id,w:270,h:300,d:40+id}));
  for(const [w,h] of [[805,450],[366,447]]) {
    const cam=camera(w,h);
    const {slots}=layout(boxes,cam,timing(100));
    const {spines,min,max}=shelfView(slots,w,h);
    assert(min<0 && max>0);
    for(const s of spines) {
      const slot=slots[s.i],finish=landing(cam,slot.box);
      const pan=Math.max(min,Math.min(max,w*.34-s.x));
      const start=handPick(slot,finish,h,pan,0);
      close(start.offset,pan);
      const pts=project(cam,slot.box,start.pose);
      close(pts[5].x,s.x+pan);close(pts[1].x,s.x+s.width+pan);
      close(pts[5].y,s.y);close(pts[7].y,s.y+s.height);
      const end=handPick(slot,finish,h,pan,1);
      close(end.offset,-slot.x);
      assert.deepEqual(end.pose,finish);
    }
  }
});

test("a delayed hand-pick frame cannot skip the entire lift or turn",()=>{
  for(const gap of [16,33,50])close(animationTime("taking",280,gap),280+gap);
  for(const elapsed of [0,300,510]) {
    const next=animationTime("taking",elapsed,1160);
    assert(next>elapsed && next<=elapsed+70);
    assert(next<handTiming.total);
    close(animationTime("taking",next,17),next+17);
  }
  for(const phase of ["playing","returning"])close(animationTime(phase,150,380),530);
});

test("even an edge pick comes forward immediately and turns visibly after clearing the shelf",()=>{
  const cam=camera(805,450),box={id:1,w:250,h:300,d:62};
  const {slots:[slot],finish}=layout([box],cam,timing(1));
  for(const pan of [-340,0,340]) {
    const at=t=>handPick(slot,finish,cam.h,pan,t).pose;
    assert(at(.12)[2]>at(0)[2]);
    assert.equal(at(.2)[4],-90);
    let turning=0;
    for(let ms=0;ms<handTiming.total;ms+=10) {
      const pose=at(ms/handTiming.total);
      if(pose[4]>-90) {
        // No corner should sweep back through the adjacent boxes.
        assert(project(cam,box,pose).every(p=>p.depth<cam.lens));
      }
      if(pose[4]>-83 && pose[4]<-30)turning+=10;
    }
    assert(turning>=350);
  }
});

test("the visible top, spine and wooden divider respect paint order",()=>{
  const cam=camera(805,450);
  const box={id:1,w:270,h:300,d:60};
  const {slots:[slot],finish}=layout([box],cam,timing(1));
  const pts=project(cam,box,handPick(slot,finish,cam.h,0,0).pose);
  const visible=[{pts,i:0}];
  const x=cam.w/2,top=(pts[0].y+pts[1].y)/2;
  assert.equal(hitAt(visible,x,top),0);
  assert.equal(hitAt(visible,x,(pts[5].y+pts[7].y)/2),0);
  assert.equal(hitAt(visible,x,cam.h),undefined);
  visible.push({pts});
  assert.equal(hitAt(visible,x,top),undefined);
});

test("a long shelf crosses the viewport, settles on the winner, and stays filled",()=>{
  const boxes=Array.from({length:56},(_,id)=>({id,w:300,h:300,d:65}));
  for(const [w,h] of [[805,450],[366,447]]) {
    const cam=camera(w,h);
    for(const games of [boxes,boxes.slice().reverse()]){
      const path=layout(games,cam,timing(100));
      const {slots,posts}=path;
      const ordered=[...slots,...posts].sort((a,b)=>a.x-b.x);
      assert(path.start+path.end>w*1.25);
      close(slots[0].x,0);
      for(let i=1;i<ordered.length;i++){
        const a=ordered[i-1],b=ordered[i];
        assert(a.x+a.span/2 < b.x-b.span/2);
      }
      for(let i=0;i<=100;i++){
        const {pan,zoom}=viewpoint(path,i/100);
        const first=ordered[0],last=ordered.at(-1);
        assert((first.x-first.span/2+pan)*zoom<=-w*.5);
        assert((last.x+last.span/2+pan)*zoom>=w*.5);
      }
      close(viewpoint(path,1).pan,0);
      close(viewpoint(path,1).zoom,1);
    }
  }
});

test("only the damped sweep gets shorter, by up to 400 ms",()=>{
  assert.equal(timing(100).pan,1975);
  for(const again of [false,true]){
    let last=0;
    for(let count=1;count<=160;count++){
      const {basePan,pan}=timing(count,again);
      assert(pan>=last && pan<=basePan && pan>=basePan-400);
      if(count<=2)assert.equal(pan,basePan);
      if(count>=100)assert.equal(pan,basePan-400);
      last=pan;
    }
  }
});

test("damped shot brakes once and returns from less than a spine away",()=>{
  for(const again of [false,true])for(const d of [20,65,140]){
    const games=Array.from({length:56},(_,id)=>({id,w:300,h:300,d:id?65:d}));
    const motion=timing(100,again);
    const path=layout(games,camera(805,450),motion);
    const x=Array.from({length:1001},(_,i)=>viewpoint(path,i/1000).pan);
    const low=Math.min(...x);
    assert(low<0 && -low<path.slots[0].span);
    const reversal=x.indexOf(low);
    for(let i=1;i<x.length;i++)assert(i<=reversal ? x[i]<=x[i-1] : x[i]>=x[i-1]);
    close(x.at(-1),0);
    const take=t=>dampedTravel(t,path.slots[0],path.finish,450,1);
    assert.equal(take(0)[4],-90);
    assert(take(0)[2]>-path.slots[0].box.w*path.slots[0].scale/2);
    assert.deepEqual(take(1),path.finish);
    for(let i=0;i<=100;i++){
      const p=take(i/100);
      assert(p[4]<=path.finish[4]+1);
      if(i>82)close(p[1],path.finish[1]);
    }
  }
});
