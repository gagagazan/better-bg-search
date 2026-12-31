// A uniform slot across the entire catalog keeps small and large shelves fair.
export function locateShelf(sizes, slot) {
  for (let group = 0; group < sizes.length; group++) {
    if (slot < sizes[group]) return {group,index:slot};
    slot -= sizes[group];
  }
  throw new RangeError("抽取位置超出书架范围");
}

export function unpackShelf(columns) {
  if (!Array.isArray(columns?.id)) return;
  const rows = columns.id.map(() => ({}));
  for (const [key,values] of Object.entries(columns)) {
    if (key === "__proto__" || !values || typeof values !== "object") return;
    for (let i = 0; i < rows.length; i++) {
      if (values[i] !== undefined) rows[i][key] = values[i];
    }
  }
  return rows;
}

import {normalizeSyntax as normalizeSearch} from "./query.js";
// A selection belongs to one search/detail context. An autocomplete request
// also ends on blur. A retry keeps the selection, not the old network request.
export class CreditRequests {
  serial = 0;
  edit = null;
  options = null;

  start(kind,query,payload) {
    this.cancel();
    this[kind] = {...payload,query,request:++this.serial};
  }

  take(kind,request,query) {
    const job = this[kind];
    if (!job || job.request !== request) return null;
    this[kind] = null;
    return job.query === query ? job : null;
  }

  blur() {
    this.options = null;
  }

  cancel() {
    const editing = !!this.edit;
    this.edit = this.options = null;
    return editing;
  }
}

// History writes share a browser quota. Preserve an unflushed edit on its
// search entry when navigating to a share, and never overwrite an open detail.
export function searchNavigation(getState,orders,defaultOrder) {
  let timer, pendingMethod = null, serial = history.state?.bbgsSearch || 0;
  let lastEntry = history.state?.bbgsSearch ?? 0, provisional = 0, shareFallback;
  const deferred = new Map(), writes = [];
  const home = () => location.pathname + location.search;
  const sharing = () => location.hash.startsWith("#s=");

  function read() {
    const params = new URLSearchParams(location.hash.slice(1));
    const sort = params.get("sort"), page = Number(params.get("page"));
    return {q:normalizeSearch(params.get("q") || ""),sort:orders.has(sort) ? sort : defaultOrder,
      page:Number.isSafeInteger(page) && page > 0 ? page : 1};
  }
  function url() {
    const {q,sort,page} = getState();
    const params = new URLSearchParams();
    if (q) params.set("q",q);
    if (sort !== defaultOrder) params.set("sort",sort);
    if (page > 1) params.set("page",page);
    return home() + (params.size ? "#" + params : "");
  }
  function write(method,point,target) {
    try {
      history[method](point,"",target);
      return true;
    } catch (error) {
      if (error.name !== "SecurityError") throw error;
      return false;
    }
  }
  function clearTimer() {
    clearTimeout(timer);
    timer = null;
  }
  function sync(flush = false,retries = 0) {
    clearTimer();
    if (!pendingMethod && (sharing() || history.state?.bbgsDetail)) return;
    const entry = history.state?.bbgsSearch;
    if (entry != null) lastEntry = entry;
    const target = url();
    if (!pendingMethod && target === home()+location.hash) {
      deferred.delete(lastEntry);
      return;
    }
    const now = performance.now();
    while (writes.length && writes[0] <= now-1000) writes.shift();
    deferred.set(lastEntry,{...getState()});
    if (!flush && writes.length >= 6) {
      timer = setTimeout(() => sync(true),180);
      return;
    }
    writes.push(now);
    if (write(pendingMethod || "replaceState",{bbgsSearch:entry || ++serial},target)) {
      pendingMethod = null;
      deferred.delete(lastEntry);
      lastEntry = history.state?.bbgsSearch;
    } else {
      const delay = retries < 4 ? 1000 * 2**retries : 2000;
      timer = setTimeout(() => sync(true,retries < 4 ? retries+1 : retries),delay);
    }
  }
  function flushPending() {
    if (pendingMethod || timer != null || deferred.has(lastEntry)) sync(true);
  }
  function openDetail(id) {
    const point = {bbgsScroll:window.scrollY,bbgsFocus:id};
    if (activeDetail()) return write("replaceState",{...point,bbgsDetail:id});
    if (pendingMethod && sharing()) {
      sync(true);
      if (pendingMethod) return false;
    }
    const entry = history.state?.bbgsSearch;
    if (entry != null) lastEntry = entry;
    // A failed write leaves the old search entry and its retry intact.
    if (!write("replaceState",point,sharing() ? undefined : url())) return false;
    clearTimer();
    pendingMethod = null;
    deferred.delete(lastEntry);
    return write("pushState",{...point,bbgsDetail:id});
  }
  function openRelated(parent,id,bbgsPosition) {
    // The parent dialog may have opened while history writes were throttled.
    if (activeDetail() !== parent && !openDetail(parent)) return false;
    const point = history.state;
    return write("replaceState",{...point,bbgsPosition}) &&
      write("pushState",{...point,bbgsPosition:null,bbgsDetail:id,bbgsDepth:(point.bbgsDepth || 0)+1});
  }
  // A selection converts the detail entry to a search. Until replaceState
  // succeeds the old history marker must not make the close handler go back.
  function activeDetail() {
    return !pendingMethod && history.state?.bbgsDetail;
  }
  function consumeDetail() {
    if (history.state?.bbgsDetail) pendingMethod = "replaceState";
  }
  function leaveShare() {
    // Reuse a shared detail, but keep the share itself reachable via Back.
    pendingMethod = history.state?.bbgsDetail ? "replaceState" : "pushState";
  }
  function closeShare() {
    pendingMethod = "replaceState";
    sync(true);
  }
  function stop() {
    shareFallback = deferred.get(lastEntry);
    lastEntry = history.state?.bbgsSearch ?? --provisional;
    clearTimer();
    pendingMethod = null;
  }
  function pending() {
    const entry = history.state?.bbgsSearch;
    if (entry != null) return deferred.get(entry);
    return sharing() ? shareFallback : undefined;
  }
  return {read,sync,flushPending,openDetail,openRelated,leaveShare,closeShare,consumeDetail,activeDetail,stop,pending};
}

import {pollBreakdown, boxInfo, cards, coverage, creditInfo, details, escape, number} from "./render.js";
import {changeLanguageMode, filterLabel, rangeSuggestions, summaries, insertSuggestion, menu, orders, selectedFilters, suggestions, tagList, toggleTag, editCredit, toggleToken, removeCondition, unfinishedCredit} from "./filters.js";
import {creditRoles, personalWord, needsCredits, normalizeSyntax} from "./query.js";
import {appearance, bookDetail} from "./appearance.js";
// Only this bridge runs on a fresh search page. The editor, database, image
// renderer and QR encoder load independently on their first use.
import {personalField} from "./query.js";

export function usesPersonal(q) {
  if (!/[@:=]/.test(q)) return false;
  // A quoted title or e-mail address isn't a private filter.
  const outside = q.replace(/"[^"]*(?:"|$)/g, '"');
  if (/(?:^|[\s(!|])@/.test(outside)) return true;
  // Use the parser's own field lookup, including traditional and mixed forms.
  for (const match of outside.matchAll(/(?:^|[\s(!|])([\p{Letter}]+)\s*(?:!=|[:=])/gu))
    if (personalField(match[1])) return true;
  return false;
}

export function attachLibrary(app) {
  const root = document.documentElement;
  const get = id => document.getElementById(id);
  const mine = get("mine"), jobs = new Map();
  let labels = [], saved, memberships, vault, editor, instance, ticket = 0, pairs;

  // Cached cards can come back after a membership or palette edit.
  const drawn = new WeakMap();
  function paint(target, lists, compact) {
    const previous = drawn.get(target);
    if (previous?.lists === lists) return;
    const shown = compact ? lists?.filter(list => list.color) : lists;
    if (!shown?.length) {
      if (compact) previous?.bar.remove();
      else target.replaceChildren();
      drawn.delete(target);
      return;
    }
    let bar = target;
    if (compact) {
      bar = previous?.bar ?? document.createElement("div");
      if (!previous) {
        bar.className = "personal-summary";
        target.closest(".record").querySelector(".titles").append(bar);
      }
    }
    drawn.set(target,{lists,bar});
    bar.replaceChildren();
    const limit = compact ? 2 : shown.length;
    for (const {title,color} of shown.slice(0,limit)) {
      const button = document.createElement("button");
      button.dataset.personalFilter = title;
      button.dataset.tone = color ?? "auto";
      button.title = "检索清单「" + title + "」";
      button.textContent = (compact ? "" : "@") + title;
      bar.append(button);
    }
    if (shown.length > limit) {
      const more = document.createElement("button");
      more.dataset.open = "";
      more.textContent = "+" + (shown.length - limit);
      more.setAttribute("aria-label","查看所属的全部 " + lists.length + " 份清单");
      more.title = shown.slice(limit).map(list => list.title).join("、");
      bar.append(more);
    }
  }

  function decorate(scope) {
    if (!saved) return;
    for (const button of scope.querySelectorAll(".quick")) {
      const id = +button.dataset.keep;
      paint(button,memberships.get(id),true);
      if (instance?.cardControls(button,id)) continue;
      const active = saved.has(id) || memberships.has(id);
      if (button.classList.contains("saved") === active) continue;
      button.classList.toggle("saved", active);
      button.querySelector("use").setAttribute("href", active ? "#i-bookmark" : "#i-plus");
    }
    for (const bar of scope.querySelectorAll("[data-personal]"))
      paint(bar,memberships.get(+bar.dataset.personal),false);
  }

  function refresh(index, changed, boards, rename) {
    const initial = !memberships;
    labels = index.labels;
    memberships = index.memberships;
    saved = new Set();
    for (const board of boards) if (board.type === "tier")
      for (const group of board.groups) for (const id of group) saved.add(id);
    if (changed) {
      // One name and ID array per list. No card colors or other board metadata.
      app.worker.postMessage({type:"personal", pairs, index:labels.map(item => [item.words[0],item.ids])});
      pairs = undefined;
      if (!initial && usesPersonal(app.query)) app.refresh(rename?.(app.query));
      app.labelsReady();
    }
    decorate(document);
  }

  function storage() {
    return vault ??= import("./vault.js").then(module => {
      if (module.personalCSS) {
        const style = document.createElement("style");
        style.textContent = module.personalCSS;
        document.head.append(style);
      }
      pairs = module.labelPairs;
      return module.openVault(refresh);
    })
      .catch(error => { vault = null; throw error; });
  }

  // Only personal filters wait for the local index. This also covers origins
  // where IndexedDB works but the localStorage presence hint was cleared.
  function prepareQuery(q) {
    if (!memberships && usesPersonal(q)) return storage();
  }

  function dispatch(id, job, force = false) {
    const part = root.dataset.index;
    if (!part || (!force && part === job.sent)) return;
    job.sent = part;
    app.worker.postMessage({type:"resolve", request:id, ids:job.ids, details:job.details});
  }
  function lookup(ids, details, onPartial) {
    if (!ids.length || app.failed) return Promise.resolve({rows:[],partial:true});
    if (!root.dataset.index) app.resumeSearch();
    return new Promise(done => {
      jobs.set(++ticket, {ids, details, done, onPartial});
      dispatch(ticket,jobs.get(ticket));
    });
  }
  async function resolve(ids, details = false, onPartial) {
    return (await lookup(ids,details,onPartial)).rows;
  }
  function ready() {
    for (const [id,job] of jobs) dispatch(id,job,true);
    if (root.dataset.index === "full") instance?.catalogReady();
  }
  function resolved({request, rows, partial}) {
    const job = jobs.get(request);
    if (!job) return;
    // Only stay pending when app.more() keeps a part in flight; a failed part
    // nobody is retrying must not hold the Promise forever.
    if (partial && rows.length < job.ids.length && !app.failed && app.more()) {
      if (rows.length) job.onPartial?.(rows);
      return;
    }
    jobs.delete(request);
    job.done({rows,partial});
  }
  function failed() {
    for (const job of jobs.values()) job.done({rows:[],partial:true});
    jobs.clear();
  }

  function release() {
    if (location.hash.startsWith("#s=")) {
      const home = location.pathname + location.search;
      const nav = window.navigation;
      const previous = nav?.entries().find(entry => entry.index === nav.currentEntry?.index - 1);
      // Reuse a known same-document home. Never back out of a direct link.
      if (previous?.sameDocument && previous.url === location.origin + home && !previous.getState()?.bbgsDetail)
        history.back();
      else app.closeShare();
    }
    app.resumeSearch();
  }
  function loadEditor() {
    return editor ??= import("./library.js").then(module =>
      instance = module.mountLibrary({...app, lookup, resolve, release, decorate, storage}))
      .catch(error => { editor = null; throw error; });
  }
  async function run(action, readOnly = false) {
    try {
      const [lib,db] = await Promise.all([loadEditor(), readOnly ? null : storage()]);
      if (db) lib.connect(db);
      await action(lib);
    } catch (error) {
      app.error(instance ? error.message : "我的桌游加载失败，请重新加载页面。");
    }
  }

  function route() {
    if (!location.hash.startsWith("#s=")) {
      instance?.leaveShare();
      return false;
    }
    const url = location.href;
    return run(lib => { if (url === location.href) return lib.readShare(url); },true);
  }
  mine.onclick = () => run(lib => lib.toggle());
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-keep],[data-personal-filter]");
    if (!button) return;
    const {keep,personalFilter} = button.dataset;
    if (personalFilter) return run(lib => lib.filter(personalFilter));
    const id = +keep;
    const title = button.closest(".record,.leaf")?.querySelector("h2")?.textContent || get("detail-title")?.textContent;
    run(lib => lib.quick(id, title));
  });
  document.addEventListener("contextmenu", event => {
    const button = event.target.closest("[data-personal-filter]");
    if (!button) return;
    event.preventDefault();
    run(lib => lib.filter(button.dataset.personalFilter,true));
  });
  document.addEventListener("dragstart", event => {
    const card = event.target.closest(".record");
    if (!card || event.target.closest("a")) return;
    event.dataTransfer.clearData();
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("application/x-bbgs-game", card.dataset.id);
  });
  mine.ondragover = event => {
    if (!event.dataTransfer.types.includes("application/x-bbgs-game")) return;
    event.preventDefault();
    mine.classList.add("over");
  };
  mine.ondragleave = () => mine.classList.remove("over");
  mine.ondrop = event => {
    const id = +event.dataTransfer.getData("application/x-bbgs-game");
    mine.classList.remove("over");
    if (!id) return;
    event.preventDefault();
    run(lib => lib.quick(id));
  };

  // The revision is only a presence hint and a cross-tab notification.
  // An unavailable localStorage must not disable an available IndexedDB.
  function restore() {
    storage().catch(() => {});
  }
  const hasCards = value => value && !value.startsWith("q:");
  try { if (hasCards(localStorage.getItem("bbgs-revision"))) restore(); }
  catch { restore(); }
  window.addEventListener("storage", e => {
    if (e.key === "bbgs-revision" && !vault && hasCards(e.newValue)) restore();
  });
  return {storage, decorate, ready, failed, resolve, resolved, route, prepareQuery,
    previewImport:async (board,signal) => (await loadEditor()).previewImport(board,signal),
    backup:() => run(lib => lib.backup()),
    leaveShare:() => instance?.leaveShare(), get labels() { return labels; }};
}


