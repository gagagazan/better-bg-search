import {countGames, maxTags, mergeBackup, names, parseBackup, serialize} from "./collection.js";
import {escape, number} from "./render.js";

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

function summary({boards,tags,searches}) {
  const n = boards.filter(b => b.type === "tier").length;
  return number(n) + " 份夯拉榜 · " + number(boards.length - n) + " 份清单 · " + number(tags.size) + " 款有个人标签" +
    (searches ? " · " + number(searches.length) + " 条常用检索" : "");
}

export function backup({db, sheet, guard, done}) {
  const box = sheet("导入导出",
    '<h3>导出本机资料</h3><p class="note" id="backup-summary">' + summary(db.data) + '</p>' +
    '<div class="actions"><button id="export-file" class="primary">导出到文件</button>' +
    '<button id="export-copy">复制到剪贴板</button></div>' +
    '<textarea aria-label="备份文本" id="export-text" rows="3" readonly hidden></textarea>' +
    '<p role="status" class="feedback"></p>' +
    '<h3>导入备份</h3><div class="actions"><button id="import-file">从文件导入</button>' +
    '<input hidden type="file" accept=".json,.txt,application/json,text/plain" aria-label="选择备份文件"></div>' +
    '<textarea id="import-text" rows="4" aria-label="粘贴备份文本" spellcheck="false" placeholder="或在这里粘贴备份文本"></textarea>' +
    '<div class="actions"><button id="import-paste">从文本导入</button></div>' +
    '<p class="note">只保存在此浏览器的当前站点。换设备或清理网站数据前，请先导出备份。导入前可以预览。</p>');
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
  box.querySelector("#import-file").onclick = () => file.click();
  file.onchange = guard(async () => {
    const selected = file.files?.[0];
    file.value = "";
    if (!selected) return;
    if (selected.size > 128 * 1024 * 1024) throw new Error("文件过大，请选择 BBGS 备份文件。");
    const value = await selected.text();
    if (box.isConnected && box.closest("dialog").open) preview(value);
  });
  box.querySelector("#import-paste").onclick = guard(() => preview(box.querySelector("#import-text").value));

  function preview(value) {
    const imported = parseBackup(value);
    const current = snapshot();
    const {data, skipped, added, copies, newBoards, newSearches, searchCopies, skippedSearches} =
      mergeBackup(current, imported);
    const legacy = imported.searches === undefined;
    const replaceData = legacy ? {...imported, searches:current.searches} : imported;
    const view = sheet("确认导入",
      '<h3>备份内容</h3><p class="note">' + summary(imported) + '</p>' +
      '<h3>合并到本机</h3><p>新增 ' + number(newBoards) + ' 份榜单或清单，添加 ' + number(added) + ' 个个人标签' +
      (legacy ? '' : '，新增 ' + number(newSearches) + ' 条常用检索') + '。</p>' +
      (imported.tagColors && current.tagColors && [...imported.tagColors].some(([name,color]) =>
        current.tagColors.has(name) && current.tagColors.get(name) !== color) ?
        '<p class="note">同名标签颜色不同时，保留本机选的颜色。</p>' : '') +
      (copies ? '<p class="note">其中 ' + number(copies) + ' 份与本地版本不同，会另存副本。</p>' : '') +
      (skipped ? '<p class="warning">有 ' + number(skipped) + ' 个标签会超过每款 ' + maxTags + ' 个的上限，合并时跳过，保留本机标签。</p>' : '') +
      (searchCopies ? '<p class="note">' + number(searchCopies) + ' 条检索与本机版本不同，会另存副本。</p>' : '') +
      (skippedSearches ? '<p class="note">' + number(skippedSearches) + ' 条检索的条件和排序相同，保留本机名称。</p>' : '') +
      '<div class="actions"><button id="merge" class="primary">合并导入</button><button class="cancel">取消</button></div>' +
      '<details><summary>完整恢复备份</summary><p>将替换本机的 ' +
      summary(legacy ? {...current, searches:undefined} : current) + '。</p>' +
      (legacy ? '<p class="note">旧版备份不含常用检索，恢复时将保留本机常用检索。</p>' : '') +
      '<label><input type="checkbox"> 我确认替换本机全部榜单、清单' +
      (legacy ? '和标签' : '、标签和常用检索') + '</label>' +
      '<div class="actions"><button id="replace" class="danger" disabled>替换本机资料</button></div></details>');
    view.querySelector(".cancel").onclick = () => view.closest("dialog").close();
    const save = next => guard(async () => {
      await db.save(next,current);
      done("已导入 · " + summary(next));
    });
    view.querySelector("#merge").onclick = save(data);
    const replace = view.querySelector("#replace");
    view.querySelector("input").onchange = event => { replace.disabled = !event.target.checked; };
    replace.onclick = save(replaceData);
  }
}

