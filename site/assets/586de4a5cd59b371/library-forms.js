import {reconcile} from "./drafts.js";
import {changeBoard, commentLimit, countGames, createBoard, descriptionLimit, groupOf, listPalette, move, names,
  ratingSteps, textLength, tiers, tierLabels, withReview} from "./collection.js";
import {escape, icon, number} from "./render.js";
import {fold} from "./query.js";

const count = board => number(countGames(board)) + " 款";
const plus = icon("plus");
const actions = body => '<div class="actions">' + body + '</div>';
const submit = name => actions('<button type="submit" class="primary">' + name + '</button><button type="button" data-cancel>取消</button>');
const row = (attr,title,info) => '<button class="choose" ' + attr + '><span>' + escape(title) + '</span><small>' + info + '</small></button>';

// The two buttons over a split star are also two discrete keyboard stops.
function reviewFields() {
  const choice = value => '<button type="button" role="radio" data-rating="' + value +
    '" aria-label="' + value + ' 分" title="' + value + ' 分">' + (value === 0 ? "0 分" : "") + '</button>';
  const stars = Array.from({length:10},(_,i) => '<span class="review-star">' +
    icon("star") + icon("star") + (ratingSteps.includes(i + .5) ? choice(i + .5) : "") + choice(i+1) + '</span>');
  return '<form class="review-form">' +
    '<div class="review-head"><span id="rating-label">我的评分</span><output id="my-rating"></output>' +
    '<button type="button" data-clear-rating>清除评分</button></div>' +
    '<div class="rating-scale" role="radiogroup" aria-labelledby="rating-label" aria-describedby="review-privacy">' +
    choice(0) + stars.join("") + '</div>' +
    '<label for="review-text">短评<span id="review-length"></span></label>' +
    '<textarea id="review-text" rows="3" placeholder="写下你的感受" aria-describedby="review-length review-privacy"></textarea>' +
    '<div class="review-submit"><button class="primary" type="submit" data-save-review>保存</button>' +
    '<button type="button" data-cancel>取消</button>' +
    '<small id="review-privacy">评分会分享，短评不会</small></div></form>';
}

function setupReview(box, review = {}) {
  const scale = box.querySelector(".rating-scale"), stars = scale.querySelectorAll(".review-star");
  const choices = [...scale.querySelectorAll("[data-rating]")];
  const clear = box.querySelector("[data-clear-rating]"), output = box.querySelector("#my-rating");
  const text = box.querySelector("#review-text"), count = box.querySelector("#review-length");
  let rating, drag, painted = null;
  function paint(value) {
    if (painted === value) return;
    painted = value;
    output.textContent = value === undefined ? "未评分" : value + " 分";
    stars.forEach((star,i) => {
      star.dataset.fill = value >= i+1 ? "full" : value === i+.5 ? "half" : "empty";
    });
  }
  function set(value) {
    rating = value;
    clear.disabled = value === undefined;
    for (const button of choices) {
      const n = +button.dataset.rating;
      button.setAttribute("aria-checked",String(n === value));
      button.tabIndex = n === (value ?? 0) ? 0 : -1;
    }
    paint(value);
  }
  for (const button of choices) button.onclick = () => set(+button.dataset.rating);
  // A half-star can be very narrow on a phone. Let a finger slide along
  // the whole row and commit only on release. A vertical scroll cancels.
  function at(x) {
    const i = drag.edges.findIndex(edge => x < edge);
    return ratingSteps[i === -1 ? ratingSteps.length-1 : i];
  }
  scale.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    drag = {id:event.pointerId, edges:choices.map(b => b.getBoundingClientRect().right)};
    scale.setPointerCapture(drag.id);
    paint(at(event.clientX));
  };
  scale.onpointerup = event => {
    if (event.pointerId !== drag?.id) return;
    set(at(event.clientX));
    drag = null;
  };
  scale.onpointercancel = scale.onlostpointercapture = event => {
    if (event.pointerId !== drag?.id) return;
    drag = null;
    paint(rating);
  };
  // Opening a dialog under a stationary pointer also fires pointerenter.
  // Keep the saved score visible until the user actually moves the mouse.
  scale.onpointermove = event => {
    if (drag) {
      if (drag.id === event.pointerId) paint(at(event.clientX));
      return;
    }
    if (event.pointerType !== "mouse" || !(event.movementX || event.movementY)) return;
    const button = event.target.closest("[data-rating]");
    paint(button ? +button.dataset.rating : rating);
  };
  scale.onpointerleave = () => { if (!drag) paint(rating); };
  scale.onkeydown = event => {
    const i = choices.indexOf(event.target);
    const to = {ArrowLeft:i-1,ArrowDown:i-1,ArrowRight:i+1,ArrowUp:i+1,Home:0,End:choices.length-1}[event.key];
    if (typeof to !== "number") return;
    event.preventDefault();
    const button = choices[Math.max(0,Math.min(to,choices.length-1))];
    set(+button.dataset.rating);
    button.focus();
  };
  clear.onclick = () => { set(undefined); choices[0].focus(); };
  set(review.rating);
  text.value = review.comment ?? "";
  wordLimit(text,commentLimit,count,textLength);
  return () => ({rating,comment:text.value});
}
const labelFields = () => '<div class="tier-fields">' + tiers.slice(0,-1).map((name,i) =>
  '<label data-rank-label="' + i + '"><span>' + name + '</span><input autocomplete="off" ' +
  'aria-label="' + name + '的档名" placeholder="默认" data-tier-name="' + i + '"></label>').join("") + '</div>';

