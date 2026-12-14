# 一起写城市地下风物志

最小的贡献可以是一条有页码的勘误。先在[深圳风物索引](docs/shenzhen-coverage.md)挑一站，或在[问题区](https://github.com/PipeDream941/metro-lore/issues)检索站名，看看有没有人已找到材料。

## 提供一条线索

提交 Issue 或改动时，写清四件事。

1. 城市、站名、线路和要核对的原句。
2. 建议如何修改，有哪些仍不能确定。
3. 书名、作者或发布机构、页码或档案号。网上资料请附能直达原文的链接，PDF 可用 `#page=42` 定位。
4. 这份材料能证明什么。若为口述，先征得讲述者同意，说明可公开的范围，隐去联系方式和住址。

例如，[深圳市第一批地名保护名录第 42 页](https://www.sz.gov.cn/attachment/1/1440/1440081/11261522.pdf#page=42)解释了不止一处“水贝”。核对罗湖地铁站时，要选记载罗湖村落的那一段。邻近的道路、现代社区名和其他区的同名村都不能单独证明这座村的起源。

## 写一站

1. 在 [network.json](data/cities/shenzhen/network.json) 核对站点 ID。在 [lore.json](data/cities/shenzhen/lore.json) 按站名查重。深圳的同名站目前共用一篇，别给另一站台重复建条。
2. `summary` 不超过 40 字，`etymology` 用自己的话写证据所及的历史。`folklore` 是单独的小记，可写有出处的地方生活或传说，无资料时留空。使用中文全角标点。
3. `namingEvidence` 填 `place-history`（地名沿革）、`landmark`（相关地标）或 `partial`（词源待考）。有争议时并列说法和来源。传说、曾用工程名、正式站名要分开写。
4. `references` 至少一条，填写 `title`、`publisher`，有可访问原文时补 `url`。尽量使用命名公告、地名志和地方档案。搜索摘要、模型回答和链接返回成功都不能代替阅读原文。
5. 材料载有明确日期时，可在该条引用中加 `records` 数组，逐条写 `date`、`kind`、`text`。例如锦龙站征求意见稿的记录为 `{"date":"2021-02-25","kind":"公示","text":"牛角龙站"}`。用能打开的原文链接，保留年、年月或完整日期。报道日期与事件日期要分清。公示、批复和通车分别记录。
6. 改完站表或风物后，运行 `node scripts/coverage.mjs > docs/shenzhen-coverage.md`。核对索引变化和同名站的显示效果。

## 改地图或交互

- 线网和换乘关系放在站表中。出站换乘、步行接驳、贯通运营各有字段。[线路逻辑](src/lib/line.ts)决定高亮哪些线，当前漫游线单独决定上一站和下一站。
- [道路与口岸](data/cities/shenzhen/context.json)和[区域轮廓](data/cities/shenzhen/districts.json)只作参照。使用示意坐标，标明范围和来源，检查小屏遮挡、缩放、深色主题及关闭状态。港铁站名及其资料单独放在口岸图层中。
- [eras.json](data/cities/shenzhen/eras.json)按线写现行运营单位、分期工程和首次载客日期，逐条注明出处。遇到越站通过的区段，列出当时不办理客运的站点。后来增停的站点另列，不重复计算延伸段起点。车站运营后更名，在更名记录中附 `formerName`，填写站点 ID 和更名前的运营名。工程名、公示名只放在站点文章中。改完运行 `node scripts/line-history.mjs > docs/shenzhen-lines.md`。
- 新文件和函数在开头简述用途。避免提交本机路径、访问凭据、整份扫描件、未经授权的照片及采集缓存。

## 验证

在仓库根目录执行以下命令。单测和生产构建不需要浏览器工具。

```sh
npm ci
npm test
npm run build
```

执行 `npm run dev` 后用桌面与手机宽度各试一次。选车公庙时四条线应同时亮起，切到 9 号线后下一站是香梅。搜“水背”应能看到水贝和命中的原文。打开全部图层后，罗湖应仍可点选，口岸不能算作站内换乘。

本机安装了支持 `ego-browser nodejs` 的工具时，可执行 `npm run check` 按改动范围检查，或运行 `npm run ui -- interchange geography crossing era` 单独查交互。该工具不在 npm 依赖中。用 `npm run map` 查看代码目录，按 `npm run map -- spotlight` 这样的方式搜索相关注释。

提交自有代码时请确认可按项目的 [MIT 许可](LICENSE)分发。资料请标明来源、权利和允许的使用范围，参见[资料说明](NOTICE.md)。