const $ = selector => document.querySelector(selector);
const html = document.documentElement;
const config = $("#config");
const configData = config.data ?? JSON.parse(config.textContent);
config.data = configData;
const {meta, urls, urlMap:urlMapUrl, thumbCovers, largeCovers, aliasCounts, shelfFiles, cardFiles = shelfFiles, creditFiles, coverBase, linkedCovers, previewHost} = configData;
const hasThumbCovers = thumbCovers ?? !!urls["thumb-0"];
const hasLargeCovers = largeCovers ?? !!urls["large-0"];
// Pack URLs live in one small hashed sidecar so the inline HTML stays small.
// Merge into the shared urls object on demand; failures can be retried.
let urlMapPromise, urlMapDone = !urlMapUrl;
function ensureUrlMap() {
  if (urlMapDone) return Promise.resolve();
  return urlMapPromise ??= download(urlMapUrl,"json","low").then(map => {
    for (const key of Object.keys(map)) {
      if (/^(?:thumb|large|poll|relation)-\d+$|^print-(?:\d+|rest)$/.test(key) && !urls[key] &&
          typeof map[key] === "string") urls[key] = map[key];
    }
    urlMapDone = true;
    config.textContent = JSON.stringify(configData).replaceAll("<","\\u003c");
  }).catch(error => {
    urlMapPromise = undefined;
    throw error;
  });
}
config.ensureUrlMap = ensureUrlMap;
// A split top arrives in two messages: head (top-head) and full top, then rest.
let headReady = false, topReady = false, restReady = !urls.rest;
function updateIndexState() {
  if (topReady && restReady) html.dataset.index = "full";
  else if (topReady) html.dataset.index = "top";
  else if (headReady) html.dataset.index = "top-head";
  else delete html.dataset.index;
}
// Returns whether a part stays in flight for ID resolution, so a later ready
// or failed event is guaranteed to settle jobs kept by library-bridge.
function moreIndex() {
  // Finish the top prefix first: missing IDs often sit in top-tail, so do not
  // pull multi-megabyte rest until top-tail arrives and IDs are still missing.
  if (!topReady && headReady) {
    if (!urls["top-tail"] || failures.has("top-tail")) return false;
    deferredPrefetch.delete("top-tail");
    load("top-tail", "high");
    return true;
  }
  if (urls.rest && !restReady && !failures.has("rest")) {
    deferredPrefetch.delete("rest");
    load("rest", "low");
    return true;
  }
  return false;
}
// Only the opened game needs detailed vote counts. Each response is shared by many IDs.
const pollRequests = new Map();
async function togglePlayerVotes(button) {
  const panel = document.getElementById(button.getAttribute("aria-controls"));
  // Hold the centered sheet at its current top through both loading and rendering.
  const dialog = button.closest("#detail");
  if (panel.hidden && dialog) {
    dialog.style.setProperty("--poll-top", dialog.getBoundingClientRect().top+"px");
  }
  panel.hidden = !panel.hidden;
  button.setAttribute("aria-expanded", String(!panel.hidden));
  if (panel.hidden) return;
  const id = Number(button.dataset.pollId);
  const body = panel.querySelector("dd");
  if (body.querySelector("table")) return;
  body.textContent = "读取中…";
  let url;
  try {
    await ensureUrlMap();
    url = urls["poll-"+id%meta.pollPacks];
    if (!url) throw new Error("投票分块缺失");
    if (!pollRequests.has(url)) pollRequests.set(url,fetchData(url).then(response => response.json()));
    const votes = (await pollRequests.get(url))[id];
    if (panel.isConnected) body.innerHTML = pollBreakdown(votes);
  } catch {
    if (url) pollRequests.delete(url);
    body.textContent = "投票详情暂时无法读取，收起后可重试";
  }
}

function searchWorker() {
  try {
    return new Worker(new URL("./worker.js", import.meta.url), {type:"module"});
  } catch {
    // Some embedded browsers refuse to create a Worker. Keep the same
    // asynchronous protocol locally so this cannot disable the entire page.
    const {port1,port2} = new MessageChannel();
    import("./worker.js").then(({receive}) => { port2.onmessage = receive; }, () => failure("worker"));
    return port1;
  }
}
const worker = searchWorker();
const input = $("#query"), results = $("#results"), popup = $("#popup"), suggest = $("#suggestions");
const randomButton = $("#random");
const defaultOrder = "rank";
let terms = {}, sequence = 0, listSequence = 0, current, composing = !!config.composing, waitingForId, waitingForBoxes, waitingForCredits;
// Rows kept on screen while a different query awaits an index. Navigation
// can use them, but totals, paging and random draws must use the new query.
let previousResults;
// A completion request ends on blur. The query's missing field survives
// detail navigation and still owns the retry action until the query changes.
const credits = new CreditRequests();
function needsCreditOptions() {
  return credits.edit || credits.options || unfinishedCredit(state.q,terms);
}
const navigation = searchNavigation(() => state,orders,defaultOrder);
let state = navigation.read();
let selected = -1, options = [], firstShown = 0, shown = 0, anchor;
let inFlight = 0, latest;
const loading = new Set(), failures = new Set();
let creditAttempt = 0;
// A stalled download must not leave a query waiting indefinitely.
const deadlines = new Map();
let workerStarted = false;
let topSent = false;
function finishLoad(part) {
  const guard = deadlines.get(part);
  if (!guard) return;
  guard.armTimer = null;
  clearTimeout(guard.timer);
  guard.controller.abort();
  deadlines.delete(part);
}
let reportIndex;
// Begin linked covers
const packs = new Map();
// End linked covers
const localPreviewHost = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)
  || /^(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(location.hostname);
const preview = hasThumbCovers && localPreviewHost;
const hasCovers = preview || linkedCovers || !!coverBase;
const library = attachLibrary({
  worker, update, toggleFilter, showDetail, showModal, coverURL, showCover, cardFiles, shelfRows, resumeSearch,
  closeShare:() => navigation.closeShare(),
  shareHost:preview && previewHost,
  get query() { return state.q; },
  get failed() { return failures.has("top") || failures.has("worker"); },
  more:moreIndex, refresh:q => q && q !== state.q && !composing ? update(q) : submit(),
  labelsReady:() => { if (document.activeElement === input) completeText(!suggest.hidden); },
  error:message => status(message),
});
const layout = appearance({
  get sort() { return state.sort; },
  get result() { return current ?? (results.inert || !results.firstElementChild ? null : previousResults); },
  get terms() { return terms; },
  showCover, decorate, related, enterDetail, large:hasCovers && hasLargeCovers,
});

function searchChanged(other) {
  return other.q !== state.q || other.page !== state.page || other.sort !== state.sort;
}

// A new detail, navigation or edit supersedes a pending credit selection.
// If the list stays visible, resume the original search to restore its state.
function enterDetail() {
  if (credits.cancel()) submit();
}

function status(message = "", action = "") {
  const notice = $("#notice");
  notice.hidden = !message;
  if (!action) {
    notice.textContent = message;
    return;
  }
  const label = action === "reload" ? "刷新页面" :
    action !== "retry" ? "清空条件" : failures.has("worker") ? "刷新页面" : "重新加载";
  // A partial result can repeat a failure between pointerdown and pointerup.
  // Replacing the pressed node would silently cancel the click in WebKit.
  let button = notice.lastElementChild;
  if (action === "retry" && button?.onclick === retry) {
    if (notice.firstChild.data !== message) notice.firstChild.data = message;
  } else {
    button = document.createElement("button");
    button.onclick = action === "retry" ? retry : action === "reload" ? () => location.reload() : () => update("");
    notice.replaceChildren(message,button);
  }
  if (button.textContent !== label) button.textContent = label;
}
function failure(part) {
  if (failures.has("worker")) return;
  finishLoad(part);
  loading.delete(part);
  failures.add(part);
  if (part === "worker") {
    clearTimeout(startupTimer);
    for (const key of deadlines.keys()) finishLoad(key);
    worker.terminate?.();
  }
  if (part === "boxes") {
    html.dataset.boxes = "failed";
    document.querySelectorAll("[data-box-for]").forEach(hydrateBox);
  } else if (part !== "credits") library.failed();
  showFailure(part);
  // Notify after failures and dataset state settle so listeners see final state.
  reportIndex?.(part,false);
}

function showFailure(part) {
  if (part === "credits" && credits.edit) {
    results.setAttribute("aria-busy","false");
    return status("署名加载失败，重试后继续筛选。","retry");
  }
  if (part === "credits" && !waitingForCredits && !needsCreditOptions()) return;
  if (part === "boxes" && !waitingForBoxes) return;
  if (!drawIntent?.early) endDraw();
  html.removeAttribute("data-wait");
  results.setAttribute("aria-busy","false");
  syncRandom();
  if (part === "credits" || part === "boxes") {
    if (part === "credits" && current?.partialCredits && current.sequence === listSequence)
      return status("只显示已载入的匹配，剩余署名加载失败。", "retry");
    keepResults();
    const label = part === "credits" ? "署名" : "包装尺寸";
    $("#count").textContent = previousResults?.rows.length ? "上次结果" : label + "暂不可用";
    return status(label + "加载失败，仍可使用其他条件检索。", "retry");
  }
  if (!current && (state.q || state.page !== 1 || state.sort !== defaultOrder)) {
    $(".pager").hidden = true;
    if (!previousResults) results.replaceChildren();
    $("#count").textContent = previousResults ? "上次结果" : "检索未完成";
  }
  status(part === "worker" ? "检索程序启动失败，请刷新页面。" :
    part === "rest" || part === "top-tail" ? "其余目录加载失败，当前只能检索已载入的条目。" :
    "索引加载失败，请检查网络或静态文件配置。", "retry");
}

async function fetchData(url, priority = "auto", signal) {
  // Consume once, including on failure, so a user retry starts a fresh request.
  const early = config.requests?.get(url);
  if (early) config.requests.delete(url);
  const response = await (early ?? fetch(url, {priority,signal}));
  if (!response.ok) throw new Error(String(response.status));
  return response;
}

// Each response has its own inactivity clock. A busy sibling must not mask
// a stalled file, and a sustained slow transfer must be allowed to finish.
async function download(url, format, priority, controller = new AbortController(), onChunk) {
  let timer;
  function progress() {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(),20000);
  }
  progress();
  try {
    const response = await fetchData(url,priority,controller.signal);
    progress();
    if (!response.body) return await response[format]();
    const reader = response.body.getReader();
    const chunks = [];
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      if (value.byteLength) progress();
      onChunk?.(value.byteLength);
      chunks.push(value);
    }
    // Avoid a second stream and its per-chunk scheduling on cached reads.
    if (format === "blob") return new Blob(chunks);
    return await new Response(new Blob(chunks))[format]();
  } finally {
    clearTimeout(timer);
  }
}

