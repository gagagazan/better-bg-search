# BBGS 数据构建

数据构建和更新只在维护者本机执行，浏览器只下载静态文件。如果只想在本地体验检索，在项目根目录运行 `npm run demo` 即可，不需要账号和密钥。完整的 BGG 申请、采集命令和续跑说明请看 [BGG 构建指南](../docs/bgg.md)。

## 脚本职责

| 脚本 | 职责 |
| --- | --- |
| [catalog.py](catalog.py) | 读取排名 CSV 或 ZIP，检查重复 ID，按综合排名选本体，按玩家均分和出版年份选扩展 |
| [collect.py](collect.py) | 分批向 BGG 发起请求，控制请求间隔、处理重试并保存本轮进度 |
| [details.py](details.py) | 解析 XML 数据，提取社区推荐人数、最佳人数、类别和机制 |
| [update.py](update.py) | 生成目录和玩法快照、更新报告以及当前版本清单 |
| [versions.py](versions.py) | 单独读取出版版本，为尺寸筛选提供同一版本的长宽高 |
| [expansions.py](expansions.py) | 分批补充最多一万款扩展的玩法和包装版本，单独保存进度 |
| [web/export.py](../web/export.py) | 把 SQLite 快照整理成分段的浏览器索引 |
| [web/build.mjs](../web/build.mjs) | 打包索引和前端，生成静态站点 |

## 可选中文名和外链映射

默认显示 BGG 中文别名，没有中文名时显示 BGG 原名。无论显示哪一个，都能用原名检索。

如果手头有核对过 ID、允许发布的中文名和集石外链映射，可以在运行 `pipeline.update` 时追加 `--gstone-links "$HOME/bbgs-links.json"`。映射文件是一个以集石 ID 为键的 JSON 对象，每一项包含正整数 `bgg_id` 和可选的 `name`。只有严格一一对应的 ID 才会生成外链，匹配到的中文名会优先展示。映射会写入本地快照并可能进入公开索引，发布前请确认数据的使用范围。

## 本地目录说明

- `.data/` 保存本地原始响应、采集进度、SQLite 数据库和快照清单，令牌文件需要放在项目目录外。
- `.benchmark/` 保存本机测试和预览产物。
- 公开部署只发布经过审核的 `dist/`，要把索引单独放到 R2，见[静态部署指南](../docs/deployment.md)。
