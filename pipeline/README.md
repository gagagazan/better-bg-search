# BBGS 数据构建

浏览器直接读取静态索引。只想试用检索，可以运行 `npm run demo`，也可以[复用正式站的索引](../docs/deployment.md#用正式站的索引)。两种方式都无需账号或密钥。

下面的脚本用于自行更新目录。BGG 应用申请、采集命令和续跑步骤见 [BGG 构建指南](../docs/bgg.md)。

## 脚本职责

| 脚本 | 职责 |
| --- | --- |
| [catalog.py](catalog.py) | 读取排名 CSV 或 ZIP，检查重复 ID，按综合排名选本体，按玩家均分和出版年份选扩展 |
| [collect.py](collect.py) | 分批向 BGG 发起请求，控制请求间隔、处理重试并保存本轮进度 |
| [details.py](details.py) | 解析 XML 数据，提取社区推荐人数、最佳人数、类别和机制 |
| [update.py](update.py) | 生成目录和玩法快照、更新报告以及当前版本清单 |
| [versions.py](versions.py) | 单独读取出版版本，为尺寸筛选提供同一版本的长宽高 |
| [expansions.py](expansions.py) | 分批补充最多一万款扩展的玩法和包装版本，单独保存进度 |
| [supplement.py](supplement.py) | 从同一份目录的多轮采集进度中提取已完成的条目，生成补充快照 |
| [web/export.py](../web/export.py) | 把 SQLite 快照整理成分段的浏览器索引 |
| [web/build.mjs](../web/build.mjs) | 打包索引和前端，生成静态站点 |

## 合并多轮 BGG 详情

如果分几轮补充了本体和扩展，可以在采集期间生成一份只读时间点快照。每个 `--state` 都指向一份带出版版本信息的采集库，使用相同的排名文件。已经收录在主快照里的条目会跳过，同一条目的多份记录取最近一次完成的结果。输出文件名需要是新的。

~~~sh
python3 -B -m pipeline.supplement --manifest .data/current.json \
  --state .data/bgg-expansions/state.sqlite \
  --state .data/other-run/state.sqlite \
  --out .data/release/merged.sqlite
npm run build -- --supplement .data/release/merged.sqlite
~~~

手头有早期保存的 BGG Thing 响应时，可在第一条命令中加上 `--fallback-xml archive/*.xml recovered.xml.gz`。这些文件只用来补齐目录中仍缺少详情的游戏。早期未请求的重度和版本尺寸保留为空，采集进度不变。

补充快照需要在每次构建时用 `--supplement` 指定。要核对生成结果，见[核对本地快照](../benchmark/README.md#核对本地快照)。

直接运行 `npm run build` 时优先读取 `.data/current.json`，缺少它时才读取 `.data/preview.json`，并按排名文件指纹查找默认扩展快照。需要使用已有的封面链接并已取得许可时，可在构建参数中加上 `--linked-covers`。

## 可选中文名和外链映射

默认显示 BGG 中文别名，没有中文名时显示 BGG 原名。无论显示哪一个，都能用原名检索。

如果手头有核对过 ID、允许发布的中文名和集石外链映射，可以在运行 `pipeline.update` 时追加 `--gstone-links "$HOME/bbgs-links.json"`。映射文件是一个以集石 ID 为键的 JSON 对象，每一项包含正整数 `bgg_id` 和可选的 `name`。只有严格一一对应的 ID 才会生成外链，匹配到的中文名会优先展示。映射会写入本地快照并可能进入公开索引，发布前请确认数据的使用范围。

## 本地目录说明

- `.data/` 保存本地原始响应、采集进度、SQLite 数据库和快照清单，令牌文件需要放在项目目录外。
- `.benchmark/` 保存本机测试、预览产物和构建报告。`--from-site` 可以直接读取已发布的同源索引，适合只改界面时使用。
- 公开部署只发布经过审核的 `dist/`，要把索引单独放到 R2，见[静态部署指南](../docs/deployment.md)。