// The two largest files stay as native blobs until the worker consumes them.
// Progress events avoid copying the entire catalog through the UI thread.
function catalogBlob(url, controller) {
  return new Promise((resolve,reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET",url);
    xhr.responseType = "blob";
    let timer;
    const abort = () => xhr.abort();
    const progress = () => {
      clearTimeout(timer);
      timer = setTimeout(abort,20000);
    };
    controller.signal.addEventListener("abort",abort,{once:true});
    xhr.onprogress = progress;
    xhr.onloadend = () => {
      clearTimeout(timer);
      controller.signal.removeEventListener("abort",abort);
      if (xhr.status === 200 && xhr.response) resolve(xhr.response);
      else reject(new Error("目录读取失败"));
    };
    progress();
    xhr.send();
  });
}

let dictionary;
function loadTerms(controller) {
  return dictionary ??= download(urls.terms,"json","auto",controller).then(data => terms = data)
    .catch(error => { dictionary = null; throw error; });
}

// A mobile visitor may just read or forward a shared board. Only start the
// search downloads when the catalog is visible or needed for a lookup.
let deferredPrefetch = new Set();
function readingShare() {
  return location.hash.startsWith("#s=") && $("#site").inert;
}
function sharePanelOpen() {
  return location.hash.startsWith("#s=") && html.dataset.library === "shared" && !$("#library").hidden;
}
function resumeSearch() {
  if (!current && !location.hash && html.hasAttribute("data-wait")) {
    html.removeAttribute("data-wait");
    observeCovers();
  }
  if (!html.dataset.index && !failures.has("top")) load("top","low");
  if (deferredPrefetch.size && !readingShare()) {
    const parts = [...deferredPrefetch];
    deferredPrefetch.clear();
    for (const part of parts)
      if (!failures.has(part)) load(part, part === "top-tail" ? "high" : "low");
  }
}

// The optional tail must never cancel a healthy first batch. Observe its
// rejection immediately, but deliver the first batch before reporting failure.
async function downloadCredits(first,controller,attempt) {
  const tail = new AbortController();
  controller.signal.addEventListener("abort",() => tail.abort(),{once:true});
  const remaining = download(urls.credits,"blob","low",tail).catch(() => null);
  const front = await download(first,"blob","high",controller);
  if (!controller.signal.aborted)
    worker.postMessage({type:"credits",bytes:front,meta,attempt,partial:true});
  const bytes = await remaining;
  if (!bytes) throw new Error("署名后段加载失败");
  return [bytes,null,front];
}

// For a direct game link the first result can be in the second ranked
// segment. Let it use the connection before both large catalog XHRs start.
// The byte target is uncompressed, matching fetch's decoded stream.
function prioritizeTopTail(guard) {
  let remaining = configData.topTailBytes * 0.85;
  guard.beforeRest = new Promise(resolve => {
    const timer = setTimeout(resolve,700);
    guard.releaseRest = () => {
      clearTimeout(timer);
      resolve();
    };
    guard.onChunk = size => {
      remaining -= size;
      if (remaining <= 0) guard.releaseRest();
    };
  });
}

async function load(part, priority = part === "rest" ? "low" : "high") {
  if (failures.has("worker") || !urls[part] || loading.has(part)) return;
  loading.add(part);
  const controller = part === "top" && config.prefetch || new AbortController();
  if (part === "top") delete config.prefetch;
  const guard = {controller};
  deadlines.set(part,guard);
  const attempt = part === "credits" ? ++creditAttempt : undefined;
  try {
    if (part === "top-tail" && configData.topTailBytes && /^(?:id|bggid|编号)(?::|==?)\d+$/i.test(state.q.trim()))
      prioritizeTopTail(guard);
    if (part === "rest") {
      const beforeRest = deadlines.get("top-tail")?.beforeRest;
      if (beforeRest) {
        await beforeRest;
        if (deadlines.get(part) !== guard) return;
      }
    }
    const first = part === "credits" && urls["credits-front"];
    // The catalog can be complete before the first byline search. Its smaller
    // first batch still answers ranked queries while the remaining names load.
    const [bytes, labels, front, extra] = first ? await downloadCredits(first,controller,attempt) : await Promise.all([
      part === "rest" ? catalogBlob(urls.rest,controller) :
        download(urls[part],part === "top" || part === "top-tail" ? "arrayBuffer" : "blob",priority,controller,guard.onChunk),
      part === "top" ? loadTerms(controller) : null,
      null,
      part === "rest" && urls["rest-extra"]
        ? catalogBlob(urls["rest-extra"],controller) : null,
    ]);
    if (deadlines.get(part) !== guard) return;
    const armTimer = () => {
      if (deadlines.get(part) !== guard || guard.timer) return;
      // A module worker cannot consume any queued part before its imports have
      // run. Do not spend a part's processing budget during worker startup;
      // top-tail also stays deferred until top has been posted ahead of it.
      if (!workerStarted || (part === "top-tail" && !topSent)) {
        guard.armTimer = armTimer;
        return;
      }
      guard.armTimer = null;
      guard.timer = setTimeout(() => failure(part),20000);
    };
    armTimer();
    if (labels) {
      // A shared link may contain an English tag before its dictionary loads.
      if (state.q) controls();
      refreshTagOptions();
      if (document.activeElement === input && (input.value || !suggest.hidden)) completeText(true);
    }
    // Let the worker materialize the much larger tail buffer off the UI thread.
    worker.postMessage({type:part, bytes, front, extra, meta, attempt, terms:labels},
      part === "top" || part === "top-tail" ? [bytes] : []);
    if (part === "top") {
      topSent = true;
      // top is now ahead of every queued top-tail in the worker's FIFO queue.
      const tailGuard = deadlines.get("top-tail");
      if (tailGuard?.armTimer) {
        const arm = tailGuard.armTimer;
        tailGuard.armTimer = null;
        arm();
      }
    }
    // The tail of the top table belongs to the top prefix itself; load it even
    // under saveData (which only defers rest and dimensions).
    if (part === "top" && urls["top-tail"] && !failures.has("top-tail")) {
      if (readingShare()) deferredPrefetch.add("top-tail");
      else load("top-tail", "high");
    }
    if ((part === "top" || part === "rest") && !navigator.connection?.saveData) {
      // A failed preview may only need the front of the catalog. Explicit
      // lookups still request the tail or dimensions when needed.
      const next = part === "top" && urls.rest ? "rest" : "boxes";
      // An explicit size search may already be showing a retry button.
      if (failures.has(next)) return;
      if (readingShare()) deferredPrefetch.add(next);
      else load(next,"low");
    }
  } catch {
    if (deadlines.get(part) === guard) failure(part);
  } finally {
    guard.releaseRest?.();
  }
}
function retry() {
  if (failures.has("worker")) return location.reload();
  const resumeNames = failures.has("credits") && !waitingForCredits;
  status("正在重新加载…");
  for (const part of failures) load(part);
  failures.clear();
  if (credits.edit) return resumeCreditEdit();
  submit();
  if (resumeNames) {
    input.focus({preventScroll:true});
    completeText();
  }
}

// A user may open a game or start a size filter while the catalog is still
// loading. Request dimensions immediately, then update only the open detail.
async function hydrateBox(slot) {
  if (failures.has("boxes")) {
    slot.hidden = false;
    slot.innerHTML = '<button type="button">加载失败，点此重试</button>';
    slot.firstChild.onclick = () => {
      if (waitingForBoxes) return retry();
      // An open detail only needs the sidecar. Resubmitting the query would
      // move the wide reader back to the first search result.
      failures.delete("boxes");
      document.querySelectorAll("[data-box-for]").forEach(hydrateBox);
    };
  } else if (html.dataset.boxes === "ready") {
    const [row] = await library.resolve([+slot.dataset.boxFor],true);
    if (slot.isConnected) slot.outerHTML = boxInfo(row);
  } else {
    slot.hidden = false;
    slot.textContent = "读取中…";
    load("boxes");
  }
}
// The wide reader shows a game on first paint. Use a single small detail
// pack here, never the complete search dictionary just to see one byline.
const creditPacks = new Map();
function resumeReaderCredits() {
  const deferred = $("#reader [data-offline-credits]");
  if (deferred) hydrateCredits(deferred);
}
window.addEventListener("online",resumeReaderCredits);
async function hydrateCredits(slot) {
  const pack = +slot.dataset.creditPack, id = +slot.dataset.creditsFor;
  const local = html.dataset.credits && (pack < Math.ceil(meta.top/500) || html.dataset.index === "full");
  delete slot.dataset.offlineCredits;
  // Switching to the wide reader implicitly opens the first result. Avoid a
  // failed background request offline, but keep already loaded names usable.
  if (!local && !navigator.onLine && !creditPacks.has(pack) && slot.closest("#reader")) {
    slot.dataset.offlineCredits = "";
    return;
  }
  const retrying = !!slot.querySelector("button");
  slot.hidden = false;
  slot.className = "credit-row";
  slot.innerHTML = '<dt>署名</dt><dd role="status">'+(retrying ? "正在重新加载…" : "正在读取署名…")+"</dd>";
  if (local) {
    worker.postMessage({type:"creditDetail",id});
    return;
  }
  try {
    if (!creditPacks.has(pack)) {
      const url = creditFiles.prefix + pack + ".json";
      creditPacks.set(pack, download(url,"json","auto"));
    }
    const rows = await creditPacks.get(pack);
    if (slot.isConnected) slot.outerHTML = creditInfo(rows[id]);
  } catch {
    creditPacks.delete(pack);
    slot.hidden = false;
    slot.className = "credit-row";
    slot.innerHTML = '<dt>署名</dt><dd><button type="button">加载失败，点此重试</button></dd>';
    slot.querySelector("button").onclick = () => hydrateCredits(slot);
  }
}
function retryPendingCredits() {
  const ids = new Set();
  for (const slot of document.querySelectorAll("[data-credit-pending]")) {
    if (!slot.isConnected) continue;
    ids.add(+slot.dataset.creditPending);
    delete slot.dataset.creditPending;
  }
  for (const id of ids) worker.postMessage({type:"creditDetail", id});
}
function decorate(scope) {
  library.decorate(scope);
  const language = scope.querySelector(".tag-language");
  if (language) language.onclick = () => language.setAttribute("aria-pressed",language.getAttribute("aria-pressed") !== "true");
  const slot = scope.querySelector("[data-box-for]");
  if (slot) hydrateBox(slot);
  const people = creditFiles && scope.querySelector("[data-credits-for]");
  if (people) hydrateCredits(people);
}

// Keep images outside the search path. Only ask for URLs when a cover is near the viewport.
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) {
    observer.unobserve(entry.target);
    showCover(entry.target);
  }
}, {rootMargin: "100px 0px"});

const coverRetries = new WeakSet();
function retryCover(button, attempt) {
  if (coverRetries.has(button) || attempt > 3) return;
  coverRetries.add(button);
  setTimeout(async () => {
    coverRetries.delete(button);
    if (!button.isConnected || button.querySelector("img[src]")) return;
    if (!urlMapDone) {
      if (!navigator.onLine) return;
      try { await ensureUrlMap(); } catch {}
    }
    if (!button.isConnected || button.querySelector("img[src]")) return;
    if (urlMapDone) observer.observe(button);
    else retryCover(button, attempt + 1);
  }, 2000);
}

