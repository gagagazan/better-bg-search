// Camera coordinates: x to the right, y down, +z towards the viewer.
// All six faces share the very same eight corners. Bits 0, 1 and 2 choose
// the positive end of the width, height and depth axes respectively.
export const faces = [
  [4,5,7,6], [5,1,3,7], [0,4,6,2],
  [0,1,5,4], [6,7,3,2], [1,0,2,3],
];
export const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
export const rad=a=>Math.PI*a/180;

export function dimensions(item) {
  const size=item.row.box,ratio=item.ratio;
  if(size?.length===4 && size.slice(1).every(x=>Number.isFinite(x) && x>0)) {
    // The index stores long edge, short edge, thickness from one edition.
    // Only the print orientation comes from the image, never the proportions.
    const [,a,b,height]=size, long=Math.max(a,b),short=Math.min(a,b);
    const portrait=!ratio || ratio<1;
    return {w:10*(portrait?short:long),h:10*(portrait?long:short),d:10*height};
  }
  const r=clamp(ratio||1,.46,2.18);
  return {w:300*Math.min(1,r),h:300*Math.min(1,1/r),d:70};
}

export function camera(w,h) {
  return {w,h,lens:Math.max(w*1.56,h*2.85),horizon:-h*.12};
}
// Dimensions are in millimetres. The inset and exposed lip are estimates.
// The front of the lid and the back of the tray retain the outer bounds.
export function cartonParts({w,h,d}) {
  const board=Math.min(1.8,w*.015,h*.015,d*.08);
  const lip=Math.min(d*.065,board*2);
  return {
    lid:{w,h,d:d-lip,offset:lip/2},
    tray:{w:w-2*board,h:h-2*board,d:d-board,offset:-board/2},
  };
}
export function project(camera,box,pose) {
  const {lens,horizon,w}=camera;
  const [x,y,z,pitch,yaw,scale]=pose;
  const c=Math.cos(rad(yaw)),s=Math.sin(rad(yaw));
  const u=Math.cos(rad(pitch)),v=Math.sin(rad(pitch));
  const result=[];
  for(let i=0;i<8;i++){
    const X=box.w*scale*((i & 1) ? .5 : -.5);
    const Y=box.h*scale*((i & 2) ? .5 : -.5);
    const Z=((box.offset||0)+box.d*((i & 4) ? .5 : -.5))*scale;
    const horizontal=X*c+Z*s,along=Z*c-X*s;
    const depth=lens-(z+Y*v+along*u);
    result.push({
      x:w/2+(x+horizontal)*lens/depth,
      y:horizon+(y+Y*u-along*v-horizon)*lens/depth,
      depth,
    });
  }
  return result;
}

export function bounds(points) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const {x,y} of points) {
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  return {left,right,top,bottom,width:right-left,height:bottom-top};
}

// Fit the final silhouette and contact point, including the thickness of the
// top and spine. No roll or pitch at rest: the box stands flat on its base.
export function landing(cam,box) {
  const {w,h,lens,horizon}=cam;
  const width=w*.72,height=h*.64,base=h*.842,yaw=-23;
  const cos=Math.cos(rad(yaw)),sin=Math.abs(Math.sin(rad(yaw)));
  const across=box.w*cos+box.d*sin,deep=box.w*sin+box.d*cos;
  // The nearest bottom corner touches the table. The farthest top corner
  // determines headroom. Fit both exactly, even for unusually deep boxes.
  const drop=base-horizon;
  const fitted=Math.min(width/across,height/(box.h+deep*(drop-height/2)/lens));
  const z=Math.max(h*.34,Math.hypot(box.w,box.d)*fitted*.55);
  const scale=fitted*(1-z/lens);
  const depthAtRight=(box.w*sin-box.d*cos)/2;
  const x=-depthAtRight*scale*(across*fitted)/(2*lens);
  const y=horizon+drop*(1-(z+deep*scale/2)/lens)-box.h*scale/2;
  return [x,y,z,0,yaw,scale];
}
