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
