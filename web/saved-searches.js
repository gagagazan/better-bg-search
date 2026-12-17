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
