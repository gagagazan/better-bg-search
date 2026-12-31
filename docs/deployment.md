# 自己搭建 BBGS（可选）

日常找游戏，直接[打开 BBGS](https://bbgs.a-zan.xyz/) 就行。想试改界面，可以用下方的演示数据，或[直接使用正式站的索引](#用正式站的索引)。只有自己向 BGG 请求新数据时才需要申请令牌。

BBGS 在构建机上生成 HTML、前端脚本和分段索引，线上只需要静态文件托管。检索、排序和分页默认在浏览器的 Web Worker 中运行。如果浏览器拒绝创建 Worker，页面会在本机主线程运行同一套检索逻辑。无需 Pages Functions、云端 Worker 或数据库。

## 在本机试试

下面的命令适用于 macOS 和 Linux。准备好 Git、Node.js 24、带 SQLite 的 Python 3.11+ 和 Brotli 命令行工具。演示用的是 34 款虚构桌游。

```sh
git clone https://github.com/gagagazan/better-bg-search.git
cd better-bg-search
npm run demo
```

启动后打开[本机演示](http://127.0.0.1:4175/)，搜 `rp2 60m !x` 会匹配 12 款，另有 2 款资料不足。

演示在临时目录里运行，按 `Ctrl+C` 停止。只想核对生成结果时，用 `npm run demo -- --check`。

## 用正式站的索引

[公开仓库的 `pages` 分支](https://github.com/gagagazan/better-bg-search/tree/pages/site)保存了正式站的页面和索引。用这份索引搭配 `main` 的源码，就能在完整目录上试改界面。

在刚克隆的 `better-bg-search` 目录里运行以下命令。

~~~sh
git fetch origin pages
mkdir -p .benchmark/published
git archive origin/pages site | tar -xf - -C .benchmark/published
npm run build -- --from-site .benchmark/published/site
npm run preview
~~~

打开[本地预览](http://127.0.0.1:4173/)。构建脚本会校验索引并生成 `dist/`。改完界面后，重复最后两条命令即可。保留 `--from-site`，否则构建会去找本机的 SQLite 快照。要更新索引，再从 `git fetch` 开始。

这里用的是网页已经打包好的数据，不含原始响应和 SQLite 快照。需要与 SQLite 对照测试，或想自行更新数据，继续看下一节。

## 自己更新 BGG 数据

先按 [BGG 数据指南](bgg.md)申请令牌，下载排名，生成本地快照。具体的数据处理步骤见[构建脚本](../pipeline/README.md)。准备好数据后，可以[核对查询结果，测首屏和连续输入速度](../benchmark/README.md)。

## 搜索引擎收录

部署到独立域名根目录时，构建命令可加 `--site-url https://example.org/`（换成实际站点地址）。构建会生成首页 canonical、允许抓取的 `robots.txt` 和只列首页的 `sitemap.xml`。检索条件和分享内容留在网址片段里。自建站使用 Pages 工作流时，请替换工作流中的正式域名或去掉该参数。默认本地构建不生成这些标记和文件。

## 给 AI 助手的检索说明

构建后，网页目录里的 [llms.txt](../web/llms.txt) 提供 WebMCP 工具发现、调用和检索链接示例。首页 HTML 和 HTTP 响应头都用 `rel="describedby"` 指向它。页头还提供一条仅在 DOM 和无障碍树中可读的工具指南链接，包含三项工具的名称和用途。它不占页面空间，不参与 Tab 导航，首页也不会主动加载这份文件。自建时保留它和 `index.html` 的相对位置，即可沿用当前域名、端口和路径。

浏览器和助手都支持 [WebMCP](https://learn.microsoft.com/en-us/microsoft-edge/web-ai/webmcp) 时，页面按需提供三项工具。BBGS 不内置模型，也不需要运行 MCP 服务器。

- `bbgs_search` 检索公开目录。
- `bbgs_preview_list` 核对名单并生成不含短评的只读链接，用户点「存为副本」才会保存。
- `bbgs_prepare_list_import` 在当前页预览最多 100 款游戏和短评。草稿只留在页面内存里，用户点「保存清单」才会写入本机。

工具不会向助手返回本机清单。用户也可以让助手生成 [CSV 或 XLSX](usage.md#用表格整理清单)，自行审阅后导入。

如果浏览器需要[试用令牌](https://developer.chrome.com/docs/web-platform/origin-trials/)，请为自己的 HTTPS 域名申请。把各浏览器签发的 WebMCP 令牌每行一个写进文件，构建时追加 `--webmcp-tokens /path/to/trials.txt`。令牌会公开写入首页，只能放网站试用令牌。使用 `--from-site` 时，默认沿用旧站首页中尚未到期的试用令牌。指定新文件即可替换，指定空文件即可清除。

## 准备构建产物并本机预览

下文以 `bbgs` 和 `bbgs.a-zan.xyz` 为例。部署时请换成自己的项目名和域名。

| 发布用途 | 在项目根目录执行 | 生成的上传目录 |
| --- | --- | --- |
| 演示或测试域名 | `npm run build:demo` | `.benchmark/pages-demo/`，仅含 34 款虚构样本 |
| 复用[已下载的正式站索引](#用正式站的索引) | `npm run build -- --from-site .benchmark/published/site` | `dist/` |
| 使用[自己的 BGG 快照](bgg.md) | `npm run build` | `dist/` |
| 页面与索引分开托管 | 见下文 R2 方案 | 页面在 `dist/`，索引在 `.data/web-r2/` |

项目的 [MIT 许可证](../LICENSE) 只涵盖 BBGS 自有代码和文档，不改变真实数据、中文名映射或封面的授权属性。完整静态索引可以直接下载，发布前务必先核实数据、中文映射和封面的许可范围。从本地快照构建默认用游戏名首字代替封面，可以指定 `--cover-url` 使用自己的图床。复用正式站索引时沿用索引里的封面链接。

只上传表格中指定的文件。不要把项目根目录、整个 `.data/` 或 `.benchmark/`、原始响应、SQLite 数据库、用户备份、密钥或本地预览包放到公网。

后段索引超过 16 MiB 且包含玩法详情时，构建会将基础目录和玩法详情分别写入 `rest` 和 `rest-extra`，各自按内容生成文件名。浏览器并行下载两份文件，合并校验后才切换到全库。发布时保留同一次构建的 HTML 和全部索引文件。用 `--from-site` 重建时，旧版单文件和新版分片都可读取。

`rest-extra` 中的 `rows` 描述详情与后段目录的对应关系。每行都有详情且顺序一致时，只存行数。详情不全时保留原始行号数组。最短时长、最长时长、推荐人数、最佳人数、类别和机制这六列分别比较普通数组和字典的 JSON 长度，采用更短的表示。字典由 `dict` 和 `items` 组成，前者按出现频次存储不同的值，后者按行记录从零开始的下标。

前段索引 `top` 达到 4,000 行及以上时会拆成 `top`（前 2,000 行）和 `top-tail`（其余行），`meta.top` 仍为前段总行数，另记 `meta.topHead` 为头部行数；更小的目录（如演示或样本包）不拆。浏览器先按 `top` 显示部分结果并提示「已找到 N 款」，收到 `top-tail` 后并回完整的 `top`。`thumb-*`、`large-*`、`print-*`、`poll-*`、`relation-*` 等资源分片的 URL 集中在带哈希的 `url-map` 旁车 JSON 中，地址写在页面配置的 `config.urlMap`；内联的 `config.urls` 只保留核心索引文件，浏览器在需要封面分片、投票明细或关联分片时才读取 `url-map`（正常浏览时也会在 `top` 就绪后低优先级预取）。`.benchmark/web-dist.json` 里的 `urls` 仍是包含 `top-tail`、`url-map` 和全部分片键的完整扁平表；按下面 R2 流程上传 `urls` 引用的全部文件即可，无需额外处理。

按单个 BGG ID 直达游戏时，浏览器优先下载 `top-tail`。页面配置中的 `topTailBytes` 是该文件解压后的字节数。读到约 85% 或等待满 700 毫秒，就让后段目录开始下载。前段下载结束、失败或用户切换查询也会解除等待。普通组合检索仍并行读取各段。

初次部署建议先把网页和索引放在同一个 Pages 项目里，省去额外的跨域配置。根据 [Pages 限制](https://developers.cloudflare.com/pages/platform/limits/)，单个静态文件不能超过 25 MiB。按上表选一种方式生成 `dist/`，再检查体积并启动只读预览。

~~~sh
find dist -type f -size +26214400c -print
npm run preview
~~~

浏览器模块、Worker 和数据请求需要 HTTP 或 HTTPS 环境。启动预览后打开[本地站点](http://127.0.0.1:4173/)，也可以用 `python3 -m http.server 8080 --bind 127.0.0.1 --directory dist` 之类的普通静态服务器验证。如果要检查演示构建，改用 `node web/serve.mjs .benchmark/pages-demo` 启动预览。

打开页面后，确认首页加载、分享链接以及 `rp2 60m !x` 的结果是否正常。如果有本机 SQLite 快照和[测试依赖](../benchmark/README.md#真实目录与浏览器回归)，还可以运行 `npm run check:static` 模拟跨域、压缩和封面失败重试。

## 从 GitHub 发布到 Cloudflare Pages

正式站由 Cloudflare Pages 同时托管页面和索引，使用下列两个公开分支。只改界面时推送到 `main` 即可。更新桌游资料时，先在本机构建并检查完整的 `dist/`，再把其中的内容同步到 `pages` 分支的 `site/`。

| 位置 | 内容 |
| --- | --- |
| [`main`](https://github.com/gagagazan/better-bg-search/tree/main) | 前端、BGG 数据处理脚本、测试和文档 |
| [`pages`](https://github.com/gagagazan/better-bg-search/tree/pages/site) | 只有 `site/`，其中包含页面、静态资源和浏览器索引 |

自己搭建时，先在仓库里准备好独立的 `pages` 分支和首份正式站点。创建 Pages 项目时选择 [Git 集成](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/)，生产分支选 `pages`，构建命令留空，输出目录填 `site`，关闭其他分支的预览部署。要用自己的域名，按 [Pages 自定义域名指南](https://developers.cloudflare.com/pages/configuration/custom-domains/) 绑定。

面向 `main` 的 PR 和推送到 `main` 的提交都会运行[快检查和 Chromium 回归](../benchmark/README.md#提交前和-ci)。PR 只跑检查。推送到 `main` 或在该分支手动运行 [GitHub Actions](../.github/workflows/pages.yml) 时，检查通过后才会进入发布步骤。

发布时从 `pages` 分支的 `site/` 读取已发布的索引，核对分段、文件哈希和条目数，用 `main` 的源码构建新页面。构建脚本会从产物加载模块并试运行一次清单导入预览，成功后才替换输出目录。只有产物变化时才会提交到 `pages`。工作流不采集数据，也不需要 BGG 或 Cloudflare 令牌。

本机复现见[用正式站的索引](#用正式站的索引)。`--from-site` 只接受页面与索引同站托管、未设置自有封面图床的正式构建。切换到 R2 或自有图床时，需从本地快照构建，并相应调整上述工作流。

### 访客什么时候能看到新数据？

新索引部署完成后，访客下次打开或刷新页面就能用到。已打开的页面会继续使用当前版本，检索过程中不会自动切换数据。

[首页的缓存规则](../web/_headers)要求浏览器每次加载时检查更新。每份索引的文件名都带有内容哈希。只更新包装尺寸时，浏览器会下载新版 `boxes`，其他未变的索引仍可使用缓存。

部署时请上传完整的 `data/` 目录。手机查看分享和随机抽取共用按列存储的 `shelf-*`。如果部分游戏缺少详情，或按 ID 分组后单片不足 56 款或超过 140 款，构建时会为分享单独生成 `cards-*`。游戏详情按需读取 `people-*` 显示署名。只有按设计师、艺术家或出版社检索、补全署名时才加载 `credits`。署名较多时还会生成 `credits-front`，让综合榜靠前的匹配结果先显示。`--from-site` 会用原有索引重新生成分片，缺少署名的旧站点也能构建。

## 直接上传到 Cloudflare Pages（可选）

下面采用 [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) 方式发布。这样做的好处是能在本地提前构建，采集密钥和真实数据都不必放进代码仓库。Cloudflare 目前不支持把 Direct Upload 项目切换为 Git 集成，如果打算让 Pages 从 Git 自动构建，建项目时就要选对方式。

1. 在准备发布的机器上登录 Cloudflare 并创建项目，已有 Pages 项目可以跳过创建这一步。

~~~sh
npx wrangler login
npx wrangler pages project create bbgs --production-branch main
~~~

2. 先把虚构样本部署到预览分支试跑一遍，注意预览地址默认也可能对外开放。

~~~sh
npm run build:demo
npx wrangler pages deploy .benchmark/pages-demo --project-name bbgs --branch demo
~~~

3. 确认正式目录已取得分发授权，且 `dist/` 是本次刚刚生成的版本，再用 [Wrangler 的 Pages 命令](https://developers.cloudflare.com/workers/wrangler/commands/pages/) 部署到生产分支。

~~~sh
npx wrangler pages deploy dist --project-name bbgs --branch main
~~~

构建时会把当前脚本目录写入[缓存规则](../web/_headers)。HTML 每次重新验证，带内容哈希的资源和索引可以缓存一年。部署时保留根目录的 `404.html`，避免节点切换版本时把首页当作脚本返回。BBGS 的检索和分享链接使用网址里的 `#`，不依赖路径回退。详见 [Pages 路由](https://developers.cloudflare.com/pages/configuration/serving-pages/)和[响应头](https://developers.cloudflare.com/pages/configuration/headers/)。

## 绑定域名与迁移资料

1. 进入 Cloudflare 的 Workers & Pages，打开对应项目，在 **Custom domains** 里添加自己的域名。本站使用 `bbgs.a-zan.xyz`。
2. 如果主域名已经托管在同一个 Cloudflare 账户下，确认系统生成的 DNS 记录即可。使用外部 DNS 时，按控制台提示给子域名添加 CNAME，指向项目分配的 `*.pages.dev` 地址。先在 Pages 完成绑定，再配置 DNS，具体步骤见[自定义域名](https://developers.cloudflare.com/pages/configuration/custom-domains/)。
3. 域名和证书生效后，访问 HTTPS 主页，核对资源路径以及分享图片里二维码指向的域名，再用手机打开一条带检索条件的链接试一下。

清单、夯拉榜和常用检索都保存在当前站点的浏览器本地存储里。只要更换了域名、协议或端口，本地数据就会互相独立。迁移前先在旧站点的「我的桌游」里找到「导入导出」，下载 JSON 或复制文本，再到新站点导入恢复。

## 把索引单独放到 R2（可选）

如果希望单独管理索引缓存和流量，可以把索引放到单独的 R2 桶，桶里只放已确认可以公开的文件。以下用 `data.example.org` 和前缀 `bbgs/` 举例。

1. 为 R2 桶[绑定自定义域名](https://developers.cloudflare.com/r2/buckets/public-buckets/)，并按照 [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/) 允许真实站点来源发起读取请求。需要预览环境时，把对应的确切来源一并加入列表。

~~~json
[
  {
    "AllowedOrigins": ["https://bbgs.a-zan.xyz"],
    "AllowedMethods": ["GET", "HEAD"]
  }
]
~~~

2. 在本地生成分离构建。这条命令会刷新 `dist/`，同一轮发布只选一种构建方式。

~~~sh
npm run build -- --data-url=https://data.example.org/bbgs/
~~~

如果要同时使用已获授权的自有封面图床，构建时加上 `--cover-url=https://images.example.org/games/`。封面文件按 `<BGG ID>.webp` 存放，图床同样需要允许页面来源通过 CORS 读取，浏览器才能在导出「夯拉榜」或清单分享图时把封面画进图片。

3. 先上传 `.benchmark/web-dist.json` 里 `urls` 引用的文件，保持文件名和路径不变。`.data/web-r2/` 下的 `.json` 文件已经是 Brotli 压缩后的字节，按 [R2 对象命令](https://developers.cloudflare.com/workers/wrangler/commands/r2/) 或所用上传工具配置下面三项响应头。

| 响应头 | 值 |
| --- | --- |
| `Content-Type` | `application/json` |
| `Content-Encoding` | `br` |
| `Cache-Control` | `public, max-age=31536000, immutable` |

4. 在请求头里带上页面的 `Origin` 去请求实际索引 URL，确认允许跨域读取并且浏览器能正常解压。单目录构建生成的 `dist/data/` 是未压缩的普通 JSON，不要给它手动加上 `Content-Encoding: br`。
5. 确认新索引可以正常读取后再发布 `dist/`。已经打开网页的访客还会继续请求上一版索引，保留旧的带哈希文件可以避免更新或回退期间缺文件。