async function coverURL(id, pack, url, kind = "thumb") {
  if (coverBase) return coverBase + id + ".webp";
  // Begin linked covers
  if (!hasCovers) return;
  if (!url) {
    await ensureUrlMap().catch(() => {});
    const key = kind + "-" + (pack ?? "rest");
    if (!urls[key]) return;
    if (!packs.has(key)) packs.set(key, fetchData(urls[key], "low").then(res => res.json()).catch(() => {
      packs.delete(key);
      return {};
    }));
    url = (await packs.get(key))[id];
  }
  const prefix = kind === "print" ? meta.printBase : "https://cf.geekdo-images.com/";
  if (prefix && url?.startsWith(prefix)) return url;
  // End linked covers
}
async function showCover(button) {
  if (!button.isConnected || !navigator.onLine) return;
  const id = button.closest("[data-id]").dataset.id;
  let image = button.querySelector("img");
  if (image?.hasAttribute("src")) return;
  const url = await coverURL(id, button.dataset.pack, image?.dataset.src || button.dataset.thumb);
  if (!button.isConnected) return;
  if (!url) {
    // A transient url-map failure must not leave visible covers blank forever.
    if (!urlMapDone) retryCover(button, 1);
    return;
  }
  if (!image) {
    image = new Image();
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    image.fetchPriority = "low";
    image.decoding = "async";
    button.append(image);
  }
  image.onload = () => button.classList.add("loaded");
  image.onerror = () => image.remove();
  image.src = url;
}

window.addEventListener("online", observeCovers);
function observeCovers() {
  observer.disconnect();
  if (hasCovers) for (const button of results.querySelectorAll("[data-pack]:not(.loaded)")) observer.observe(button);
}

const chinese = $("#chinese");
if (!chinese) document.querySelectorAll("[data-requires-editions]").forEach(el=>el.remove());
if (!meta.pollPacks) {
  for (const item of document.querySelectorAll("[data-requires-polls]")) item.remove();
}
const filterButtons = document.querySelectorAll("#filters [data-filter]");
const chipOrder = Array.from(filterButtons,button => button.dataset.filter);
if (!chipOrder.includes("more")) chipOrder.push("more");
const compactFilters = matchMedia("(max-width: 960px)");
compactFilters.addEventListener("change", () => {
  if (current) markFilters(current.filterGroups,current.active);
});
function markFilters(groups = [], active = []) {
  const info = groups.length ? summaries(state.q,terms,active) : {};
  const applied = [];
  const complex = /[()|]/.test(state.q.replace(/"[^"]*"/g,""));
  for (const button of filterButtons) {
    const selected = groups.includes(button.dataset.filter);
    const kind = button.dataset.filter;
    let label = button.querySelector(".summary-label");
    if (!label) {
      label = document.createElement("span");
      label.className = "summary-label";
      label.dataset.title = button.childNodes[1].textContent;
      button.childNodes[1].replaceWith(label);
    }
    const items = info[kind] || [];
    const name = label.dataset.title;
    const grouped = complex || !items.length;
    const full = grouped ? state.q : items.map(item => item.full).join(" · ");
    const condensed = compactFilters.matches || kind === "more";
    label.textContent = !selected || condensed ? name : grouped ? name+"·组合" : filterLabel(kind,items,false);
    button.title = selected ? name+" · "+full : name;
    button.setAttribute("aria-label",button.title);
    button.toggleAttribute("data-active",selected);
    if (selected) button.setAttribute("aria-description","已筛选");
    else button.removeAttribute("aria-description");
  }
  // Edition chips also exist on snapshots without the poll menu.
  if (!complex) {
    for (const kind of chipOrder) {
      if (!groups.includes(kind) || (!compactFilters.matches && kind !== "more")) continue;
      for (const {raw,full} of info[kind] || []) {
        const text = kind === "players" && !full.endsWith("人") ? full+" 人" : full;
        applied.push(`<button data-remove-condition="${escape(raw)}" aria-label="移除 ${escape(text)}">${escape(text)}<span aria-hidden="true">×</span></button>`);
      }
    }
  }
  const strip = $("#applied");
  strip.hidden = !applied.length;
  strip.innerHTML = applied.join("");
}
const shortOrders = {rank:"排名","-rank":"排名↓","-average":"评分↓",average:"评分↑","-votes":"票数↓",
  "-year":"年份↓",year:"年份↑",time:"时长↑","-time":"时长↓",weight:"重度↑","-weight":"重度↓","-geek":"贝叶斯"};
function controls() {
  if (input.value !== state.q && !composing) input.value = state.q;
  $("#clear").hidden = !state.q;
  $("#search kbd").hidden = !!state.q;
  const selected = selectedFilters(state.q, terms);
  $("#exclude").checked = selected.has("!扩展");
  if (chinese) chinese.checked = selected.has("版本语言:中文");
  const label = $("#order span");
  if (label.textContent !== orders.get(state.sort)) {
    label.textContent = orders.get(state.sort);
    label.parentElement.dataset.short = shortOrders[state.sort] || "排序";
  }
}
function send(query) {
  const pending = library.prepareQuery(query.q);
  if (pending) {
    pending.then(() => {
      if (sequence === query.sequence) send(query);
    }, () => {
      if (sequence === query.sequence) invalid("本地清单加载失败，请稍后重试。");
    });
    return;
  }
  inFlight = query.sequence;
  worker.postMessage(query);
}
function submit(random = false, previousId, merge = false) {
  deadlines.get("top-tail")?.releaseRest?.();
  hideDrawHint();
  if (!random) endDraw();
  // Keep just the newest input if the worker has not returned the previous result.
  const request = {...state, random, previousId, sequence:++sequence};
  // A draw has its own worker request but leaves the list and its identities intact.
  if (!random) listSequence = request.sequence;
  waitingForBoxes = false;
  waitingForCredits = false;
  if (failures.delete("top")) {
    status();
    load("top");
  }
  if (inFlight && html.dataset.index) latest = request;
  else send(request);
  const initial = !state.q && state.page === 1 && state.sort === defaultOrder;
  if (!random) {
    controls();
    navigation.sync(!merge);
    if (!current && !previousResults && !initial && !results.inert) html.dataset.wait = "";
    if (!current && initial && !location.hash.startsWith("#s=")) html.removeAttribute("data-wait");
  }
  // A cold homepage already shows real games. Accept a tap while the first
  // search is still in flight, without replacing that search in the worker.
  randomButton.disabled = random || !!current || !initial || !meta.details;
  results.setAttribute("aria-busy", "true");
  if (failures.has("worker")) showFailure("worker");
}
let rewritten;
function applyRange(q) {
  const original = state.q;
  update(q);
  rewritten = {original,q};
}
// Button edits and syntax normalization set input.value, bypassing browser undo.
// Keep the same short, page-local history for these and keyboard edits.
const undoQueries = [], redoQueries = [];
let beforeEdit, typingRun, typingAt;
function querySnapshot() {
  return {q:state.q, start:input.selectionStart, end:input.selectionEnd, direction:input.selectionDirection};
}
function rememberQuery(typing) {
  const prior = typing && beforeEdit?.q === state.q ? beforeEdit : null;
  const type = prior?.type;
  const now = performance.now();
  const continuous = prior && prior.start === prior.end &&
    ["insertText","deleteContentBackward","deleteContentForward"].includes(type);
  if (!continuous || typingRun?.type !== type || typingRun.caret !== prior.start || now-typingRun.time > 1000) {
    undoQueries.push(prior || (typing ? {q:state.q,start:state.q.length,end:state.q.length} : querySnapshot()));
    if (undoQueries.length > 100) undoQueries.shift();
  }
  typingRun = continuous ? {type,caret:input.selectionStart,time:now} : null;
  redoQueries.length = 0;
}
function restoreQuery(redo) {
  const entry = (redo ? redoQueries : undoQueries).pop();
  if (!entry) return;
  (redo ? undoQueries : redoQueries).push(querySnapshot());
  beforeEdit = typingRun = null;
  setQuery(entry.q);
  input.focus({preventScroll:true});
  input.setSelectionRange(entry.start,entry.end,entry.direction);
}
function update(q, typing = false, keepMenu = false) {
  const now = performance.now();
  const merge = typing && typingAt != null && now-typingAt <= 1000;
  typingAt = typing ? now : null;
  if (q !== state.q) rememberQuery(typing);
  beforeEdit = null;
  setQuery(q,typing,keepMenu,merge);
}
function setQuery(q, typing = false, keepMenu = false, merge = false) {
  credits.cancel();
  rewritten = null;
  if (location.hash.startsWith("#s=")) {
    // Keep exactly one return point for exploration, even from a shared detail.
    navigation.leaveShare();
    library.leaveShare();
    resumeSearch();
  } else if (!$("#detail").open) navigation.consumeDetail();
  const scroll = window.scrollY;
  state.q = q;
  state.page = 1;
  waitingForId = null;
  if (!keepMenu) hideMenu();
  if (!typing) hideOptions();
  submit(false,undefined,merge);
  if (scroll > 0) window.scrollTo(0, 0);
}

// A missing byline is editable from the last cards even before suggestions
// arrive. Never label them as matches or use them for pagination or a draw.
function showCreditDraft() {
  markFilters();
  const keep = keepResults();
  html.removeAttribute("data-wait");
  results.setAttribute("aria-busy","false");
  $("#count").textContent = keep ? "上次结果" : "条件待补全";
  if (failures.has("credits")) return showFailure("credits");
  if (!html.dataset.credits) {
    status("正在加载署名候选…");
    load("credits");
  } else status();
}

function invalid(message) {
  if (urls.credits && unfinishedCredit(state.q,terms)) return showCreditDraft();
  if (failures.has("credits") && needsCreditOptions()) return showFailure("credits");
  endDraw();
  markFilters();
  html.removeAttribute("data-wait");
  results.setAttribute("aria-busy", "false");
  previousResults = current ?? previousResults;
  current = null;
  if ($("#coverage").open) renderCounts();
  // While a list or tag is incomplete, let the previous cards remain behind the
  // picker. They must not be interactive or counted as matches for this query.
  results.inert = !!(options[0]?.scope || options[0]?.entry || credits.options) && !!results.firstElementChild;
  if (!results.inert) results.replaceChildren();
  layout.sync();
  $(".pager").hidden = true;
  $("#count").textContent = "条件待补全";
  randomButton.disabled = true;
  status(message, "clear");
  if (results.inert) $("#notice").hidden = true;
}

// Keep at most a few pages of rendered cards. Backspacing or toggling a filter
// can then reuse the original nodes, including any already decoded cover.
const rendered = new Map();
let layoutFrame;
function draw(rows, active, seeded) {
  // Start with the actual result, regardless of how long the worker took.
  // Paint visible rows first, then settle offscreen heights before a jump
  // to the footer. A newer draw owns the next frame.
  cancelAnimationFrame(layoutFrame);
  results.toggleAttribute("data-first-frame",true);
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = requestAnimationFrame(() => results.removeAttribute("data-first-frame"));
  });
  const key = active.join(",") + "/";
  if (seeded) {
    for (const card of results.children) rendered.set(key + card.dataset.id, card);
  }
  const missing = rows.filter(row => !rendered.has(key + row.id));
  if (missing.length) {
    const batch = document.createElement("div");
    batch.innerHTML = cards(missing, terms, active);
    for (const card of batch.children) rendered.set(key + card.dataset.id, card);
  }
  const ordered = rows.map(row => {
    const token = key + row.id, card = rendered.get(token);
    rendered.delete(token);
    rendered.set(token, card);
    return card;
  });
  if (seeded) results.append(...ordered.slice(results.childElementCount));
  else if (ordered.some(card => card.parentNode === results)) {
    // Consecutive filters often keep half a page in the same order. Preserve
    // those nodes, their focus, decoded covers and content-visibility state.
    const keep = new Set(ordered);
    for (const node of [...results.children]) if (!keep.has(node)) node.remove();
    let next = results.firstElementChild;
    for (const node of ordered) {
      if (node === next) next = next.nextElementSibling;
      else results.insertBefore(node,next);
    }
  } else results.replaceChildren(...ordered);
  while (rendered.size > 72) rendered.delete(rendered.keys().next().value);
  library.decorate(results);
  observeCovers();
}

