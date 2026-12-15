# BBGS · 更好的桌游检索

今晚就两个人，只有一小时，开哪盒？

在 **Better Board Game Search**（BBGS）里可以直接搜 `推荐双人、60 分钟内、排除扩展`，也可以简写成 `rp2 60m !x`。

`rp2` 表示 BGG 玩家推荐双人，`60m` 要求标注的最长时长不超过 60 分钟，`!x` 用来排除扩展。临时多来一人就把 `rp2` 换成 `rp3`，多出半小时就把 `60m` 换成 `90m`。

点搜索框里的星标，把条件存进「常用检索」，比如起名叫「周五双人局」，下次就不用重打了。想只在自家那几盒里挑，先给它们加上「我有」这个个人标签，再搜 `@我有 rp2 60m !x`。

[玩家指南](docs/usage.md)里有更多例子，也讲了怎么把清单转成夯拉榜、生成带二维码的分享图，以及换手机时怎么带走自己的数据。

## 在本机试试

演示用的是 34 款虚构桌游，无需 BGG 账号或 API 密钥。先装好 Node.js 24、带 SQLite 的 Python 3.11+ 和 Brotli 命令行工具。

```sh
git clone https://github.com/gagagazan/better-bg-search.git
cd better-bg-search
npm run demo
```

启动后打开[本机演示](http://127.0.0.1:4175/)，搜 `rp2 60m !x` 会匹配 12 款，另有 2 款资料不足。

## 用自己的数据搭站

BBGS 只需要静态文件托管。页面会先显示首批结果，再分段加载目录，检索、排序和分页都在浏览器里完成。不用注册，常用检索、清单、夯拉榜和个人标签都留在本机。

- [申请 BoardGameGeek 令牌，下载排名并补全玩法和尺寸](docs/bgg.md)
- [查看数据处理脚本和索引构建过程](pipeline/README.md)
- [部署到 Cloudflare Pages，按需把索引放到 R2](docs/deployment.md)
- [核对查询结果，测首屏和连续输入速度](benchmark/README.md)

BBGS 自有代码和文档采用 [MIT 许可证](LICENSE)，真实桌游数据、封面和外部资源按原来源条款另算，详见[第三方说明](docs/third-party.md)。
