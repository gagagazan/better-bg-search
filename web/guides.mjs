// Public, finite set of searches. Never enumerate user queries or shared boards.
import {escape as e, number} from "./render.js";
import {mkdir, writeFile} from "node:fs/promises";
import {join} from "node:path";

export const topics = [
  ["two","双人桌游推荐","rp2","BGG 玩家推荐两人游玩的桌游。","两人常开一盒，可以把 rp2 换成 bp2，缩小到玩家认为两人体验最佳的游戏。"],
  ["two-under-60","一小时以内的双人桌游","rp2 60m","玩家推荐双人，标注的最长时长不超过 60 分钟。","第一次玩还要留出讲解和摆放的时间。只有一小时空档时，可以把 60m 改成 45m。"],
  ["solo","单人桌游推荐","rp1","玩家推荐一个人游玩的桌游。","有些游戏使用自动对手，有些以挑战分数为目标。选定后可在 BGG 条目核对单人规则。"],
  ["four","四人桌游推荐","rp4","玩家推荐四人游玩的桌游。","人数经常变动时，加上 rp3 就能找到三人和四人都推荐的游戏。"],
  ["party","六人聚会桌游推荐","p6 c:聚会","规则支持六人，BGG 类别包含聚会。","如果经常有朋友临时加入，可以再加 p7，保留也能七人玩的游戏。"],
  ["family","适合八岁孩子的亲子桌游","rage<=8 30m ld<=2","玩家建议起始年龄不超过 8 岁，最长半小时，游玩时至多需要读少量文字。","玩家建议年龄和厂商标注可能有差异。想按包装选购，可以把 rage 换成 age。", "polls"],
  ["beginner","新手入门桌游推荐","w<=2 45m","BGG 玩家评出的重度不超过 2，最长 45 分钟。","重度反映玩家对复杂度的感受。担心卡牌上文字太多，可以再加 ld<=2。"],
  ["cooperative","合作桌游推荐","m:合作","BGG 机制包含合作，适合想一起完成目标的玩家。","想找两个人一起挑战的游戏，可以加 rp2。偏好短局时还可以加 30m。"],
  ["strategy","中重度策略桌游推荐","w>=3 m:工人放置","选取工人放置机制，重度至少 3 分，聚焦行动选择和资源规划。","想尝试另一类策略玩法，可以把工人放置换成牌库构筑。重度只衡量复杂程度。"],
  ["low-text","无需阅读文字的桌游","ld1","BGG 语言依赖度投票汇总为第 1 档，游玩时无需阅读必要文字。","规则书仍可能需要翻译。如果能接受少量容易记忆的文字，可以改用 ld<=2。","polls"]
];

const search = q => "/#" + new URLSearchParams({q});
const example = q => '<a href="'+search(q)+'"><code>'+e(q)+'</code></a>';
export function structured(data) {
  return '<script type="application/ld+json">'+JSON.stringify({"@context":"https://schema.org",...data})
    .replaceAll("<","\\u003c")+'</script>';
}

function page(home,css,path,title,description,body,items) {
  const url = home+path;
  return `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(title)} · BBGS 更好的桌游检索</title>
<meta name="description" content="${e(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:url" content="${url}">
<meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(description)}">
<style>${css}</style>
${structured({"@type":"CollectionPage",name:title,url,description,inLanguage:"zh-CN",
  isPartOf:{"@type":"WebSite",name:"BBGS · 更好的桌游检索",url:home},
  mainEntity:{"@type":"ItemList",numberOfItems:items.length,itemListElement:items.map(([name,link],i)=>
    ({"@type":"ListItem",position:i+1,name,url:new URL(link,home).href}))}})}
</head><body><header><a href="/">更好的桌游检索 <i>BBGS</i></a><a href="/">开始检索 ↗</a></header>
<main>${body}</main>
<footer><a href="/guides/">选游指南</a><a href="https://boardgamegeek.com/">Powered by BoardGameGeek</a></footer></body></html>\n`;
}