let picker, hintTimer, hintSeen, drawIntent, lastShelf;
const drawWait = $("#draw-wait");
const {button:queuedTap,page:queuedPage} = config.takeTap?.() ?? {};
function canDrawEarly() {
  return shelfFiles && !state.q.trim() && html.dataset.index !== "full";
}
function syncRandom() {
  // Homepage shelf draws read static shelf shards, not the worker pool. Head-only
  // top reports pending for its unfinished count, but must not re-disable a button
  // that the static page and canDrawEarly() already enabled.
  const early = canDrawEarly() && (!current || current.pending);
  randomButton.disabled = !!drawIntent || failures.has("worker") ||
    (current ? (!early && (current.pending || !current.randomCount)) : !early);
}
function endDraw() {
  if (!drawIntent) return;
  drawIntent.controller?.abort();
  clearTimeout(drawIntent.timer);
  drawIntent = null;
  drawWait.hidden = true;
  randomButton.removeAttribute("aria-busy");
  syncRandom();
}
// Before the catalog is complete, one small static file contains the chosen
// game and its neighbours. Pick across all eligible games, not across files.
async function firstShelf(intent, previousId) {
  const omit = previousId && meta.details > 1 ? lastShelf?.get(previousId) : undefined;
  let slot = Math.floor(Math.random() * (meta.details - (omit == null ? 0 : 1)));
  if (omit != null && slot >= omit) slot++;
  const {group,index} = locateShelf(shelfFiles.sizes,slot);
  intent.controller = new AbortController();
  const timeout = setTimeout(() => intent.controller.abort(),2500);
  try {
    const rows = await shelfRows(group,intent.controller.signal);
    if (!Array.isArray(rows) || !rows[index]?.id || rows[index].id === previousId) return;
    if (drawIntent !== intent) return;
    lastShelf = new Map(rows.map((row,i) => [row.id,slot - index + i]));
    rows.unshift(...rows.splice(index,1));
    return rows.slice(0,56);
  } finally {
    clearTimeout(timeout);
    intent.controller = null;
  }
}
async function shelfRows(group,signal) {
  if (!Number.isInteger(group) || group < 0 || group >= shelfFiles.count) return;
  const [rows] = await Promise.all([
    fetch(shelfFiles.prefix + group + ".json",{signal,priority:"high"})
      .then(res => res.ok ? res.json() : null),
    loadTerms(),
  ]);
  return unpackShelf(rows);
}
async function startDraw(previousId) {
  if (drawIntent) return;
  if (!hintSeen) rememberDraw();
  hideDrawHint();
  randomButton.disabled = true;
  randomButton.setAttribute("aria-busy","true");
  const intent = drawIntent = {
    early:canDrawEarly(),
    // Start the whole module graph on the tap, not in three network rounds.
    module:Promise.all([import("./draw.js"),import("./draw-scene.js"),import("./draw-controls.js"),
      import("./draw-box.js"),import("./draw-geometry.js"),import("./draw-surface.js")])
      .then(([module]) => module, () => null),
    timer:previousId ? null : setTimeout(() => { drawWait.hidden = false; },160),
  };
  if (intent.early) {
    const rows = await firstShelf(intent,previousId).catch(() => null);
    if (drawIntent !== intent) return;
    if (rows) return openDraw({rows,randomCount:meta.details,sequence,previousId});
    intent.early = false;
  }
  if (failures.delete("rest")) load("rest","high");
  if (current && !current.pending) submit(true,previousId);
  else if (failures.size) endDraw();
  else {
    intent.waitForTop = true;
    intent.previousId = previousId;
  }
}
drawWait.querySelector("button").onclick = () => {
  submit();
  randomButton.focus({preventScroll:true});
};
function hideDrawHint() {
  if (!hintTimer) return;
  clearTimeout(hintTimer);
  hintTimer = 0;
  randomButton.removeAttribute("data-draw-hint");
}
function rememberDraw() {
  hintSeen = true;
  try { localStorage.setItem("bg-draw-hint", "1"); } catch {}
}
function drawHint({randomCount:n, count, pending}) {
  randomButton.setAttribute("aria-description", !n ? "当前结果没有带玩法详情的游戏" :
    !state.q.trim() ? "可以先筛选，再从结果里抽一盒" :
    n === count ? "从这 " + number(n) + " 款里抽一盒" : "从有详情的 " + number(n) + " 款里抽一盒");
  if (pending || n < 2 || hintSeen || !state.q.trim()) return;
  if (hintSeen === undefined) {
    try { hintSeen = !!localStorage.getItem("bg-draw-hint"); } catch { hintSeen = false; }
    if (hintSeen) return;
  }
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    if (composing || document.hidden || !popup.hidden || !suggest.hidden || $("dialog[open], #variants:not([hidden])")) return;
    randomButton.setAttribute("data-draw-hint", "");
    rememberDraw();
    hintTimer = setTimeout(hideDrawHint, 3800);
  }, 1000);
}

async function openDraw({rows, randomCount, sequence:ticket, previousId}) {
  // A closed dialog must stay closed if a reroll or module arrives late.
  const live = () => ticket === sequence && (previousId
    ? picker?.isWaiting(previousId) || $("#detail[open] #reroll")?.dataset.previous === String(previousId)
    : drawIntent && !$("dialog[open]"));
  if (!live()) return endDraw();
  let timeout;
  try {
    const module = await Promise.race([drawIntent.module,
      new Promise(resolve => { timeout = setTimeout(() => resolve(null),2500); })]);
    if (!live()) return;
    if (!module) throw new Error("书架资源暂不可用");
    const {createPicker} = module;
    picker ??= createPicker({
      coverURL, showModal, showDetail,
      resolve:ids => library.resolve(ids, true),
      again:startDraw,
    });
    $("#detail").close();
    picker.play(rows, randomCount);
    if (rows.some(row => row.waitingForBoxes)) {
      if (html.dataset.boxes === "ready") picker.refreshBoxes();
      else if (!failures.has("boxes")) load("boxes", "low");
    }
  } catch (error) {
    console.warn("书架暂不可用，已改为显示详情", error);
    if (ticket !== sequence || $("dialog[open]:not(#draw,#detail)")) return;
    picker?.close();
    showDetail(rows[0], randomCount > 1);
  } finally {
    clearTimeout(timeout);
    if (ticket === sequence) endDraw();
  }
}

function keepResults() {
  // Keep the last painted cards in place, without passing them off as matches.
  // Never reveal the homepage seed on a cold filtered link.
  previousResults = current ?? previousResults;
  if (previousResults?.rows.length && !results.firstElementChild)
    draw(previousResults.rows,previousResults.active,false);
  const keep = previousResults?.rows.length && results.firstElementChild;
  if (!keep) results.replaceChildren();
  current = null;
  results.inert = false;
  layout.sync();
  if ($("#coverage").open) renderCounts();
  $(".pager").hidden = true;
  randomButton.disabled = true;
  return keep;
}
function paint(data) {
  const {count, page, pages, rows, active, unknown, pending} = data;
  if (!data.random) markFilters(data.filterGroups,active);
  waitingForBoxes = data.waitingForBoxes;
  waitingForCredits = data.waitingForCredits || data.partialCredits;
  const incomplete = data.partialCredits && failures.has("credits");
  const part = data.waitingForCredits ? "credits" : waitingForBoxes ? "boxes" : null;
  if (!part && pending) {
    // Only fetch rest when this query needs it. Waiting for top-tail alone must
    // not bypass saveData or read-only share deferral through load("top").
    if (data.needRest && !failures.has("rest")) load("rest");
    if (!topReady && headReady && !failures.has("top-tail")) load("top-tail", "high");
  }
  if (part || (pending && !data.random && !rows.length)) {
    const keep = keepResults();
    html.toggleAttribute("data-wait", !keep);
    $("#count").textContent = keep ? "检索中…" : "";
    if (!keep) $("#progress").textContent = "正在检索…";
    if (part ? failures.has(part) : failures.has("rest") || failures.has("top-tail"))
      return showFailure(part ?? (failures.has("rest") ? "rest" : "top-tail"));
    status();
    if (part) load(part);
    return;
  }
  if (data.random) {
    if (!pending && rows.length) openDraw(data);
    else if (failures.has("rest")) return showFailure("rest");
    else if (!pending) endDraw();
    if (!drawIntent) randomButton.disabled = pending || !rows.length;
    results.setAttribute("aria-busy", String(pending));
    if (!pending) restorePoint();
    return;
  }
  results.inert = false;
  const seeded = !results.dataset.sequence && !state.q && state.page === 1 && state.sort === defaultOrder &&
    results.firstElementChild?.dataset.id === String(rows[0]?.id);
  const same = current && current.rows.length === rows.length &&
    rows.every((row, i) => row.id === current.rows[i].id) && current.active.join() === active.join();
  if (!same) draw(rows, active, seeded);
  previousResults = null;
  data.q = state.q;
  data.sort = state.sort;
  current = data;
  layout.sync();
  if ($("#coverage").open) renderCounts();
  html.removeAttribute("data-wait");
  syncRandom();
  drawHint(data);
  $("#count").innerHTML = (pending ? "<span class=found-label>已找到</span> " : "共 ") + "<b>" + number(count) + "</b> 款";
  if (!pending && state.page !== page) {
    state.page = page;
    navigation.sync();
  }
  const jump = $("#jump input");
  jump.value = page;
  jump.max = Math.max(1, pages);
  $("#pages").textContent = number(pages);
  $("#prev").disabled = page <= 1;
  $("#next").disabled = page >= pages;
  $(".pager").hidden = pages <= 1 || pending;
  if (incomplete) showFailure("credits");
  else if (failures.has("rest")) showFailure("rest");
  else if (failures.has("top-tail")) showFailure("top-tail");
  else if (pending) status();
  else if (!count) {
    const ranges = rangeSuggestions(state.q);
    status(ranges.length ? "试试把区间改写成以下条件" : "没有找到符合条件的桌游，试试减少一个条件。", "clear");
    function offer(label,q,range = false) {
      const button = document.createElement("button");
      button.textContent = label;
      button.onclick = () => range ? applyRange(q) : update(q);
      $("#notice").append(button);
    }
    for (const option of ranges) offer(option.hint,insertSuggestion(state.q,option).text,true);
    const selected = selectedFilters(state.q,terms);
    for (const entry of library.labels) {
      const word = personalWord(entry.title);
      if (entry.count && selected.size > 1 && selected.has("@"+entry.words[0])) offer("只看这份清单 · "+entry.title,word);
    }
  }
  else if (data.resolvedCredits?.fields.some(field => field.role === "first"))
    status("首发根据首年版本和出版社顺序推测，资料不足的游戏不计入。");
  else status();
  if (!pending && rewritten?.q === state.q) {
    const notice = $("#notice");
    if (count) status("已应用区间条件");
    const undo = document.createElement("button");
    const {original} = rewritten;
    undo.textContent = "恢复原输入";
    undo.onclick = () => update(original);
    notice.append(undo);
  }
  results.setAttribute("aria-busy", String(pending && !incomplete && !failures.has("rest") && !failures.has("top-tail")));
  results.dataset.unknown = unknown;
  results.dataset.sequence = data.sequence;
  if (drawIntent?.waitForTop && !pending) {
    if (data.randomCount) submit(true,drawIntent.previousId);
    else endDraw();
  }
}

