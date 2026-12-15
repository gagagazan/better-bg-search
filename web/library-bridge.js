// Only this bridge runs on a fresh search page. The editor, database, image
// renderer and QR encoder load independently on their first use.
import {fold, personalField} from "./query.js";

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
  let labels = [], saved, tags, vault, editor, instance, ticket = 0, pairs;

  // Only tagged games get extra DOM. Rows can leave the page and return
  // from the result cache after an edit, so compare the immutable references.
  let colors;
  const drawn = new WeakMap();
  function paint(target, values, compact) {
    const previous = drawn.get(target);
    if (previous?.values === values && previous?.colors === colors) return;
    if (!values && !previous) return;
    let bar = target;
    if (compact) {
      if (!values) {
        previous.bar.remove();
        drawn.delete(target);
        return;
      }
      bar = previous?.bar ?? document.createElement("div");
      if (!previous) {
        bar.className = "personal-summary";
        target.closest(".record").querySelector(".titles").append(bar);
      }
    }
    drawn.set(target,{values,colors,bar});
    bar.replaceChildren();
    if (!values) return;
    const limit = compact ? 2 : values.length;
    for (const label of values.slice(0,limit)) {
      const button = document.createElement("button");
      button.dataset.personalFilter = label;
      button.dataset.tone = colors?.get(fold(label)) ?? "auto";
      button.title = "检索个人标签「" + label + "」";
      button.textContent = (compact ? "" : "@") + label;
      bar.append(button);
    }
    if (values.length > limit) {
      const more = document.createElement("button");
      more.dataset.open = "";
      more.textContent = "+" + (values.length - limit);
      more.setAttribute("aria-label","查看全部 " + values.length + " 个个人标签");
      more.title = values.slice(limit).join("、");
      bar.append(more);
    }
  }

  function decorate(scope) {
    if (!saved) return;
    for (const button of scope.querySelectorAll(".quick")) {
      const id = +button.dataset.keep;
      paint(button,tags.get(id),true);
      if (instance?.cardControls(button,id)) continue;
      const active = saved.has(id) || tags.has(id);
      if (button.classList.contains("saved") === active) continue;
      button.classList.toggle("saved", active);
      button.querySelector("use").setAttribute("href", active ? "#i-bookmark" : "#i-plus");
    }
    for (const bar of scope.querySelectorAll("[data-personal]"))
      paint(bar,tags.get(+bar.dataset.personal),false);
  }

  function refresh(next, entries, changed, boards, palette) {
    colors = palette;
    const initial = !tags;
    labels = next;
    tags = entries;
    saved = new Set();
    for (const board of boards) for (const group of board.groups) for (const id of group) saved.add(id);
    if (changed) {
      // Transfer repeated labels only once. No personal data enters the public index.
      app.worker.postMessage({type:"personal", pairs, index:labels.map(item => [item.words[0],item.ids])});
      pairs = undefined;
      if (!initial && usesPersonal(app.query)) app.refresh();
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
    if (!tags && usesPersonal(q)) return storage();
  }

  function dispatch(id, job) {
    const part = root.dataset.index;
    if (!part || part === job.sent) return;
    job.sent = part;
    app.worker.postMessage({type:"resolve", request:id, ids:job.ids, details:job.details});
  }
  function resolve(ids, details = false) {
    if (!ids.length || app.failed) return Promise.resolve([]);
    return new Promise(done => {
      jobs.set(++ticket, {ids, details, done});
      dispatch(ticket,jobs.get(ticket));
    });
  }
  function ready() {
    for (const [id,job] of jobs) dispatch(id,job);
  }
  function resolved({request, rows, partial}) {
    const job = jobs.get(request);
    if (!job) return;
    if (partial && rows.length < job.ids.length && !app.failed && app.tail) {
      if (root.dataset.index !== "full") app.more();
      return;
    }
    jobs.delete(request);
    job.done(rows);
  }
  function failed() {
    for (const job of jobs.values()) job.done([]);
    jobs.clear();
  }

  function release() {
    if (location.hash.startsWith("#s=")) {
      history.replaceState(null,"",location.pathname + location.search);
      app.syncURL();
    }
  }
  async function run(action) {
    try {
      editor ??= Promise.all([storage(), import("./library.js")]).then(([db, module]) =>
        instance = module.mountLibrary({...app, resolve, release, decorate, db}));
      await action(await editor);
    } catch (error) {
      if (!instance) editor = null;
      app.error(instance ? error.message : "我的桌游加载失败，请重新加载页面。");
    }
  }

  function route() {
    if (!location.hash.startsWith("#s=")) {
      instance?.leaveShare();
      return false;
    }
    const url = location.href;
    run(lib => { if (url === location.href) return lib.readShare(url); });
    return true;
  }
  mine.onclick = () => run(lib => lib.toggle());
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-keep],[data-personal-filter]");
    if (!button) return;
    const {keep,personalFilter} = button.dataset;
    if (personalFilter) return run(lib => lib.filter(personalFilter));
    const id = +keep;
    const title = button.closest(".record,.leaf")?.querySelector("h2")?.textContent || get("detail-title")?.textContent;
    run(lib => lib.quick(id, title, button.hasAttribute("data-labels")));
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
    backup:() => run(lib => lib.backup()),
    leaveShare:() => instance?.leaveShare(), get labels() { return labels; }};
}