export async function sharing(board, {sheet, guard, games, shareHost}) {
  const {makeShareURL, readShareURL, renderShareImage, fitsQR} = await import("./share.js");
  const base = new URL(location.href);
  const loopback = host => ["localhost","127.0.0.1","[::1]"].includes(host);
  if (shareHost && loopback(base.hostname) && ["4173","4174"].includes(base.port)) base.hostname = shareHost;
  const url = await makeShareURL(board,base);
  // Resolve covers and count games from exactly what the recipient gets.
  // This keeps pending games out of the image request path as well.
  const snapshot = await readShareURL(url);
  const canGenerate = fitsQR(url);
  const local = loopback(base.hostname);
  const lan = local || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(base.hostname);
  const box = sheet("分享" + names[board.type],
    '<h3>' + escape(snapshot.title) + '</h3>' +
    (snapshot.description ? '<p class="board-description">' + escape(snapshot.description) + '</p>' : "") +
    '<p class="note">' + number(countGames(snapshot)) + ' 款 · 只读副本，不含' +
    (board.type === "tier" ? "待排游戏和" : "") + '个人标签。</p>' +
    (lan ? '<p class="warning">' + (local ? "这是本机地址。要让手机扫码，请从局域网地址打开再分享。" :
      "这是局域网地址。接收者需要能访问同一网络。") + '</p>' : '') +
    '<input id="share-link" readonly aria-label="分享链接" spellcheck="false">' +
    '<div class="actions"><button id="share-copy" class="primary">复制链接</button>' +
    '<button id="share-image"' + (canGenerate ? '' : ' disabled') + '>生成图片</button>' +
    '<a id="save-image" hidden>保存图片</a><button id="send-image" hidden>分享图片</button></div>' +
    '<p class="feedback" role="status"></p><p id="cover-note" class="note" role="status" hidden></p><div id="picture"></div>' +
    (canGenerate ? '<p class="note">图片上的二维码和复制的链接指向同一份内容。</p>' :
      '<p class="warning">链接太长，放不进一个二维码。请直接复制链接，或减少桌游数量后再生成图片。</p>'));
  const link = box.querySelector("#share-link"), status = box.querySelector(".feedback");
  link.value = url;
  link.onclick = () => link.select();
  box.querySelector("#share-copy").onclick = guard(() => copy(link,status));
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
    generate.disabled = true;
    status.textContent = "正在生成图片…";
    let blob, covers;
    try {
      blob = await renderShareImage(snapshot, await games(snapshot), url, {
        signal,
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
      generate.disabled = false;
    }
    if (signal.aborted || !dialog.open || !box.isConnected) return;
    const missing = covers.total - covers.loaded;
    note.hidden = !missing;
    note.textContent = missing ? number(missing) + " 款暂无可用封面，已用名称代替。" : "";
    generate.hidden = !covers.failed;
    if (covers.failed) generate.textContent = "重新生成";
    if (object) URL.revokeObjectURL(object);
    object = URL.createObjectURL(blob);
    const name = board.title.replace(/[\\/:*?"<>|]/g,"_").slice(0,64) + ".png";
    const picture = box.querySelector("#picture");
    picture.innerHTML = '<img alt="含分享二维码的' + names[board.type] + '预览">';
    save.hidden = false;
    save.href = object;
    save.download = name;
    picture.querySelector("img").src = object;
    share.hidden = true;
    share.onclick = null;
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
}
