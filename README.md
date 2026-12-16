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

[找 BGG 玩家推荐的五人局](https://bbgs.a-zan.xyz/#q=rp5+%21x)，排除扩展，搜 `推荐人数:5 !扩展`，也可以简写成 `rp5 !x`。

| 点开看结果 | 搜索框里的写法 |
| --- | --- |
| [最长 30 分钟](https://bbgs.a-zan.xyz/#q=rp5+%21x+30m) | `rp5 !x 30m` |
| [重度 ≥ 3.5](https://bbgs.a-zan.xyz/#q=rp5+%21x+w%3E%3D3.5) | `rp5 !x w>=3.5` |
| [聚会游戏](https://bbgs.a-zan.xyz/#q=rp5+%21x+%E8%81%9A%E4%BC%9A) | `rp5 !x 聚会` |

拿不定主意？打开[推荐双人、最长一小时的本体](https://bbgs.a-zan.xyz/#q=rp2+60m+%21x)，点「随机一款」。书架只从符合条件且有玩法详情的游戏里抽一盒。

## 我的桌游

BBGS 是纯前端应用，无需注册，不收集你的检索记录。清单、夯拉榜、评分、短评和常用检索**只保存在当前浏览器里**。

- **搜自己的清单**　建好「已入手」和「已玩」两份清单，搜 `@已入手 !@已玩 rp2 60m`，就能从买了还没玩的游戏里挑出适合双人、最长一小时的那几盒。
- **评价**　点清单里的封面就能打星、写短评。也可以[导出 XLSX 或 CSV](docs/usage.md#用表格整理清单)，在表格里批量改完再导回来。
- **分享**　清单和夯拉榜可以发链接，也可以存成带二维码的图片。朋友能看到你在这份清单里打的分，看不到短评。清单颜色和夯拉榜里待排的游戏也不会分享。
- **备份**　设备之间不会自动同步。换设备时，用「我的桌游 → 导入导出」转移数据。

---

[自己搭建（可选）](docs/deployment.md) · [BGG 数据构建指南](docs/bgg.md) · 自有代码和文档采用 [MIT 许可](LICENSE) · 数据与封面见[第三方说明](docs/third-party.md)
