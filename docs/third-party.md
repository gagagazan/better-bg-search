# 第三方代码、数据和署名

BBGS 自有代码和文档采用 [MIT 许可证](../LICENSE)。复制、修改或重新打包时，请保留对应的版权和许可声明。

## 随浏览器应用提供的内容

| 内容 | 用途与来源 | 署名和许可 |
| --- | --- | --- |
| [简繁字形表](../web/han.js) | 使用 [ICU](https://github.com/unicode-org/icu/blob/main/LICENSE) 79.1 的 `uconv -x Traditional-Simplified` 离线生成，构建时按目录与清单名称拆分 | Copyright © 1991–2026 Unicode, Inc.，[Unicode License v3](https://www.unicode.org/license.txt) |
| [二维码生成器](../web/share-qr.js) | 在浏览器里把清单或「夯拉榜」的分享链接写进图片，基于 [Project Nayuki 的 QR Code generator](https://www.nayuki.io/page/qr-code-generator-library)，在[上游 JavaScript 文件](https://www.nayuki.io/res/qr-code-generator-library/qrcodegen.js) 末尾添加 ES 模块导出 | Copyright (c) Project Nayuki，MIT |
| [Powered by BGG 标志](../web/powered-by-bgg.png) | 页脚链接至 [BoardGameGeek](https://boardgamegeek.com/)，标志原文件来源见 [BGG 指南](bgg.md) | BoardGameGeek 署名素材，独立于项目源码许可 |
| [GitHub 标志](../web/icons.svg) | 链接至 [BBGS 源码仓库](https://github.com/gagagazan/better-bg-search) | [GitHub 品牌标志](https://github.com/logos)，不属于项目自有代码 |

简繁字形表和二维码库的完整许可文本保存在各自源文件的开头。[静态构建](../web/build.mjs) 会把这两份声明分别保留在生成后的 `query.js` 和 `share-qr.js` 中。BBGS 自有代码的 MIT 许可全文也会随站点放在同一资源目录的 `LICENSE.txt` 里，页面访客可以从页脚「数据与隐私」打开查看。

## 数据与外部素材的授权范围

[项目首页](../README.md)的截图展示 BBGS 的实际检索结果，图中的桌游封面来自 [BoardGameGeek](https://boardgamegeek.com/)。仓库里的离线演示使用虚构样本，不附带真实目录或封面图库。

[正式站](https://bbgs.a-zan.xyz/)使用的浏览器索引和封面链接位于公开仓库的 [`pages` 分支](https://github.com/gagagazan/better-bg-search/tree/pages/site)。使用这些数据时，请遵循各来源的许可。

来自 BGG 公开来源的排名与玩法数据、封面素材，以及预先取得且有权使用的中文名和普通外链映射，使用和分发范围均由各自来源的授权决定，不会转为 MIT 许可。准备公开部署真实目录前，先核对 [BGG 使用范围与署名说明](bgg.md)。

## 正式站的托管

正式站由 Cloudflare Pages 托管。Cloudflare 的[性能统计](https://developers.cloudflare.com/web-analytics/get-started/rum-beacon/)用于了解页面的加载速度。检索在浏览器里完成，清单、夯拉榜和个人评价由当前浏览器保存。详见[备份和迁移](usage.md#换手机前怎么备份)。

## 本地回归与性能测试依赖

以下依赖通过 npm 安装，只用于本机测试和性能对照，发布出去的检索页面不会加载这些包。具体版本号和完整性校验值记录在 [package-lock.json](../package-lock.json) 中。

| 依赖 | 用途 | 许可证 |
| --- | --- | --- |
| Playwright 和 playwright-core | 在隔离的浏览器中验证交互与性能 | [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE) |
| fsevents | Playwright 在 macOS 上的可选依赖 | [MIT](https://github.com/fsevents/fsevents/blob/v2.3.2/LICENSE) |
| sql.js | 对照测试中加载 SQLite 快照 | [MIT](https://github.com/sql-js/sql.js/blob/master/LICENSE) |
