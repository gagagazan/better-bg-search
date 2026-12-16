// Loaded on demand, in parallel with choosing an eligible game.
import {animationTime,createScene,handTiming,timing} from "./draw-scene.js";
import {prepare,loadCover,releaseCover} from "./draw-box.js";
import {shelfControls} from "./draw-controls.js";
import {escape, icon, number} from "./render.js";

const motionKey = "bg-shelf-motion";
const soundIcon = '<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/><path class="loud" d="M16 8q4 4 0 8m3-11q7 7 0 14"/><path class="quiet" d="m16 10 5 5m0-5-5 5"/></svg>';
const replayIcon = '<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="M4 5v6h6M4.5 11a8 8 0 1 1 1.8 6"/></svg>';
const chevron = '<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const shelfIcon = '<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="M3 20h18M5 16V5h4v11m4 0V4m3 2 3 10"/></svg>';
const range = (lo,hi,unit) => !hi ? "" : (!lo || lo===hi ? hi : lo+"–"+hi)+" "+unit;
function label(row) {
  const title = row.display || row.name;
  const meta = [range(row.minPlayers,row.maxPlayers,"人"),range(row.minTime,row.time,"分钟"),
    row.weight ? "重度 "+row.weight.toFixed(2) : "",row.average ? "BGG "+row.average.toFixed(2) : ""];
  return '<h2 id="draw-title" title="'+escape(title)+'">'+escape(title)+'</h2>' +
    (row.name===title ? "" : '<p class="original">'+escape(row.name)+'</p>') +
    '<p class="spec">'+meta.filter(Boolean).map(x=>'<span>'+x+'</span>').join("")+'</p>';
}

// Very short paper / wood contact sounds, only after the speaker is enabled.
// No media files, background loop, autoplay or stored preference.
function foley() {
  let audio;
  function tap(kind="tick") {
    if (audio?.state !== "running") return;
    const time=audio.currentTime;
    const knock = kind==="land", slide = kind==="slide";
    const length=knock? .21:slide? .32:.058;
    const g=audio.createGain();
    g.gain.setValueAtTime(.00001,time);
    g.gain.exponentialRampToValueAtTime(knock? .19:slide? .082:.064,time+(slide? .08:.003));
    g.gain.exponentialRampToValueAtTime(.00001,time+length);
    g.connect(audio.destination);
    const note=audio.createOscillator();
    note.type=knock?"sine":"triangle";
    note.frequency.setValueAtTime(knock?148:slide?94:610,time);
    note.frequency.exponentialRampToValueAtTime(knock?47:slide?160:210,time+length*.82);
    note.connect(g);note.start();note.stop(time+length);
    const data=audio.createBuffer(1,Math.ceil(length*audio.sampleRate),audio.sampleRate);
    const samples=data.getChannelData(0);
    for(let i=0;i<samples.length;i++) samples[i]=(Math.random()-.5)*(slide?2.2:1.2);
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter();
    source.buffer=data;filter.type="lowpass";filter.frequency.value=knock?830:slide?2650:4300;
    source.connect(filter);filter.connect(g);source.start();
  }
  return {
    tap,
    async set(on) {
      if(!on) return audio?.suspend();
      audio ??= new AudioContext();
      await audio.resume();tap();
    },
  };
}

