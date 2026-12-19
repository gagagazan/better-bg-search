const savedCSS = "#saved-dialog {width:496px}\n#saved-dialog .sheet-body {font:400 14px/1.45 var(--ui);overflow-wrap:anywhere}\n#saved-dialog .sheet-body button {min-height:36px;color:var(--accent)}\n#saved-dialog .sheet-body button:hover {text-decoration:underline;text-underline-offset:3px}\n#saved-dialog .search-name {display:flex;align-items:center;gap:12px;width:100%;margin:0}\n#saved-dialog .search-current {margin:0 0 12px}\n#saved-dialog .search-current .search-name {margin-top:12px}\n#saved-dialog .search-name input {border:1px solid var(--rule);border-radius:var(--radius);\n  background:var(--paper);min-width:0;flex:1;font-size:16px;padding:7px 9px;line-height:1.4;color:var(--text)}\n#saved-dialog .search-name .search-save {padding:0 16px;min-height:38px;border-radius:var(--radius);\n  background:var(--accent);color:var(--surface);font-weight:550}\n#saved-dialog .search-summary {display:flex;align-items:baseline;gap:3px 12px;justify-content:space-between;\n  flex-wrap:wrap;font-size:14px}\n#saved-dialog small {font-size:13px;white-space:nowrap;color:var(--sub)}\n#saved-dialog .search-feedback:empty {display:none}\n#saved-dialog .search-feedback {margin:0 0 8px;color:var(--accent)}\n#saved-dialog .search-start {margin-top:8px}\n#saved-dialog .search-list {padding:0;margin:0;list-style:none}\n#saved-dialog .search-list li {display:flex;align-items:center;gap:14px;padding:11px 0;border-top:1px solid var(--line)}\n#saved-dialog .search-list li:first-child {padding-top:10px}\n#saved-dialog .search-list li:last-child {padding-bottom:0}\n#saved-dialog .search-confirm,#saved-dialog .sheet-body .search-use {flex:1;min-width:0;text-align:left;color:var(--text)}\n#saved-dialog .search-list [aria-current=true] strong {color:var(--accent)}\n#saved-dialog .search-use {display:flex;flex-direction:column;align-items:flex-start;gap:2px}\n#saved-dialog .search-use strong {font-weight:600;font-size:15px}\n#saved-dialog .search-use .search-summary {justify-content:flex-start;color:var(--sub);font-size:13px}\n#saved-dialog .sheet-body .search-use:hover {text-decoration:none;color:var(--accent)}\n@media(max-width:500px) {\n  #saved-dialog .search-name {gap:8px}\n  #saved-dialog .search-name .search-save {padding-inline:10px}\n  #saved-dialog .search-list li {gap:10px}\n  #saved-dialog .sheet-body button {min-height:40px}\n}\n";
import {reconcile} from "./drafts.js";
import {deleteSearch, saveSearch} from "./collection.js";
import {orders} from "./filters.js";
import {compile, dictionary} from "./query.js";
import {escape} from "./render.js";

