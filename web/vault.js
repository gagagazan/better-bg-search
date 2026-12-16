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
