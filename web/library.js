import {orderedList, countGames, changeBoard, convertBoard, createBoard, groupOf, key, localCopy, mergeBackup, move, names, tierLabels} from "./collection.js";
import {forms} from "./library-forms.js";
import {resultControls} from "./library-controls.js";
import {escape, icon, number} from "./render.js";
import {personalWord} from "./query.js";

const tabs = {list:names.list,tier:names.tier};
const local = type => {
  try { return localStorage.getItem("bbgs-" + type); } catch { return null; }
};
function remember(type, value) {
  try { localStorage.setItem("bbgs-" + type,value); } catch {}
}

export function mountLibrary(app) {
  const style = document.createElement("style");
  style.textContent = libraryCSS;
  document.head.append(style);
  const get = id => document.getElementById(id);
  const root = document.documentElement, panel = get("library"), dialog = get("manage");
  const mine = get("mine"), picking = get("picking"), mobile = matchMedia("(max-width:960px)");
  let db, edit, controls, warning = "", preview;
  const cache = new Map(), visible = new Map();
  const ids = {list:local("list"), tier:local("tier")};
  let tab = local("tab") || "list", shared, target, drawID = 0, toastTimer;
  let opener, previousFocus;
  if (!Object.prototype.hasOwnProperty.call(tabs,tab)) tab = "list";
  const toast = document.createElement("div");
  toast.id = "saved-note";
  toast.setAttribute("role","status");
  toast.hidden = true;
  document.body.append(toast);
  // A shared board is self-contained. Only opening personal tools or saving
  // a copy needs the local database, which can be slow in embedded browsers.
  function connect(vault) {
    if (db) return;
    db = vault;
    if (db.temporary) warning = '<p class="warning">浏览器未允许本地保存。资料暂存在本页，请在离开前导出。</p>';
    edit = forms({db, sheet, guard, done, select, open, show, backup,
      rememberChoice(board) { if (panel.hidden && !target) select(board); }});
    controls = resultControls({edit, put, guard, decorate:app.decorate});
    db.listen(onStorage);
  }
  function syncControls() {
    if (!controls) return;
    if (target) controls.set(target.type,target);
    else if (shared || panel.hidden) controls.set(null);
    else controls.set(tab,current());
  }
  const transfer = {ordered, get db() { return db; }, sheet, guard, done, games, select, shareHost:app.shareHost,
    currentList:() => shared ? null : ids.list,
    async catalog(ids) { await resolve(ids); return cache; }};
  async function backup() { (await import("./transfer.js")).backup(transfer); }
  function coverObserver(root = null) {
    return new IntersectionObserver((entries,observer) => {
      for (const item of entries) if (item.isIntersecting) {
        observer.unobserve(item.target);
        app.showCover(item.target);
      }
    }, {root,rootMargin:"80px"});
  }
  const watcher = coverObserver();

  function flash(message, before, onUndo) {
    clearTimeout(toastTimer);
    toast.hidden = !message;
    if (!message) return;
    toast.replaceChildren();
    const text = document.createElement("span");
    text.textContent = message;
    toast.append(text);
    if (before) {
      const after = db.data;
      const undo = document.createElement("button");
      undo.textContent = "撤销";
      undo.onclick = guard(async () => {
        await db.save(before, after);
        onUndo?.();
        flash("已撤销");
      });
      toast.append(undo);
    }
    toastTimer = setTimeout(() => { toast.hidden = true; }, before ? 6000 : 3400);
  }
  function guard(action) {
    return async event => {
      if (event?.type === "submit") event.preventDefault();
      const error = dialog.querySelector(".form-error");
      if (error) error.hidden = true;
      try { await action(event); }
      catch (e) {
        if (!dialog.open) return flash(e.message);
        const out = dialog.querySelector(".form-error");
        out.hidden = false;
        out.textContent = e.message;
      }
    };
  }
  function done(message, before) {
    dialog.close();
    if (message) {
      get("detail").close();
      flash(message,before);
    }
  }
  function sheet(title, html) {
    flash("");
    dialog.innerHTML = '<div class="sheet-head"><h2 id="manage-title" title="' + escape(title) + '">' + escape(title) +
      '</h2><button class="close" aria-label="关闭">' + icon("close") + '</button></div>' +
      '<div class="form-error" role="alert" hidden></div><div class="sheet-body">' + warning + html + '</div>';
    if (!dialog.open) app.showModal(dialog);
    const body = dialog.querySelector(".sheet-body");
    body.scrollTop = 0;
    for (const b of body.querySelectorAll("[data-cancel]")) b.onclick = () => dialog.close();
    return body;
  }
  function select(board) {
    // Saving a game from a read-only link may target a different board type.
    // Keep the shared page unchanged until the user chooses to leave it.
    if (shared) return;
    tab = board.type;
    ids[tab] = board.id;
    if (target) target = null;
    visible.clear();
    remember("tab",tab);
    remember(tab, board.id);
    if (!panel.hidden) draw(true);
    pickBar();
  }
  function current() {
    if (shared) return shared;
    const boards = db.data.boards.filter(b => b.type === tab);
    return boards.find(b => b.id === ids[tab]) || boards[0];
  }
  function pickBar() {
    if (!target) {
      picking.hidden = true;
      delete root.dataset.picking;
      return;
    }
    picking.hidden = false;
    root.dataset.picking = "true";
    picking.innerHTML = '<span>添加到「' + escape(target.title) + '」</span><button>完成</button>';
    picking.querySelector("button").onclick = () => open(target.type);
  }
  function pick(board) {
    target = board;
    close(false);
    pickBar();
    window.scrollTo(0,0);
    get("query").focus({preventScroll:true});
  }
  function place() {
    const full = !panel.hidden && mobile.matches;
    get("site").inert = get("collection").inert = full;
    if (get("reader")) get("reader").inert = full;
    if (panel.hidden) delete root.dataset.library;
    else root.dataset.library = shared ? "shared" : "local";
    mine.setAttribute("aria-expanded",String(!panel.hidden));
    syncControls();
  }
  mobile.addEventListener("change", () => {
    place();
    if (shared && !mobile.matches) app.resumeSearch();
  });

  function open(type = tab) {
    if (panel.hidden) {
      opener = document.activeElement;
      previousFocus = window.scrollY;
    }
    tab = type;
    if (!shared) remember("tab", type);
    target = null;
    pickBar();
    panel.hidden = false;
    place();
    visible.clear();
    draw(true);
    if (!mobile.matches && shared) window.scrollTo(0,0);
    if (shared) panel.querySelector(".read-only").focus({preventScroll:true});
    else if (mobile.matches) panel.querySelector("button")?.focus({preventScroll:true});
  }
  function close(returnFocus = true, release = app.release) {
    stopDrag();
    hideTip();
    more?.disconnect();
    if (shared) {
      release();
      shared = null;
      tab = local("tab") || "list";
      if (!Object.prototype.hasOwnProperty.call(tabs,tab)) tab = "list";
    }
    watcher.disconnect();
    drawID++;
    panel.hidden = true;
    panel.replaceChildren();
    place();
    if (returnFocus) {
      if (mobile.matches) window.scrollTo(0,previousFocus || 0);
      (opener?.isConnected && opener !== document.body ? opener : mine).focus({preventScroll:true});
    }
  }

  function cacheRows(rows) {
    for (const row of rows) cache.set(row.id,{...row,title:row.display || row.name});
  }
  const placeholder = id => ({id,title:"BGG #" + id,missing:true});
  let retryTiles;
  async function resolve(requested, onPartial) {
    const missing = requested.filter(id => !cache.has(id));
    if (!missing.length) return;
    const {rows,partial} = await app.lookup(missing,false,onPartial);
    cacheRows(rows);
    // A partial reply can confirm a title but cannot prove a game is absent.
    if (!partial) for (const id of missing) if (!cache.has(id)) cache.set(id,placeholder(id));
  }
  async function games(board) {
    const all = board.groups.flat();
    await resolve(all);
    const out = new Map();
    await Promise.all(all.map(async id => {
      const game = cache.get(id) ?? placeholder(id);
      const cover = game.missing ? undefined : await app.coverURL(id,game.pack,undefined,"print");
      out.set(id,{...game,cover});
    }));
    return out;
  }
  // Allow for a slow mobile round trip before competing with a much larger
  // catalog download. A missing file or a rejected fetch falls back at once.
  async function briefly(request) {
    let timer;
    try {
      return await Promise.race([request,new Promise(resolve => { timer = setTimeout(resolve,3000); })]);
    } finally { clearTimeout(timer); }
  }
  let selection = 0;
  async function show(id) {
    const ticket = ++selection, board = shared;
    const shelf = cache.get(id)?.shelf;
    let row, quick;
    if (board && shelf != null && root.dataset.index !== "full") {
      // A visitor may tap a newly visible tile before its search columns
      // arrive. The picker already has a small file with the same details.
      quick = app.shelfRows(shelf).then(rows => rows?.find(r => r.id === id)).catch(() => null);
      if (mobile.matches && !root.dataset.index) row = await briefly(quick);
    }
    if (!row && ticket === selection && board === shared) {
      const lookup = app.resolve([id],true).then(rows => rows[0]);
      row = quick ? await Promise.race([quick.then(r => r || lookup),lookup]) : await lookup;
    }
    if (ticket !== selection || board !== shared) return;
    if (row) return app.showDetail(row);
    sheet("BGG #" + id, '<p>当前目录暂未收录这款游戏。导出和再次分享时仍会保留它。</p>' +
      '<div class="actions"><a href="https://boardgamegeek.com/boardgame/' + id +
      '" target="_blank" rel="noopener noreferrer">查看 BGG' + icon("ext") + '</a></div>');
  }
  function initials(title) {
    return title.split(/[\s:–-]+/).slice(0,2).map(word => Array.from(word)[0]).join("").toUpperCase();
  }

  async function previewImport(board,signal) {
    const ids = board.groups[0];
    signal.throwIfAborted();
    await resolve(ids);
    signal.throwIfAborted();
    if (document.querySelector("dialog[open]")) throw new Error("请先关闭当前弹窗，再预览清单。");
    const count = Object.keys(board.reviews ?? {}).length;
    const body = sheet("导入清单",
      '<h3>' + escape(board.title) + '</h3><p class="note">助手整理 · ' + ids.length + ' 款桌游' +
      (count ? ' · ' + count + ' 条短评' : '') + '</p><ol class="import-games">' +
      ids.map(id => {
        const {title,pack} = cache.get(id) ?? placeholder(id);
        const comment = board.reviews?.[id]?.comment;
        return '<li data-id="' + id + '"><span class="book-pic" aria-hidden="true" data-pack="' + (pack ?? "") +
          '"><span>' + escape(initials(title)) + '</span></span><div><strong>' + escape(title) + '</strong>' +
          (comment ? '<p dir="auto">' + escape(comment) + '</p>' : '') + '</div></li>';
      }).join("") + '</ol><div class="actions import-actions">' +
      (count ? '<small>短评不会随清单分享</small>' : '') +
      '<button data-cancel>取消</button><button class="primary">保存清单</button></div>');
    // This draft creates a new list. Its merge reads the latest vault only on confirmation.
    body.dataset.independentDraft = "";
    const actions = body.querySelector(".import-actions"), save = actions.querySelector(".primary");
    body.after(actions);
    const covers = coverObserver(body);
    for (const pic of body.querySelectorAll(".book-pic")) covers.observe(pic);
    dialog.addEventListener("close",function clearDraft() {
      // A previous close event can arrive after this dialog has reopened.
      if (dialog.open && body.isConnected) return;
      dialog.removeEventListener("close",clearDraft);
      covers.disconnect();
      if (body.isConnected) dialog.replaceChildren();
    });

    // Only the user's confirmation can open the vault or persist this draft.
    save.onclick = guard(async event => {
      if (!event.isTrusted || save.disabled) return;
      save.disabled = true;
      try {
        if (!db) connect(await app.storage());
        if (!dialog.open || !save.isConnected) return;
        if (db.temporary) throw new Error("浏览器未允许本地保存，请开启后重试。");
        const before = db.data;
        const {data,newBoards} = mergeBackup(before,{boards:[board],searches:[]});
        if (!newBoards) return done("已有相同的清单，已跳过");
        await db.save(data,before);
        if (!dialog.open || !save.isConnected) return;
        const added = data.boards[data.boards.length-1];
        done("已保存「" + added.title + "」",before);
        if (shared) close(false);
        select(added);
        if (panel.hidden) open("list");
      } finally { save.disabled = false; }
    });
  }

  const modes = {forward:"清单顺序 ↑",reverse:"清单顺序 ↓",high:"打分从高到低",low:"打分从低到高"};
  const preferences = new Map();
  function orderOf(board) {
    if (board?.type !== "list" || board === shared) return "forward";
    const mode = preferences.get(board.id) || local("order-" + board.id);
    return Object.prototype.hasOwnProperty.call(modes,mode) ? mode : "forward";
  }
  function ordered(board) {
    return orderedList(board,orderOf(board));
  }
  let manual, more;
  panel.onchange = event => {
    if (!event.target.matches(".list-order")) return;
    const id = current().id, mode = event.target.value;
    preferences.set(id,mode);
    remember("order-" + id,mode);
    visible.clear();
    draw(true);
    panel.querySelector(".list-order").focus({preventScroll:true});
  };

  function tile(id, cloud, review) {
    const game = cache.get(id), title = game?.title || "BGG #" + id;
    const info = game && !game.missing ? ' data-pack="' + (game.pack ?? "") + '"' : "";
    const scored = review?.rating !== undefined;
    const annotation = review ? '<span class="book-review">' +
      (scored ? icon("star") + review.rating : "") + (review.comment ? icon("review") : "") + '</span>' : "";
    const status = (cloud ? "，云评" : "") + (scored ? (shared ? "，清单作者评分 " : "，我的评分 ") + review.rating + " 分" : "") +
      (review?.comment ? "，有短评" : "");
    return '<button class="game-tile" data-id="' + id + '" data-game="' + id + '" draggable="' +
      (manual && tab === "list") + '"' + (manual ? ' data-movable' : '') + (review?.comment ? ' data-comment' : ' title="' + escape(title) + '"') + ' aria-label="' + escape(title) + status + '"' +
      (!game ? ' data-status="' + status + '"' : "") +
      (game ? "" : ' data-resolving') + '>' +
      '<span class="book-pic"' + info + '><span>' + escape(initials(title)) + '</span>' +
      (cloud ? '<i class="cloud-badge" title="云评">' + icon("cloud") + '</i>' : "") + '</span>' +
      '<span class="book-name">' + escape(title) + '</span>' + annotation + '</button>';
  }

  function fillTiles() {
    // Resolving names must not replace a focused tile, detach a drag target
    // or jump back to the top of a long collection.
    for (const tile of panel.querySelectorAll("[data-resolving]")) {
      const game = cache.get(+tile.dataset.game);
      if (!game) continue;
      delete tile.dataset.resolving;
      if (game.missing) continue;
      if (!tile.hasAttribute("data-comment")) tile.title = game.title;
      tile.setAttribute("aria-label",game.title + tile.dataset.status);
      delete tile.dataset.status;
      tile.querySelector(".book-name").textContent = game.title;
      const pic = tile.querySelector(".book-pic");
      pic.firstChild.textContent = initials(game.title);
      pic.dataset.pack = game.pack ?? "";
      if (game.thumb) pic.dataset.thumb = game.thumb;
      watcher.observe(pic);
    }
  }

  function actions(board) {
    if (shared) return '<div class="board-bar"><h2 class="library-title">' + escape(board.title) +
      '</h2><button data-action="share">' + icon("share") + '分享</button></div>';
    const mode = orderOf(board);
    const sort = board && tab === "list" ? '<select class="list-order" aria-label="清单排序">' +
      Object.entries(modes).map(([value,label]) => '<option value="' + value + '"' +
        (mode === value ? ' selected' : '') + '>' + label + '</option>').join("") + '</select>' : "";
    return '<div class="board-bar">' + (board ?
      '<button class="switch-board" title="切换' + names[tab] + '" data-action="switch">' +
      (board.color ? '<i class="list-dot" aria-hidden="true" data-tone="' + board.color + '"></i>' : "") + '<span>' + escape(board.title) +
      '</span>' + icon("down") + '</button>' : '<h2 class="library-title">我的' + names[tab] + '</h2>') +
      sort + '<button data-action="new">' + icon("plus") + '新建</button>' +
      (board ? '<button data-action="share">' + icon("share") + '分享</button>' +
       '<button aria-label="更多操作" title="更多操作" data-action="more">' + icon("more") + '</button>' : "") + '</div>';
  }

  function boardHTML(board, requested) {
    const tier = tab === "tier";
    const ranks = tierLabels(board);
    const groups = shared && tier ? board.groups.slice(0,-1) : board?.groups || (tier ? ranks.map(() => []) : [[]]);
    const total = board ? countGames(board) : 0;
    const clouds = new Set(board?.cloudIds);
    const description = !tier && board?.description ? '<p class="board-description">' + escape(board.description) + '</p>' : "";
    const marks = (shared && board.reviews ? '<span>' + icon("star") + '清单作者评分</span>' : "") +
      (clouds.size ? '<span>' + icon("cloud") + '云评</span>' : "");
    const legend = marks ? '<p class="board-legend">' + marks + '</p>' : "";
    const heading = i => {
      const rank = escape(ranks[i]);
      const editable = board && !shared && i < ranks.length - 1;
      const label = editable ? '<button data-action="labels" data-index="' + i + '" title="编辑档名" aria-label="编辑档名「' +
        rank + '」">' + rank + '</button>' : rank;
      return '<h3' + ([...ranks[i]].length > 4 ? ' class="long-rank"' : '') + '>' + label + '</h3>';
    };
    const renderGroup = (list,i) => {
      const limit = visible.get(i) || 80;
      const slice = list.slice(0,limit);
      requested.push(...slice);
      return '<div class="band" data-group="' + i + '">' + (tier ? heading(i) : "") +
        '<div class="tiles">' + slice.map(id => tile(id,clouds.has(id),board.reviews?.[id])).join("") +
        (!list.length && !tier ? '<span class="empty-note">' + (shared ? "清单里还没有游戏" :
          '从检索结果拖入游戏，或点加号添加。') + '</span>' : "") +
        (tier && slice.length < list.length ? '<button class="reveal" data-reveal="' + i + '">再看 ' +
          Math.min(80,list.length-slice.length) + ' 款</button>' : "") + '</div></div>';
    };
    return actions(board) + description + legend + '<div class="bands ' + tab + '">' + groups.map(renderGroup).join("") + '</div>' +
      (!tier && requested.length < total ? '<div class="next-batch"></div>' : "") +
      '<div class="shelf-foot">' +
        (shared ? '<span>' + number(total) + ' 款 · 点游戏查看详情</span>' :
          '<button data-action="pick">' + icon("plus") + '添加游戏</button>' +
          (board && !tier ? '<button data-filter-mine="' + escape(board.title) + '" title="检索清单「' + escape(board.title) +
            '」">' + icon("search") + '在当前结果中筛选</button>' : "") +
          (total ? '<button data-action="convert">' + (tier ? "复制并新建清单" : "复制并新建夯拉榜") + icon("right") + '</button>' :
            tier ? '<span class="how">' + (mobile.matches ? "点封面调整档位" : "拖动游戏或点封面调整档位") + '</span>' : "")) +
      '</div>';
  }

  function draw(reset = false) {
    syncControls();
    if (panel.hidden) return;
    stopDrag();
    const epoch = ++drawID;
    hideTip();
    more?.disconnect();
    const board = ordered(current());
    manual = !shared && orderOf(board) === "forward";
    const y = reset ? 0 : panel.querySelector(".shelf-body")?.scrollTop || 0;
    const requested = [];
    const nav = shared ?
      '<span class="read-only" tabindex="-1">分享的' + names[tab] + '</span><button data-action="copy" class="save-copy">存为副本</button>' :
      Object.entries(tabs).map(([id,name]) => '<button data-tab="' + id + '" aria-pressed="' + (tab===id) + '">' + name +
        '</button>').join("") + '<button data-action="backup">导入导出</button>';
    const content = boardHTML(board,requested);
    panel.innerHTML = '<nav class="shelf-nav" aria-label="我的桌游">' + nav +
      '<button aria-label="关闭我的桌游" data-action="close">' + icon("close") + '</button></nav>' +
      '<div class="shelf-body">' + warning + content + "</div>";
    const body = panel.querySelector(".shelf-body");
    body.scrollTop = y;
    watcher.disconnect();
    for (const pic of panel.querySelectorAll(".book-pic[data-pack]")) watcher.observe(pic);
    const marker = body.querySelector(".next-batch");
    if (marker) {
      const grid = body.querySelector(".tiles"), list = board.groups[0], clouds = new Set(board.cloudIds);
      let start = requested.length;
      more = new IntersectionObserver(([entry],observer) => {
        if (!entry.isIntersecting || epoch !== drawID || panel.hidden) return;
        observer.unobserve(marker);
        const batch = list.slice(start,start+80);
        const last = grid.lastElementChild;
        grid.insertAdjacentHTML("beforeend",batch.map(id => tile(id,clouds.has(id),board.reviews?.[id])).join(""));
        for (let el = last.nextElementSibling; el; el = el.nextElementSibling) {
          const pic = el.querySelector(".book-pic[data-pack]");
          if (pic) watcher.observe(pic);
        }
        start += batch.length;
        visible.set(0,start);
        hydrate(batch,epoch);
        if (start < list.length) observer.observe(marker);
        else marker.remove();
      },{root:body,rootMargin:"0px 0px 260px"});
      more.observe(marker);
    }
    hydrate(requested,epoch);
  }

  function hydrate(requested,epoch) {
    if (!requested.some(id => !cache.has(id))) return;
    const update = rows => {
      if (epoch !== drawID) return;
      cacheRows(rows);
      fillTiles();
    };
    const lookup = () => {
      if (epoch !== drawID) return;
      resolve(requested,update).then(() => {
        if (epoch !== drawID) return;
        fillTiles();
        if (requested.some(id => !cache.has(id))) retryTiles = epoch;
      }).catch(error => flash(error.message));
    };
    if (shared && preview && app.cardFiles && !root.dataset.index) {
      const batch = preview(requested.filter(id => !cache.has(id)),app.cardFiles,update);
      // Wider screens also expose the search bar, so search loads in parallel.
      if (batch && mobile.matches) return briefly(batch).then(lookup);
    }
    lookup();
  }

  async function put(board,id,{group,beforeID,title}) {
    const before = db.data;
    if (board) {
      board = before.boards.find(item => item.id === board.id);
      if (!board) return flash("这份资料已删除，请重新选择。");
    } else board = createBoard(tab,"我的" + names[tab]);
    const present = groupOf(board,id);
    if (group == null && present !== -1) {
      // The clicked result already carries its title. Never pair a stale
      // board with a newer database revision after an asynchronous lookup.
      return edit.game(board,id,title || cache.get(id)?.title || "BGG #" + id);
    }
    const next = move(board,id,group,beforeID);
    if (next === board) return;
    await db.save(changeBoard(before,next),before);
    const label = board.type === "tier" ? tierLabels(board)[group ?? board.groups.length - 1] : board.title;
    flash((present === -1 ? "已加入" : "已移到") + "「" + label + "」",before);
  }
  async function quick(id,title) {
    if (!title) { await resolve([id]); title = (cache.get(id) ?? placeholder(id)).title; }
    edit.quick(id,title);
  }
  function filter(name, negative = false, force, keep = false) {
    get("detail").close();
    if (!panel.hidden && (!keep || mobile.matches)) close(false);
    app.toggleFilter((negative ? "!" : "") + personalWord(name),"",force);
  }

  panel.onclick = guard(async event => {
    const button = event.target.closest("button");
    if (!button) return;
    const {action,tab:nextTab,filterMine,game,reveal} = button.dataset;
    const board = current();
    if (action === "close" || action === "back") return close();
    if (nextTab) return open(nextTab);
    if (filterMine) return filter(filterMine,false,true,true);
    if (reveal != null) {
      visible.set(+reveal,(visible.get(+reveal) || 80) + 80);
      return draw();
    }
    if (game) {
      if (shared) return show(+game);
      return edit.game(board,+game,button.querySelector(".book-name").textContent);
    }
    if (action === "share") return (await import("./transfer.js")).sharing(ordered(board),transfer);
    if (action === "copy") {
      if (!db) {
        button.disabled = true;
        try { connect(await app.storage()); }
        finally { button.disabled = false; }
        if (shared !== board) return;
      }
      const data = db.data, copy = localCopy(data.boards,{...board,id:key()});
      await db.save(changeBoard(data,copy),data);
      close(false);
      select(copy);
      open(copy.type);
      return flash("已存为本机副本");
    }
    if (shared) return;
    if (action === "backup") return backup();
    if (action === "new") return edit.nameForm(tab);
    if (action === "switch") return edit.choose(board);
    if (action === "more") return edit.more(board);
    if (action === "labels") return edit.editLabels(board,+button.dataset.index);
    if (action === "pick") {
      if (!board) return edit.nameForm(tab, null, null, pick);
      return pick(board);
    }
    if (action === "convert") {
      const before = db.data;
      const next = localCopy(before.boards,convertBoard(board));
      const previous = ids[next.type];
      await db.save(changeBoard(before,next),before);
      select(next);
      const result = next.type === "tier" ? "放入待排，原清单已保留" : "加入新清单，原榜单已保留";
      flash("已将 " + number(countGames(board)) + " 款" + result, before, () => {
        if (ids[next.type] !== next.id) return;
        ids[next.type] = previous;
        remember(next.type,previous || "");
        if (tab === next.type) select(board);
      });
    }
  });
  const tip = document.createElement("div");
  tip.id = "review-tip";
  tip.setAttribute("role","tooltip");
  tip.hidden = true;
  document.body.append(tip);
  let tipTimer, tipTile;
  function hideTip() {
    if (!tipTile) return;
    clearTimeout(tipTimer);
    tipTile?.removeAttribute("aria-describedby");
    tipTile = null;
    tip.hidden = true;
    tip.textContent = "";
  }
  function scheduleTip(tile) {
    hideTip();
    if (!tile || shared) return;
    tipTile = tile;
    tipTimer = setTimeout(() => {
      const rect = tile.getBoundingClientRect();
      tip.textContent = current().reviews[tile.dataset.game].comment;
      tile.setAttribute("aria-describedby",tip.id);
      tip.hidden = false;
      const left = rect.left + (rect.width-tip.offsetWidth)/2;
      const top = rect.top >= tip.offsetHeight+16 ? rect.top-tip.offsetHeight-8 : rect.bottom+8;
      tip.style.left = Math.max(8,Math.min(left,innerWidth-tip.offsetWidth-8)) + "px";
      tip.style.top = Math.max(8,Math.min(top,innerHeight-tip.offsetHeight-8)) + "px";
    },300);
  }
  panel.onpointerover = event => {
    const tile = event.target.closest("[data-comment]");
    if (event.pointerType === "mouse" && tile && !tile.contains(event.relatedTarget) && !event.buttons) scheduleTip(tile);
  };
  panel.onpointerout = event => {
    if (tipTile && !tipTile.contains(event.relatedTarget)) hideTip();
  };
  panel.addEventListener("focusin",event => scheduleTip(event.target.closest("[data-comment]:focus-visible")));
  panel.addEventListener("focusout",hideTip);
  panel.addEventListener("pointerdown",hideTip);
  window.addEventListener("scroll",hideTip,true);
  window.addEventListener("resize",hideTip);
  panel.oncontextmenu = event => {
    const tag = event.target.closest("[data-filter-mine]");
    if (!tag) return;
    event.preventDefault();
    filter(tag.dataset.filterMine,true,undefined,true);
  };
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || document.querySelector("dialog[open]") ||
        !get("popup").hidden || !get("suggestions").hidden || !get("variants").hidden) return;
    if (drag?.ghost) {
      event.preventDefault();
      cancelledDrag = {id:drag.id};
      stopDrag();
      return;
    }
    if (tipTile) return hideTip();
    if (!panel.hidden) close();
    else if (target) open(target.type);
  },true);

  const gameType = "application/x-bbgs-game";
  let hover, insertion;
  function highlight(element, x) {
    hover?.classList.remove("over");
    insertion?.classList.remove("insert");
    hover = element?.closest(".band");
    insertion = manual && element?.closest("[data-game]");
    if (insertion) {
      const rect = insertion.getBoundingClientRect();
      if (x > rect.x + rect.width/2) insertion = insertion.nextElementSibling?.closest("[data-game]");
    }
    hover?.classList.add("over");
    insertion?.classList.add("insert");
  }
  async function drop(id) {
    const lane = hover, before = insertion?.dataset.game;
    highlight(null);
    if (!lane || shared || !id) return;
    if (!manual && current()?.groups[0].includes(id)) return;
    await put(current(),id,{group:+lane.dataset.group,beforeID:before ? +before : undefined});
  }
  panel.ondragstart = event => {
    const tile = event.target.closest("[data-game]");
    hideTip();
    if (!manual || !tile?.draggable) return event.preventDefault();
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(gameType,tile.dataset.game);
  };
  panel.ondragover = event => {
    if (shared || !event.dataTransfer.types.includes(gameType)) return;
    event.preventDefault();
    highlight(event.target,event.clientX);
  };
  panel.ondragleave = event => { if (!panel.contains(event.relatedTarget)) highlight(null); };
  panel.ondrop = guard(event => {
    event.preventDefault();
    if (!event.dataTransfer.types.includes(gameType)) return;
    highlight(event.target,event.clientX);
    return drop(+event.dataTransfer.getData(gameType));
  });
  document.addEventListener("dragend", () => {
    highlight(null);
    mine.classList.remove("over");
  });
  // Tier moves stay in the page even when native HTML drag is unavailable.
  // On touch screens only covers start a drag, leaving captions scrollable.
  let drag, cancelledDrag, disarmClick = () => {};
  function stopDrag() {
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    drag.ghost?.remove();
    if (drag.tile.hasPointerCapture(drag.id)) drag.tile.releasePointerCapture(drag.id);
    drag = null;
    highlight(null);
  }
  // After a real drag ends, the browser can still emit one compatibility click at
  // the release point (not always on the captured source tile). Swallow only that
  // click; a new pointerdown or timeout disarms the guard before the next click.
  function swallowDragClick() {
    disarmClick();
    const cleanup = () => {
      window.removeEventListener("click", cancel, true);
      window.removeEventListener("pointerdown", cleanup, true);
      clearTimeout(timer);
      disarmClick = () => {};
    };
    const cancel = event => {
      if (!panel.contains(event.target) || !event.target.closest?.("[data-game]")) return;
      cleanup();
      event.stopImmediatePropagation();
      event.preventDefault();
    };
    const timer = setTimeout(cleanup, 400);
    disarmClick = cleanup;
    window.addEventListener("click", cancel, true);
    window.addEventListener("pointerdown", cleanup, true);
  }
  window.addEventListener("blur",stopDrag);
  panel.onlostpointercapture = event => {
    // On touch, the inner cover first yields implicit capture to its tile.
    if (event.pointerId === drag?.id && event.target === drag.tile) stopDrag();
  };
  // Holding still near the edge should let a game travel between the first
  // tier and a waiting list several screens away. The footer covers the
  // bottom of the scroll area, so use its visible edge as the boundary.
  function scrollDrag(now) {
    const t = drag;
    if (!t?.ghost) return;
    t.frame = 0;
    const top = t.body.getBoundingClientRect().top;
    const bottom = t.foot.getBoundingClientRect().top;
    const outside = Math.min(0,t.cy-top-40) + Math.max(0,t.cy-bottom+40);
    const speed = Math.min(1,Math.max(-1,outside/40));
    if (!speed) return;
    const before = t.body.scrollTop;
    t.body.scrollTop += Math.sign(speed) * Math.max(1,Math.abs(speed)*.78*Math.min(32,now-t.time));
    if (before === t.body.scrollTop) return;
    t.time = now;
    highlight(document.elementFromPoint(t.cx,t.cy),t.cx);
    t.frame = requestAnimationFrame(scrollDrag);
  }
  panel.onpointerdown = event => {
    const mouse = event.pointerType === "mouse";
    if (!manual || !event.isPrimary || event.button !== 0 || (mouse && tab !== "tier")) return;
    const tile = (mouse ? event.target : event.target.closest(".book-pic"))?.closest("[data-game]");
    if (!tile) return;
    cancelledDrag = null;
    stopDrag();
    if (mouse) tile.setPointerCapture(event.pointerId);
    drag = {tile, id:event.pointerId, x:event.clientX, y:event.clientY, mouse};
  };
  panel.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.mouse && !(event.buttons & 1)) return stopDrag();
    const x = event.clientX, y = event.clientY;
    if (!drag.ghost) {
      if (Math.hypot(x-drag.x,y-drag.y) < 8) return;
      if (!drag.mouse) drag.tile.setPointerCapture(drag.id);
      const ghost = drag.tile.querySelector(".book-pic").cloneNode(true);
      ghost.classList.add("floating-pic");
      document.body.append(ghost);
      drag.ghost = ghost;
      drag.body = panel.querySelector(".shelf-body");
      drag.foot = panel.querySelector(".shelf-foot");
    }
    drag.ghost.style.transform = "translate(" + (x-26) + "px," + (y-(drag.mouse ? 26 : 64)) + "px)";
    highlight(document.elementFromPoint(x,y),x);
    drag.cx = x;
    drag.cy = y;
    if (!drag.frame) {
      drag.time = performance.now();
      drag.frame = requestAnimationFrame(scrollDrag);
    }
  };
  panel.onpointerup = panel.onpointercancel = guard(event => {
    if (cancelledDrag?.id === event.pointerId) {
      cancelledDrag = null;
      if (event.type !== "pointercancel") swallowDragClick();
      return;
    }
    if (drag?.id !== event.pointerId) return;
    const {tile,ghost} = drag;
    stopDrag();
    if (!ghost || event.type === "pointercancel") return;
    swallowDragClick();
    const hit = document.elementFromPoint(event.clientX,event.clientY);
    if (event.pointerType === "mouse" && mine.contains(hit)) return quick(+tile.dataset.game);
    highlight(hit,event.clientX);
    return drop(+tile.dataset.game);
  });

  function onStorage(external) {
    if (target) {
      target = db.data.boards.find(board => board.id === target.id);
      pickBar();
    }
    if (!shared) draw();
    if (external) {
      if (dialog.open && !dialog.querySelector("form, [data-independent-draft]")) dialog.close();
      flash("本机资料已在另一个页面更新");
    }
  }

  return {
    catalogReady() {
      if (retryTiles !== drawID || panel.hidden) return;
      retryTiles = undefined;
      fillTiles();
      hydrate([...panel.querySelectorAll("[data-resolving]")].map(tile => +tile.dataset.game),drawID);
    },
    toggle() { if (panel.hidden) open(); else close(); },
    connect, quick, filter, backup, previewImport, cardControls:(button,id) => controls?.decorate(button,id),
    async readShare(url) {
      try {
        const {readShareURL,previewCards} = await import("./share.js");
        const board = await readShareURL(url);
        if (!board || url !== location.href) return;
        dialog.close();
        get("detail").close();
        shared = board;
        preview = previewCards;
        open(board.type);
      } catch (error) {
        if (url !== location.href) return;
        if (shared) close(false);
        app.release();
        sheet("无法打开分享",'<p>' + escape(error.message) + '</p><div class="actions"><button data-cancel>回到检索</button></div>');
      }
    },
    // The search router owns history on this path, including delayed writes.
    leaveShare() { if (shared) close(false,app.resumeSearch); },
  };
}
