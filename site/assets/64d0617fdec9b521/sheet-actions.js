import {csvFile, csvRows, decodeCSV, headers, importLists, maxBytes, maxRows, readLists, tableRows} from "./list-table.js";
import {fold} from "./query.js";
import {escape, number} from "./render.js";

export async function exportTable(boards, format, catalog) {
  let rows = [headers], name = "清单模板";
  if (boards.length) {
    if (boards.reduce((n,b) => n + Math.max(1,b.groups[0].length),1) > maxRows)
      throw new Error("表格行数过多，请按清单分别导出。");
    const ids = new Set(boards.flatMap(b => b.groups[0]));
    rows = tableRows(boards,await catalog([...ids]));
    name = boards.length === 1 ? boards[0].title : "全部清单";
  }
  const blob = format === "xlsx" ? await (await import("./xlsx.js")).xlsxFile(rows) : csvFile(rows);
  name = [...name.replace(/[\\/:*?"<>|]/g,"_")].slice(0,56).join("");
  return {blob,name:"BBGS-" + name + "." + format};
}

export async function readTable(source) {
  let rows, label, name;
  if (typeof source === "string") {
    if (source.length > maxBytes) throw new Error("表格过大，请按清单拆分。");
    rows = csvRows(source);
    label = "粘贴的表格";
  } else {
    if (source.size > maxBytes) throw new Error("文件超过 64 MB，请按清单拆分。");
    const bytes = new Uint8Array(await source.arrayBuffer());
    name = [...source.name.replace(/\.(csv|xlsx)$/i,"").replace(/^BBGS-/,"").trim()].slice(0,160).join("") || undefined;
    if (/\.xlsx$/i.test(source.name)) {
      rows = await (await import("./xlsx.js")).xlsxRows(bytes);
      label = "XLSX";
    } else {
      const {text,encoding} = decodeCSV(bytes);
      rows = csvRows(text);
      label = "CSV · " + encoding;
    }
  }
  return {...readLists(rows,name),label};
}

export function previewTable(parsed,current,{sheet,guard,db,done,select,catalog}) {
  const {boards,label} = parsed;
  const existing = new Set(current.boards.filter(b => b.type === "list").map(b => fold(b.title)));
  const conflicts = boards.filter(b => existing.has(fold(b.title))).length;
  const merged = importLists(current,parsed,false), first = current.boards.length;
  let games = 0, scores = 0, comments = 0;
  const examples = [];
  for (const board of boards) {
    games += board.groups[0].length;
    for (const id of board.groups[0]) {
      const {rating,comment} = board.reviews?.[id] ?? {};
      if (rating !== undefined) scores++;
      if (comment) comments++;
      if (examples.length < 3) examples.push({id,rating,comment});
    }
  }
  const added = merged.boards.length-first;
  const view = sheet("确认导入",
    '<h3>' + escape(boards[0].title) + (boards.length > 1 ? ' 等 ' + number(boards.length) + ' 份清单' : '') + '</h3>' +
    '<p class="note">' + label + ' · ' + number(games) + ' 条记录 · ' + number(scores) + ' 个评分 · ' +
    number(comments) + ' 条短评</p>' +
    (examples.length ? '<ul class="table-preview">' + examples.map(({id,rating,comment}) =>
      '<li><span data-title-id="' + id + '">BGG #' + id + '</span><strong>' +
      (rating === undefined ? "—" : rating + " 分") + '</strong><span>' + escape(comment || "") + '</span></li>'
    ).join("") + '</ul>' : '') +
    (conflicts ? '<label><input type="checkbox" id="update-lists">更新 ' + number(conflicts) + ' 份同名清单</label>' +
      '<p class="note" id="merge-mode"></p>' : '') +
    '<div class="actions"><button class="primary" id="import-lists">导入清单</button><button data-cancel>取消</button></div>');
  if (examples.length) catalog(examples.map(e => e.id)).then(games => {
    for (const cell of view.querySelectorAll("[data-title-id]")) {
      const game = games.get(+cell.dataset.titleId);
      if (!game || game.missing) continue;
      const id = document.createElement("small");
      id.textContent = cell.textContent;
      cell.textContent = game.title;
      cell.append(id);
    }
  });
  const confirm = view.querySelector("#import-lists"), update = view.querySelector("#update-lists");
  if (update) {
    update.onchange = () => {
      view.querySelector("#merge-mode").textContent = update.checked
        ? "按 BGG ID 更新表中字段，空白值会清除原内容。表外的游戏保留在清单末尾。"
        : added ? "保留原清单，内容有变化的同名清单另存副本。相同的清单会跳过。" : "和本机清单相同，无需重复导入。";
      confirm.disabled = !update.checked && !added;
      confirm.textContent = update.checked ? "确认更新" : "导入清单";
    };
    update.onchange();
  }
  confirm.onclick = guard(async () => {
    const next = update?.checked ? importLists(current,parsed,true) : merged;
    const target = update?.checked ? next.boards.find(b => b.type === "list" &&
      fold(b.title) === fold(boards[0].title)) : next.boards[first];
    await db.save(next,current);
    if (target) select(target);
    done("清单已导入",current);
  });
}