// Native maxlength counts UTF-16 units. Match the backup and share limits
// without interrupting a Chinese input method or splitting an emoji.
function wordLimit(input, limit, counter, length = value => [...value.trim()].length) {
  const update = () => {
    const n = length(input.value);
    input.setAttribute("aria-invalid",String(n > limit));
    if (counter) counter.textContent = n + " / " + limit;
  };
  input.addEventListener("input",event => { if (!event.isComposing) update(); });
  input.addEventListener("compositionend",update);
  update();
}
function setupLabels(box, board) {
  const fields = [...box.querySelectorAll("[data-tier-name]")];
  fields.forEach((input,i) => {
    input.value = board?.labels?.[i] || "";
    wordLimit(input,10);
  });
  return () => fields.map(input => input.value);
}

function swatches(target, current) {
  const options = {none:"不显示",...listPalette};
  const status = target.previousElementSibling.querySelector("output");
  target.innerHTML = Object.entries(options).map(([key,name]) =>
    '<button type="button" data-tone="' + key + '" data-color="' + key + '" title="' + name +
    '" aria-label="' + name + '">' + icon("check") + '</button>').join("");
  function choose(value) {
    current = value;
    status.textContent = options[value];
    for (const button of target.children)
      button.setAttribute("aria-pressed",String(button.dataset.color === value));
  }
  for (const button of target.children) button.onclick = () => choose(button.dataset.color);
  choose(current ?? "none");
  return () => current === "none" ? undefined : current;
}

const dot = b => b.color ? '<i class="list-dot" aria-hidden="true" data-tone="' + b.color + '"></i>' : "";

