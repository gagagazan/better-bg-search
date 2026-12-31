import {mergeBackup, names, parseBackup, serialize, textLength} from "./collection.js";
import {escape, icon, number} from "./render.js";

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.download = filename;
  a.href = url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Plain HTTP on a LAN may not expose the Clipboard API. Keep the text
// selectable in the active dialog if both programmatic paths are unavailable.
async function copy(field, status) {
  let success = false;
  try { await navigator.clipboard.writeText(field.value); success = true; }
  catch {
    if (!field.isConnected) return;
    field.hidden = false;
    field.focus();
    field.select();
    field.setSelectionRange(0, field.value.length);
    try { success = document.execCommand("copy"); } catch {}
  }
  status.textContent = success ? "已复制到剪贴板" : "浏览器未允许自动复制，已选中文本，请手动复制。";
}

function summary({boards,searches}) {
  const n = boards.filter(b => b.type === "tier").length;
  return number(n) + " 份夯拉榜 · " + number(boards.length - n) + " 份清单 · " + number(searches.length) + " 条常用检索";
}

export function backup(services) {
  const {db, sheet, guard, done, currentList} = services;
  const lists = db.data.boards.filter(b => b.type === "list"), selected = currentList?.();
  const options = lists.map(b => '<option value="' + b.id + '"' + (b.id === selected ? " selected" : "") +
    '>' + escape(b.title) + '</option>').join("");
  const box = sheet("导入导出",
    '<section><h3>' + (lists.length ? '清单表格' : '清单模板') + '</h3>' +
    (lists.length ? '<div class="table-picker"><select id="export-list" aria-label="选择导出清单">' + options +
      (lists.length > 1 ? '<option value="all">全部清单（' + number(lists.length) + '）</option>' : '') +
      '</select>' + icon("down") + '</div>' : '') +
    '<div class="actions"><button id="export-xlsx" class="primary">导出 XLSX</button>' +
    '<button id="export-csv">导出 CSV</button></div>' +
    '<p class="note">' + (lists.length ? '包含个人评分和短评，可编辑后再导入。' : '按 BGG ID 填好表格，再从文件导入。') + '</p></section>' +
    '<section><h3>完整备份 · JSON</h3><p class="note" id="backup-summary">' + summary(db.data) + '</p>' +
    '<div class="actions"><button id="export-file">导出到文件</button>' +
    '<button id="export-copy">复制到剪贴板</button></div>' +
    '<textarea aria-label="备份文本" id="export-text" rows="3" readonly hidden></textarea>' +
    '<p role="status" class="feedback"></p></section>' +
    '<section><h3>导入</h3><div class="actions"><button id="import-file">从文件导入</button>' +
    '<span class="note">XLSX、CSV 或 JSON</span>' +
    '<input hidden type="file" accept=".xlsx,.csv,.json,.txt,application/json,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="选择清单或备份文件"></div>' +
    '<textarea id="import-text" rows="2" aria-label="粘贴备份文本或 CSV" spellcheck="false" placeholder="粘贴备份文本或 CSV"></textarea>' +
    '<div class="actions"><button id="import-paste">从文本导入</button></div></section>');
  const text = box.querySelector("#export-text"), file = box.querySelector("input[type=file]");
  let exported;
  function snapshot() {
    if (db.saving) throw new Error("正在保存本机资料，请在保存完成后重试。");
    if (db.refreshing) throw new Error("其他页面已更新资料，请稍后重试。");
    box.querySelector("#backup-summary").textContent = summary(db.data);
    return db.data;
  }
  function content() {
    const latest = snapshot();
    if (exported !== latest) {
      text.value = serialize(latest);
      exported = latest;
    }
    return text.value;
  }
  box.querySelector("#export-file").onclick = guard(() => {
    download(new Blob([content()], {type:"application/json"}), "BBGS-" + new Date().toISOString().slice(0,10) + ".json");
  });
  box.querySelector("#export-copy").onclick = guard(() => {
    content();
    return copy(text, box.querySelector(".feedback"));
  });
  const active = () => box.isConnected && box.closest("dialog").open;
  let busy = false;
  const process = action => guard(async () => {
    if (busy) return;
    busy = true;
    box.setAttribute("aria-busy","true");
    try { await action(); }
    finally {
      busy = false;
      box.removeAttribute("aria-busy");
    }
  });
  for (const format of ["xlsx","csv"]) {
    box.querySelector("#export-" + format).onclick = process(async () => {
      const chosen = box.querySelector("#export-list")?.value;
      const data = snapshot();
      const boards = chosen ? data.boards.filter(b => b.type === "list" && (chosen === "all" || b.id === chosen)) : [];
      if (chosen && !boards.length) throw new Error("清单已变动，请重新选择。");
      const {exportTable} = await import("./sheet-actions.js");
      const {blob,name} = await exportTable(boards.map(services.ordered),format,services.catalog);
      if (active()) download(blob,name);
    });
  }
  async function importTable(source) {
    const {readTable,previewTable} = await import("./sheet-actions.js");
    const parsed = await readTable(source);
    if (active()) previewTable(parsed,snapshot(),services);
  }
  box.querySelector("#import-file").onclick = () => file.click();
  file.onchange = process(async () => {
    const selected = file.files?.[0];
    file.value = "";
    if (!selected) return;
    if (/\.(csv|xlsx)$/i.test(selected.name)) return importTable(selected);
    if (/\.xls$/i.test(selected.name)) throw new Error("请将 XLS 另存为 XLSX 或 CSV 后再导入。");
    if (selected.size > 128 * 1024 * 1024) throw new Error("文件过大，请选择 BBGS 备份文件。");
    const value = await selected.text();
    if (active()) preview(value);
  });
  box.querySelector("#import-paste").onclick = guard(() => {
    const value = box.querySelector("#import-text").value;
    if (value.trim() && !/^\s*[[{]/.test(value)) return importTable(value);
    preview(value);
  });

  function preview(value) {
    const imported = parseBackup(value);
    const current = snapshot();
    const {data, copies, newBoards, newSearches, searchCopies, skippedSearches} =
      mergeBackup(current, imported);
    const view = sheet("确认导入",
      '<h3>备份内容</h3><p class="note">' + summary(imported) + '</p>' +
      '<h3>合并到本机</h3><p>新增 ' + number(newBoards) + ' 份榜单或清单，新增 ' + number(newSearches) + ' 条常用检索。</p>' +
      (copies ? '<p class="note">其中 ' + number(copies) + ' 份会另存副本，同名清单自动加序号。</p>' : '') +
      (searchCopies ? '<p class="note">' + number(searchCopies) + ' 条检索与本机版本不同，会另存副本。</p>' : '') +
      (skippedSearches ? '<p class="note">' + number(skippedSearches) + ' 条检索的条件和排序相同，保留本机名称。</p>' : '') +
      '<div class="actions"><button id="merge" class="primary">合并导入</button><button class="cancel">取消</button></div>' +
      '<details><summary>完整恢复备份</summary><p>将替换本机的 ' +
      summary(current) + '。</p>' +
      '<label><input type="checkbox"> 我确认替换本机全部榜单、清单和常用检索</label>' +
      '<div class="actions"><button id="replace" class="danger" disabled>替换本机资料</button></div></details>');
    view.querySelector(".cancel").onclick = () => view.closest("dialog").close();
    const save = next => guard(async () => {
      await db.save(next,current);
      done("已导入 · " + summary(next));
    });
    view.querySelector("#merge").onclick = save(data);
    const replace = view.querySelector("#replace");
    view.querySelector("input").onchange = event => { replace.disabled = !event.target.checked; };
    replace.onclick = save(imported);
  }
}

export async function sharing(board, {sheet, guard, games, shareHost}) {
  const {makeShareURL, readShareURL, renderShareImage, fitsQR, imageGameLimit} = await import("./share.js");
  const base = new URL(location.href);
  const loopback = host => ["localhost","127.0.0.1","[::1]"].includes(host);
  if (shareHost && loopback(base.hostname) && ["4173","4174"].includes(base.port)) base.hostname = shareHost;
  const url = await makeShareURL(board,base);
  // Resolve covers and count games from exactly what the recipient gets.
  // This keeps pending games out of the image request path as well.
  const snapshot = await readShareURL(url);
  const count = snapshot.groups.reduce((n,group) => n + group.length,0);
  const canImage = count <= imageGameLimit;
  const canQR = fitsQR(url);
  const local = loopback(base.hostname);
  const lan = local || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(base.hostname);
  const box = sheet("分享" + names[board.type],
    '<h3>' + escape(snapshot.title) + '</h3>' +
    (snapshot.description ? '<p class="board-description">' + escape(snapshot.description) + '</p>' : "") +
    (lan ? '<p class="warning">' + (local ? "这是本机地址。要让手机扫码，请从局域网地址打开再分享。" :
      "这是局域网地址。接收者需要能访问同一网络。") + '</p>' : '') +
    '<input id="share-link" readonly aria-label="分享链接" spellcheck="false">' +
    '<div class="actions"><button id="share-copy" class="primary">复制链接</button>' +
    (canImage ? '<button id="share-image">生成图片</button>' +
    '<a id="save-image" hidden>保存图片</a><button id="send-image" hidden>分享图片</button>' : "") + '</div>' +
    '<p class="feedback" role="status"></p>' +
    (canImage ?
    '<label class="intro-label" for="share-credit">图片落款 <span>选填，仅显示在图片上</span></label>' +
    '<input id="share-credit" maxlength="32767" autocomplete="off" placeholder="署名、年份等，最多 24 字">' +
    (canQR ? '<label class="share-qr"><input type="checkbox" id="share-qr" checked>图片带二维码</label>' :
      '<p class="note">链接太长，图片将不带二维码。</p>') +
    '<p id="cover-note" class="note" role="status" hidden></p><div id="picture"></div>' :
    '<p class="note">本次分享共 ' + number(count) + ' 款，图片最多容纳 ' + imageGameLimit +
      ' 款。复制链接即可分享全部桌游。</p>'));
  const link = box.querySelector("#share-link"), status = box.querySelector(".feedback");
  link.value = url;
  link.onclick = () => link.select();
  box.querySelector("#share-copy").onclick = guard(() => copy(link,status));
  if (!canImage) return;
  const credit = box.querySelector("#share-credit");
  const qr = box.querySelector("#share-qr");
  const picture = box.querySelector("#picture");
  const generate = box.querySelector("#share-image");
  const save = box.querySelector("#save-image"), share = box.querySelector("#send-image");
  const note = box.querySelector("#cover-note");
  const dialog = box.closest("dialog");
  const controller = new AbortController();
  const {signal} = controller;
  let object;
  dialog.addEventListener("close", () => {
    controller.abort();
    if (object) URL.revokeObjectURL(object);
  }, {once:true});
  generate.onclick = guard(async () => {
    const byline = credit.value.trim();
    credit.setCustomValidity(textLength(byline) > 24 ? "图片落款最多 24 字。" : "");
    if (!credit.reportValidity()) return;
    const includeQR = !!qr?.checked;
    if (qr) qr.disabled = true;
    credit.disabled = generate.disabled = true;
    save.hidden = share.hidden = note.hidden = true;
    share.onclick = null;
    save.removeAttribute("href");
    picture.replaceChildren();
    if (object) URL.revokeObjectURL(object);
    object = null;
    status.textContent = "正在生成图片…";
    let blob, covers;
    try {
      blob = await renderShareImage(snapshot, await games(snapshot), url, {
        signal, includeQR, credit:byline,
        onCovers: result => { covers = result; },
        onProgress(done,total) {
          if (total > 12 && done % 4 === 0) status.textContent = "正在加载封面 " + done + " / " + total;
        },
      });
    } catch (error) {
      if (signal.aborted) return;
      throw error;
    } finally {
      status.textContent = "";
      credit.disabled = generate.disabled = false;
      if (qr) qr.disabled = false;
      if (!blob) generate.hidden = false;
    }
    if (signal.aborted || !dialog.open || !box.isConnected) return;
    const missing = covers.total - covers.loaded;
    note.hidden = !missing;
    note.textContent = missing ? number(missing) + " 款暂无可用封面，已用名称代替。" : "";
    generate.hidden = !covers.failed;
    if (covers.failed) generate.textContent = "重新生成";
    object = URL.createObjectURL(blob);
    const name = board.title.replace(/[\\/:*?"<>|]/g,"_").slice(0,64) + ".png";
    picture.innerHTML = '<img alt="' + (includeQR ? "带二维码的" : "无二维码的") + names[board.type] + '预览">';
    save.hidden = false;
    save.href = object;
    save.download = name;
    picture.querySelector("img").src = object;
    if (navigator.canShare && navigator.share && typeof File !== "undefined") {
      const payload = {files:[new File([blob],name,{type:"image/png"})]};
      if (navigator.canShare(payload)) {
        share.hidden = false;
        share.onclick = guard(async () => {
          try { await navigator.share(payload); }
          catch (e) { if (e.name !== "AbortError") throw e; }
        });
      }
    }
  });
  credit.oninput = () => {
    credit.setCustomValidity("");
    if (!object) return;
    URL.revokeObjectURL(object);
    object = null;
    picture.replaceChildren();
    save.removeAttribute("href");
    save.hidden = share.hidden = note.hidden = true;
    share.onclick = null;
    generate.hidden = false;
    generate.textContent = "重新生成";
  };
  if (qr) qr.onchange = () => {
    if (object) generate.onclick();
  };
}
