const css = ".relations {grid-column:1/-1;margin-top:12px;font:400 14px/1.5 var(--ui);color:var(--text);min-width:0}\n.relations .play-mode {color:var(--text);font-size:14px}\n.relations h4 {margin:15px 0 4px;color:var(--sub);font:600 13px/1.5 var(--ui)}\n.relations p {margin:4px 0;color:var(--sub);font:400 13px/1.5 var(--ui)}\n.relations p:empty {display:none}\n.relations button,.relation-back {min-height:40px;color:var(--accent);font:500 14px/1.4 var(--ui)}\n.relations [data-related]:not([hidden]) {display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:10px;align-items:center;padding:7px 4px;width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;color:var(--text)}\n.relations [data-related]:hover {background:var(--tint);color:var(--accent)}\n.relations small {display:block;color:var(--muted);font:400 12px/1.5 var(--ui)}\n.relations [aria-hidden] {font-size:20px;color:var(--accent)}\n.relations [data-more] {width:100%}\n.relation-back {grid-column:1/-1;justify-self:start}\n";
import {escape} from "./render.js";

const style = document.createElement("style");
style.textContent = css;
document.head.append(style);

const requests = new Map();
const limit = 5;

function group(title, rows, index, expanded) {
  if (!rows.length) return "";
  const more = rows.length - limit;
  const open = expanded?.includes(index);
  const buttons = rows.map(([id,name,display,year],i) =>
    `<button type="button" data-related="${id}" ${i >= limit && !open ? "hidden" : ""}>
      <span>${escape(display || name)}${display && display !== name ? '<small lang="en">' + escape(name) + '</small>' : ""}</span>
      <small>${escape(year || "—")}</small><span aria-hidden="true">›</span></button>`).join("");
  return `<div class="relation-group"><h4>${title} · ${rows.length}</h4>${buttons}
    ${more > 0 ? `<button type="button" data-more="${index}" aria-expanded="${!!open}">${open ? "收起" : "再显示 " + more + " 款"}</button>` : ""}</div>`;
}

export async function mount(slot,row,url,{fetchData,shelfRows,resolve,showDetail}) {
  if (!requests.has(url)) requests.set(url,fetchData(url).then(r => r.json()).catch(error => {
    requests.delete(url);
    throw error;
  }));
  const groups = (await requests.get(url))[row.id];
  if (!slot.isConnected) return;
  if (!groups) {
    if (slot.dataset.requested) slot.textContent = "暂无关联游戏记录。";
    else slot.remove();
    return;
  }
  const [parents,children,peers,mode] = groups;
  const bases = parents.filter(r => r[4] === 0);
  const upstream = parents.filter(r => r[4] === 1);
  const unknown = parents.filter(r => r[4] == null);
  const dialog = slot.closest("dialog");
  const saved = dialog && history.state?.bbgsPosition;
  // Integration links alone say nothing about standalone play.
  const play = row.id === 366161 ? "亚洲篇可供 1–2 人独立游玩。6–7 人模式需搭配《展翅翱翔》本体。"
    : [290448,300580,461932].includes(row.id) ? "需搭配《展翅翱翔》本体或《亚洲篇》游玩。"
    : mode === "standalone" ? "BGG 简介注明可独立游玩。"
    : mode === "requires" ? "BGG 简介注明不能独立游玩，需搭配本体。"
    : row.expansion && bases.length ? "BGG 将此条目标为扩展，通常需搭配本体游玩。"
    : row.expansion ? "BGG 将此条目标为扩展，能否独立游玩请查阅规则书。" : "";
  const counts = [children.length && children.length + " 款扩展",peers.length && peers.length + " 款可合玩"].filter(Boolean);
  const list = [["扩展",children],["可合玩",peers]].map(([title,rows],i) => group(title,rows,i+3,saved?.expanded)).join("");
  slot.innerHTML = (play ? '<p class="play-mode">' + play + '</p>' : "") +
    (parents.length > 1 || upstream.length ? '<p>关联条目不一定都需要，具体搭配以规则书为准。</p>' : "") +
    [["关联本体",bases],["关联的前置扩展",upstream],["其他关联条目",unknown]]
      .map(([title,rows],i) => group(title,rows,i,saved?.expanded)).join("") +
    (list ? `<details class="detail-fold" ${saved?.open ? "open" : ""}><summary>本体与扩展<small>${counts.join(" · ")}</small></summary>${list}</details>` : "") +
    '<p role="status"></p>';
  const status = slot.querySelector('[role="status"]');
  if (saved) {
    if (saved.bilingual) dialog.querySelector(".tag-language")?.setAttribute("aria-pressed","true");
    if (saved.info) dialog.querySelector(".info-fold").open = true;
    slot.querySelector('[data-related="'+saved.target+'"]')?.focus({preventScroll:true});
    dialog.querySelector("#item").scrollTop = saved.item;
    dialog.scrollTop = saved.dialog;
  }
  slot.onclick = async event => {
    const button = event.target.closest("button");
    if (!button || slot.ariaBusy === "true") return;
    if (button.hasAttribute("data-more")) {
      const items = [...button.parentNode.querySelectorAll("[data-related]")].slice(limit);
      const open = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded",open);
      button.textContent = open ? "收起" : "再显示 " + items.length + " 款";
      for (const item of items) item.hidden = !open;
      return;
    }
    const id = +button.dataset.related;
    const shelf = groups.slice(0,3).flat().find(r => r[0] === id)[5];
    const point = history.state;
    slot.ariaBusy = "true";
    status.textContent = "正在打开详情…";
    try {
      const local = document.documentElement.dataset.index === "full";
      const next = local || shelf == null ? (await resolve([id],true))[0]
        : (await shelfRows(shelf))?.find(r => r.id === id);
      if (!next) throw new Error();
      status.textContent = "";
      if (!slot.isConnected || (dialog && !dialog.open) || history.state !== point) return;
      if (dialog) {
        const expanded = [...slot.querySelectorAll('[data-more][aria-expanded=true]')].map(b => +b.dataset.more);
        const bbgsPosition = {target:id,expanded,open:slot.querySelector("details")?.open,
          bilingual:!!dialog.querySelector('.tag-language[aria-pressed="true"]'),info:dialog.querySelector(".info-fold").open,
          item:dialog.querySelector("#item").scrollTop,dialog:dialog.scrollTop};
        history.replaceState({...point,bbgsPosition},"");
        history.pushState({...point,bbgsPosition:null,bbgsDetail:id,bbgsDepth:(point.bbgsDepth || 0)+1},"");
      }
      showDetail(next,false,!!dialog);
    } catch {
      status.textContent = "详情加载失败，请再次点击游戏重试。";
    } finally {
      slot.ariaBusy = "false";
    }
  };
}