// Reuse the same small, filterable picker for switching lists and filing a
// game. Only render the first page when a collection has hundreds of lists.
function picker(target, boards, render, choose) {
  const many = boards.length > 8;
  const byId = new Map(boards.map(b => [b.id,b]));
  target.innerHTML = (many ? '<input type="search" autocomplete="off" aria-label="查找' + names[boards[0].type] +
    '" placeholder="查找' + names[boards[0].type] + '">' : "") + '<div class="board-rows"></div>';
  const rows = target.lastElementChild;
  let items = boards, limit = 80;
  function draw() {
    rows.innerHTML = items.slice(0,limit).map(render).join("") +
      (items.length > limit ? '<button class="reveal" data-next>再看 ' + Math.min(items.length-limit,80) + ' 份</button>' : "") +
      (many && !items.length ? '<p class="note">没有匹配的名称</p>' : "");
  }
  if (many) {
    const entries = boards.map(b => [b,fold(b.title)]);
    const input = target.firstElementChild;
    input.oninput = () => {
      const word = fold(input.value.trim());
      limit = 80;
      items = word ? entries.filter(([,title]) => title.includes(word)).map(([b]) => b) : boards;
      draw();
    };
  }
  rows.onclick = event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-next")) {
      limit += 80;
      return draw();
    }
    const board = byId.get(button.dataset.board ?? button.dataset.select);
    if (board) choose(board,button);
  };
  draw();
}