// Loaded on the first explicit visit. Ordinary queries are never recorded.
export function openSearches(dialog, db, {q, sort, terms, apply, focus}) {
  if (!document.getElementById("searches-style")) {
    const style = document.createElement("style");
    style.id = "searches-style";
    style.textContent = savedCSS;
    document.head.append(style);
  }

  const body = dialog.querySelector(".sheet-body");
  const session = new AbortController();
  const signal = session.signal;
  let before, editing, action, pending = false, issue = "";
  if (q) {
    try { compile(q, dictionary(terms)); }
    catch (error) { issue = error.message; }
  }

  function describe(search) {
    return '<span class="search-summary"><span>' + escape(search.q) + '</span><small>' +
      escape(orders.get(search.sort)) + '</small></span>';
  }
  function form(item) {
    const name = item ? escape(item.title) : "";
    const label = item ? "修改检索名称" : "给检索起名（选填）";
    return '<form class="search-name" autocomplete="off"><input name="title" maxlength="160" ' +
      'aria-label="' + label + '" placeholder="' + label + '" value="' + name + '"' + (item ? " required" : "") +
      '><button class="search-save" type="submit">' + (item ? "确定" : "保存") + '</button>' +
      (item ? '<button type="button" data-action="cancel">取消</button>' : "") + '</form>';
  }
  function row(item, index) {
    const title = escape(item.title);
    let main;
    if (item === editing && action === "rename") main = form(item);
    else if (item === editing && action === "delete") main =
      '<span class="search-confirm">删除「' + title + '」？</span>' +
      '<button data-action="confirm">确认删除</button><button data-action="cancel">取消</button>';
    else main = '<button class="search-use" data-action="apply"><strong>' + title + '</strong>' +
      (item.title === item.q ? '<small>' + escape(orders.get(item.sort)) + '</small>' : describe(item)) +
      '</button><button data-action="rename" aria-label="改名 · ' + title + '">改名</button>' +
      '<button data-action="delete" aria-label="删除 · ' + title + '">删除</button>';
    const active = item.q === q && item.sort === sort;
    return '<li data-row="' + index + '"' + (active ? ' aria-current="true"' : "") + '>' + main + '</li>';
  }
  function render(message = "") {
    before = db.data;
    const saved = before.searches.find(item => item.q === q && item.sort === sort);
    let current = "";
    if (!q && !before.searches.length) {
      current = '<p class="note">输入检索条件后，点搜索框里的星标就能保存。</p>' +
        '<button class="search-start" data-action="focus">去检索</button>';
    } else if (q && !saved) {
      current = '<div class="search-current">' + describe({q,sort}) +
        (issue ? '<p class="note">' + escape(issue) + '，请修改后再保存。</p>' : form()) + '</div>';
    }
    body.innerHTML = (db.temporary ? '<p class="note">浏览器存储不可用，关闭此页后新增的检索会丢失。</p>' : "") +
      current + '<p class="note search-feedback" role="status">' + escape(message) + '</p>' +
      (before.searches.length ? '<ul class="search-list">' + before.searches.map(row).join("") + '</ul>' : "");
    if (saved && !message) body.querySelector(".search-feedback").textContent = "当前检索已保存";
  }

  async function commit(change, message, snapshot = before) {
    if (pending) return;
    pending = true;
    try {
      await db.save(change(), snapshot);
      if (signal.aborted || !dialog.open) return;
      editing = action = null;
      render(message);
      body.scrollTop = 0;
      body.querySelector(".search-use, .search-name input, .search-start")?.focus({preventScroll:true});
    } catch (error) {
      if (!signal.aborted) {
        const notice = body.querySelector(".search-feedback");
        notice.textContent = error.message;
        notice.scrollIntoView({block:"nearest"});
      }
    } finally {
      pending = false;
    }
  }

  body.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.target;
    const title = form.elements.title.value.trim();
    const item = form.closest("li") ? editing : null;
    const snapshot = db.data;
    const latest = item && snapshot.searches.find(row => row.id === item.id);
    const draft = item ? reconcile(form,item,latest,{title},snapshot,() => {
      editing = action = null;
      render("已载入新版");
    }) : {title:title || undefined,q,sort};
    if (draft) commit(() => saveSearch(snapshot,draft), item ? "已更新名称" : "已保存",snapshot);
  }, {signal});
  body.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button || pending) return;
    const what = button.dataset.action;
    const li = button.closest("li");
    const item = li && before.searches[li.dataset.row];
    if (what === "focus" || what === "apply") {
      dialog.close();
      return item ? apply(item) : focus();
    }
    if (what === "confirm") return commit(() => deleteSearch(before,item.id), "已删除");
    const draft = body.querySelector(".search-current input")?.value;
    editing = what === "cancel" ? null : item;
    action = what;
    render();
    if (draft) body.querySelector(".search-current input").value = draft;
    const control = body.querySelector('[data-row="' + li.dataset.row + '"] input, [data-row="' +
      li.dataset.row + '"] [data-action="' + (editing ? "cancel" : "apply") + '"]');
    control?.focus();
    control?.select?.();
  }, {signal});
  const stop = db.listen(external => {
    if (!external || !dialog.open) return;
    if (action === "rename" || body.querySelector(".search-current input")?.value) {
      body.querySelector(".search-feedback").textContent = "其他页面已更新资料，当前输入已保留。";
      return;
    }
    editing = action = null;
    render("其他页面已更新资料。");

  });
  dialog.addEventListener("close", () => {
    stop();
    session.abort();
  }, {once:true});
  render();
  body.scrollTop = 0;
}
