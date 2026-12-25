import {reader} from "./render.js";

// The static build puts the B–E styles in this module. Only the live layout's
// rules enter the CSSOM. The default book layout is part of the initial HTML.
const data = document.documentElement.dataset;
const get = id => document.getElementById(id);
const picker = get("picker"), menu = get("variants"), mode = get("theme");
const choices = [...menu.children];
const wide = matchMedia("(min-width: 901px)");

// Normal search links carry no appearance preferences. Remove an old preview
// override when the user explicitly changes that preference, keeping the hash.
function remember(param, value) {
  try { localStorage.setItem("bg-" + param, value); } catch {}
  const url = new URL(location.href);
  if (url.searchParams.has(param)) {
    url.searchParams.delete(param);
    try { history.replaceState(history.state, "", url); } catch {}
  }
}

function reflect() {
  for (const item of choices) {
    const active = item.dataset.pick === data.variant;
    item.setAttribute("aria-pressed", String(active));
    if (active) {
      picker.title = "切换主题 · " + item.querySelector("span").textContent;
      picker.setAttribute("aria-label", picker.title);
    }
  }
  mode.title = data.theme === "dark" ? "切换到亮色模式" : "切换到暗色模式";
  mode.setAttribute("aria-label", mode.title);
}

function close() {
  menu.hidden = true;
  picker.setAttribute("aria-expanded", "false");
}

function open() {
  menu.hidden = false;
  picker.setAttribute("aria-expanded", "true");
  menu.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
}

export function appearance(app) {
  let layout = {}, largeCovers, loadingCovers;
  function covers() {
    if (largeCovers) return largeCovers();
    if (!navigator.onLine || !app.large || loadingCovers || !wide.matches || data.index !== "full" ||
        !["C","D","E"].includes(data.variant)) return;
    loadingCovers = import("./covers.js").then(module => {
      largeCovers = module.observeLargeCovers;
      largeCovers();
    }).catch(() => { loadingCovers = null; });
  }
  function sync() {
    layout.sync?.();
    covers();
  }
  const context = {app, wide, covers};
  const layouts = {B:mountIndex, D:mountReader, E:mountCabinet};
  wide.addEventListener("change", sync);
  window.addEventListener("online", covers);

  function choose(key, initial = false) {
    if (key !== data.variant) {
      const first = !initial && scrollY &&
        document.elementFromPoint(innerWidth / 4, get("site").getBoundingClientRect().bottom + 88)?.closest(".record");
      layout.destroy?.();
      const gallery = key === "C" || key === "E" ? sheets.gallery : "";
      get("theme-css").textContent = gallery + (sheets[key] || "");
      data.variant = key;
      layout = layouts[key]?.(context) || {};
      sync();
      if (first) {
        layout.select?.(first);
        first.scrollIntoView({block:"start", behavior:"instant"});
      }
    }
    if (!initial) remember("variant", key);
    reflect();
  }

  mode.onclick = () => {
    close();
    data.theme = data.theme === "dark" ? "light" : "dark";
    remember("theme", data.theme);
    reflect();
  };
  picker.onclick = () => menu.hidden ? open() : close();
  menu.onclick = event => {
    const item = event.target.closest("[data-pick]");
    if (!choices.includes(item)) return;
    close();
    picker.focus({preventScroll:true});
    choose(item.dataset.pick);
  };
  const group = get("appearance");
  group.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      event.stopPropagation();
      close();
      picker.focus({preventScroll:true});
    }
    const i = choices.indexOf(event.target);
    const next = {ArrowUp:i - 1, ArrowDown:i + 1, Home:0, End:choices.length - 1}[event.key];
    if (next == null) return;
    event.preventDefault();
    if (menu.hidden) open();
    else choices[(next + choices.length) % choices.length].focus();
  });
  group.addEventListener("focusout", event => {
    if (event.relatedTarget && !group.contains(event.relatedTarget)) close();
  });
  document.addEventListener("pointerdown", event => {
    if (!menu.hidden && !group.contains(event.target)) close();
  });
  choose(data.initial || "A", true);
  delete data.initial;
  return {
    sync, covers,
    select: item => layout.select?.(item),
    position: (popup, anchor) => layout.position?.(popup, anchor),
  };
}

// In the book layout the full dialog scrolls. Keep the close control accessible
// even when the title is long enough to occupy most of a small screen.
let bookObserver;
export function bookDetail(dialog) {
  if (typeof ResizeObserver === "undefined") return;
  bookObserver?.disconnect();
  const title = get("detail-title");
  bookObserver = new ResizeObserver(() => {
    const height = title.offsetHeight;
    const pin = height <= Math.min(dialog.clientHeight * .3, 110);
    dialog.style.setProperty("--pin", pin ? "0px" : "auto");
    dialog.style.setProperty("--pinned-height", pin ? height + "px" : "0px");
  });
  bookObserver.observe(title);
  bookObserver.observe(dialog);
  dialog.onclose = () => { if (!dialog.open) bookObserver.disconnect(); };
}