const slowWorkerMessage = "检索程序加载较慢，可继续等待。";
let slowWorker = false;
const startupTimer = setTimeout(() => {
  // Module imports may simply be waiting on a slow network. Keep every download
  // and the queued messages alive; only a real worker error is a fatal failure.
  if (failures.size) return;
  slowWorker = true;
  status(slowWorkerMessage,"reload");
},20000);
worker.onmessage = ({data}) => {
  if (failures.has("worker")) return;
  if (data.type === "started") {
    clearTimeout(startupTimer);
    workerStarted = true;
    for (const guard of deadlines.values()) guard.armTimer?.();
    if (slowWorker) {
      slowWorker = false;
      if ($("#notice").firstChild?.data === slowWorkerMessage) status();
    }
    return;
  }
  if (data.type === "resolved") return library.resolved(data);
  if (data.type === "creditEdit") {
    const edit = credits.take("edit",data.request,state.q);
    if (!edit || composing) return;
    if (data.error || !data.resolved?.complete) return invalid(data.error || "未能确认署名，请重新选择。");
    return applyCredit(edit.q,edit.choice,data.resolved);
  }
  if (data.type === "creditOptions") return showCreditOptions(data);
  if (data.type === "creditDetail") {
    for (const slot of document.querySelectorAll('[data-credits-for="' + data.id + '"]')) {
      // Head-only top cannot answer credits for rows in top-tail or rest yet.
      if (!data.credits && html.dataset.index !== "full") {
        if (slot.isConnected) slot.dataset.creditPending = data.id;
        continue;
      }
      slot.outerHTML = creditInfo(data.credits);
    }
    return;
  }
  if (data.type === "creditsParsed") {
    // A direct publisher link can finish parsing names before a slow top index.
    if (data.attempt === creditAttempt) finishLoad("credits");
    return;
  }
  if (data.type === "ready") {
    finishLoad(data.part);
    failures.delete(data.part);
    if (data.part === "credits") {
      html.dataset.credits = "ready";
      resumeReaderCredits();
      reportIndex?.(data.part,true);
      if (credits.edit) return resumeCreditEdit();
      if (unfinishedCredit(state.q,terms)) showCreditDraft();
      if (credits.options) requestCredits();
      return;
    }
    if (data.part === "boxes") {
      html.dataset.boxes = "ready";
      reportIndex?.(data.part,true);
      picker?.refreshBoxes();
      document.querySelectorAll("[data-box-for]").forEach(hydrateBox);
      return;
    }
    if (data.part === "top") {
      headReady = true;
      if (!urls["top-tail"]) topReady = true;
    }
    if (data.part === "top-tail") topReady = true;
    if (data.part === "rest") restReady = true;
    updateIndexState();
    if (html.dataset.index === "full" && html.dataset.credits) resumeReaderCredits();
    reportIndex?.(data.part,true);
    if (data.part === "top" && credits.options) requestCredits();
    if (data.part === "top" && urlMapUrl && !readingShare() && !navigator.connection?.saveData)
      ensureUrlMap().catch(() => {});
    // A warm worker can beat a cold shelf request. Reuse the full local pool.
    if (html.dataset.index === "full") drawIntent?.controller?.abort();
    if (data.part === "top-tail" || data.part === "rest") retryPendingCredits();
    library.ready();
    if ((data.part === "top" || data.part === "top-tail") && waitingForId != null) openRequestedCard(waitingForId);
    layout.covers();
    return;
  }
  if (data.type === "failed") {
    if (data.part === "credits" && data.attempt !== creditAttempt) return;
    return failure(data.part);
  }
  if (data.sequence === inFlight) {
    inFlight = 0;
    if (latest) {
      send(latest);
      latest = null;
    }
  }
  if (data.sequence !== sequence || credits.edit) return;
  if (data.type === "invalid") return invalid(data.error);
  paint(data);
};
worker.onerror = () => failure("worker");
worker.postMessage({type:"startup"});

function showModal(dialog) {
  hideDrawHint();
  if (drawIntent && dialog.id !== "draw" && dialog.id !== "detail") endDraw();
  // Capture the actual scrollbar before locking. Overlay scrollbars take no
  // space, and opening another dialog over this one must keep the first gap.
  if (!$("dialog[open]")) {
    const gap = Math.max(0,innerWidth - html.clientWidth);
    document.body.style.setProperty("--modal-gutter",gap + "px");
  }
  if (typeof dialog.showModal === "function") {
    try {
      dialog.showModal();
      if (dialog.open) return;
    } catch { /* Some embedded views expose the API but reject the call. */ }
  }
  // Keep the picker and its detail fallback usable without native dialogs.
  const layer = document.createElement("div"), previous = document.activeElement;
  layer.className = "dialog-layer";
  dialog.before(layer);
  layer.append(dialog);
  dialog.setAttribute("role","dialog");
  dialog.setAttribute("aria-modal","true");
  dialog.tabIndex = -1;
  dialog.setAttribute("open","");
  dialog.open = true;
  dialog.close = () => {
    if (!dialog.open) return;
    dialog.open = false;
    dialog.removeAttribute("open");
    layer.replaceWith(dialog);
    delete dialog.close;
    if (!dialog.close) dialog.close = () => {};
    previous?.focus({preventScroll:true});
    dialog.dispatchEvent(new Event("close"));
  };
  const cancel = () => {
    if (dialog.dispatchEvent(new Event("cancel",{cancelable:true}))) dialog.close();
  };
  layer.onclick = e => { if (e.target === layer) cancel(); };
  layer.onkeydown = e => { if (e.key === "Escape") cancel(); };
  dialog.focus({preventScroll:true});
}

let restoring = 0, closingDetail;
const detailDialog = $("#detail");
detailDialog.addEventListener("cancel", event => {
  const button = detailDialog.querySelector('.player-toggle[aria-expanded="true"]');
  if (!button) return;
  event.preventDefault();
  togglePlayerVotes(button);
});
detailDialog.addEventListener("close", () => {
  if (!detailDialog.open && navigation.activeDetail()) {
    closingDetail = {id:history.state.bbgsDetail, ...state};
    history.go(-1 - (history.state.bbgsDepth || 0));
  } else if (!detailDialog.open) navigation.flushPending();
});

function related(container,row,auto = true) {
  if (!meta.relationPacks) return;
  const slot = document.createElement("section");
  slot.className = "relations";
  container.insertBefore(slot,container.querySelector(".info-fold"));
  function offer(label) {
    slot.innerHTML = '<button type="button">' + label + '</button>';
    slot.querySelector("button").onclick = load;
  }
  async function load() {
    slot.textContent = "正在加载关联游戏…";
    try {
      const [{mount}] = await Promise.all([import("./relations.js"), ensureUrlMap()]);
      const url = urls["relation-" + row.id % meta.relationPacks];
      if (!url) throw new Error("关联分块缺失");
      await mount(slot,row,url,
        {fetchData,shelfRows,resolve:library.resolve,showDetail,openRelated:navigation.openRelated});
    } catch {
      offer("关联游戏加载失败，点击重试");
    }
  }
  if (auto) load();
  else {
    slot.dataset.requested = "true";
    offer("查看本体与扩展");
  }
}

// A tap targets the visible game, even if the next query filters it out.
async function openRequestedCard(id) {
  const [row] = await library.resolve([id],true);
  if (waitingForId !== id) return;
  waitingForId = null;
  if (!row || $("dialog[open]")) return;
  const card = results.querySelector('[data-id="' + id + '"]');
  if (!layout.select(card)) showDetail(row);
}

function showDetail(row, reroll = false, fromHistory = false) {
  enterDetail();
  if (!fromHistory) navigation.openDetail(row.id);
  const dialog = $("#detail");
  const book = html.dataset.variant === "A";
  const picture = hasCovers && row.pack != null;
  dialog.innerHTML = details(row, terms, current?.active || [], book, {picture, reroll});
  decorate(dialog);
  const item = dialog.querySelector("#item");
  if (history.state?.bbgsDepth) {
    item.insertAdjacentHTML("afterbegin",'<button type="button" class="relation-back">← 返回上一款</button>');
    item.firstElementChild.onclick = () => history.back();
  }
  related(item,row);
  if (book) bookDetail(dialog);
  if (!dialog.open) showModal(dialog);
  else dialog.querySelector("#reroll, .close").focus({preventScroll:true});
  dialog.scrollTop = 0;
  if (picture) {
    const cover = dialog.querySelector(".detail-cover");
    if (row.thumb) cover.dataset.thumb = row.thumb;
    showCover(cover);
  }
}

let copyTimer;
async function copyName(button) {
  const selection = window.getSelection();
  if (!selection.isCollapsed && selection.containsNode(button,true)) return;
  const container = button.closest("dialog,.leaf");
  let copied = false;
  try {
    await navigator.clipboard.writeText(button.textContent);
    copied = true;
  } catch {
    // A plain HTTP LAN preview may only support copying a live selection.
    if (!button.isConnected || container.matches("dialog:not([open])")) return;
    selection.selectAllChildren(button);
    try { copied = document.execCommand("copy"); } catch {}
    if (copied) selection.removeAllRanges();
  }
  if (!button.isConnected || container.matches("dialog:not([open])")) return;
  clearTimeout(copyTimer);
  $(".copy-note")?.remove();
  const note = document.createElement("span");
  note.className = "copy-note";
  note.setAttribute("role","status");
  note.textContent = copied ? "已复制" : "已选中名称，请手动复制";
  container.append(note);
  copyTimer = setTimeout(() => note.remove(),copied ? 1200 : 3000);
}

function renderCounts() {
  const counts = $("#counts");
  const open = $("#coverage").open && counts.querySelector("details")?.open;
  const focused = counts.querySelector("summary:focus");
  counts.innerHTML = coverage(meta, current, !!state.q.trim(), !!$("[data-bbgs-demo]"));
  const more = counts.querySelector("details");
  if (open && more) more.open = true;
  if (focused) (counts.querySelector("summary") || counts).focus({preventScroll:true});
}

function showCoverage(event) {
  renderCounts();
  const tab = event.currentTarget.id === "scope" ? $("#privacy-tab") : $("#counts-tab");
  selectTab(tab);
  showModal($("#coverage"));
  tab.focus({preventScroll:true});
}

const moreCodes = $("#codes details");
if (!meta.credits?.publisher) document.querySelector("[data-publisher]")?.remove();
if (!meta.credits?.first) document.querySelector("[data-first-publisher]")?.remove();
if (!urls.credits) for (const row of document.querySelectorAll("[data-byline]")) row.remove();
moreCodes.ontoggle = () => {
  if (moreCodes.open) moreCodes.scrollIntoView({block:"start"});
};
function selectTab(selected) {
  const dialog = selected.closest("dialog");
  for (const tab of selected.parentElement.querySelectorAll('[role="tab"]')) {
    const active = tab === selected;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
  }
  if (dialog.id === "coverage") dialog.setAttribute("aria-labelledby", selected.id);
  dialog.querySelector(".sheet-body:not([hidden])").scrollTop = 0;
}
for (const list of document.querySelectorAll('dialog [role="tablist"]')) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  for (const [i, tab] of tabs.entries()) {
    tab.onclick = () => selectTab(tab);
    tab.onkeydown = event => {
      const next = {ArrowRight:i + 1, ArrowLeft:i - 1, Home:0, End:tabs.length - 1}[event.key];
      if (next == null) return;
      event.preventDefault();
      const target = tabs[(next + tabs.length) % tabs.length];
      selectTab(target);
      target.focus({preventScroll:true});
    };
  }
}

// Keep the live controls mounted so focus and scroll survive consecutive edits.
function applyMore(q) {
  if (q !== state.q) update(q, false, true);
  const selected = selectedFilters(state.q, terms);
  for (const level of popup.querySelectorAll("[data-level]"))
    level.setAttribute("aria-pressed",String(selected.has(level.dataset.word)));
}
popup.addEventListener("change", event => {
  const {value, dataset:{age}} = event.target;
  if (!age) return;
  applyMore(toggleToken(state.q,age+value,age,!!value,terms));
});
function hideMenu() {
  popup.hidden = true;
  anchor?.setAttribute("aria-expanded", "false");
  anchor = null;
}
function refreshTagOptions() {
  const found = $("#tag-options");
  if (found) found.innerHTML = tagList(popup.dataset.kind, terms, current?.active || [], $("#find-tag").value);
}
function showMenu(button) {
  if (anchor === button) return hideMenu();
  hideOptions();
  const kind = button.dataset.filter;
  hideMenu();
  anchor = button;
  anchor.setAttribute("aria-expanded", "true");
  popup.dataset.kind = kind;
  popup.innerHTML = menu(kind, state, terms, current?.active || []);
  popup.hidden = false;
  const box = anchor.getBoundingClientRect();
  const left = Math.max(10, Math.min(box.left, innerWidth - popup.offsetWidth - 10));
  popup.style.left = left + "px";
  popup.style.top = box.bottom + 6 + "px";
  popup.style.maxHeight = "calc(100dvh - " + (box.bottom + 20) + "px)";
  layout.position(popup, anchor);
  if ($("#find-tag")) {
    $("#find-tag").oninput = refreshTagOptions;
    $("#find-tag").focus({preventScroll:true});
  } else popup.querySelector("button")?.focus({preventScroll:true});
}
function hideOptions() {
  credits.blur();
  selected = -1;
  firstShown = shown = 0;
  options = [];
  suggest.hidden = true;
  $("#collapse-options").hidden = true;
  $("#site").style.removeProperty("--options-space");
  suggest.replaceChildren();
  if (results.inert && results.getAttribute("aria-busy") !== "true") {
    results.inert = false;
    results.replaceChildren();
    $("#notice").hidden = false;
  }
  input.removeAttribute("aria-activedescendant");
  input.setAttribute("aria-expanded", "false");
}
function highlighted(text, needle) {
  const start = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (start < 0) return escape(text);
  const end = start + needle.length;
  return escape(text.slice(0, start)) + "<mark>" + escape(text.slice(start, end)) + "</mark>" + escape(text.slice(end));
}