function guide(links) {
  return `<h1>桌游选游指南</h1><p class="lead">用中文查询 BoardGameGeek（BGG）桌游资料，按人数、时间和玩法缩小范围。点开专题就能查看榜单，也可以继续筛选。</p>
<nav>${links}</nav>
<h2>如何用中文查 BGG？</h2>
<p>在 BBGS 输入中文名、原名或编号。例如 ${example("展翅翱翔")} 和 ${example("id:266192")}。中文标题优先采用已匹配 BGG 编号的集石中文名，其次采用 BGG 中文别名，缺少译名时显示原名。</p>
<h2>用一行条件选游戏</h2>
<p>假如今晚两个人有一小时，先试 ${example("rp2 60m !x")}。空格表示同时满足，<code>60m</code> 限制最长时长，<code>!x</code> 排除扩展。点开示例可以直接修改。</p>
<p>${example("p2")} 看规则是否支持两人，${example("rp2")} 看玩家是否推荐两人，${example("bp2")} 看玩家是否认为两人最佳。点击详情中的最佳人数可看各档票数。</p>
<p>用 ${example("m:合作")} 查机制，用 ${example("c:动物")} 查类别。想知道某家出版社有哪些双人游戏，可以试 ${example("pub:FFG rp2 !x")}。出版社汇总各版本记录，不能据此判断中文版由谁出版。</p>
<h2>如何看待排名与缺失资料？</h2>
<p>排名、评分、玩法和社区投票来自 <a href="https://boardgamegeek.com/">BGG</a>。综合排名和玩家平均分是两个指标。重度从 1 到 5，越高表示玩家认为越复杂。玩家年龄和语言依赖度取有效投票的上中位数。</p>
<p>如果资料不足以判断某款游戏是否符合条件，它不会计入匹配数。想扩大范围，可删去一项限制再试。BBGS 在浏览器本地完成检索，个人清单保存在当前浏览器。</p>`;
}

function game(row) {
  const {id,rank,display,name,minPlayers:min,maxPlayers:max,time,weight,average} = row;
  const people = min && max ? (min === max ? min : min+"–"+max)+" 人" : "人数未知";
  return `<li><div><a href="${search("id:"+id)}">${e(display || name)}</a>
    ${display ? '<small>'+e(name)+'</small>' : ""}
    <small>${people} · ${time ? "最长 "+time+" 分钟" : "时长未知"} · 重度 ${weight?.toFixed(2) ?? "—"}</small></div>
    <a class="rank" href="https://boardgamegeek.com/boardgame/${id}">BGG ${rank ? "#"+rank : "未排名"} ↗<small>均分 ${average?.toFixed(2) ?? "—"}</small></a></li>`;
}

export async function writeGuides(site,home,index,meta,css) {
  const paths = [""];
  const hub = "guides/";
  const entries = [];
  for (const [id,title,filter,rule,tip,requires] of topics) {
    if (requires === "polls" && !meta.pollPacks) continue;
    const q = filter+" !x";
    const {count,unknown,rows,pending} = index.page({q});
    if (pending) throw new Error("专题索引未就绪 "+q);
    if (!count) continue;
    entries.push({id,title,q,rule,tip,count,unknown,rows:rows.slice(0,20),path:hub+id+"/"});
  }
  const links = entries.map(({path,title,count}) =>
    `<a href="/${path}">${title}<span>${number(count)} 款 ↗</span></a>`);
  async function save(path,...args) {
    await mkdir(join(site,path),{recursive:true});
    await writeFile(join(site,path,"index.html"),page(home,css,path,...args));
    paths.push(path);
  }
  await save(hub,"桌游选游指南与 BGG 中文查询教程","了解 BBGS 的数据来源、筛选语法和排名，按人数、时间和玩法挑选桌游。",
    guide(links.join("")),entries.map(t=>[t.title,"/"+t.path]));
  for (const [i,t] of entries.entries()) {
    const {title,path,rule,tip,q,count,unknown,rows} = t;
    const action = `<a class="action" href="${search(q)}">查看全部 ${number(count)} 款并继续筛选 →</a>`;
    const description = rule+"排除扩展，按 BGG 综合排名列出前 "+rows.length+" 款。";
    await save(path,title,description,`<a href="/guides/">← 选游指南</a>
      <h1>${title}</h1><p class="lead">${e(description)}</p>
      <p>${example(q)} · ${number(count)} 款匹配 · ${number(unknown)} 款资料不足</p>
      ${action}<aside>${e(tip)}</aside>
      <h2>按 BGG 综合排名选出</h2>
      <p class="note">目录日期 ${e(meta.indexDate)} · 人数为规则支持范围，均分来自 BGG 玩家。资料不足的游戏不计入匹配数。</p>
      <ol>${rows.map(game).join("")}</ol>${action}
      <h2>换个条件试试</h2><nav>${links.filter((_,j)=>j!==i).join("")}</nav>`,
      rows.map(row=>[row.display || row.name,"https://boardgamegeek.com/boardgame/"+row.id]));
  }
  await writeFile(join(site,"sitemap.xml"),`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(path=>"  <url><loc>"+home+path+"</loc></url>").join("\n")}
</urlset>
`);
}
