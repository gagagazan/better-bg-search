import {unpackDetails} from "../web/engine.js";

// Shared between Playwright and the physical-device page. The only injected
// code is install(), which must not capture any variables from this module.
export function stats(values) {
  values.sort((a,b) => a - b);
  const n = values.length;
  return {n, median:+((values[Math.floor((n-1)/2)] + values[Math.floor(n/2)])/2).toFixed(1),
    p95:+values[Math.ceil(n*.95)-1].toFixed(1)};
}

export function install() {
  let started = 0, last = null, first = false;
  window.probe = {};
  document.addEventListener("input", e => {
    if (e.target.id === "query") started = performance.now();
  }, true);
  const afterPaint = fn => requestAnimationFrame(() => requestAnimationFrame(fn));
  new MutationObserver(() => {
    const list = document.getElementById("results");
    if (!list) return;
    if (!first && !document.documentElement.hasAttribute("data-wait") && list.firstElementChild?.querySelector("h2")) {
      first = true;
      afterPaint(() => { window.probe.first = performance.now(); });
    }
    if (document.documentElement.dataset.index === "full" && !window.probe.full) window.probe.full = performance.now();
    if (document.documentElement.dataset.boxes === "ready" && !window.probe.boxes) window.probe.boxes = performance.now();
    if (list.getAttribute("aria-busy") !== "false" || !list.dataset.sequence || last === list.dataset.sequence) return;
    last = list.dataset.sequence;
    const seq = +last, time = started;
    afterPaint(() => {
      const elapsed = performance.now() - time;
      window.probe.result = {seq, elapsed, count:Number(document.querySelector("#count b").textContent.replaceAll(",", "")),
        unknown:Number(list.dataset.unknown),
        ids:[...list.children].slice(0,20).map(node => +node.dataset.id)};
    });
  }).observe(document, {childList:true, attributes:true, subtree:true});
}

// Same six transitions as the live profile in benchmark/web.mjs, starting
// and ending each cycle with the recommended two-player, 60-minute query.
const steps = [
  ["推荐人数",60,true], ["最佳人数",60,true], ["最佳人数",90,true],
  ["最佳人数",90,false], ["推荐人数",90,false], ["推荐人数",60,false],
];
export function reference(top, rest, played) {
  if (rest.extra) rest = {...rest,extra:unpackDetails(rest.extra,rest.id.length)};
  // Independent oracle. A known negative beats a missing duration, player
  // vote or expansion flag. Untagged IDs are known negatives for @已玩.
  return steps.map(([field,time,exclude]) => {
    const q = (played ? "@已玩 " : "") + field + ":2 时长<=" + time + (exclude ? " !扩展" : "");
    let count = 0, unknown = 0;
    const ids = [];
    for (const part of [top,rest]) {
      const columns = part.extra ?? part;
      const votes = field === "推荐人数" ? columns.recommended : columns.best;
      let next = 0;
      for (let i = 0; i < part.id.length; i++) {
        const id = part.id[i];
        const slot = part.extra ? (part.extra.rows[next] === i ? next++ : -1) : i;
        if (played && !played.has(id)) continue;
        if (exclude && part.expansion[i] === 1) continue;
        const max = columns.time?.[slot], ranges = votes?.[slot];
        if (max != null && max > time) continue;
        if (columns.minPlayers?.[slot] > 2 || (columns.maxPlayers?.[slot] ?? Infinity) < 2) continue;
        if (ranges && !ranges.some((lo,j) => j % 2 === 0 && lo <= 2 && (ranges[j+1] ?? Infinity) >= 2)) continue;
        if (max == null || !ranges || (exclude && part.expansion[i] == null)) {
          unknown++;
          continue;
        }
        count++;
        if (ids.length < 24) ids.push(id);
      }
    }
    return {q,count,unknown,ids};
  });
}
