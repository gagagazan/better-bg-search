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