function optionRows(start, end, grouped = false) {
  let html = "";
  for (let i = start; i < end; i++) {
    if (grouped && i % 12 === 0) html += '<div role="presentation" class="term-group">';
    const {value, hint, tag, needle, browse, scope, person} = options[i];
    let body;
    if (tag) {
      const kind = tag.kind === "mechanic" ? "机制" : "类别";
      body = '<span class="term-label"><b>' + highlighted(tag.title, needle) + '</b>' +
        '<span lang="en">' + highlighted(tag.english, needle) + '</span></span>' +
        (scope === tag.kind ? "" : '<span class="term-kind">' + kind + '</span>') +
        '<small class="term-count">' + number(tag.count) + ' 款</small>';
    } else if (options[i].alias) {
      const {role,id,name,alias} = options[i].alias;
      const count = aliasCounts?.[role+id];
      body = '<b>'+escape(alias+" · "+name)+'</b><small>'+hint+(count?" · "+number(count)+" 款":"")+'</small>';
    } else if (person) {
      body = '<b>' + highlighted(person.name+(person.alias?" · "+person.alias:""),needle) + '</b><small>' +
        (person.id ? "#" + person.id + " · " : "") + number(person.count) + ' 款</small>';
    } else {
      body = '<b>' + escape(options[i].display ?? value) + '</b><small>' + escape(options[i].shortcut ?? hint) + (browse ? " ›" : "") + '</small>';
    }
    html += '<button type="button" tabindex="-1" id="hint-' + i + '" role="option" aria-selected="false"' +
      ' aria-posinset="' + (i + 1) + '" aria-setsize="' + options.length + '" data-hint="' + i + '">' +
      body + '</button>';
    if (grouped && (i % 12 === 11 || i === end-1)) html += '</div>';
  }
  return html;
}

// Keep large lists and name suggestions small in the DOM.
function extendOptions(backwards = false) {
  const start = backwards ? Math.max(0,firstShown - 12) : shown;
  const end = backwards ? firstShown : Math.min(shown + 12,options.length);
  const html = optionRows(start,end);
  if (backwards) {
    const remaining = suggest.scrollHeight - suggest.scrollTop;
    suggest.querySelector("button").insertAdjacentHTML("beforebegin",html);
    firstShown = start;
    suggest.scrollTop = suggest.scrollHeight - remaining;
  } else {
    suggest.insertAdjacentHTML("beforeend",html);
    shown = end;
  }
}
suggest.onscroll = () => {
  if (firstShown && suggest.scrollTop < 100) extendOptions(true);
  else if (shown < options.length && suggest.scrollTop + suggest.clientHeight >= suggest.scrollHeight - 100) extendOptions();
};
function fitSuggestions() {
  if (suggest.hidden) return;
  const height = window.visualViewport?.height ?? innerHeight;
  suggest.style.setProperty("--available", Math.max(80, Math.min(height*.36,height-210))+"px");
  // Leave the first result clickable for tag searches. Age and language
  // prompts are short-lived choices that float over the current list.
  if (options[0]?.shortcut) $("#site").style.removeProperty("--options-space");
  else $("#site").style.setProperty("--options-space",suggest.offsetHeight+8+"px");
}
window.visualViewport?.addEventListener("resize", fitSuggestions);
if (window.ResizeObserver) new ResizeObserver(fitSuggestions).observe(suggest);
else window.addEventListener("resize",fitSuggestions);
$("#collapse-options").onclick = () => { hideOptions(); input.focus({preventScroll:true}); };
const tagMenus = new Map();
function showOptions(start) {
  firstShown = shown = start;
  const tags = options.filter(option => option.tag).length;
  const {scope,needle} = options[0];
  const label = {mechanic:"机制",category:"类别"}[scope] || "标签";
  const person = options[0].person;
  // Cache only the two unfiltered, immutable dictionaries. Matching words
  // and replacement offsets still come from the current query.
  const cacheable = !needle && tags === options.length && (scope === "mechanic" || scope === "category");
  suggest.innerHTML = tags || person ? '<div class="suggest-head" aria-hidden="true"><span>' +
    (person ? creditRoles.find(([key]) => key === scope)[2] : tags + ' 个' + label) +
    '</span><span class="desktop-tip">↑ ↓ 选择　回车填入</span><span>收录款数</span></div>' : "";
  if (!tags || options.some(x => x.entry)) return extendOptions();
  let list = cacheable && tagMenus.get(scope);
  if (list) list.querySelector('[aria-selected=true]')?.setAttribute("aria-selected","false");
  else {
    list = document.createElement("div");
    list.setAttribute("role","presentation");
    list.innerHTML = optionRows(0,options.length,options.length > 24);
    if (cacheable) tagMenus.set(scope,list);
  }
  suggest.append(list);
  firstShown = 0;
  shown = options.length;
}
function showChoices(choices) {
  options = choices;
  if (!options.length) return hideOptions();
  selected = -1;
  input.removeAttribute("aria-activedescendant");
  showOptions(0);
  suggest.hidden = false;
  $("#collapse-options").hidden = false;
  fitSuggestions();
  suggest.scrollTop = 0;
  input.setAttribute("aria-expanded", "true");
}
function requestCredits() {
  if (!html.dataset.index) return;
  if (failures.has("credits")) return showFailure("credits");
  if (!html.dataset.credits) {
    if (unfinishedCredit(state.q,terms)) return showCreditDraft();
    return load("credits");
  }
  const {role,needle,request,query:q,to} = credits.options;
  worker.postMessage({type:"suggestCredits",role,needle,request,q,to});
}
function showCreditOptions({request,choices,to}) {
  const result = credits.take("options",request,input.value);
  if (!result) return;
  const {from,prefix,needle,role,continuation} = result;
  if (document.activeElement !== input || composing) return hideOptions();
  // A word after a surname may start a new tag or field, e.g. d:Knizia 工.
  if (!choices.length && continuation)
    return showChoices(suggestions(input.value,terms,input.selectionStart,false,library.labels,true,false));
  if (choices.length === 1 && choices[0].token === needle) return hideOptions();
  showChoices(choices.map(person => ({from,to,scope:role,value:prefix+person.token,person,
    needle:needle.replace(/^"|"$/g,"").toLowerCase()})));
}
function completeText(browse = false) {
  if (credits.edit || composing || input.selectionStart !== input.selectionEnd || document.activeElement !== input) return hideOptions();
  const choices = suggestions(input.value, terms, input.selectionStart, browse, library.labels, !!urls.credits)
    .filter(({value}) => chinese || value !== "有中文")
    .filter(({value,browse}) => meta.credits?.publisher || !browse || !/^(pub|publisher|出版社):$/i.test(value))
    .filter(({value,browse}) => meta.credits?.first || !browse || !/^(first|首发):$/i.test(value))
    .filter(({shortcut}) => meta.pollPacks || !shortcut)
    .filter(({alias}) => !alias || aliasCounts?.[alias.role+alias.id]);
  credits.blur();
  if (!choices[0]?.role) return showChoices(choices.length ? choices : rangeSuggestions(input.value));
  hideOptions();
  credits.start("options",input.value,choices[0]);
  requestCredits();
}
// A click can arrive while only the first batch is available, or while
// an incomplete field has no search result. Keep the intent across retries.
function resumeCreditEdit() {
  if (failures.has("worker")) return showFailure("worker");
  if (failures.has("credits")) return showFailure("credits");
  results.setAttribute("aria-busy","true");
  randomButton.disabled = true;
  if (!html.dataset.credits) {
    status("正在确认署名…");
    return load("credits");
  }
  const {request,q,resolve} = credits.edit;
  worker.postMessage({type:"resolveCreditEdit",request,q,...resolve});
}

function applyCredit(q,choice,resolved) {
  const {text,caret,resolve} = editCredit(q,choice,terms,resolved);
  if (resolve) {
    hideOptions();
    // As with an immediate selection, consume the detail history entry.
    if (!$("#detail").open) navigation.consumeDetail();
    credits.start("edit",state.q,{q,choice,resolve});
    return resumeCreditEdit();
  }
  update(text);
  if (caret != null) {
    input.focus({preventScroll:true});
    input.setSelectionRange(caret,caret);
  }
}

function choose(index) {
  const option = options[index];
  if (!option) return;
  const {text, caret} = insertSuggestion(input.value, option);
  const person = option.person || option.alias;
  if (person) return applyCredit(text,{word:option.value,caret,name:person.name,id:person.identity || person.id});
  if (option.range) applyRange(text);
  else update(text);
  input.focus({preventScroll:true});
  input.setSelectionRange(caret, caret);
  if (option.browse) completeText();
}
function chooseTag(button, negative) {
  const {tag:id,credit} = button.dataset;
  $("#detail").close();
  const q = sharePanelOpen() ? "" : state.q;
  if (credit) {
    const resolved = current?.sequence === listSequence ? current.resolvedCredits : null;
    return applyCredit(q,{word:credit,negative,id:+button.dataset.creditId,name:button.dataset.creditName || button.textContent},resolved);
  }
  update(terms[id] ? toggleTag(q, id, terms, negative)
    : toggleToken(q, (negative ? "!" : "") + button.textContent.trim()));
}
function toggleFilter(word, group, force) {
  update(toggleToken(state.q, word, group, force, terms));
}
function changePage(value) {
  // The pre-rendered homepage already knows its page count.
  const pages = current?.pages ?? (!html.dataset.index && !$(".pager").hidden && state.sort === defaultOrder
    ? Number($("#pages").textContent.replaceAll(",","")) : 0);
  if (value < 1 || value > pages || !Number.isInteger(value)) return;
  state.page = value;
  submit();
  window.scrollTo(0, 0);
}