export function createPicker({coverURL,showModal,showDetail,again,resolve}) {
  const style=document.createElement("style");
  style.textContent=drawCSS;document.head.append(style);
  const dialog=document.createElement("dialog");
  dialog.id="draw";
  dialog.setAttribute("aria-label","随机一款");
  dialog.innerHTML='<div class="draw-card">'+
    '<div class="draw-stage"><div class="draw-art" aria-hidden="true"></div>'+
    '<div class="draw-choices" role="group" aria-label="书架">'+
      '<div class="draw-rail"></div>'+
      '<button class="draw-arrow draw-left" aria-label="向左浏览书架">'+chevron+'</button>'+
      '<button class="draw-arrow draw-right" aria-label="向右浏览书架">'+chevron+'</button></div>'+
    '<div class="draw-header"><strong>BBGS</strong><span>随机一款</span>'+
    '<button class="draw-motion">关闭动画</button>'+
    '<button class="draw-sound" aria-pressed="false" title="开启音效" aria-label="开启音效">'+soundIcon+'</button>'+
    '<button class="draw-close" title="关闭" aria-label="关闭">'+icon("close")+'</button></div>'+
    '<button class="draw-return">'+shelfIcon+'放回书架</button>'+
    '<button class="draw-replay" title="重播本次抽选">'+replayIcon+'重播</button></div>'+
    '<section class="draw-caption">'+
      '<div class="draw-busy">'+
      '<span class="draw-count"></span><button class="draw-skip">跳过动画'+chevron+'</button></div>'+
      '<div class="draw-copy" aria-live="polite"></div>'+
      '<div class="draw-browse-copy"><h2></h2><p></p></div>'+
      '<div class="draw-actions"><button class="draw-details">查看详情</button>'+
        '<button class="draw-another">'+icon("shuffle")+'再抽一款</button></div>'+
    '</section></div>';
  document.body.append(dialog);
  const el = sel =>dialog.querySelector(sel);
  const art=el(".draw-art"),mute=el(".draw-sound"),copy=el(".draw-copy"),more=el(".draw-another");
  const sounds=foley(), shutter=el(".draw-skip"),replay=el(".draw-replay");
  const motionButton=el(".draw-motion");
  const back=el(".draw-return"),details=el(".draw-details"),choices=el(".draw-choices");
  const browseTitle=el(".draw-browse-copy h2"),hint=el(".draw-browse-copy p");
  let frame,scene,items,amount,waiting,loading,pointer,motion,width,height;
  let active=0,pan=0,manual=false,lastFrame=0,elapsed=0,duration=0,focusAfter=false;
  const phase=()=>dialog.dataset.phase;
  // Replaying a single draw never changes the shelf's own preference.
  let motionEnabled=true;
  try { motionEnabled=localStorage.getItem(motionKey)!=="off"; } catch {}
  const controls=shelfControls(choices,{
    reduced:()=>!motionEnabled,choose,
    hit:(x,y)=>scene.hit(x,y),
    move(x){pan=x;scene.browse(x)},
    preview(i,scrollable){
      browseTitle.textContent=i==null ? "选一盒" : items[i].name;
      hint.textContent="架上 "+items.length+" 款"+(scrollable?" · 左右拖动浏览":"");
    }
  });
  function stop() {
    cancelAnimationFrame(frame);
    controls.leave();
    scene?.dispose();scene=null;pointer=null;loading=null;
  }
  function render(ms) {
    const previous=elapsed;
    elapsed=ms;
    const t=Math.min(1,ms/duration);
    if(phase()==="returning") {
      scene.pick(pan,1-t**.76);
      return;
    }
    if(manual) {
      scene.pick(pan,t);
      if(previous<duration*handTiming.contact && t>=handTiming.contact && ms-previous<100)sounds.tap("land");
      return;
    }
    scene.at(ms);
  }
  function showShelf(keyboard) {
    dialog.dataset.phase="browse";
    controls.show(scene.shelf(),items,pan,active,keyboard);
  }
  function finish(focus=false) {
    if(!scene || phase()==="result" || phase()==="browse")return;
    cancelAnimationFrame(frame);
    if(phase()==="returning")return showShelf(focus || focusAfter);
    render(duration);
    dialog.dataset.phase="result";
    if(focus || focusAfter || document.activeElement===shutter) {
      (manual ? back : more.hidden ? details : more).focus({preventScroll:true});
    }
  }
  function tick(now) {
    if(!dialog.open || !scene)return;
    const ms=animationTime(phase(),elapsed,now-lastFrame);
    lastFrame=now;
    if(ms>=duration)return finish();
    render(ms);
    frame=requestAnimationFrame(tick);
  }
  function redraw() {
    if(phase()==="browse")showShelf(choices.contains(document.activeElement));
    else render(elapsed);
  }
  function resize() {
    if(!dialog.open || !items || !art.offsetWidth)return;
    const w=art.clientWidth,h=art.clientHeight;
    if(scene && w===width && h===height)return;
    if(scene)pan*=h/height;
    width=w;height=h;
    scene?.dispose();
    scene=createScene(art,items,width,height,sounds.tap,motion,active,redraw);
    const view=scene.shelf();
    pan=Math.max(view.min,Math.min(view.max,pan));
    redraw();
  }
  if (typeof ResizeObserver === "undefined") window.addEventListener("resize",resize);
  else new ResizeObserver(resize).observe(art);
  function playPhase(next,length,keyboard=false,explicit=false) {
    cancelAnimationFrame(frame);
    pointer=null;
    duration=length;elapsed=0;focusAfter=keyboard;
    dialog.dataset.phase=next;
    dialog.focus({preventScroll:true});
    if(!scene)resize();
    else render(0);
    if(!explicit && !motionEnabled)return finish();
    if(next!=="playing")sounds.tap("slide");
    frame=requestAnimationFrame(now=>{lastFrame=now;tick(now)});
  }
  function animate(quick=false,explicit=false) {
    stop();
    active=0;pan=0;manual=false;
    delete dialog.dataset.manual;
    el(".draw-count").textContent=amount===1?"只有一款符合条件":"从 "+number(amount)+" 款里抽一盒";
    copy.innerHTML=label(items[0].row);
    motion=timing(amount,quick);
    if(!dialog.open)showModal(dialog);
    playPhase("playing",motion.total,false,explicit);
  }
  async function choose(i,keyboard) {
    if(phase()!=="browse" || loading || waiting || !items?.[i])return;
    const item=items[i];
    if(item.row.pack==null) {
      loading=item;
      const [row]=await resolve([item.row.id]);
      if(loading!==item || phase()!=="browse")return;
      loading=null;
      if(row?.id!==item.row.id) {
        hint.textContent="暂时无法读取这款游戏，请重试";
        return;
      }
      // Keep the edition matched by the current size filter.
      if(item.row.box)row.box=item.row.box;
      item.row=row;
    }
    controls.leave();
    if(i!==active)releaseCover(items[active]);
    active=i;manual=true;
    dialog.dataset.manual="";
    copy.innerHTML=label(item.row);
    dialog.dataset.phase="taking";
    elapsed=0;
    scene.select(i);
    loadCover(item,coverURL);
    playPhase("taking",handTiming.total,keyboard);
  }
  back.onclick=e=>{
    if(phase()!=="result" || waiting)return;
    browseTitle.textContent="选一盒";
    hint.textContent="架上 "+items.length+" 款";
    playPhase("returning",520,e.detail===0);
  };
  dialog.addEventListener("keydown",e=>{
    if(e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.target.closest("input,textarea,[contenteditable]"))return;
    if(phase()==="browse")return controls.step(e);
    if(e.key===" " && phase()!=="result" && !e.target.closest("button")){
      e.preventDefault();finish(true);
    }
  });
  const close=()=>{
    stop();dialog.close();art.replaceChildren();
    if(items)releaseCover(items[active]);
    items=null;waiting=null;
  };
  el(".draw-close").onclick=close;
  dialog.addEventListener("cancel",e=>{e.preventDefault();close()});
  dialog.onclick=e=>{if(e.target===dialog)close()};
  window.addEventListener("hashchange",()=>{if(dialog.open)close()});
  shutter.onclick=()=>finish(true);
  details.onclick=()=>{
    if(phase()!=="result" || waiting)return;
    const row=items[active].row;
    close();showDetail(row,amount>1);
  };
  function replayCurrent(e) {
    if(waiting || phase()!=="result")return;
    if(manual)playPhase("taking",handTiming.total,e.detail===0,true);
    else animate(false,true);
  }
  replay.onclick=replayCurrent;
  function syncMotion() {
    motionButton.textContent=motionEnabled ? "关闭动画" : "开启动画";
    dialog.toggleAttribute("data-still",!motionEnabled);
  }
  motionButton.onclick=e=>{
    motionEnabled=!motionEnabled;
    try { localStorage.setItem(motionKey,motionEnabled ? "on" : "off"); } catch {}
    syncMotion();
    if(motionEnabled)replayCurrent(e);
    else finish();
  };
  syncMotion();
  more.onclick=()=>{
    if(!["result","browse"].includes(phase()) || waiting || loading || amount<2)return;
    waiting=items[active].row.id;more.disabled=true;again(waiting);
  };
  if(!window.AudioContext) mute.hidden=true;
  mute.onclick=async()=>{
    const on=mute.getAttribute("aria-pressed")!=="true";
    try {
      await sounds.set(on);
      mute.setAttribute("aria-pressed",String(on));
      mute.title=on?"关闭音效":"开启音效";mute.setAttribute("aria-label",mute.title);
    } catch {mute.hidden=true;}
  };
  art.onclick=e=>{
    // Removing the spines exposes the skip surface under a second tap.
    if(phase()==="taking" && (e.detail>1 || elapsed<300))return;
    finish();
  };
  art.onpointerdown=e=>{
    if(phase()!=="result" || !scene) return;
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY};
    art.setPointerCapture(e.pointerId);
  };
  art.onpointermove=e=>{
    if(phase()!=="result" || !scene || e.pointerId!==pointer?.id) return;
    scene.turn((e.clientX-pointer.x)/width,(e.clientY-pointer.y)/height);
  };
  art.onpointercancel=art.onlostpointercapture=art.onpointerup=()=>{
    if(pointer && scene && phase()==="result") scene.turn(0,0,true,!motionEnabled);
    pointer=null;
  };
  return {
    close,
    isWaiting:id=>dialog.open && waiting===id,
    async refreshBoxes() {
      const shelf=items;
      const missing=shelf?.filter(it=>it.row.waitingForBoxes);
      if(!missing?.length)return;
      const rows=await resolve(missing.map(it=>it.row.id));
      if(shelf!==items || !rows.length)return;
      const byID=new Map(rows.map(row=>[row.id,row]));
      for(const it of missing)if(byID.has(it.row.id))it.row=byID.get(it.row.id);
      scene?.refresh();
    },
    play(pool,count) {
      const quick=!!waiting;
      waiting=null;more.disabled=false;amount=count;
      if(items)releaseCover(items[active]);
      more.hidden=count<=1;
      back.hidden=pool.length<2;
      items=prepare(pool,coverURL);
      animate(quick);
    },
  };
}
