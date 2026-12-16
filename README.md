<div align="center">

# 更好的桌游检索

**BBGS** · *Better Board Game Search*

用中文搜 BoardGameGeek（BGG）<br>按人数、时长、重度和机制筛选桌游

**[bbgs.a-zan.xyz](https://bbgs.a-zan.xyz/)**（筹备中） · [玩家指南](docs/usage.md)

</div>

<picture>
  <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="docs/images/search-mobile-dark.webp">
  <source media="(max-width: 640px)" srcset="docs/images/search-mobile-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/search-dark.webp">
  <img src="docs/images/search-light.webp" alt="BBGS 检索示例，推荐双人、评分至少 8.5、排除扩展，结果包括《工业革命：伯明翰》和《方舟动物园》">
</picture>

## 赛博斗蛐蛐

**BGG 前 100 按玩家均分排，谁是第一？**

搜 `排名<=100`，把排序从「BGG 排名」切到「评分从高到低」。

把「今年玩过」的清单一键转成**夯拉榜**，自己排一版。BGG 的冠军，在你这儿说不定只是个「NPC」。

## 强大的组合检索能力

`推荐人数:5 !扩展` 简写为 `rp5 !x`。按 BGG 玩家的推荐挑五人局，排除扩展。

| 想玩什么 | 复制到搜索框 |
| --- | --- |
| 最长 30 分钟 | `rp5 !x 30m` |
| 重度 ≥ 3.5 | `rp5 !x w>=3.5` |
| 聚会游戏 | `rp5 !x 聚会` |

## 我的桌游

BBGS 是纯前端应用，无需注册，不收集你的数据。清单、夯拉榜和常用检索**只保存在当前浏览器里**。

- **搜自己的清单**　建好「已入手」和「已玩」两份清单，搜 `@已入手 !@已玩 rp2 60m`，就能从买了还没玩的游戏里挑出适合双人、最长一小时的那几盒。
- **评价**　点清单里的封面就能打星、写短评。也可以[导出 XLSX 或 CSV](docs/usage.md#用表格整理清单)，在表格里批量改完再导回来。
- **分享**　清单和夯拉榜可以发链接，也可以存成带二维码的图片。朋友能看到你在这份清单里打的分，看不到短评。清单颜色和夯拉榜里待排的游戏也不会分享。
- **备份**　设备之间不会自动同步。换设备时，用「我的桌游 → 导入导出」转移数据。

---

[自己搭建（可选）](docs/deployment.md) · 自有代码和文档采用 [MIT 许可](LICENSE) · 数据与封面见[第三方说明](docs/third-party.md)
