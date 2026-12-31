import {clamp} from "./draw-geometry.js";

// Actual buttons follow the visible box spines. The rail and the wood move
// by the same CSS-pixel offset, including on high-density touch screens.
export function shelfControls(root,{move,choose,preview,hit,reduced}) {
  const rail=root.querySelector(".draw-rail");
  const left=root.querySelector(".draw-left"),right=root.querySelector(".draw-right");
  let view,pan=0,frame,pointer,dragged,focus,hot;
  const box=el=>el?.closest(".draw-spine");
  function targetAt(e) {
    if(e.target!==root)return box(e.target);
    const i=hit(e.offsetX,e.offsetY);
    return i==null ? null : rail.querySelector('[data-slot="'+i+'"]');
  }
  function highlight(button) {
    if(!view || hot===button)return;
    hot?.classList.remove("lit");
    hot=button;
    hot?.classList.add("lit");
    root.classList.toggle("point",!!hot);
    preview(hot ? +hot.dataset.slot : null,view.min!==view.max);
  }
  function tabStop(button) {
    if(focus)focus.tabIndex=-1;
    focus=button;
    focus.tabIndex=0;
  }
  function position(x) {
    pan=clamp(x,view.min,view.max);
    rail.style.transform="translateX("+pan+"px)";
    left.disabled=pan>=view.max;
    right.disabled=pan<=view.min;
    move(pan);
  }
  function nearest() {
    const d=s=>Math.abs(s.x+s.width/2+pan-view.w/2);
    const target=view.spines.reduce((a,b)=>d(a)<d(b)?a:b);
    return rail.querySelector('[data-slot="'+target.i+'"]');
  }
  function glide(direction) {
    if(pointer)return;
    cancelAnimationFrame(frame);
    highlight(null);
    const from=pan,to=clamp(pan+direction*view.w*.72,view.min,view.max);
    const start=performance.now();
    function run(now) {
      const t=reduced() ? 1 : clamp((now-start)/245);
      position(from+(to-from)*(1-(1-t)**3));
      if(t<1)frame=requestAnimationFrame(run);
      else tabStop(nearest());
    }
    run(start);
  }
  left.onclick=()=>glide(1);
  right.onclick=()=>glide(-1);
  root.onpointerdown=e=>{
    if(pointer || !e.isPrimary || e.button!==0 || e.target.closest(".draw-arrow"))return;
    cancelAnimationFrame(frame);
    dragged=false;
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY,pan};
    e.target.setPointerCapture(e.pointerId);
  };
  root.onpointermove=e=>{
    if(!pointer) {
      if(e.pointerType==="mouse" && !e.buttons)highlight(targetAt(e));
      return;
    }
    if(e.pointerId!==pointer.id)return;
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    if(!dragged && dx*dx+dy*dy<49)return;
    dragged=true;
    root.classList.add("dragging");
    highlight(null);
    if(view.min===view.max)return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>position(pointer.pan+dx));
  };
  function end(e) {
    if(!pointer || pointer.id!==e.pointerId)return;
    cancelAnimationFrame(frame);
    if(dragged) {
      if(e.type==="pointerup")position(pointer.pan+e.clientX-pointer.x);
      tabStop(nearest());
    }
    pointer=null;
    root.classList.remove("dragging");
  }
  root.onpointercancel=root.onpointerup=root.onlostpointercapture=end;
  root.onpointerleave=()=>{if(!pointer)highlight(null)};
  root.onclick=e=>{
    if(!view)return;
    const button=targetAt(e);
    if(button && !(dragged && e.detail))choose(+button.dataset.slot,e.detail===0);
  };
  root.addEventListener("wheel",e=>{
    if(pointer || e.ctrlKey || view.min===view.max)return;
    e.preventDefault();
    cancelAnimationFrame(frame);
    const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
    highlight(null);
    position(pan-delta*(e.deltaMode===1?18:e.deltaMode===2?view.w:1));
    tabStop(nearest());
  },{passive:false});
  rail.onfocusin=e=>{
    const button=box(e.target);
    if(!button || pointer)return;
    tabStop(button);highlight(button);
  };
  rail.onfocusout=()=>highlight(null);
  function step(e) {
    if(!view || !["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    e.preventDefault();
    cancelAnimationFrame(frame);
    const index=view.spines.findIndex(s=>s.i===+focus.dataset.slot);
    const at=e.key==="Home"?0:e.key==="End"?view.spines.length-1:
      clamp(index+(e.key==="ArrowRight"?1:-1),0,view.spines.length-1);
    const slot=view.spines[at],button=rail.children[at];
    position(clamp(pan,14-slot.x,view.w-14-slot.x-slot.width));
    tabStop(button);
    button.focus({preventScroll:true});
    highlight(button);
  }
  function leave() {
    cancelAnimationFrame(frame);
    pointer=null;hot=null;focus=null;view=null;
    root.classList.remove("dragging","point");
    rail.replaceChildren();
  }
  function show(geometry,items,offset,current,keyboard) {
    leave();
    view=geometry;
    left.hidden=right.hidden=view.min===view.max;
    root.classList.toggle("scrollable",!left.hidden);
    for(const s of view.spines) {
      const button=document.createElement("button");
      button.className="draw-spine";
      button.type="button";button.tabIndex=-1;
      button.dataset.slot=s.i;
      button.setAttribute("aria-label","取出「"+items[s.i].name+"」");
      Object.assign(button.style,{left:s.x+"px",top:s.y+"px",width:s.width+"px",height:s.height+"px"});
      rail.append(button);
    }
    position(offset);
    const target=view.spines.find(s=>s.i===current);
    const inView=target.x+pan>=0 && target.x+target.width+pan<=view.w;
    tabStop(inView ? rail.querySelector('[data-slot="'+current+'"]') : nearest());
    preview(null,!left.hidden);
    if(keyboard)focus.focus({preventScroll:true});
  }
  return {show,leave,step};
}
