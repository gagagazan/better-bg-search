# 验证与性能测试

改过检索条件或界面后，可以先用虚构样本跑测试，或[用正式站的索引预览](../docs/deployment.md#用正式站的索引)。下面需要与 SQLite 逐项核对的测试，还要准备自己的 BGG 快照。

| 验证范围 | 需要的条件 | 覆盖内容 |
| --- | --- | --- |
| 用演示数据自测 | Node.js 24、Python 3.11+、SQLite 和 Brotli 工具 | 解析、查询、本地数据与 34 款虚构样本构建 |
| 静态索引与 SQLite 对照 | 本地 BGG 快照和构建工具 | 核对检索结果、排序和资料缺失计数 |
| 真实目录浏览器回归 | 本地 BGG 快照、`npm ci` 和 Chromium | 交互回归和个人目录基准 |
| 固定样本性能对比 | 排名文件、BGG 令牌、`npm ci` 和 Chromium | 采集固定样本，对比静态索引和压缩 SQLite |

## 提交前和 CI

已安装 Git、Python 3.11+ 和 Node.js 24 时，可以在仓库根目录启用提交检查。先确认没有在用其他 Git 钩子，已有钩子时把 `npm run check:fast` 接到原来的 pre-commit 即可。

~~~sh
npm ci --ignore-scripts
npm run setup:lint
git config --local core.hooksPath .githooks
npm run check:fast
~~~

首次安装或检查工具版本变化时，运行前两条命令。ESLint 使用项目的开发依赖，Ruff 装在 `.benchmark/lint/` 的独立 Python 环境里。两者都不会进入静态站点。

快检查在 **Git 暂存区** 的临时副本里查找误加的数据和常见凭据，核对空白、源码语法，运行 ESLint、Ruff 和 `npm test`。修好后记得重新暂存。

检查工作区时运行 `npm run lint`，覆盖 Git 已跟踪和未忽略的新文件，包括 JS 模块、HTML 内联脚本和 Python 源码。规则见 [tools/lint.mjs](../tools/lint.mjs)。只跑单测用 `npm test`，无需安装静态检查工具。

PR 和 `main` 共用这套检查，再用 Chromium 测试离线演示。复跑时需要 Brotli 和浏览器依赖。

~~~sh
npx playwright install --only-shell chromium
npm run check:browser
~~~

浏览器回归会重建 `.benchmark/pages-demo/`，覆盖检索、清单、夯拉榜、分享、随机抽取、跨页导入和表格读写。WebMCP 只模拟工具注册，预览和本地保存走真实页面。

已发布的备份、分享链接和清单表格分别在 `web/tests/collection.test.mjs`、`share.test.mjs` 和 `published-tables.mjs` 留有固定样本。版本升级时追加新样本，保留旧文件。快检查会核对这三项测试确实运行，修改用例名时一并核对 `tools/check.py`。

## 手头没有 BGG 数据时

在没有 BGG 账号、令牌或真实数据快照的机器上，可以在项目根目录直接运行下面两条命令。

~~~sh
npm test
npm run demo -- --check
~~~

`npm test` 用来验证条件解析、查询逻辑和本地数据处理。`npm run demo -- --check` 会在临时目录用 34 款虚构游戏完整构建一次，校验代表性查询后自动清理目录，全程不访问上游。

### 单独检查分享图

装好 npm 依赖和 Playwright 的 Chromium 后，运行 `npm run check:share`。测试使用虚构清单和本地生成的封面，检查图片上的简介、作者评分、档名和云评图标，并核对分享链接和图片都不含短评或待排游戏。无需准备真实目录。

加上 `-- --scan` 可逐张识别二维码，核对扫码结果与分享链接是否一致。macOS 需要 Swift 和 Vision，Linux 需要 `zbarimg`。

## 核对本地快照

有[本机 BGG 快照](../docs/bgg.md)时，运行 `npm run check:web`。它会先按默认配置重新生成 `dist/`，再用 Node.js 执行构建后的检索代码，与 SQLite 逐项核对。

如果已经用[补充快照](../pipeline/README.md#合并多轮-bgg-详情)构建，直接检查这份 `dist/` 即可。下面两个变量应与构建使用的文件一致。只用基础清单时省略 `BBGS_SUPPLEMENT`。

~~~sh
BBGS_MANIFEST=.data/current.json BBGS_SUPPLEMENT=.data/release/merged.sqlite node benchmark/check-web.mjs
~~~

复用 `pages` 分支的静态索引时没有 SQLite 对照库。可用 `npm run preview` 查看成品，或装好浏览器依赖后运行 `node benchmark/check-entry.mjs` 检查分享和抽取。

## 真实目录与浏览器回归

运行浏览器检查前，先按 [BGG 数据准备](../docs/bgg.md) 生成本地快照，再安装 npm 测试依赖和 Chromium。

~~~sh
npm ci
npx playwright install chromium
npm run check:web
npm run check:searches
npm run check:themes
npm run check:layout
npm run check:library
npm run check:tables
npm run check:boxes
npm run check:details
npm run check:draw
npm run check:static
npm run benchmark:personal
npm run benchmark:personal-web -- --smoke
~~~

已有完整 `dist/` 时，可在包含它的目录中运行署名和故障恢复检查。下例假定脚本位于当前目录的 `benchmark/` 下。检查会启动临时回环服务，验证慢网下重新打开详情、宽屏改选、空字段直达链接、同一编号的多种署名、浏览器限制历史写入时的分享返回、重试及五套主题。

~~~sh
for engine in chromium webkit; do
  BBGS_BROWSER=$engine node benchmark/check-credit-edits.mjs
  BBGS_BROWSER=$engine node benchmark/check-recovery.mjs
  BBGS_BROWSER=$engine node benchmark/check-publishers.mjs
done
~~~

部分用例依赖快照中的特定条目、排名或包装尺寸。多条 `npm run check:…` 命令都会重新构建默认目录，具体步骤见 [package.json](../package.json)。

- `npm run check:library` 验证多选清单、卡片配色、`@` 补全与组合检索，以及清单与夯拉榜的相互转换、备份和分享。
- 用全量索引和 `--site-url` 构建后，运行 `node benchmark/check-guides.mjs`。它会在禁用 JavaScript 时检查站点地图、指南、专题和结构化数据，再打开实际检索，对照每个专题的前 20 款、匹配总数和资料不足数。
- 已构建 `dist/` 时，可单独跑 `node benchmark/check-entry.mjs`。它会逐条核对分享标题与抽取范围，检查手机打开小清单时的请求、长清单的加载、首次点击和取消等待，并模拟浏览器无法使用弹窗、画布或 Worker 的情况。
- `npm run check:tables` 验证评分、短评、分享范围，以及 XLSX 和 CSV 的下载、预览和导回。
- `npm run check:searches` 验证「常用检索」的跨页通知、文件和文本备份、手机端恢复以及受限存储提示。
- `npm run check:static` 在本机模拟跨域响应、压缩格式和封面加载失败后的重试。
- `npm run check:themes`、`npm run check:layout`、`npm run check:boxes` 和 `npm run check:details` 用于对应界面与详情行为的浏览器回归。
- `npm run benchmark:personal` 和 `npm run benchmark:personal-web -- --smoke` 用来对当前个人目录运行本地及前端基准冒烟测试。

## 与压缩 SQLite 对照

先按 [BGG 数据指南](../docs/bgg.md) 在仓库外准备排名文件和令牌。第一条命令会另向 BGG 请求一份固定样本，请等其他 BGG 更新任务结束后再运行。

~~~sh
python3 -B -m benchmark.data "$HOME/Downloads/boardgames_ranks.zip" \
  --out .benchmark/archive --token-file "$HOME/.config/bbgs/bgg-token"
npm run benchmark -- .benchmark/archive --smoke
npm run benchmark:web -- .benchmark/archive --smoke
~~~

`--smoke` 只跑 2 轮打开页面、6 次修改条件，适合检查环境。正式测量时去掉两条命令末尾的 `--smoke`，分别测 20 轮打开页面、100 次修改条件。

## 如何读性能结果

做性能复测时，需要固定同一套浏览器版本、测试设备、网络条件和数据快照。建议用 `rp2 60m !x` 这类常用复合条件记录并比较首次可见时间、缓存命中耗时，以及输入到界面绘制的中位数和 P95，同时记下索引条目数和压缩后字节数。

虚构演示包只有 34 款游戏，用来验证构建和语法逻辑即可，不能用它的耗时来代表全库性能。

### 压缩口径与线上字节

本地 `benchmark/serve` 使用的 `web/serve.mjs` 默认从 `.benchmark/web-cache/` 读取构建时预压缩的 Brotli 缓存（JSON 索引为 q11，部分资源分片为 q5）。Cloudflare Pages 等静态托管会在边缘动态压缩，实际级别通常低于 q11、传输字节更大。设置环境变量 `BBGS_BROTLI_Q`（0–11 的整数）后，本地服务会对文本和 JSON 响应现算对应级别的 Brotli 再发送，用于模拟线上传输口径，例如：

~~~sh
BBGS_BROTLI_Q=4 node benchmark/web.mjs
~~~

未设置或设为空字符串时行为与以前完全相同；封面图片（webp）不重复压缩。改的是服务端压缩耗时与线上级别的近似，不等于正式站实测，正式站实际上传字节用下面的只读脚本核对。

`benchmark/web.mjs` 除位置参数 `<archive目录>` 和 `--smoke` 外，还支持：

- `--no-build`：跳过重新构建，直接测现有产物。
- `--dist <目录>`：指定 `live`（本地全量索引）数据集使用的 `dist/` 目录；脚本会从它的上一级目录读取 `.benchmark/web-dist.json` 记录压缩体积。
- `--sample-dir <目录>`：指定 `sample` 数据集使用的预构建目录（默认 `.benchmark/web-sample`）。
- `--datasets <逗号分隔列表>`：只跑指定数据集，例如 `--datasets sample,live`（可选 `catalog`、`sample`、`live`）。
- `--out <文件>`：把 JSON 结果写到指定路径（默认 `.benchmark/web.json`）。

组合示例（先自行用 `web/build.mjs` 构建好样本和正式 `dist/`）：

~~~sh
node web/build.mjs --sample .benchmark/archive/sample.sqlite
BBGS_BROTLI_Q=4 node benchmark/web.mjs --no-build --dist dist --datasets sample,live --out .benchmark/web-q4.json
~~~

`live` 数据集的计数与首批 ID 对照值直接由被测 `dist/` 的 `top`（如有 `top-tail` 则先合并）与 `rest` 独立算出；`sample` 和 `catalog` 对照 `.benchmark/archive/` 下的 SQLite。

`node benchmark/live-sizes.mjs` 只读请求正式站（默认 `https://bbgs.a-zan.xyz/`，可用 `--site-url` 换成预览地址）的首页和首屏、全库索引文件，记录实际 `Content-Encoding`、线上传输字节，并与当前目录 `.benchmark/web-dist.json` 里对应的 q11 压缩字节并列（不存在该文件时只列线上和现场 q11/q4/q3 重算值）；加 `--out <文件>` 可保存 JSON。它不修改线上任何内容。

### 索引分片与测试脚本

当前构建产物中，核心索引文件为 `top`（有拆分时是前 2,000 行）、`top-tail`（`top` 的剩余部分，小目录没有）、`terms`、`rest`、`rest-extra`（满足体积条件时）、`boxes` 和署名文件。包装、投票、关联、印刷信息等分片 URL 放在 `url-map` 旁车文件里。自行编写核对脚本时：

- 从 `web-dist.json` 读取 `urls` 可以直接拿到所有键（含 `top`、`top-tail`、`url-map` 和各资源分片）的完整路径，值形如 `./data/<键>.<哈希>.json`；`sizes` 与 `urls` 键集合一致，都是 q11 压缩字节和原始字节。
- 把 `top` 当作完整的前 10,000 行使用时，先检查 `urls["top-tail"]`，存在则合并后再用（`web/engine.js` 导出的 `mergeTop(top, topTail)` 就是页面 Worker 使用的合并逻辑）。
- 直接核对后段详情时，用 `web/engine.js` 导出的 `unpackDetails(extra, rest.id.length)` 还原行号和字典列。传入的 `extra` 来自 `rest-extra` 或旧版的 `rest.extra`。`Search.complete(rest)` 和 `reference(top, rest)` 会自行还原。
- 页面内联的 `<script id="config">` 里只有核心 `urls` 和资源旁车地址 `urlMap`，没有直接的 `thumb-0` 等键。
