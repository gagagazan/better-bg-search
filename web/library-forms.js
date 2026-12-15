import {changeBoard, changeTags, countGames, createBoard, groupOf, move, names, tagName, tiers} from "./collection.js";
import {escape, icon, number} from "./render.js";
import {fold} from "./query.js";

const count = board => number(countGames(board)) + " 款";
const plus = icon("plus");
const actions = body => '<div class="actions">' + body + '</div>';
const submit = name => actions('<button type="submit" class="primary">' + name + '</button><button type="button" data-cancel>取消</button>');
const row = (attr,title,info) => '<button class="choose" ' + attr + '><span>' + escape(title) + '</span><small>' + info + '</small></button>';

// All editors use the same native dialog and commit against the exact revision
// they showed. An intervening change in another tab must not be overwritten.
export function forms({db, sheet, guard, done, select, rememberChoice, open, show}) {
  function nameForm(type, board, game, afterCreate) {
    const before = db.data;
    const box = sheet((board ? "重命名" : "新建") + names[type],
      '<form><label for="board-name">名称</label><input id="board-name" required maxlength="320" autocomplete="off" placeholder="' +
      (type === "tier" ? "最近玩过的游戏" : "周末想玩的游戏") + '">' +
      submit(board ? "保存" : game ? "创建并加入" : "创建") + '</form>');
    const input = box.querySelector("input");
    input.value = board?.title || "";
    box.querySelector("form").onsubmit = guard(async () => {
      const changed = board ? {...board, title:input.value} : createBoard(type,input.value,game ? [game] : []);
      const next = changeBoard(before,changed);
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
      row("data-rename","重命名",icon("right")) +
      row('data-delete','删除' + names[board.type],icon("right")));
    box.querySelector("[data-rename]").onclick = () => nameForm(board.type,board);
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
    const before = db.data, group = groupOf(board,id);
    const tier = board.type === "tier";
    const box = sheet(title,
      '<p class="note">' + escape(board.title) + (tier ? " · " + tiers[group] : "") + '</p>' +
      (tier ? '<h3>移到</h3><div class="rank-options">' + tiers.map((name,i) =>
        '<button data-rank="' + i + '" aria-pressed="' + (i===group) + '">' + name +
        (i===group ? icon("check") : "") + '</button>').join("") + '</div>' : "") +
      actions('<button data-info>查看详情</button><button data-label>个人标签</button>' +
        '<button class="danger" data-remove>移出' + names[board.type] + '</button>'));
    const put = async to => {
      if (to === group) return done();
      await db.save(changeBoard(before,move(board,id,to)),before);
      done(to < 0 ? "已移出「" + board.title + "」" : "已移到「" + tiers[to] + "」",before);
    };
    for (const button of box.querySelectorAll("[data-rank]"))
      button.onclick = guard(() => put(+button.dataset.rank));
    box.querySelector("[data-remove]").onclick = guard(() => put(-1));
    box.querySelector("[data-info]").onclick = guard(() => { done(); return show(id); });
    box.querySelector("[data-label]").onclick = () => quick(id,title,true);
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
            (type === "tier" ? tiers[i] : "已加入") + icon("check");
          return row('data-board="' + board.id + '"',board.title,label);
        }).join("") + '</section>';
    }).join("");
    const form = '<section id="tag-editor"><div class="subhead"><h3>个人标签</h3>' +
      '<span class="tag-count"></span></div><div class="my-tags"></div>' +
      '<form class="label-input"><input id="label-name" aria-label="添加个人标签" autocomplete="off" maxlength="80" placeholder="例如 想玩、已入手">' +
      '<button type="submit" class="primary">添加</button></form><div class="recent"></div></section>';
    const box = sheet(title, lists + form);
    const input = box.querySelector("#label-name");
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
      const full = labels.length === 3;
      box.querySelector(".tag-count").textContent = labels.length + " / 3";
      box.querySelector(".my-tags").innerHTML = labels.map((name, i) =>
        '<button type="button" data-remove-tag="' + i + '" aria-label="移除标签' + escape(name) + '">' +
        escape(name) + icon("close") + '</button>').join("");
      box.querySelector("form").hidden = full;
      const update = async next => {
        const data = changeTags(before,id,next);
        await db.save(data,before);
        before = data;
        input.value = "";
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
          '<button type="button" data-reuse="' + i + '">@' + escape(label) + '</button>').join("");
        for (const button of box.querySelectorAll("[data-reuse]"))
          button.onclick = guard(() => update([...labels,list[+button.dataset.reuse]]));
      }
      input.oninput = recent;
      recent();
      box.querySelector("form").onsubmit = guard(() => update([...labels,tagName(input.value)]));
    }
    choices();
    if (onlyTags && !input.closest("form").hidden) input.focus();
  }
  return {nameForm, choose, more, game, quick};
}
