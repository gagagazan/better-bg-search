import {changeBoard, changeTagColor, changeTags, countGames, createBoard, groupOf, hasTag, maxTags, move, names, tagColor, tagName, tagPalette, tiers, tierLabels} from "./collection.js";
import {escape, icon, number} from "./render.js";
import {fold} from "./query.js";

const count = board => number(countGames(board)) + " 款";
const plus = icon("plus");
const actions = body => '<div class="actions">' + body + '</div>';
const submit = name => actions('<button type="submit" class="primary">' + name + '</button><button type="button" data-cancel>取消</button>');
const row = (attr,title,info) => '<button class="choose" ' + attr + '><span>' + escape(title) + '</span><small>' + info + '</small></button>';
const labelFields = () => '<div class="tier-fields">' + tiers.slice(0,-1).map((name,i) =>
  '<label data-rank-label="' + i + '"><span>' + name + '</span><input autocomplete="off" ' +
  'aria-label="' + name + '的档名" placeholder="默认" data-tier-name="' + i + '"></label>').join("") + '</div>';

// Native maxlength counts UTF-16 units. Match the backup and share limits
// without interrupting a Chinese input method or splitting an emoji.
function wordLimit(input, limit, counter) {
  const update = () => {
    const n = [...input.value.trim()].length;
    input.setAttribute("aria-invalid",String(n > limit));
    if (counter) counter.textContent = n + " / " + limit;
  };
  input.addEventListener("input",update);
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

function swatches(target, current, choose) {
  target.innerHTML = Object.entries(tagPalette).map(([key,name]) =>
    '<button type="button" data-tone="' + key + '" data-color="' + key + '" title="' + name +
    '" aria-label="' + name + '" aria-pressed="' + (key === current) + '">' +
    (key === current ? icon("check") : "") + '</button>').join("");
  for (const button of target.querySelectorAll("[data-color]"))
    button.onclick = () => choose(button.dataset.color);
}

// All editors use the same native dialog and commit against the exact revision
// they showed. An intervening change in another tab must not be overwritten.
export function forms({db, sheet, guard, done, select, rememberChoice, open, show}) {
  function nameForm(type, board, game, afterCreate) {
    const before = db.data;
    const list = type === "list";
    const box = sheet((board ? list ? "编辑" : "重命名" : "新建") + names[type],
      '<form><label for="board-name">名称</label><input id="board-name" required maxlength="320" autocomplete="off" placeholder="' +
      (list ? "周末想玩的游戏" : "最近玩过的游戏") + '">' +
      (list ? '<label for="board-description" class="intro-label">简介<span>选填</span><span id="intro-length"></span></label>' +
        '<textarea id="board-description" rows="3" aria-describedby="intro-length" placeholder="写几句给看清单的朋友"></textarea>' :
        board ? "" : '<details class="tier-setup"><summary>自定义档名<span>每档最多 10 字</span></summary>' + labelFields() + '</details>') +
      submit(board ? "保存" : game ? "创建并加入" : "创建") + '</form>');
    const input = box.querySelector("#board-name");
    input.value = board?.title || "";
    const intro = box.querySelector("#board-description");
    if (intro) {
      intro.value = board?.description || "";
      wordLimit(intro,140,box.querySelector("#intro-length"));
    }
    const labels = setupLabels(box);
    box.querySelector("form").onsubmit = guard(async () => {
      const meta = list ? {description:intro.value} : board ? {} : {labels:labels()};
      const draft = board ? {...board,title:input.value,...meta} : createBoard(type,input.value,game ? [game] : [],meta);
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
    const before = db.data;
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
      await db.save(changeBoard(before,{...board,labels:labels()}),before);
      done("档名已更新",before);
    });
    fields[index].focus();
    fields[index].select();
  }

  function choose(board) {
    const others = db.data.boards.filter(b => b.type === board.type);
    const box = sheet("选择" + names[board.type],
      others.map(b => row('data-select="' + b.id + '"',b.title,
        count(b) + (b.id === board.id ? icon("check") : ""))).join("") +
      actions('<button data-new>' + plus + "新建" + names[board.type] + "</button>"));
    box.querySelector("[data-new]").onclick = () => nameForm(board.type);
    for (const b of others) box.querySelector('[data-select="' + b.id + '"]').onclick = () => {
      select(b);
      done();
      open(b.type);
    };
  }

  function more(board) {
    const before = db.data;
    const box = sheet(board.title,
      row("data-rename",board.type === "list" ? "编辑名称和简介" : "重命名",icon("right")) +
      (board.type === "tier" ? row("data-edit-labels","编辑档名",icon("right")) : "") +
      row('data-delete','删除' + names[board.type],icon("right")));
    box.querySelector("[data-rename]").onclick = () => nameForm(board.type,board);
    if (board.type === "tier") box.querySelector("[data-edit-labels]").onclick = () => editLabels(board);
    box.querySelector("[data-delete]").onclick = () => {
      const view = sheet("删除" + names[board.type],
        '<p>确定删除「' + escape(board.title) + '」及其中的 ' + count(board) +
        '游戏记录？其他清单、夯拉榜和个人标签都会保留。</p>' +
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
        (i===group ? icon("check") : "") + '</button>').join("") + '</div>' : "") +
      actions('<button data-info>查看详情</button><button data-label>个人标签</button>' +
        '<button class="danger" data-remove>移出' + names[board.type] + '</button>'));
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
    box.querySelector("[data-label]").onclick = () => quick(id,title,true);
  }

  function color(name) {
    const before = db.data;
    const box = sheet("「" + name + "」的颜色",'<div class="swatches" role="group" aria-label="标签颜色"></div>');
    swatches(box.querySelector(".swatches"),tagColor(before,name),guard(async value => {
      await db.save(changeTagColor(before,name,value),before);
      done();
    }));
  }

  function quick(id,title,onlyTags = false) {
    let before = db.data;
    const lists = onlyTags ? "" : Object.keys(names).map(type => {
      const boards = before.boards.filter(b => b.type === type);
      return '<section><div class="subhead"><h3>' + names[type] + '</h3>' +
        '<button data-create="' + type + '">' + plus + "新建" + (boards.length ? "" : names[type]) + '</button></div>' +
        boards.map(board => {
          const i = groupOf(board,id);
          const label = i < 0 ? type === "tier" ? "加入待排" : "加入清单" :
            (type === "tier" ? escape(tierLabels(board)[i]) : "已加入") + icon(board.cloudIds?.includes(id) ? "cloud" : "check");
          return row('data-board="' + board.id + '"',board.title,label);
        }).join("") + '</section>';
    }).join("");
    const form = '<section id="tag-editor"><div class="subhead"><h3>个人标签</h3>' +
      '<span class="tag-count"></span></div><div class="my-tags"></div>' +
      '<div id="tag-palette" class="tag-picker" hidden><div class="palette-name"></div>' +
      '<div class="swatches" role="group" aria-label="标签颜色"></div></div>' +
      '<form class="label-input"><button type="button" class="color-dot" data-new-color aria-controls="tag-palette" aria-expanded="false"></button>' +
      '<input id="label-name" aria-label="添加个人标签" autocomplete="off" maxlength="80" placeholder="例如 想玩、已入手">' +
      '<button type="submit" class="primary">添加</button></form><div class="recent"></div></section>';
    const box = sheet(title, lists + form);
    const input = box.querySelector("#label-name"), newColor = box.querySelector("[data-new-color]");
    const picker = box.querySelector(".tag-picker");
    let draft, opener;
    function hidePalette() {
      picker.hidden = true;
      opener?.setAttribute("aria-expanded","false");
      opener = null;
    }
    function palette(button, label, current, choose) {
      const close = button === opener;
      hidePalette();
      if (close) return;
      opener = button;
      opener.setAttribute("aria-expanded","true");
      picker.hidden = false;
      picker.querySelector(".palette-name").textContent = label;
      swatches(picker.querySelector(".swatches"),current,guard(choose));
      picker.querySelector("[aria-pressed=true]").focus({preventScroll:true});
      picker.scrollIntoView({block:"nearest"});
    }
    function showDraft() {
      const value = input.value.trim();
      const word = fold(value);
      const existing = !!word && hasTag(before.tags,word);
      const tone = existing ? tagColor(before,value) : draft ?? "auto";
      newColor.disabled = existing;
      newColor.dataset.tone = tone;
      newColor.title = (existing ? "沿用已有标签颜色 · " : "新标签颜色 · ") + tagPalette[tone];
      newColor.setAttribute("aria-label",newColor.title);
    }
    newColor.onclick = () => palette(newColor,"新标签颜色",newColor.dataset.tone,tone => {
      draft = tone;
      hidePalette();
      showDraft();
      input.focus({preventScroll:true});
    });
    box.addEventListener("keydown",event => {
      if (event.key === "Escape" && opener && !event.isComposing) {
        event.preventDefault();
        opener.focus({preventScroll:true});
        hidePalette();
      }
    });
    for (const button of box.querySelectorAll("[data-create]"))
      button.onclick = () => nameForm(button.dataset.create,null,id);
    for (const button of box.querySelectorAll("[data-board]")) button.onclick = guard(async () => {
      const board = before.boards.find(b => b.id === button.dataset.board);
      if (groupOf(board,id) !== -1) return game(board,id,title);
      await db.save(changeBoard(before,move(board,id)),before);
      rememberChoice(board);
      done("已加入「" + board.title + "」",before);
    });

    function choices() {
      const labels = before.tags.get(id) || [];
      const keys = labels.map(fold);
      const full = labels.length >= maxTags;
      box.querySelector(".tag-count").textContent = labels.length + " / " + maxTags;
      hidePalette();
      showDraft();
      box.querySelector(".my-tags").innerHTML = labels.map((name, i) =>
        '<span class="my-tag" data-tone="' + tagColor(before,name) + '"><button type="button" data-recolor="' +
        i + '" aria-controls="tag-palette" aria-expanded="false" title="更改标签颜色" aria-label="更改「' + escape(name) + '」的颜色">' +
        escape(name) + '</button><button type="button" data-remove-tag="' + i + '" aria-label="移除标签' +
        escape(name) + '">' + icon("close") + '</button></span>').join("");
      for (const b of box.querySelectorAll("[data-recolor]")) {
        const name = labels[+b.dataset.recolor];
        b.onclick = () => palette(b,"所有「" + name + "」标签的颜色",tagColor(before,name),async tone => {
          const data = changeTagColor(before,name,tone);
          await db.save(data,before);
          before = data;
          choices();
          box.querySelector('[data-recolor="' + b.dataset.recolor + '"]').focus({preventScroll:true});
        });
      }
      box.querySelector("form").hidden = full;
      const update = async next => {
        let data = changeTags(before,id,next);
        // Reusing an existing label must not silently recolor other games.
        if (draft && next.length > labels.length) {
          const word = fold(next.at(-1));
          if (!hasTag(before.tags,word)) data = changeTagColor(data,next.at(-1),draft);
        }
        await db.save(data,before);
        before = data;
        input.value = "";
        draft = undefined;
        choices();
        if (!input.closest("form").hidden) input.focus({preventScroll:true});
      };
      for (const b of box.querySelectorAll("[data-remove-tag]"))
        b.onclick = guard(() => update(labels.filter((_,i) => i !== +b.dataset.removeTag)));
      function recent() {
        const needle = fold(input.value.trim());
        const list = [];
        if (!full) for (const item of db.labels) {
          if (!keys.includes(item.words[0]) && item.words[0].includes(needle)) list.push(item.title);
          if (list.length >= 8) break;
        }
        box.querySelector(".recent").innerHTML = list.map((label,i) =>
          '<button type="button" data-tone="' + tagColor(before,label) + '" data-reuse="' + i + '">@' + escape(label) + '</button>').join("");
        for (const button of box.querySelectorAll("[data-reuse]"))
          button.onclick = guard(() => update([...labels,list[+button.dataset.reuse]]));
      }
      input.oninput = () => { hidePalette(); showDraft(); recent(); };
      recent();
      box.querySelector("form").onsubmit = guard(() => update([...labels,tagName(input.value)]));
    }
    choices();
    if (onlyTags && !input.closest("form").hidden) input.focus();
  }
  return {nameForm, editLabels, choose, more, game, quick, color};
}
