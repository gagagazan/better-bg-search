export const personalCSS = "/* List markers are local. This sheet travels with the optional vault,\n   so an ordinary first search pays for neither the palette nor its layout. */\n[data-tone] {\n  --ink:var(--sub);\n  --label-text:color-mix(in srgb,var(--ink) 84%,var(--text));\n  --label-bg:color-mix(in srgb,var(--ink) 11%,var(--surface));\n}\n[data-tone=red]    {--ink:#a23e32;--light-ink:#ef9d89}\n[data-tone=amber]  {--ink:#875918;--light-ink:#e7bf73}\n[data-tone=green]  {--ink:#466a38;--light-ink:#a9ce89}\n[data-tone=teal]   {--ink:#176c68;--light-ink:#7dcdc1}\n[data-tone=blue]   {--ink:#3d629f;--light-ink:#93bbee}\n[data-tone=purple] {--ink:#705199;--light-ink:#c2abf0}\n[data-tone=rose]   {--ink:#9b456b;--light-ink:#eb9bbd}\n[data-theme=dark] [data-tone] {\n  --ink:var(--light-ink,var(--sub));\n  --label-bg:color-mix(in srgb,var(--ink) 14%,var(--surface));\n}\n.personal-summary,.personal-actions [data-personal]:not(:empty) {\n  display:flex;align-items:center;gap:4px;min-width:0;\n}\n.personal-summary {margin-top:4px;font:500 12px/1.4 var(--ui)}\n.personal-actions [data-personal]:not(:empty) {\n  flex:1 0 100%;flex-wrap:wrap;gap:6px;margin:3px 0 7px;font-size:13px;\n}\nbutton[data-personal-filter] {\n  border-radius:max(3px,var(--radius));color:var(--label-text);background:var(--label-bg);\n}\n.personal-actions [data-personal-filter] {padding:3px 8px;min-height:28px;text-align:left}\n.personal-summary [data-personal-filter] {\n  display:block;min-width:0;max-width:12em;text-overflow:ellipsis;white-space:nowrap;overflow:hidden;padding:2px 6px;\n}\n.personal-summary [data-open] {flex:none;color:var(--sub);padding:2px;min-width:22px}\n.personal-summary button:hover {text-decoration:underline;text-underline-offset:2px}\n[data-variant=D] .record:has(.personal-summary) {grid-template-rows:auto auto}\n[data-variant=D] .personal-summary {margin-block:3px}\n@media (min-width:961px) {\n  [data-variant=D][data-library] .record:has(.personal-summary) .numbers {min-height:24px;align-items:center}\n  /* In split view, let the list names use the space below the player count. */\n  [data-variant=B][data-library] .personal-summary {margin-right:-58px}\n  [data-variant=B][data-library] .record:has(.personal-summary) :is(.people,.minutes,.grade) {align-self:start;margin-top:16px}\n}\n[data-variant=B] .titles:has(.personal-summary) {padding-block:4px}\n[data-variant=B] .personal-summary {margin-top:2px}\n@media (min-width:901px) {\n  [data-variant=B]:not([data-library]) .titles:has(.personal-summary) {\n    display:grid;grid-template-columns:minmax(0,max-content) minmax(0,1fr);gap:0 10px;\n  }\n  [data-variant=B] .personal-summary {grid-column:1 / -1}\n}\n@media (min-width:1161px) and (hover:hover) {\n  [data-variant=B] .record:has(.personal-summary)>.links {\n    justify-self:end;transform:translate(-18px,12px);gap:9px;\n  }\n  [data-variant=B]:not([data-library]) .personal-summary {padding-right:116px}\n  html[data-library][data-variant=B] .record:has(.personal-summary)>.links {\n    grid-area:tm-start / tm-start / score-end / score-end;transform:translateY(17px);\n  }\n}\n@media (max-width:560px) {\n  /* Use the space below the player count, leaving the score and bookmark free. */\n  [data-variant=B] .personal-summary {margin-right:-63px;margin-top:4px}\n  [data-variant=B] .record:has(.personal-summary) :is(.ordinal,.people,.minutes,.grade) {align-self:start;margin-top:16px}\n  [data-variant=B] .record:has(.personal-summary)>.quick {top:10px}\n}\n@media (max-width:535px) {\n  :is([data-variant=C],[data-variant=E]):not([data-destination]) .personal-summary {margin-right:-32px}\n  .personal-summary {gap:3px}\n  .personal-summary [data-personal-filter] {padding-inline:4px}\n}\n";
import {empty, key, listIndex, renameLists} from "./collection.js";
import {fold} from "./query.js";
export {labelPairs} from "./collection.js";

// Only explicitly saved searches enter the vault, never the input history.
// Ordinary searches don't open IndexedDB on a first visit. One transaction
// covers an entire import, including any saved queries that use a list.
const stores = ["state","boards"];
const marker = "bbgs-revision";

