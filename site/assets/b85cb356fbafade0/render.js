import {languageLevels, creditRoles, creditWord, publisherGroupById} from "./query.js";

const entities = {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"};
export const escape = value => String(value).replace(/[&<>"']/g, symbol => entities[symbol]);
const formatter = new Intl.NumberFormat("en-US");
export const number = n => formatter.format(n);
export const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const decimal = value => value == null ? "—" : value.toFixed(2);
const range = (low, high) => low == null && high == null ? "—" :
  low === high ? String(low) : (low ?? "?") + "–" + (high ?? "?");
const ranges = (values, {minPlayers, maxPlayers}) => {
  if (!values?.length) return "—";
  const text = [];
  for (let i = 0; i < values.length; i += 2) {
    const low = Math.max(values[i], minPlayers ?? 1);
    const high = Math.min(values[i + 1] ?? Infinity, maxPlayers ?? Infinity);
    if (low > high) continue;
    text.push(high === Infinity ? low + "+" : range(low, high));
  }
  return text.length ? text.join("、") + " 人" : "—";
};

const link = (url, title) => '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' +
  title + icon("ext") + '</a>';
const bgg = id => "https://boardgamegeek.com/boardgame/" + id;
function links(row) {
  return '<div class="links">' + link(bgg(row.id), "BGG") +
    (row.stone ? link("https://www.gstonegames.com/game/info-" + row.stone + "-1.html#maodian", "集石") : "") + '</div>';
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

function cover(row, url, detail = false) {
  const title = escape(row.display || row.name);
  const letters = (row.display || row.name).split(/[\s:–-]+/).filter(Boolean).slice(0, 2)
    .map(word => Array.from(word)[0]).join("").toUpperCase();
  const fallback = `<span class="monogram" aria-hidden="true">${escape(letters)}</span>`;
  if (detail) return `<div class="cover detail-cover" data-id="${row.id}" data-pack="${row.pack}">${fallback}</div>`;
  return `<button class="cover" data-open aria-label="查看${title}详情" ${row.pack == null ? "" : 'data-pack="' + row.pack + '"'}>
    ${fallback}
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
    <button class="quick" data-keep="${row.id}" title="管理清单和夯拉榜" aria-haspopup="dialog" aria-label="管理《${title}》的清单和夯拉榜">${icon("plus")}</button>
    <div class="numbers">
      <span class="place">${row.rank ? "#" + number(row.rank) : "未排名"}</span>
      <span class="year">${year}</span>
      <span title="支持人数" class="people${players ? "" : " absent"}">${players || "—"}<i> 人</i></span>
      <span title="游戏时长" class="minutes${minutes ? "" : " absent"}">${minutes || "—"}<i> 分钟</i></span>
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

export function coverage(meta, result, filtered, demo = false) {
  const item = (label, count, note) => `<div><dt>${label}</dt><dd>${number(count)} <span>款</span></dd>
    <dd class="note">${note}</dd></div>`;
  const row = (label, total, yes, missing) => `<tr><th scope="row">${label}</th>
    <td>${number(yes)}</td><td>${number(total-yes-missing)}</td><td>${number(missing)}</td></tr>`;
  let summary = "";
  if (filtered && result && !result.pending) {
    const {count, unknown, topCount, topUnknown} = result;
    summary = `<section class="query-summary">
      <h3>本次检索</h3>
      <dl class="totals">
        <div><dt>符合</dt><dd>${number(count)}</dd></div>
        <div><dt>不符合</dt><dd>${number(meta.total-count-unknown)}</dd></div>
        <div><dt>资料不足</dt><dd>${number(unknown)}</dd></div>
      </dl>
      ${unknown ? '<p class="note">资料不足的游戏不计入结果。</p>' : ""}
      ${meta.top > 0 && meta.top < meta.total ? `<details>
        <summary>按排名分段查看</summary>
        <table class="breakdown" aria-label="按排名分段统计（款）">
          <thead><tr><th scope="col">分段</th><th scope="col">符合</th><th scope="col">不符合</th><th scope="col">资料不足</th></tr></thead>
          <tbody>${row("全目录", meta.total, count, unknown)}
            ${row("前 " + number(meta.top) + " 名", meta.top, topCount, topUnknown)}
            ${row("其余", meta.total-meta.top, count-topCount, unknown-topUnknown)}
          </tbody>
        </table>
      </details>` : ""}
    </section>`;
  }
  const date = (name, value) => value ?
    `<div><dt>${name}</dt><dd><time>${escape(value)}</time></dd></div>` : "";
  const dates = date("索引更新", meta.indexDate) +
    (meta.rankDate ? date("排名快照", meta.rankDate) : date("排名归档", meta.archiveDate));
  return summary + `<section>
    <h3>目录收录</h3>
    <dl class="inventory">
      ${item("全部桌游", meta.total, "含扩展")}
      ${item("玩法详情", meta.details, "人数、时长、重度、机制和类别等。")}
      ${item("包装尺寸", meta.boxes, "至少一个版本有完整的长、宽、高。")}
    </dl>
    <p class="note">部分游戏的资料可能不完整。</p>
    </section>
    <section>
      <h3>更新与来源</h3>
      ${dates ? '<dl class="dates">' + dates + '</dl>' : ""}
      <p class="note">${demo ? "本页使用虚构的演示数据。" :
        "排名取自 BGG 综合榜，评分为玩家均分。数据非实时更新。"}</p>
    </section>`;
}

export function pollBreakdown(groups) {
  const labels = ["最佳","推荐","不推荐"];
  const rows = groups.map(([players,...votes]) => {
    if (!/^\d+\+?$/.test(players) || votes.length !== 3 ||
        !votes.every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error("无效人数投票");
    const total = votes.reduce((sum,n) => sum+n,0);
    if (!total) return "";
    const cells = votes.map(n => {
      const percent = 100*n/total;
      const value = n && percent < .1 ? "<0.1" : n < total && percent > 99.9 ? ">99.9" : +percent.toFixed(1);
      return `<td>${escape(value)}%<small>${number(n)} 票</small></td>`;
    });
    const bar = votes.map(n => `<i style="width:${100*n/total}%"></i>`).join("");
    return `<tr><th scope="row">${players} 人<small>${number(total)} 票</small></th>${cells.join("")}</tr>
      <tr aria-hidden="true"><td colspan="4"><div class="poll-bar">${bar}</div></td></tr>`;
  });
  return `<table aria-label="BGG 玩家人数投票"><thead><tr><th scope="col">人数</th>${labels.map(label =>
    '<th scope="col"><i></i>'+label+'</th>').join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

function metrics(row, pane = false) {
  const pair = (label, value) => '<div><dt>' + label + '</dt><dd>' + escape(value) + '</dd></div>';
  const help = pane ? "reader-rating" : "detail-rating";
  const rating = `<button type="button" class="score-help" popovertarget="${help}" aria-label="什么是贝叶斯评分">贝叶斯评分<span aria-hidden="true">?</span></button>
    <span class="score-note" popover id="${help}">BGG 用这个分数排名。评分人数少时，分数会向中间值靠拢，避免几票高分就冲上榜首。评分人数越多，它通常就越接近玩家平均分。</span>`;
  const support = pair("支持人数", row.maxPlayers || row.minPlayers ? range(row.minPlayers, row.maxPlayers) + " 人" : "—");
  const panelId = pane ? "reader-players" : "detail-players";
  const best = row.hasPlayerVotes ? `<button class="player-toggle" data-poll-id="${row.id}" aria-expanded="false"
    aria-controls="${panelId}" aria-label="最佳人数，查看各人数投票" title="查看各人数投票">最佳人数<svg class="icon" aria-hidden="true" viewBox="0 0 16 16">
      <path d="M3 13V8m5 5V3m5 10V6"/></svg></button>` : "最佳人数";
  const panel = row.hasPlayerVotes ? `<div class="poll-details" id="${panelId}" hidden>
    <dt>BGG 玩家人数投票</dt><dd aria-live="polite"></dd></div>` : "";
  const votes = pair("推荐人数",ranges(row.recommended,row)) + pair(best,ranges(row.best,row));
  const time = pair(pane ? "游戏时长" : "时长", row.time || row.minTime ? range(row.minTime, row.time) + " 分钟" : "—");
  const weight = pair("重度", row.weight ? decimal(row.weight) + (pane ? "" : " / 5") : "—");
  return pair("综合排名", row.rank ? "#" + number(row.rank) : "未排名") +
    pair("BGG 评分", decimal(row.average)) + pair("评分人数", number(row.votes ?? 0)) +
    (pane ? votes + weight + panel + support + time : support + votes + panel + time + weight) +
    pair(rating, decimal(row.geek)) +
    (row.age !== undefined ? pair("厂商建议年龄",row.age ? row.age+" 岁起" : "—") +
      pair("玩家建议年龄",row.rage ? row.rage+" 岁起" : "—") +
      pair("语言依赖度",row.ld ? languageLevels[row.ld-1] : "—") : "");
}

function editionInfo(languages) {
  if (!languages) return "";
  const list = names => names.map((name,i) =>
    "<bdi>"+escape(name)+(i < names.length-1 ? "、" : "")+"</bdi>").join("");
  const value = languages.length <= 3 ? list(languages) || "未知" :
    '<details><summary><span>'+list(languages.slice(0,3))+"<strong>另 "+(languages.length-3)+" 种</strong></span>" +
    "<span>"+list(languages)+"<strong>收起</strong></span></summary></details>";
  return '<div class="credit-row edition-row"><dt>版本语言</dt><dd>'+value+'</dd></div>';
}

function bylines(row) {
  const credits = row.pack == null ? "" :
    `<div hidden data-credits-for="${row.id}" data-credit-pack="${row.pack}"></div>`;
  const languages = editionInfo(row.editionLanguages);
  return credits || languages ? `<dl class="bylines">${credits}${languages}</dl>` : "";
}

function moreInfo(row) {
  return '<details class="detail-fold info-fold"><summary>包装与卡套</summary><dl>' +
    packaging(row) + "</dl></details>";
}

export function creditInfo(credits) {
  if (!credits) return "";
  const first = credits[2]?.[credits[3]-1];
  return credits.slice(0,3).map((names,i) => {
    if (!names?.length) return "";
    const [key,short,role] = creditRoles[i];
    const publisher = key === "publisher";
    const limit = publisher ? 2 : 4;
    // Keep every name available for a broad pub: search. Only the adjacent
    // estimate label narrows the search to the inferred first publisher.
    if (publisher && first) names = [first, ...names.filter(entry => entry !== first)];
    const creditLink = entry => {
      const [name,id,identity = id] = Array.isArray(entry) ? entry : [entry];
      const group = publisher && publisherGroupById.get(identity);
      const token = group ? group.id : creditWord(name,id);
      function action(prefix,label,description,attrs = "") {
        const word = prefix + ":" + token;
        return '<a href="#' + new URLSearchParams({q:word}) + '" target="_blank" rel="noopener" data-credit="' +
          escape(word) + '"' + (identity ? ' data-credit-id="' + escape(identity) + '"' : "") + attrs +
          ' title="' + escape(description) + ' · 点击筛选，右键排除，中键在新标签页单独搜索">' + escape(label) + '</a>';
      }
      const link = action(short,name,role + (id ? " #" + id : "") + (group ? " · 合并检索"+group.id+"的各个署名" : ""));
      if (!publisher || first !== entry) return link;
      return link + action("first","推测首发","根据首年版本和出版社顺序推测，可能有遗漏",
        ' class="first-publisher" data-credit-name="' + escape(name) +
        '" aria-label="搜索推测由' + escape(name) + '首发的游戏"');
    };
    const namesHTML = items => items.map((entry,j) => j + 1 === items.length ?
      creditLink(entry) : '<span class="credit-name">' + creditLink(entry) + '、</span>').join("");
    const extra = publisher ? '<span class="publisher-list">' +
      names.slice(limit).map(creditLink).join("") + '</span>' : namesHTML(names.slice(limit));
    const more = names.length > limit ? '<details><summary><span>另 ' + (names.length - limit) +
      (publisher ? ' 家' : ' 位') + '</span><span>收起</span></summary>' + extra + '</details>' : "";
    const note = publisher ? ' title="点击名称查参与出版的游戏，点击推测首发查首发作品"' : "";
    return '<div class="credit-row"><dt' + note + '>' + role + '</dt><dd>' + namesHTML(names.slice(0,limit)) + more + '</dd></div>';
  }).join("");
}

function tags(row, terms, active, pane = false) {
  function group(key, title) {
    if (!row[key]?.length) return "";
    const items = row[key].map(id => tagButton(id, terms, active, true)).join("");
    const heading = "<h3>" + title + "</h3>";
    return pane ? '<section class="glossary">' + heading + '<div>' + items + '</div></section>' :
      heading + '<div class="all-tags">' + items + '</div>';
  }
  const groups = group("category", "类别") + group("mechanic", "机制");
  return groups && '<div class="detail-tags"><button type="button" class="tag-language" aria-pressed="false">中英对照</button>' + groups + '</div>';
}

function packaging(row) {
  const slug = row.name.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase()
    .replace(/['’]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "x";
  return '<div class="packaging"><dt>包装尺寸</dt>' + boxInfo(row) +
    '<dd class="sleeves">' + link(bgg(row.id) + "/" + slug + "/sleeves", "BGG 卡套") + '</dd></div>';
}

// Replacing only the measurement keeps the sleeve link usable during retries.
export function boxInfo(row) {
  if (row?.waitingForBoxes)
    return '<dd class="box-size" data-box-for="' + row.id + '" hidden></dd>';
  if (!row?.box) return '<dd class="box-size">—</dd>';
  const [id,...axes] = row.box;
  // Keep the matched edition and search precision. Very thin boxes are never zero.
  const box = axes.map(n => Math.round(n * 2) / 2 || "&lt;0.5").join(" × ") + " cm";
  const title = "BGG 版本 #" + id + " · 长 × 宽 × 高 " + axes.join(" × ") + " cm";
  return `<dd class="box-size"><a rel="noopener noreferrer" target="_blank"
    href="https://boardgamegeek.com/boardgameversion/${id}" title="${title}">${box}${icon("ext")}</a></dd>`;
}
const copyName = name => '<button type="button" class="copy-name" title="单击复制" aria-description="单击复制">' + escape(name) + '</button>';
const imprint = row => (row.year || "年份未知") + (row.expansion ? " · 扩展" : " · 本体") + " · BGG #" + row.id;
function personalActions(row) {
  return `<div class="personal-actions"><button data-keep="${row.id}" aria-haspopup="dialog">${icon("plus")}管理清单与夯拉榜</button><span data-personal="${row.id}"></span></div>`;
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
    ${bylines(row)}${tags(row, terms, active, true)}${moreInfo(row)}
  </div>`;
}

export function details(row, terms, active, book = false, {picture = false, reroll = false} = {}) {
  const year = '<p class="original">' + imprint(row) + '</p>';
  return `<div class="sheet-head">
      <h2 id="detail-title">${copyName(row.display || row.name)}</h2>
      <div class="detail-tools">
        ${reroll ? `<button id="reroll" data-previous="${row.id}" aria-describedby="detail-title">${icon("shuffle")}换一款</button>` : ""}
        <button class="close" aria-label="关闭" autofocus>${icon("close")}</button>
      </div>
    </div>
    <div class="sheet-body" id="item">
    <div class="detail-intro">
      ${picture ? cover(row, null, true) : ""}
      <div>
        ${row.display ? '<p class="original">' + copyName(row.name) + '</p>' : ""}
        ${book || picture ? '<div class="imprint">' + year + links(row) + '</div>' : year}
      </div>
      ${personalActions(row)}
    </div>
    <dl class="metrics">${metrics(row)}</dl>
    ${bylines(row)}${tags(row, terms, active)}${moreInfo(row)}${book || picture ? "" : links(row)}
    </div>`;
}