// All editors use the same native dialog and commit against the exact revision
// they showed. An intervening change in another tab must not be overwritten.
export function forms({db, sheet, guard, done, select, rememberChoice, open, show, backup}) {
  function nameForm(type, board, game, afterCreate) {
    const list = type === "list";
    const box = sheet((board ? list ? "编辑" : "重命名" : "新建") + names[type],
      '<form><label for="board-name">名称</label><input id="board-name" required maxlength="320" autocomplete="off" placeholder="' +
      (list ? "周末想玩的游戏" : "最近玩过的游戏") + '">' +
      (list ? '<div class="marker-label">卡片上的清单名<output></output></div>' +
        '<div class="swatches" role="group" aria-label="卡片标记颜色"></div>' +
        '<label for="board-description" class="intro-label">简介<span>选填</span><span id="intro-length"></span></label>' +
        '<textarea id="board-description" rows="3" aria-describedby="intro-length" placeholder="写几句给看清单的朋友"></textarea>' :
        board ? "" : '<details class="tier-setup"><summary>自定义档名<span>每档最多 10 字</span></summary>' + labelFields() + '</details>') +
      submit(board ? "保存" : game ? "创建并加入" : "创建") + '</form>');
    const input = box.querySelector("#board-name");
    input.value = board?.title || "";
    const color = list && swatches(box.querySelector(".swatches"),board?.color);
    const intro = box.querySelector("#board-description");
    if (intro) {
      intro.value = board?.description || "";
      wordLimit(intro,descriptionLimit,box.querySelector("#intro-length"),value => textLength(value.trim()));
    }
    const labels = setupLabels(box);
    box.querySelector("form").onsubmit = guard(async () => {
      const meta = list ? {description:intro.value,color:color()} : board ? {} : {labels:labels()};
      const before = db.data;
      const latest = board && before.boards.find(b => b.id === board.id);
      const draft = board ? reconcile(box.querySelector("form"),board,latest,{title:input.value,...meta},before,
        () => nameForm(type,latest)) : createBoard(type,input.value,game ? [game] : [],meta);
      if (!draft) return;
      const next = changeBoard(before,draft);
      const changed = next.boards.find(item => item.id === draft.id);
      await db.save(next,before);
      if (game) rememberChoice(changed);
      else select(changed);
      done(game ? "已加入「" + changed.title + "」" : "");
      if (afterCreate) afterCreate(changed);
      else if (!game) open(type);
    });
    input.focus();
    input.select();
  }

  function editLabels(board, index = 0) {
    const box = sheet("编辑档名",'<form><div class="label-head"><span>每档最多 10 字，留空用默认名称</span>' +
      '<button type="button" data-reset-labels>恢复默认</button></div>' + labelFields() + submit("保存") + '</form>');
    const labels = setupLabels(box,board);
    const fields = box.querySelectorAll("[data-tier-name]");
    box.querySelector("[data-reset-labels]").onclick = () => {
      for (const input of fields) {
        input.value = "";
        input.dispatchEvent(new Event("input"));
      }
    };
    box.querySelector("form").onsubmit = guard(async () => {
      const before = db.data, latest = before.boards.find(b => b.id === board.id);
      const draft = reconcile(box.querySelector("form"),board,latest,{labels:labels()},before,() => editLabels(latest,index));
      if (!draft) return;
      await db.save(changeBoard(before,draft),before);
      done("档名已更新",before);
    });
    fields[index].focus();
    fields[index].select();
  }

  function choose(board) {
    const others = db.data.boards.filter(b => b.type === board.type);
    const box = sheet("选择" + names[board.type],
      '<div class="picker"></div>' + actions('<button data-new>' + plus + "新建" + names[board.type] + "</button>"));
    box.querySelector("[data-new]").onclick = () => nameForm(board.type);
    picker(box.querySelector(".picker"),others,
      b => '<button class="choose" data-select="' + b.id + '">' + dot(b) + '<span>' + escape(b.title) +
        '</span><small>' + count(b) + (b.id === board.id ? icon("check") : "") + '</small></button>', b => {
        select(b);
        done();
        open(b.type);
      });
  }

  function more(board) {
    const before = db.data;
    const box = sheet(board.title,
      row("data-rename",board.type === "list" ? "编辑清单" : "重命名",icon("right")) +
      (board.type === "tier" ? row("data-edit-labels","编辑档名",icon("right")) :
        row("data-export-list","导出清单","XLSX · CSV")) +
      row('data-delete','删除' + names[board.type],icon("right")));
    box.querySelector("[data-rename]").onclick = () => nameForm(board.type,board);
    if (board.type === "tier") box.querySelector("[data-edit-labels]").onclick = () => editLabels(board);
    else box.querySelector("[data-export-list]").onclick = guard(backup);
    box.querySelector("[data-delete]").onclick = () => {
      const view = sheet("删除" + names[board.type],
        '<p>确定删除「' + escape(board.title) + '」及其中的 ' + count(board) +
        '游戏记录？其他清单和夯拉榜都会保留。</p>' +
        actions('<button class="danger" data-confirm>确认删除</button><button data-cancel>取消</button>'));
      view.querySelector("[data-confirm]").onclick = guard(async () => {
        await db.save({...before,boards:before.boards.filter(b => b.id !== board.id)},before);
        done("已删除「" + board.title + "」",before);
      });
    };
  }

  function game(board,id,title) {
    let before = db.data;
    const group = groupOf(board,id), tier = board.type === "tier", ranks = tierLabels(board);
    const box = sheet(title,
      '<p class="note">' + escape(board.title) + (tier ? " · " + escape(ranks[group]) : "") + '</p>' +
      '<button type="button" class="cloud-toggle" role="switch" aria-label="云评" aria-describedby="cloud-meaning" data-cloud aria-checked="' +
      Boolean(board.cloudIds?.includes(id)) + '">' + icon("cloud") +
      '云评<small id="cloud-meaning">只看过规则，没实际玩过</small></button>' +
      (tier ? '<h3>移到</h3><div class="rank-options">' + ranks.map((name,i) =>
        '<button data-rank="' + i + '" aria-pressed="' + (i===group) + '">' + escape(name) +
        (i===group ? icon("check") : "") + '</button>').join("") + '</div>' : reviewFields()) +
      '<div class="game-links"><button data-info>查看详情</button><button data-organize>管理清单与榜单</button>' +
        '<button class="danger" data-remove>移出' + names[board.type] + '</button></div>');
    if (!tier) {
      const base = board.reviews?.[id] ?? {};
      const read = setupReview(box,base);
      box.querySelector(".review-form").onsubmit = guard(async () => {
        const snapshot = db.data, latest = snapshot.boards.find(b => b.id === board.id);
        const review = latest && groupOf(latest,id) !== -1 ? latest.reviews?.[id] ?? {} : null;
        const draft = reconcile(box.querySelector("form"),base,review,read(),snapshot,() => game(latest,id,title));
        if (!draft) return;
        await db.save(changeBoard(snapshot,withReview(latest,id,draft)),snapshot);
        done("已保存",snapshot);
      });
    }
    const cloud = box.querySelector("[data-cloud]");
    cloud.onclick = guard(async () => {
      const marked = new Set(board.cloudIds);
      if (!marked.delete(id)) marked.add(id);
      const next = changeBoard(before,{...board,cloudIds:[...marked]});
      await db.save(next,before);
      before = next;
      board = next.boards.find(item => item.id === board.id);
      cloud.setAttribute("aria-checked",String(marked.has(id)));
    });
    const put = async to => {
      if (to === group) return done();
      await db.save(changeBoard(before,move(board,id,to)),before);
      done(to < 0 ? "已移出「" + board.title + "」" : "已移到「" + ranks[to] + "」",before);
    };
    for (const button of box.querySelectorAll("[data-rank]"))
      button.onclick = guard(() => put(+button.dataset.rank));
    box.querySelector("[data-remove]").onclick = guard(() => put(-1));
    box.querySelector("[data-info]").onclick = guard(() => { done(); return show(id); });
    box.querySelector("[data-organize]").onclick = () => quick(id,title);
  }

  function quick(id,title) {
    let before = db.data;
    // Rapid taps in the same picker commit in order, including when
    // IndexedDB is slow. Each save still checks the cross-tab revision.
    let pending = Promise.resolve();
    function inOrder(action) {
      const run = guard(action);
      return item => { pending = pending.then(() => run(item)); };
    }
    const types = ["list","tier"];
    const sections = types.map(type =>
      '<section><div class="subhead"><h3>' + names[type] + '</h3>' +
      '<button data-create="' + type + '">' + plus + "新建" + names[type] + '</button></div>' +
      '<div class="picker" data-picker="' + type + '"></div></section>').join("");
    const box = sheet(title,sections);
    for (const button of box.querySelectorAll("[data-create]"))
      button.onclick = inOrder(() => nameForm(button.dataset.create,null,id));
    const lists = before.boards.filter(b => b.type === "list");
    if (lists.length) {
      const current = new Map(lists.map(b => [b.id,b]));
      const state = board => groupOf(board,id) !== -1;
      picker(box.querySelector("[data-picker=list]"),lists, original => {
        const board = current.get(original.id);
        return '<button class="choose membership" data-board="' + board.id + '" role="checkbox" aria-checked="' +
          state(board) + '">' + dot(board) + '<span>' + escape(board.title) + '</span><small>' +
          count(board) + '</small><i>' + icon("check") + '</i></button>';
      },inOrder(async original => {
        const board = current.get(original.id);
        // Toggling twice restores the original position and cloud mark.
        const changed = board === original ? move(board,id,state(board) ? -1 : 0) : original;
        const next = changeBoard(before,changed);
        await db.save(next,before);
        before = next;
        current.set(board.id,changed);
        const button = box.querySelector('[data-board="' + board.id + '"]');
        if (button) {
          button.setAttribute("aria-checked",String(state(changed)));
          button.querySelector("small").textContent = count(changed);
        }
        if (state(changed)) rememberChoice(changed);
      }));
    }
    const tiers = before.boards.filter(b => b.type === "tier");
    if (tiers.length) picker(box.querySelector("[data-picker=tier]"),tiers,board => {
      const i = groupOf(board,id);
      const label = i < 0 ? "加入待排" : escape(tierLabels(board)[i]) + icon(board.cloudIds?.includes(id) ? "cloud" : "check");
      return row('data-board="' + board.id + '"',board.title,label);
    },inOrder(async board => {
      if (groupOf(board,id) !== -1) return game(board,id,title);
      await db.save(changeBoard(before,move(board,id)),before);
      rememberChoice(board);
      done("已加入「" + board.title + "」",before);
    }));
    if (lists.length) {
      box.insertAdjacentHTML("beforeend",actions('<button class="primary" data-finish>完成</button>'));
      box.querySelector("[data-finish]").onclick = inOrder(() => done());
    }
  }
  return {nameForm, editLabels, choose, more, game, quick};
}
