// Let the text and the ordinary thumbnails paint first. Larger images are only
// useful for the visible display cases and the selected game, never the index.
const configElement = document.getElementById("config");
const cfg = configElement.data ?? JSON.parse(configElement.textContent);
const {urls} = cfg;
const packs = new Map(), visible = new Set(), upgraded = new WeakSet();
let waiting, busy = 0;
function allowed() {
  const net = navigator.connection;
  return (cfg.largeCovers ?? !!urls["large-0"]) && !net?.saveData && !/2g|3g/.test(net?.effectiveType) && !(net?.downlink < 5) &&
    document.documentElement.dataset.index === "full" && !document.hidden &&
    matchMedia("(min-width:901px)").matches;
}
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.intersectionRatio >= 0.45) visible.add(entry.target);
    else visible.delete(entry.target);
  }
  schedule();
}, {threshold:0.45});

function schedule() {
  clearTimeout(waiting);
  waiting = setTimeout(loadNext,450);
}
async function enhance(button) {
  const id = button.closest("[data-id]").dataset.id;
  const image = button.querySelector("img");
  if (!image || upgraded.has(image)) return;
  upgraded.add(image);
  if (configElement.ensureUrlMap) {
    try { await configElement.ensureUrlMap(); } catch {}
  }
  const path = (configElement.data?.urls ?? urls)["large-" + button.dataset.pack];
  if (!path) { upgraded.delete(image); return; }
  if (!packs.has(path)) packs.set(path,fetch(path,{priority:"low"}).then(r => r.json()));
  const source = (await packs.get(path))[id];
  if (!source?.startsWith("https://cf.geekdo-images.com/")) return;
  if (!visible.has(button) || !allowed()) {
    upgraded.delete(image);
    return;
  }
  const large = new Image();
  large.referrerPolicy = "no-referrer";
  large.fetchPriority = "low";
  large.alt = "";
  large.decoding = "async";
  large.src = source;
  await large.decode();
  if (!image.isConnected || !visible.has(button)) {
    upgraded.delete(image);
    return;
  }
  large.classList.add("sharp");
  upgraded.add(large);
  image.replaceWith(large);
}
function loadNext() {
  if (!allowed() || busy >= 2) return;
  for (const button of visible) {
    const img = button.querySelector("img");
    if (!button.isConnected || !img?.naturalWidth || upgraded.has(img) || img.clientWidth < 157) continue;
    busy++;
    enhance(button).catch(()=>{}).finally(()=>{busy--;loadNext()});
    if (busy >= 2) break;
  }
}
export function observeLargeCovers() {
  observer.disconnect();
  visible.clear();
  clearTimeout(waiting);
  if (!allowed()) return;
  const key = document.documentElement.dataset.variant;
  const root = key === "D" ? "#reader" : key === "E" || key === "C" ? "#results" : null;
  if (!root) return;
  for (const button of document.querySelectorAll(root + " .cover[data-pack]")) observer.observe(button);
}
document.addEventListener("visibilitychange", observeLargeCovers);
document.addEventListener("load", event => {
  if (visible.has(event.target.parentElement) && !event.target.classList.contains("sharp")) schedule();
},true);
