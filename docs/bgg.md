# 用 BoardGameGeek 数据构建 BBGS

在线找游戏可以直接[打开 BBGS](https://bbgs.a-zan.xyz/)。在本机改界面，可以用 `npm run demo` 试用虚构样本，也可以[复用正式站的索引](deployment.md#用正式站的索引)。这几种用法都不需要 BGG 令牌。

这份指南介绍如何从排名文件和 BGG XML API 构建自己的目录。采集与打包在本机完成，访客在浏览器里检索。

## 1. 申请 BGG 应用和令牌

1. 登录 [BoardGameGeek](https://boardgamegeek.com/)，打开 [Applications](https://boardgamegeek.com/applications) 创建应用。根据网站的实际用途选择商业或非商业许可，涉及收费、广告或捐赠的情形请先对照 [BGG 的注册说明](https://boardgamegeek.com/using_the_xml_api)。
2. 填写申请时，需要说明站点用途、数据采集范围、更新频率，以及浏览器会下载完整静态索引。是否获批取决于 BGG 审核，下面的英文样文可供参考，提交前请补上你的网站地址、更新频率和商业用途说明。

> BBGS lets players search board games in their browser. We plan to use the BGG rankings CSV for the full catalog and the XML API for gameplay and edition data on up to 10,000 top-ranked base games and 10,000 expansions selected by user rating. May we publish a downloadable, compressed search index containing these fields for local filtering? We will credit BoardGameGeek and link the Powered by BGG logo back to your site.

3. 审核通过后，在应用旁打开 **Tokens** 生成令牌。在仓库目录外新建 `~/.config/bbgs/bgg-token`，只保存令牌字符串本身，不要加 `Bearer` 前缀，并把文件权限设为仅本人可读。`pipeline.update`、`pipeline.versions` 和 `pipeline.expansions` 也支持环境变量 `BGG_TOKEN`，使用环境变量时可省去 `--token-file`。

## 2. 下载排名 CSV

用获批的 BGG 账号访问 [BGG 排名下载页](https://boardgamegeek.com/data_dumps/bg_ranks)，把文件保存为 `~/Downloads/boardgames_ranks.zip`。脚本也支持读取解压后的 CSV 文件。请保留原始列名和内容不要改动，并记下页面的导出日期。

## 3. 跑首轮目录和玩法采集

在 macOS 或 Linux 上准备带 SQLite 的 Python 3.11+、Brotli 命令行工具和 Node.js 24，然后在项目根目录执行首轮更新。

```sh
catalog="$HOME/Downloads/boardgames_ranks.zip"
token_file="$HOME/.config/bbgs/bgg-token"
run=initial

python3 -B -m pipeline.update "$catalog" \
  --run "$run" --token-file "$token_file" \
  --source-url https://boardgamegeek.com/data_dumps/bg_ranks
```

如果明确知道排名文件的导出日期，建议给命令加上 `--snapshot-date YYYY-MM-DD`，把日期换成真实导出时间。数据的导出日期和站点构建时间可能不同。

| 数据部分 | 来源与取值方式 |
| --- | --- |
| 全目录 | [目录脚本](../pipeline/catalog.py) 从排名 CSV 读取 BGG ID、原名、年份、排名、均分、贝叶斯评分、评分人数、扩展标记和分类榜，其中排名 0 表示未上榜 |
| 玩法详情 | [更新脚本](../pipeline/update.py) 选取综合排名 1–10,000 的本体，按 BGG ID 请求 [XML API2](https://boardgamegeek.com/wiki/page/BGG_XML_API2) 的 `thing?stats=1` |
| 人数 | [详情解析](../pipeline/details.py) 用 `minplayers` 和 `maxplayers` 记录支持人数，推荐和最佳人数分别取自 BGG 玩家投票 `suggested_numplayers` 的两项摘要，缺少摘要时保持未知 |
| 署名 | 只读游戏本身的 `boardgamedesigner` 和 `boardgameartist` 链接，保留人物编号、原名和角色。单个发行版本的艺术家不并入游戏署名 |
| 出版社 | 取游戏本身的 `boardgamepublisher` 链接，按 BGG 出版社编号去重。跳过自行出版、公版、网络发布、寻找出版商、未知和自行开发电子游戏等状态。仅代表游戏级关联 |

## 4. 补充尺寸、扩展并构建预览

[版本脚本](../pipeline/versions.py) 会对同一批游戏请求 `thing?versions=1`。每组长、宽、高都取自同一个出版版本，并将英寸换算为厘米。不需要按盒子尺寸筛选时，可以跳过这条命令。

```sh
python3 -B -m pipeline.versions "$catalog" \
  --out ".data/bgg-versions-$run" --token-file "$token_file"
```

要让扩展也能按人数、时长和玩法筛选，请等上一步结束后运行[扩展脚本](../pipeline/expansions.py)。只需要本体的玩法详情时，可以跳过这一步。

```sh
python3 -B -m pipeline.expansions "$catalog" \
  --run "$run" --token-file "$token_file"
```

脚本从同一份排名文件里选出最多 10,000 款标为扩展的游戏，按未舍入的玩家均分从高到低排。同分时先取出版年份较新的，再按 BGG ID 升序取。没有最低评分人数要求，未评分的排在有评分的后面。这个顺序只决定采集范围，页面仍然显示 BGG 给出的原始排名。

扩展的玩法和版本随同一批请求取回。脚本在 `.data/bgg-expansions/` 单独保存进度，全部收齐后才生成快照。构建时会核对排名文件的指纹，换榜后要重新运行扩展脚本。

详情分片和完整索引都保留署名角色和 BGG 编号。名称唯一时，点击署名会填入带引号的原名。同一角色有重名时，使用编号区分。未加引号的名称仍可模糊检索，只有完整词典确认唯一匹配且名称完整时，点击或排除才会替换这条条件。

新快照直接保存署名。支持出版社的快照以快照记录为准，包括空名单。只有不支持出版社的旧快照才从缓存补入出版社。旧快照可复用本地 `state.sqlite` 和 `bgg-expansions/state.sqlite` 中原有的 XML。补充快照的原始缓存放在其他目录时，可以给构建命令追加 `--credit-state 路径/state.sqlite`，有多份就重复传入。构建只读取快照包含的 BGG ID，无需重新请求。详情中的卡套入口直接打开 BGG 网页。

采集完成后，在本地构建并启动预览。

```sh
npm run build
npm run preview
```

在浏览器打开[本地预览](http://127.0.0.1:4173/)。[构建脚本](../web/build.mjs) 会从本地 SQLite 快照生成 `dist/`，并自动读取已遍历的版本目录。打开页面后可以用 `rp2 60m !x` 核对「推荐双人、最长 60 分钟、排除扩展」的筛选结果。

**推测首发**　按 BGG 版本 ID 去重，在游戏出版年份内按版本计数，每家公司每版最多一次。若只有一家，取该公司。若有多家，游戏级名单首位须参与首年出版，且出现次数最多（允许并列）。缺少年份或首年版本、首年有版本缺出版社、存在更早版本、首年公司未列在游戏级名单或首位不符合条件时保留未知。署名索引的 `first` 列保存从 1 开始的出版社位置，0 表示未知。每款最多一个候选，可能遗漏联合出版方。旧索引没有此列时仍支持原有检索。

构建时从版本 XML 和关联缓存的 `versions/item` 读取每个版本的语言，按游戏和版本编号合并，同一编号优先使用关联缓存。版本无尺寸也可参与。忽略空值和 `(neutral)`，保留同一版本内的语言组合，不从标题、别名或出版社推测语言。旧索引没有语言数据时不展示入口。

如果手里有多轮采集的详情，可先[合并补充快照](../pipeline/README.md#合并多轮-bgg-详情)，再按同一套输入[核对检索结果](../benchmark/README.md#核对本地快照)。

如果只在本地使用，也可以运行 `npm run dev`。预览版从本机 BGG 快照读取封面地址，靠近可视区域才加载缩略图。要用手机试试，在可信局域网内运行 `PREVIEW_HOST=192.168.1.23 npm run dev`，把示例 IP 换成电脑的局域网地址。手机连接同一网络后，打开终端显示的网址。按 `Ctrl+C` 停止共享。

## 5. 速率限制与失败重试

- **请求节奏** [采集脚本](../pipeline/collect.py) 遵循 [BGG XML API2 的建议](https://boardgamegeek.com/wiki/page/BGG%20XML%20API2)，每批最多查询 20 个 ID，同一工作库内相邻请求的开始时间至少相隔 5 秒。使用同一令牌时按顺序运行各批次，避免多个工作库同时请求。首次查一万款本体，玩法和版本各需 500 次请求。扩展的玩法和版本可以一起取，一万款约需 500 次。三轮依次执行，约需 125 分钟，慢请求和重试会延长耗时。遇到 HTTP 429 时脚本至少等待 120 秒，若响应头 `Retry-After` 更长则按响应头等待。平时可以在应用的 **Usage** 中查看请求用量。
- **中断或缺项续跑** 采集脚本有缺项时会以状态码 `1` 退出。先看终端的错误信息和报告，确认原因后，保留 `.data/` 目录，使用同一份排名文件、相同的 `run` 标识和相同的输出目录重跑即可。检查进度时可查看 `.data/progress.json` 与版本目录里的 `report.json`。版本报告里的 `remaining` 为 0 只代表本轮遍历完成，`missing_ids` 中仍可能有未取回的记录。
- **快照选择** 构建会优先读取 `.data/current.json` 指向的版本。首次运行只取回部分详情时，脚本可以生成 `.data/preview.json` 供本地试用。如果本地已经有完整快照，即使新榜单缺少可用详情也会保留上一版。发布前请核对选中快照的数据来源、时间和缺失项。

## 6. 下一次更新

拿到新的排名文件后，把 `catalog` 换成新文件路径，给 `run` 起一个新的标识，再依次运行 `pipeline.update`、需要的 `pipeline.versions` 和 `pipeline.expansions`，最后执行 `npm run build`。更新时会先补齐新进榜和之前缺失的游戏，再刷新有效缓存里最久没有更新的 2,000 款，版本脚本则会直接复用已有记录。

## 公开使用与署名

BGG 排名 CSV 和 XML 数据受 [BGG XML API 使用条款](https://boardgamegeek.com/wiki/page/XML%20API%20Terms%20of%20Use) 约束。BBGS 开源的 MIT 许可只涵盖自有代码和文档，并不包含这些数据、封面或第三方商标。由于条款限制了数据修改和使用范围，对外发布可下载的静态索引前，请向 BGG 确认你的应用许可覆盖了所选字段、加工方式与分发范围。构建完成后只发布经授权的站点产物，不要把令牌、原始响应、`.data/` 或 `.benchmark/` 上传到公开仓库或托管空间。

公开应用必须标明数据来自 BoardGameGeek，并清晰展示链接到 [BoardGameGeek](https://boardgamegeek.com/) 的 **Powered by BGG** 标志。项目随附的[图片文件](../web/powered-by-bgg.png)来自[署名素材目录](https://drive.google.com/drive/folders/1k3VgEIpNEY59iTVnpTibt31JcO0rEaSw)中的 [powered_by_K_02_MED.png 原文件](https://drive.google.com/file/d/1ARxa0Tfrk_Qgs9eKATSXSA1J5gcJ-2GJ/view)。