function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("bbgs-local", 1);
    request.onupgradeneeded = () => {
      for (const name of stores) request.result.createObjectStore(name);
    };
    request.onerror = request.onblocked = () => reject(new Error("无法打开本地数据库。"));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function read(db) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(stores);
    const version = tx.objectStore("state").get("revision");
    const order = tx.objectStore("state").get("order");
    const searches = tx.objectStore("state").get("searches");
    const boards = tx.objectStore("boards").getAll();
    tx.onabort = () => reject(new Error("本地资料未能读出，请刷新后再试。"));
    tx.oncomplete = () => {
      const records = new Map(boards.result.map(b => [b.id,b]));
      const sorted = (order.result || []).map(id => records.get(id)).filter(Boolean);
      resolve({version:version.result, data:{boards:sorted,searches:searches.result ?? []}});
    };
  });
}

function write(db, current, next) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, "readwrite");
    // Existing revisions have no prefix and still trigger restoration. With
    // no card decorations or lists the vault can wait for an explicit click.
    const state = tx.objectStore("state");
    const revision = (next.boards.length ? "" : "q:") + key();
    const check = state.get("revision");
    let stale = false;
    check.onsuccess = () => {
      if (check.result !== current.version) {
        stale = true;
        return tx.abort();
      }
      const before = current.data;
      if (before.searches !== next.searches) state.put(next.searches,"searches");
      if (before.boards !== next.boards) {
        const store = tx.objectStore("boards");
        const left = new Map(before.boards.map(b => [b.id,b]));
        for (const board of next.boards) {
          if (board !== left.get(board.id)) store.put(board,board.id);
          left.delete(board.id);
        }
        for (const id of left.keys()) store.delete(id);
        state.put(next.boards.map(b => b.id), "order");
      }
      state.put(revision,"revision");
    };
    tx.onabort = () => reject(new Error(stale ? "其他页面已更新资料。请重新打开后再操作。" :
      "保存失败。请检查浏览器的存储空间，之前的资料已保留。"));
    tx.oncomplete = () => resolve(revision);
  });
}

export async function openVault(notify) {
  let db, current = {version:undefined, data:empty()};
  let busy = true, pending = false, reading;
  function onStorage(event) {
    if (event.key === marker && event.newValue !== current.version) refresh().catch(() => {});
  }
  try {
    db = await connect();
    window.addEventListener("storage", onStorage);
    do {
      pending = false;
      current = await read(db);
    } while (pending);
  } catch {
    if (db) window.removeEventListener("storage", onStorage);
    db?.close();
    db = null;
    pending = false;
  }
  busy = false;
  let index = listIndex(current.data.boards);
  const listeners = new Set();
  function publish(next, external) {
    const boardsChanged = current.data.boards !== next.data.boards;
    current = next;
    if (boardsChanged) {
      const before = index;
      index = listIndex(next.data.boards,before);
      const changed = before.labels !== index.labels;
      let rename;
      if (changed && before.lists.length && index.lists.length) {
        const titles = new Map(before.lists.map(b => [b.id,b.title]));
        const names = new Map();
        for (const board of index.lists) {
          const old = titles.get(board.id);
          if (old && old !== board.title) names.set(fold(old),board.title);
        }
        if (names.size) rename = q => renameLists(q,names);
      }
      notify(index,changed,next.data.boards,rename);
    }
    for (const fn of listeners) fn(external);
  }
  // One read at a time. Notifications arriving during a read or a write
  // request a fresh snapshot instead of publishing a known stale result.
  async function drain() {
    try {
      while (pending && !busy) {
        pending = false;
        const old = current, next = await read(db).catch(() => null);
        if (busy || current !== old) pending = true;
        if (!pending && next && next.version !== old.version) publish(next, true);
      }
    } finally {
      reading = null;
    }
  }
  async function refresh() {
    if (!db) return;
    pending = true;
    if (!busy) reading ??= drain();
    return reading;
  }
  if (db) {
    window.addEventListener("pageshow", event => {
      if (event.persisted) refresh().catch(() => {});
    });
  }
  notify(index,!!index.labels.length,current.data.boards);
  return {
    get data() { return current.data; },
    get saving() { return busy; },
    get refreshing() { return !!reading || pending; },
    get temporary() { return !db; },
    listen(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async save(next, expected) {
      if (busy) throw new Error("正在保存，请稍后再试。");
      if (expected !== current.data) throw new Error("资料已经更新，请重新操作。");
      busy = true;
      try {
        const version = db ? await write(db,current,next) : key();
        if (db) {
          try { localStorage.setItem(marker, version); } catch {}
        }
        publish({version, data:next}, false);
      } catch (error) {
        busy = false;
        await refresh().catch(() => {});
        throw error;
      }
      busy = false;
      if (pending) refresh().catch(() => {});
    },
  };
}
