<div align="center">

# 更好的桌游检索

**BBGS** · *Better Board Game Search*

用中文搜 BoardGameGeek（BGG）<br>按人数、时长、重度和机制筛选桌游

**[打开 BBGS](https://bbgs.a-zan.xyz/)** · [玩家指南](docs/usage.md) · [反馈问题](https://github.com/gagagazan/better-bg-search/issues)

</div>

<picture>
  <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="docs/images/search-mobile-dark.webp">
  <source media="(max-width: 640px)" srcset="docs/images/search-mobile-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/search-dark.webp">
  <img src="docs/images/search-light.webp" alt="BBGS 检索示例，推荐双人、评分至少 8.5、排除扩展，结果包括《工业革命：伯明翰》和《方舟动物园》">
</picture>

## 赛博斗蛐蛐

**BGG 前 100 按玩家均分排，谁是第一？**

[按玩家均分重排前 100](https://bbgs.a-zan.xyz/#q=r%3C%3D100&sort=-average)，再切回「BGG 排名」，看看谁的名次变化最大。

把「今年玩过」的清单一键转成**夯拉榜**，自己排一版。BGG 的冠军，在你这儿说不定只是个「NPC」。

## 强大的组合检索能力

输入条件后按 Enter 退出搜索框，按 ← 翻到上一页，按 → 翻到下一页。按 ⌘Z 或 Ctrl+Z 撤销输入、删除条件或清空检索，加 Shift 重做。只在当前页面保留最近 100 步，刷新后清空。

[找 BGG 玩家推荐的五人局](https://bbgs.a-zan.xyz/#q=rp5+%21x)，排除扩展，搜 `推荐人数:5 !扩展`，也可以简写成 `rp5 !x`。

| 点开看结果 | 搜索框里的写法 |
| --- | --- |
| [最长 30 分钟](https://bbgs.a-zan.xyz/#q=rp5+%21x+30m) | `rp5 !x 30m` |
| [重度 ≥ 3.5](https://bbgs.a-zan.xyz/#q=rp5+%21x+w%3E%3D3.5) | `rp5 !x w>=3.5` |
| [聚会游戏](https://bbgs.a-zan.xyz/#q=rp5+%21x+%E8%81%9A%E4%BC%9A) | `rp5 !x 聚会` |

想知道一盒扩展能不能单独玩？打开[展翅翱翔](https://bbgs.a-zan.xyz/#q=id%3A266192)的详情，在「本体与扩展」里点欧洲扩展或亚洲篇。点「返回上一款」回到刚才的位置。BGG 列出的多个关联本体和前置扩展可能是不同搭配，购买前请核对规则书。

喜欢《展翅翱翔》的出版方？试试 [Stonemaier Games 推荐双人游玩的本体](https://bbgs.a-zan.xyz/#q=pub%3A%22Stonemaier+Games%22+rp2+%21x)。详情中的出版社汇总各个版本，点名称可以继续筛选。

拿不定主意？打开[推荐双人、最长一小时的本体](https://bbgs.a-zan.xyz/#q=rp2+60m+%21x)，点「随机一款」。书架只从符合条件且有玩法详情的游戏里抽一盒。

在「更多」里选择版本语言。`lang:中文` 找有中文版本记录的游戏，`单语:中文` 和 `多语:中文` 分别找中文单语版和包含中文的多语版。

输入 `8岁`，选择厂商建议年龄（`age<=8`）或玩家建议年龄（`rage<=8`）。输入「语」查看五档语言依赖度。`ld2` 只选少量文字，`ld<=2` 也包括无需阅读文字的游戏。语言依赖度指游玩时需要读多少文字，和是否出版过中文版无关。

例如 `rp2 30m rage<=8 ld<=2 !x` 找推荐双人、最多半小时、玩家建议从 8 岁或更早就能玩、至多需要读少量文字的本体。在详情里点击带柱状图标的「最佳人数」，可按人数查看最佳、推荐、不推荐的票数和占比。各行按该人数的有效票数计算，保留 BGG 的「2+」等分组。

## 我的桌游

BBGS 是纯前端应用，无需注册，不收集你的检索记录。清单、夯拉榜、评分、短评和常用检索**只保存在当前浏览器里**。

- **搜自己的清单**　建好「已入手」和「已玩」两份清单，搜 `@已入手 !@已玩 rp2 60m`，就能从买了还没玩的游戏里挑出适合双人、最长一小时的那几盒。
- **评价**　点清单里的封面就能打星、写短评。也可以[导出 XLSX 或 CSV](docs/usage.md#用表格整理清单)，在表格里批量改完再导回来。
- **分享**　清单和夯拉榜可以发链接，也可以存成带二维码的图片。朋友能看到你在这份清单里打的分，看不到短评。清单颜色和夯拉榜里待排的游戏也不会分享。
- **备份**　设备之间不会自动同步。换设备时，用「我的桌游 → 导入导出」转移数据。

---

[自己搭建（可选）](docs/deployment.md) · [BGG 数据构建指南](docs/bgg.md) · 自有代码和文档采用 [MIT 许可](LICENSE) · 数据与封面见[第三方说明](docs/third-party.md)
