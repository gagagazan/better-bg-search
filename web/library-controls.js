import {names, tierLabels} from "./collection.js";
import {icon} from "./render.js";

// The primary action belongs to the open list, tier board or tags tab. The
// adjacent menu is always the same game-level editor, never a silent write.
export function resultControls({db, edit, put, guard, decorate}) {
  const results = document.getElementById("results");
  const root = document.documentElement;
  let view;
  function set(type, board) {
    const tags = type === "tags" ? db.data.tags : null;
    if (!type) {
      if (!view) return;
      view = null;
      delete root.dataset.destination;
    } else {
      if (view?.type === type && view.board === board && view.tags === tags) return;
      const positions = new Map();
      board?.groups.forEach((ids,group) => {
        for (const id of ids) positions.set(id,group);
      });
      view = {type,board,tags,positions,ranks:tierLabels(board),clouds:new Set(board?.cloudIds),painted:new WeakSet()};
      root.dataset.destination = type;
    }
    decorate(results);
  }

  function action(id) {
    const {type,board,tags,positions} = view;
    if (tags) {
      const labels = tags.get(id);
      return ["tag",labels ? "标签 " + labels.length + "/3" : "打标签",
        labels ? "编辑个人标签「" + labels.join("、") + "」" : "添加个人标签"];
    }
    if (!board) return ["plus",type === "tier" ? "新建榜单" : "新建清单","新建" + names[type] + "并加入"];
    const name = names[type] + "「" + board.title + "」";
    if (!positions.has(id)) return type === "tier" ?
      ["plus","加入待排","加入" + name + "的待排"] : ["plus","加入清单","加入" + name];
    const rank = view.ranks[positions.get(id)];
    const cloud = view.clouds.has(id), symbol = cloud ? "cloud" : "check";
    const status = (cloud ? "云评，" : "") + "已在" + name;
    return type === "tier" ? [symbol,rank,status + "的「" + rank + "」档，调整档位或移出"] :
      [symbol,"已加入",status + "，点此管理或移出"];
  }

  function cardControls(menu,id) {
    let tools = menu.parentElement;
    // Results are reused across queries. A card may return after a change
    // of board, a tag edit or leaving the side panel entirely.
    if (!view) {
      if (tools.classList.contains("game-tools")) {
        tools.replaceWith(menu);
        menu.querySelector("use").setAttribute("href","#i-plus");
      }
      return false;
    }
    if (view.painted.has(menu)) return true;
    if (!tools.classList.contains("game-tools")) {
      tools = document.createElement("div");
      tools.className = "game-tools";
      const button = document.createElement("button");
      button.className = "assign";
      button.dataset.assign = id;
      menu.classList.remove("saved");
      menu.querySelector("use").setAttribute("href","#i-more");
      menu.before(tools);
      tools.append(button,menu);
    }
    const button = tools.firstElementChild;
    const [symbol,label,title] = action(id);
    button.innerHTML = icon(symbol);
    const text = document.createElement("span");
    text.textContent = label;
    button.append(text);
    button.classList.toggle("joined",symbol === "check" || symbol === "cloud");
    button.title = title;
    button.setAttribute("aria-label",tools.closest(".record").querySelector("h2").textContent + "，" + title);
    if (symbol === "plus" && view.board) button.removeAttribute("aria-haspopup");
    else button.setAttribute("aria-haspopup","dialog");
    view.painted.add(menu);
    return true;
  }

  results.addEventListener("click",guard(event => {
    const button = event.target.closest("[data-assign]");
    if (!button || !view) return;
    const id = +button.dataset.assign;
    const title = button.closest(".record").querySelector("h2").textContent;
    if (view.tags) return edit.quick(id,title,true);
    if (!view.board) return edit.nameForm(view.type,null,id);
    return put(view.board,id,{title});
  }));
  return {set,decorate:cardControls};
}