function mountIndex({app}) {
  const list = get("results");
  list.insertAdjacentHTML("beforebegin", `<div id="columns">
        <button data-col="rank" data-sort="rank" class="sorted">排名<span>↑</span></button>
        <span>桌游</span>
        <button data-col="year" data-sort="-year">年份<span></span></button>
        <span class="player-heading">人数</span>
        <button data-col="time" data-sort="time" title="按最长时长排序">时长（分钟）<span></span></button>
        <button data-col="weight" data-sort="weight">重度<span></span></button>
        <button data-col="average" data-sort="-average">评分<span></span></button>
        <span class="topic-heading">机制 / 类别</span>
      </div>`);
  const header = list.previousElementSibling;
  let last;
  function sync() {
    const sort = app.sort;
    if (sort === last) return;
    last = sort;
    for (const button of header.querySelectorAll("[data-col]")) {
      const col = button.dataset.col;
      const sorted = sort.replace(/^-/, "") === col;
      const desc = sort.startsWith("-");
      button.classList.toggle("sorted", sorted);
      button.firstElementChild.textContent = sorted ? (desc ? "↓" : "↑") : "";
      const reverse = sorted ? !desc : ["year","average"].includes(col);
      button.dataset.sort = (reverse ? "-" : "") + col;
      button.title = "按" + (col === "time" ? "最长时长" : button.firstChild.textContent) + (reverse ? "降序" : "升序");
    }
  }
  return {sync, destroy:() => header.remove()};
}

function mountReader({app, wide, covers}) {
  const list = get("results");
  const pane = document.createElement("aside");
  pane.id = "reader";
  pane.setAttribute("aria-label", "所选桌游详情");
  document.querySelector("main").append(pane);
  let selected, marked, lastKey;
  function sync() {
    const result = app.result;
    // Cancelling a pending edit reissues the same search with a new sequence.
    // Keep an explicit choice only while it belongs to this page of results.
    const choice = selected && result && selected.q === result.q && selected.sort === result.sort &&
      selected.page === result.page && result.rows.find(item => item.id === selected.id);
    if (!choice) selected = null;
    const row = wide.matches && (choice || result?.rows[0]);
    // Cached cards may be detached and reused on a different page or in another layout.
    const item = row ? list.querySelector('[data-id="' + row.id + '"]') : null;
    if (item !== marked) {
      marked?.removeAttribute("aria-current");
      item?.setAttribute("aria-current", "true");
      marked = item;
    }
    // A size filter may select a different edition of the same game.
    const key = row && row.id + "/" + (row.box?.[0] || "") + "/" + result.active.join() + "/" + !!selected;
    if (lastKey === key) return;
    lastKey = key;
    if (!row) return pane.replaceChildren();
    pane.innerHTML = reader(row, app.terms, result.active);
    app.decorate(pane);
    app.related(pane.querySelector(".leaf"),row,!!selected);
    pane.scrollTop = 0;
    const cover = pane.querySelector("[data-pack]");
    if (cover) app.showCover(cover);
  }
  function select(item) {
    if (!wide.matches || !item || !app.result || data.library) return false;
    app.enterDetail();
    const {q,sort,page} = app.result;
    selected = {id:+item.dataset.id,q,sort,page};
    sync();
    covers();
    return true;
  }
  function navigate(event) {
    if (!wide.matches || data.library || !marked || !["ArrowDown","ArrowUp"].includes(event.key) ||
        event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector("dialog[open], #popup:not([hidden]), #variants:not([hidden])") ||
        event.target.matches("input,textarea,select") || event.target.isContentEditable) return;
    const next = event.key === "ArrowDown" ? marked.nextElementSibling : marked.previousElementSibling;
    if (!next) return;
    event.preventDefault();
    next.querySelector("h2 button").focus({preventScroll:true});
    select(next);
    next.scrollIntoView({block:"nearest"});
  }
  document.addEventListener("keydown", navigate);
  function destroy() {
    document.removeEventListener("keydown", navigate);
    marked?.removeAttribute("aria-current");
    pane.remove();
  }
  return {select, sync, destroy};
}

function mountCabinet({wide}) {
  const site = get("site");
  site.insertAdjacentHTML("afterbegin", `<div class="rail" aria-hidden="true">
      <svg viewBox="0 0 300 288" focusable="false">
        <defs>
          <pattern id="checks" width="102" height="102" patternUnits="userSpaceOnUse">
            <path d="M0 0h51v51H0zM51 51h51v51H51z" fill="currentColor"/>
          </pattern>
        </defs>
        <rect x="-51" y="204" width="408" height="153" fill="url(#checks)" transform="translate(0 14) rotate(-9 150 204)"/>
        <use href="#i-meeple" x="-23" y="42" width="158" height="158" color="var(--blue)" transform="rotate(-17 60 120)"/>
        <g transform="translate(168 27) rotate(18 64 64)">
          <rect width="128" height="128" rx="23" fill="currentColor"/>
          <g fill="var(--panel)">
            <circle cx="31" cy="31" r="11"/><circle cx="97" cy="31" r="11"/>
            <circle cx="64" cy="64" r="11"/>
            <circle cx="31" cy="97" r="11"/><circle cx="97" cy="97" r="11"/>
          </g>
        </g>
      </svg>
    </div>`);
  const rail = site.firstElementChild;
  function position(popup, anchor) {
    if (!wide.matches || !anchor.closest("#filters")) return;
    const rect = anchor.getBoundingClientRect();
    popup.style.left = (rail.offsetWidth + 12) + "px";
    popup.style.maxHeight = (innerHeight - 32) + "px";
    popup.style.top = Math.max(16, Math.min(rect.top, innerHeight - popup.offsetHeight - 16)) + "px";
  }
  return {position, destroy:() => rail.remove()};
}
