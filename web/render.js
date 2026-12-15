const entities = {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"};
export const escape = value => String(value).replace(/[&<>"']/g, symbol => entities[symbol]);
const formatter = new Intl.NumberFormat("en-US");
export const number = n => formatter.format(n);
export const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const decimal = value => value == null ? "—" : value.toFixed(2);
const range = (low, high) => low == null && high == null ? "—" :
  low === high ? String(low) : (low ?? "?") + "–" + (high ?? "?");
const ranges = values => {
  if (!values?.length) return "暂无数据";
  const text = [];
  for (let i = 0; i < values.length; i += 2)
    text.push(values[i + 1] == null ? values[i] + "+" : range(values[i], values[i + 1]));
  return text.join("、") + " 人";
};

function links(row) {
  const link = (url, title) => '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' +
    title + icon("ext") + '</a>';
  return '<div class="links">' + link("https://boardgamegeek.com/boardgame/" + row.id, "BGG") +
    (row.stone ? link("https://www.gstonegames.com/game/info-" + row.stone + ".html", "集石") : "") + '</div>';
}

export function tagButton(id, terms, active, bilingual = false) {
  const term = terms[id];
  const english = escape(term.english);
  const original = bilingual ? '<span lang="en">' + english + '</span>' : "";
  return '<button class="tag" data-tag="' + id + '" aria-pressed="' + active.includes(id) +
    '" title="' + (term.kind === "mechanic" ? "机制" : "类别") + ' · ' +
    (bilingual ? "" : english + " · ") + '点击筛选，右键排除">' + escape(term.title) + original + '</button>';
}

// Prioritize the selected terms, then mix a distinctive mechanism with subject tags.
const priority = new Map([2023, 2824, 2082, 2664, 2080, 2040, 2002, 2004, 2072,
  1089, 1088, 2145, 1113, 1016, 1021, 1010, 1022, 1019, 1002].map((id, i) => [id, i]));
function compactTags(row, terms, active) {
  const sort = ids => [...(ids ?? [])].sort((a, b) => (priority.get(a) ?? 100) - (priority.get(b) ?? 100));
  const cats = sort(row.category), mechs = sort(row.mechanic);
  const all = [...cats, ...mechs];
  const selected = active.filter(id => all.includes(id));
  const preferred = [cats[0], mechs[0], mechs[1] === 2664 || mechs[1] === 2824 ? mechs[1] : cats[1]];
  const ids = [...new Set([...selected, ...preferred, ...all])].filter(Boolean).slice(0, 3);
  return ids.map(id => tagButton(id, terms, active)).join("");
}

function cover(row, url) {
  const title = escape(row.display || row.name);
  const letters = (row.display || row.name).split(/[\s:–-]+/).filter(Boolean).slice(0, 2)
    .map(word => Array.from(word)[0]).join("").toUpperCase();
  return `<button class="cover" data-open aria-label="查看${title}详情" ${row.pack == null ? "" : 'data-pack="' + row.pack + '"'}>
    <span class="monogram" aria-hidden="true">${escape(letters)}</span>
    ${url ? '<img alt="" decoding="async" fetchpriority="low" referrerpolicy="no-referrer" data-src="' + escape(url) + '">' : ""}
  </button>`;
}

function entry(row, terms, active, url) {
  const title = escape(row.display || row.name);
  const original = row.display ? escape(row.name) : "";
  const rank = row.rank ? String(row.rank).padStart(2,"0") : "—";
  const players = row.minPlayers || row.maxPlayers ? range(row.minPlayers,row.maxPlayers) : "";
  const minutes = row.minTime || row.time ? range(row.minTime,row.time) : "";
  const year = row.year || "—";
  const tooltip = [title, original, row.year, row.expansion ? "扩展" : ""].filter(Boolean).join(" · ");
  return `<article class="record" data-id="${row.id}" draggable="true">
    <span class="ordinal" title="BGG 综合排名">${rank}</span>
    ${cover(row, url)}
    <div class="titles">
      <h2><button data-open title="${tooltip}">${title}</button></h2>
      <div class="byline">${original ? '<span lang="en">' + original + '</span>' : ""}<span class="pub">${year}</span></div>
    </div>
    <strong class="grade" title="BGG 平均分 · ${number(row.votes || 0)} 人评分">${decimal(row.average)}</strong>
    <button class="quick" data-keep="${row.id}" title="管理清单、夯拉榜和个人标签" aria-haspopup="dialog" aria-label="管理《${title}》的清单、夯拉榜和个人标签">${icon("plus")}</button>
    <div class="numbers">
      <span class="place">${row.rank ? "#" + number(row.rank) : "未排名"}</span>
      <span class="year">${year}</span>
      <span title="支持人数" class="people${players ? "" : " absent"}">${players || "—"}<i> 人</i></span>
      <span title="游戏时长（分钟）" class="minutes${minutes ? "" : " absent"}">${minutes || "—"}<i> 分</i></span>
      <span title="BGG 平均重度（满分 5）" class="difficulty${row.weight ? "" : " absent"}"><i>重度 </i>${decimal(row.weight)}</span>
      ${row.expansion ? '<span class="expansion">扩展</span>' : ""}
    </div>
    <div class="topics">${compactTags(row, terms, active)}</div>
    ${links(row)}
  </article>`;
}

export function cards(rows, terms, active, covers = {}) {
  return rows.map(row => entry(row,terms,active,covers[row.id])).join("");
}

export function coverage(meta, result, filtered) {
  const item = (label, count, note) => `<div><dt>${label}</dt><dd>${number(count)} <span>款</span></dd>
    <dd class="note">${note}</dd></div>`;
  const row = (label, total, yes, missing) => `<tr><th scope="row">${label}</th>
    <td>${number(yes)}</td><td>${number(total-yes-missing)}</td><td>${number(missing)}</td></tr>`;
  let summary = "";
  if (filtered && result && !result.pending) {
    const {count, unknown, topCount, topUnknown} = result;
    summary = `<table class="breakdown">
      <caption>本次检索 <span>数量（款）</span></caption>
      <thead><tr><th scope="col">范围</th><th scope="col">符合</th><th scope="col">不符合</th><th scope="col">资料不足</th></tr></thead>
      <tbody>${row("全目录", meta.total, count, unknown)}
        ${meta.top === meta.total ? "" :
          row("前 " + number(meta.top), meta.top, topCount, topUnknown) +
          row("其余", meta.total-meta.top, count-topCount, unknown-topUnknown)}
      </tbody></table>
      ${unknown ? '<p class="note">缺少判断依据的游戏不计入结果。</p>' : ""}
      <h3>收录情况</h3>`;
  }
  const dates = [
    meta.indexDate && "索引更新 " + escape(meta.indexDate),
    meta.rankDate ? "排名快照 " + escape(meta.rankDate) : meta.archiveDate && "排名归档 " + escape(meta.archiveDate),
  ].filter(Boolean).join(" · ");
  return summary + `<dl class="inventory">
    ${item("全部桌游", meta.total, "名称、年份、排名、评分和扩展标记")}
    ${item("玩法详情", meta.details, "前 " + number(meta.top) + " 款的人数、时长、重度和标签")}
    ${item("包装尺寸", meta.boxes, "至少一个版本有完整的长、宽、高（厘米）")}
    </dl>
    ${dates ? '<p class="note source-note">' + dates + '</p>' : ""}
    <p class="note">排名取自 BGG 综合榜，评分为玩家均分。玩法资料来自 BoardGameGeek，均按快照展示。</p>
    <details class="privacy"><summary>数据与隐私</summary>
      <p class="note">检索在浏览器里完成。网址的 # 后面会带上当前条件，分享网址时对方也能看到。</p>
      <p class="note">常用检索、个人标签、清单和夯拉榜只保存在当前浏览器。清除网站数据前，请先在「我的桌游」中导出备份。</p>
      <p class="note">BBGS 不设账号，也不上传检索记录。加载网页、索引和封面时，托管服务可能记录 IP 地址等请求信息。</p>
      <p class="note">BBGS 自有代码采用 <a href="${escape(new URL("LICENSE.txt", import.meta.url).href)}" target="_blank" rel="noopener noreferrer">MIT 许可证</a>。桌游数据和封面另有授权要求。</p>
    </details>`;
}

// The side pane and dialog show the same facts, with a different reading order.
function metrics(row, pane = false) {
  const pair = (label, value) => '<div><dt>' + label + '</dt><dd>' + escape(value) + '</dd></div>';
  const help = pane ? "reader-rating" : "detail-rating";
  const rating = `<button type="button" class="score-help" popovertarget="${help}" aria-label="什么是贝叶斯评分">贝叶斯评分<span aria-hidden="true">?</span></button>
    <span class="score-note" popover id="${help}">BGG 用这个分数排名。评分人数少时，分数会向中间值靠拢，避免几票高分就冲上榜首。评分人数越多，它通常就越接近玩家平均分。</span>`;
  const support = pair("支持人数", row.maxPlayers || row.minPlayers ? range(row.minPlayers, row.maxPlayers) + " 人" : "暂无数据");
  const votes = pair("推荐人数", ranges(row.recommended)) + pair("最佳人数", ranges(row.best));
  const time = pair(pane ? "游戏时长" : "时长", row.time || row.minTime ? range(row.minTime, row.time) + " 分钟" : "暂无数据");
  const weight = pair("重度", row.weight ? decimal(row.weight) + (pane ? "" : " / 5") : "暂无数据");
  return pair("综合排名", row.rank ? "#" + number(row.rank) : "未排名") +
    pair("BGG 评分", decimal(row.average)) + pair("评分人数", number(row.votes ?? 0)) +
    (pane ? votes + weight + support + time : support + votes + time + weight) +
    pair(rating, decimal(row.geek)) + boxInfo(row);
}

function tags(row, terms, active, pane = false) {
  function group(key, title) {
    if (!row[key]?.length) return "";
    const items = row[key].map(id => tagButton(id, terms, active, true)).join("");
    const heading = "<h3>" + title + "</h3>";
    return pane ? '<section class="glossary">' + heading + '<div>' + items + '</div></section>' :
      heading + '<div class="all-tags">' + items + '</div>';
  }
  return group("category", "类别") + group("mechanic", "机制");
}

export function boxInfo(row) {
  if (row?.waitingForBoxes)
    return '<div class="box-size" data-box-for="' + row.id + '" hidden><dt>包装尺寸</dt><dd></dd></div>';
  if (!row?.box) return "";
  const [id,...axes] = row.box;
  // Keep the matched edition and search precision. Very thin boxes are never zero.
  const box = axes.map(n => Math.round(n * 2) / 2 || "&lt;0.5").join(" × ") + " cm";
  const title = "BGG 版本 #" + id + " · 长 × 宽 × 高 " + axes.join(" × ") + " cm";
  return `<div class="box-size"><dt>包装尺寸</dt><dd><a rel="noopener noreferrer" target="_blank"
    href="https://boardgamegeek.com/boardgameversion/${id}" title="${title}">${box}${icon("ext")}</a></dd></div>`;
}
const copyName = name => '<button type="button" class="copy-name" title="单击复制" aria-description="单击复制">' + escape(name) + '</button>';
const imprint = row => (row.year || "年份未知") + (row.expansion ? " · 扩展" : " · 本体") + " · BGG #" + row.id;
function personalActions(row) {
  return `<div class="personal-actions"><button data-keep="${row.id}">${icon("plus")}加入清单或夯拉榜</button>
    <button data-keep="${row.id}" data-labels>${icon("tag")}个人标签</button><span data-personal="${row.id}"></span></div>`;
}

export function reader(row, terms, active) {
  return `<div class="leaf" data-id="${row.id}">
    <div class="plate">
      ${cover(row)}
      <div>
        <h2>${copyName(row.display || row.name)}</h2>
        ${row.display ? '<p lang="en">' + copyName(row.name) + '</p>' : ""}
        <p>${imprint(row)}</p>
        ${links(row)}
      </div>
    </div>
    ${personalActions(row)}<dl class="measurements">${metrics(row, true)}</dl>
    ${tags(row, terms, active, true)}
  </div>`;
}

export function details(row, terms, active, book = false) {
  const year = '<p class="original">' + imprint(row) + '</p>';
  return `<div class="sheet-head">
      <h2 id="detail-title">${copyName(row.display || row.name)}</h2>
      <button class="close" aria-label="关闭" autofocus>${icon("close")}</button>
    </div>
    <div class="sheet-body" id="item">
    ${row.display ? '<p class="original">' + copyName(row.name) + '</p>' : ""}
    ${book ? '<div class="imprint">' + year + links(row) + '</div>' : year}
    ${personalActions(row)}<dl class="metrics">${metrics(row)}</dl>
    ${tags(row, terms, active)}${book ? "" : links(row)}
    </div>`;
}
