# 验证与性能测试

改过检索条件或界面后，可以先用虚构样本跑测试，或[用正式站的索引预览](../docs/deployment.md#用正式站的索引)。下面需要与 SQLite 逐项核对的测试，还要准备自己的 BGG 快照。

| 验证范围 | 需要的条件 | 覆盖内容 |
| --- | --- | --- |
| 用演示数据自测 | Node.js 24、Python 3.11+、SQLite 和 Brotli 工具 | 解析、查询、本地数据与 34 款虚构样本构建 |
| 真实目录回归与基准 | 本地 BGG 快照、`npm ci` 和 Chromium | 浏览器结果核对、交互回归和个人目录基准 |
| 静态索引与 SQLite 对照 | 外部授权排名文件、BGG 令牌、`npm ci` 和 Chromium | 固定测试样本采集以及静态索引和压缩 SQLite 对比 |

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

浏览器回归使用真实目录，部分用例依赖当前快照里包含特定条目、排名或包装尺寸，运行其余检查前建议先跑一次 `npm run check:web` 确认快照状态。

- `npm run check:web` 把浏览器里的检索结果、排序顺序和资料缺失计数与本地 SQLite 逐项比对。
- `npm run check:library` 验证多选清单、卡片配色、`@` 补全与组合检索，以及清单与夯拉榜的相互转换、备份和分享。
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