// Only rewrite committed input. A single full-width symbol may become two
// characters, so map both ends of the selection before replacing the value.
function correctInput() {
  const raw = input.value;
  const normalized = normalizeSyntax(raw);
  if (raw !== normalized) {
    const {selectionStart:start, selectionEnd:end, selectionDirection:direction} = input;
    const position = i => i === raw.length ? normalized.length : normalizeSyntax(raw.slice(0, i)).length;
    input.value = normalized;
    input.setSelectionRange(position(start), position(end), direction);
  }
  return normalized;
}
function inputChanged() {
  // A lone question mark opens help without changing the search or its URL.
  if (/^\s*[?？]\s*$/.test(input.value)) {
    input.value = state.q;
    input.select();
    showGuide();
    return;
  }
  const value = correctInput();
  if (state.q === value) return;
  update(value, true);
  completeText();
}
input.addEventListener("beforeinput", event => {
  if (event.isComposing || composing) return;
  if (event.cancelable && ["historyUndo","historyRedo"].includes(event.inputType)) {
    event.preventDefault();
    return restoreQuery(event.inputType === "historyRedo");
  }
  beforeEdit = {...querySnapshot(),type:event.inputType};
});
input.addEventListener("blur", () => {
  typingRun = null;
  navigation.flushPending();
});
input.addEventListener("compositionstart", () => {
  beforeEdit = querySnapshot();
  composing = true;
  if (credits.cancel()) submit();
  hideDrawHint();
  hideOptions();
});
input.addEventListener("compositionend", () => {
  composing = false;
  inputChanged();
});
input.oninput = event => {
  if (!event.isComposing && !composing) inputChanged();
};
input.onclick = () => completeText(true);
input.onkeyup = event => {
  if (["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) completeText();
};
input.onkeydown = event => {
  if (event.isComposing || composing || event.altKey || event.metaKey || event.ctrlKey) return;
  if (!options.length && event.key === "ArrowDown") completeText(true);
  if (!options.length) return;
  if (["ArrowDown","ArrowUp"].includes(event.key)) {
    event.preventDefault();
    if (selected >= 0) $("#hint-" + selected).setAttribute("aria-selected", "false");
    selected = (selected + (event.key === "ArrowDown" ? 1 : selected < 0 ? 0 : -1) + options.length) % options.length;
    if (selected > shown || selected < firstShown - 1) showOptions(Math.max(0, selected - 11));
    else if (selected === shown || selected < firstShown) extendOptions(selected < firstShown);
    const row = $("#hint-" + selected);
    row.setAttribute("aria-selected", "true");
    row.scrollIntoView({block:"nearest"});
    input.setAttribute("aria-activedescendant", "hint-" + selected);
  }
  if ((event.key === "Tab" && !event.shiftKey && (selected >= 0 || options[0].from !== options[0].to)) ||
      (event.key === "Enter" && selected >= 0)) {
    event.preventDefault();
    choose(Math.max(selected, 0));
  }
};
$("#search").onsubmit = event => {
  event.preventDefault();
  hideOptions();
  if (!composing) {
    navigation.sync(true);
    input.blur();
    if (current && !randomButton.disabled) drawHint(current);
  }
};
let outsidePress = false;
$("#search").addEventListener("focusout", event => {
  if (outsidePress) return;
  if (!$("#search").contains(event.relatedTarget)) hideOptions();
});
// Preserve the input focus without cancelling the tap itself in mobile WebKit.
suggest.onmousedown = event => event.preventDefault();
document.addEventListener("keydown", event => {
  hideDrawHint();
  if (event.defaultPrevented || event.isComposing || composing || $("dialog[open]")) return;
  const help = event.key === "?" || event.key === "？";
  if (!help && event.target.closest("#library")) return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey &&
      (event.key.toLowerCase() === "z" || (event.ctrlKey && event.key.toLowerCase() === "y"))) {
    if (event.target !== input && (html.dataset.library || event.target.isContentEditable ||
        event.target.matches("input:not([type=checkbox]),textarea,select:not([data-age])") ||
        !$("#variants").hidden || location.hash.startsWith("#s="))) return;
    event.preventDefault();
    if (!event.repeat) restoreQuery(event.shiftKey || event.key.toLowerCase() === "y");
    return;
  }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target.isContentEditable || event.target.matches("input,textarea,select") ||
        html.dataset.library || !popup.hidden || !suggest.hidden || !$("#variants").hidden ||
        $(".pager").hidden || results.getAttribute("aria-busy") === "true") return;
    const forward = event.key === "ArrowRight";
    if ($(forward ? "#next" : "#prev").disabled) return;
    event.preventDefault();
    if (!event.repeat) changePage(state.page + (forward ? 1 : -1));
    return;
  }
  if (event.key === "Escape") {
    if (!anchor && suggest.hidden && !event.target.matches("input,textarea,select")) {
      const button = $('#reader .player-toggle[aria-expanded="true"]');
      if (button) return togglePlayerVotes(button);
    }
    if (anchor) anchor.focus();
    else if (suggest.hidden) input.blur();
    hideMenu();
    hideOptions();
    return;
  }
  if ((!help && event.key !== "/") || event.ctrlKey || event.metaKey || event.altKey) return;
  // Text fields handle punctuation themselves, including the search box's lone "?".
  if (event.target.isContentEditable || event.target.matches("input:not([type=checkbox]),textarea,select")) return;
  event.preventDefault();
  if (help) showGuide();
  else {
    hideMenu();
    input.focus();
  }
});
document.addEventListener("pointerdown", event => {
  hideDrawHint();
  if (!popup.contains(event.target) && !event.target.closest("[data-filter]")) hideMenu();
  outsidePress = !suggest.hidden && !$("#search").contains(event.target);
});
document.addEventListener("pointercancel", () => { outsidePress = false; });
document.addEventListener("pointerup", () => {
  if (outsidePress) setTimeout(() => { outsidePress = false; },0);
});
document.addEventListener("click", event => {
  outsidePress = false;
  if (!suggest.hidden && !$("#search").contains(event.target)) hideOptions();
},true);
document.addEventListener("contextmenu", event => {
  const tag = event.target.closest("[data-tag],[data-credit]");
  if (tag) { event.preventDefault(); chooseTag(tag, true); }
});
document.addEventListener("click", event => {
  const credit = event.target.closest("a[data-credit]");
  if (credit) {
    // Modified clicks and middle clicks follow the independent search link.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    waitingForId = null;
    return chooseTag(credit, false);
  }
  const button = event.target.closest("button");
  const item = event.target.closest("[data-id]");
  if (item || (button && !button.closest("#notice"))) waitingForId = null;
  if (item && button?.hasAttribute("data-open")) {
    if (results.inert || item.matches(".record") && layout.select(item)) return;
    const id = +item.dataset.id;
    const row = (current ?? previousResults)?.rows.find(row => row.id === id);
    if (row) showDetail(row);
    else {
      waitingForId = id;
      if (failures.has("top") || failures.has("worker")) retry();
      else if (html.dataset.index) openRequestedCard(id);
      else status("正在读取游戏详情…");
    }
    return;
  }
  if (!button) return;
  if (button.matches(".copy-name")) return copyName(button);
  if (button.id === "reroll") {
    button.disabled = true;
    return startDraw(+button.dataset.previous);
  }
  const data = button.dataset;
  if (data.pollId) return togglePlayerVotes(button);
  if (data.mode) {
    if (button.getAttribute("aria-pressed") === "true") return;
    const hasLevel = popup.querySelector('[data-level][aria-pressed="true"]');
    for (const mode of popup.querySelectorAll("[data-mode]"))
      mode.setAttribute("aria-pressed",String(mode === button));
    for (const level of popup.querySelectorAll("[data-level]"))
      level.dataset.word = "语言依赖"+data.mode+level.dataset.level;
    if (hasLevel) applyMore(changeLanguageMode(state.q,data.mode,terms));
    return;
  }
  if (data.level) return applyMore(toggleToken(state.q,data.word,data.group,undefined,terms));
  if (data.closeFilter != null) {
    anchor?.focus();
    return hideMenu();
  }
  if (data.filter) return showMenu(button);
  if (data.tag) return chooseTag(button, false);
  if (data.removeCondition) return update(removeCondition(state.q,data.removeCondition,terms));
  if (data.word) return toggleFilter(data.word, data.group);
  if (data.sort) { state.sort = data.sort; return update(state.q); }
  if (data.hint != null) return choose(+data.hint);
  if (data.example != null) {
    $("#guide").close();
    return update(button.querySelector("code").textContent);
  }
  if (button.matches(".close")) button.closest("dialog").close();
});
for (const dialog of document.querySelectorAll("dialog")) {
  if (!dialog.close) dialog.close = () => {};
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
}
$("#clear").onclick = () => { update(""); input.focus(); };
$("#saved").onclick = async () => {
  hideOptions();
  hideMenu();
  const dialog = $("#saved-dialog"), body = dialog.querySelector(".sheet-body");
  body.textContent = "正在读取常用检索…";
  showModal(dialog);
  const opening = ++savedOpening;
  try {
    const [module, db] = await Promise.all([import("./saved-searches.js"), library.storage()]);
    if (!dialog.open || opening !== savedOpening) return;
    module.openSearches(dialog, db, {
      q:state.q.trim(), sort:state.sort, terms, editionLanguages:meta.editionLanguages,
      apply(search) {
        state.sort = search.sort;
        update(search.q);
      },
      focus:() => input.focus({preventScroll:true}),
    });
  } catch {
    if (opening === savedOpening) body.textContent = "未能读取常用检索，请关闭后重试。";
  }
};
let savedOpening = 0;
$("#home").onclick = event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  state.sort = defaultOrder;
  update("");
};
if (chinese) chinese.onchange = event => toggleFilter("有中文", "", event.target.checked);
$("#exclude").onchange = event => toggleFilter("!扩展", "", event.target.checked);
randomButton.onclick = () => startDraw();
function showGuide() {
  hideOptions();
  hideMenu();
  moreCodes.open = false;
  selectTab($('#guide [role="tab"]'));
  showModal($("#guide"));
}
$("#help").onclick = showGuide;
$("#count").onclick = $("#scope").onclick = showCoverage;
$("#privacy-backup").onclick = () => {
  $("#coverage").close();
  library.backup();
};
$("#next").onclick = () => changePage(state.page + 1);
$("#prev").onclick = () => changePage(state.page - 1);
$("#jump").onsubmit = event => { event.preventDefault(); changePage(+$("#jump input").value); };
// A detail and its parent share the same URL. A fragment traversal may
// also fire hashchange after popstate; handle each navigation just once.
let traversed, returnPoint;
function restorePoint() {
  if (!returnPoint || returnPoint.bbgsDetail) return;
  const {bbgsScroll,bbgsFocus} = returnPoint;
  returnPoint = null;
  const target = document.querySelector('[data-game="'+bbgsFocus+'"], [data-id="'+bbgsFocus+'"] [data-open]');
  target?.focus({preventScroll:true});
  window.scrollTo(0,bbgsScroll);
}
async function navigate() {
  navigation.stop();
  const cancelledEdit = credits.cancel();
  const ticket = ++restoring;
  rewritten = null;
  const point = history.state;
  endDraw();
  hideOptions();
  hideMenu();
  returnPoint = point?.bbgsFocus ? point : null;
  if (!point?.bbgsDetail) detailDialog.close();
  const sharing = location.hash.startsWith("#s=");
  if (sharing && html.dataset.library === "shared" && point?.bbgsFocus) restorePoint();
  else {
    const route = library.route();
    // The catalogue behind a share belongs to its URL too. Invalidate any
    // pending search on entry, before the reader can close the shared panel.
    const deferred = navigation.pending();
    const next = deferred || navigation.read();
    const changed = searchChanged(next);
    const failedDraft = failures.has("credits") && needsCreditOptions();
    if (cancelledEdit || changed || (!route && !current && !failedDraft)) {
      if (next.q !== state.q) {
        undoQueries.length = redoQueries.length = 0;
        beforeEdit = typingRun = null;
      }
      state = next;
      waitingForId = null;
      submit();
    }
    if (deferred) navigation.sync(true);
    if (route) await route;
    if (ticket === restoring && !changed) restorePoint();
  }
  if (point?.bbgsDetail && ticket === restoring) {
    const id = point.bbgsDetail;
    const row = current?.rows.find(r => r.id === id) || (await library.resolve([id],true))[0];
    if (row && ticket === restoring && history.state?.bbgsDetail === id) showDetail(row,false,true);
  }
}
window.addEventListener("popstate", () => {
  traversed = location.href;
  const closed = closingDetail;
  closingDetail = null;
  // history.back() is asynchronous. Only the return to this detail's parent
  // may race a new search. Keep the newer input, including focus and caret.
  if (closed && !detailDialog.open && history.state?.bbgsFocus === closed.id &&
      !history.state.bbgsDetail && searchChanged(closed)) {
    if (location.hash.startsWith("#s=")) navigation.leaveShare();
    navigation.sync();
    return;
  }
  navigate();
});
window.addEventListener("hashchange", event => {
  if (event.newURL !== traversed) navigate();
  traversed = null;
});
window.addEventListener("resize", () => {
  if (!popup.contains(document.activeElement)) hideMenu();
});

if (!composing && (config.edited || (input.value && document.activeElement === input))) state.q = correctInput();
if (config.exclude != null) state.q = toggleToken(state.q,"!扩展","",config.exclude,terms);
if (config.chinese != null) state.q = toggleToken(state.q,"有中文","",config.chinese,terms);
if ((!composing && config.edited) || config.exclude != null || config.chinese != null) state.page = 1;
const initialPage = queuedPage ?? (queuedTap === $("#next") ? state.page + 1 : null);
if (initialPage && !composing) state.page = Math.min(initialPage,Number($("#pages").textContent.replaceAll(",","")));
submit();
const openingShare = library.route();
if (history.state?.bbgsDetail) Promise.resolve(openingShare).then(async () => {
  const id = history.state?.bbgsDetail;
  if (!id) return;
  const [row] = await library.resolve([id],true);
  if (row && history.state?.bbgsDetail === id) showDetail(row,false,true);
});
if (openingShare) {
  $("#progress").textContent = "正在打开分享…";
  openingShare.then(() => {
    $("#progress").textContent = "正在读取检索条件…";
    if (!cardFiles || html.dataset.library !== "shared" || !readingShare()) resumeSearch();
  });
} else {
  load("top");
  if (urls.credits && state.q && needsCredits(state.q)) load("credits");
}
if (queuedTap === randomButton) {
  if (!composing && !openingShare && meta.details) startDraw();
} else if (!initialPage && queuedTap?.isConnected) queuedTap.click();
if (!html.hasAttribute("data-wait")) observeCovers();

// WebMCP moved from navigator to document during the browser trials.
if (window.top === window && window.isSecureContext) {
  const context = document.modelContext ?? navigator.modelContext;
  if (context?.registerTool) import("./webmcp.js").then(({register}) => {
    reportIndex = register(context,{worker,load,failures,urls,library});
  }).catch(() => { /* An unavailable browser trial must not affect search. */ });
}
