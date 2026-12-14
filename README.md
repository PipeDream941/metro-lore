# Metro Lore · 城市地下风物志

4 号线通到今天的福田口岸时，口岸还没开，站牌上写着“皇岗”。后来哪一天过关能到落马洲，又是哪一天换了站牌？在地图上点一座站，可以从旧地名读到列车开来的那天，再沿着线路看深圳怎样长大。

[深圳风物索引](docs/shenzhen-coverage.md) · [线路档案](docs/shenzhen-lines.md) · [发展路线](docs/roadmap.md) · [如何贡献](CONTRIBUTING.md) · [代码许可](LICENSE) · [地图与资料说明](NOTICE.md)

## 深圳线网与站名

图上有 **19 条线路、388 个站点、383 个不同站名**。每个站名都有一篇附出处的短文。同名站共用文章，站点位置和换乘方式各自保留。

| 文章标记 | 篇数 | 读到的内容 |
| --- | ---: | --- |
| 地名沿革 | 196 | 旧称、聚落沿革或得名说法 |
| 相关地标 | 111 | 与站名对应的道路、建筑、机构或片区 |
| 词源待考 | 76 | 能查证的线索，以及仍缺哪一段证据 |

其中 110 篇另附**风物小记**，地图上用朱红点标出。37 篇还可在**本站沿革**里对照地方史、站名和通车日期。地名来历有争议的，保留不同说法，注明各自出处。

线网按 2026 年 12 月 7 日收到的深圳版图整理。17 条地铁线路中，6 号线支线单列，2、8 号线分别计数。另有龙华有轨电车和坪山云巴两幅小图。统计保留图上未开通的站点，运营信息请查[深圳市交通运输局](https://jtys.sz.gov.cn/ydmh/jtcx/dtcx_180970/dtxl/content/post_12601090.html)。

## 本地运行

使用 Node.js 22.12 或更高版本及 npm。克隆仓库后运行以下命令。

```sh
npm ci
npm run dev
```

打开 [本地地图](http://localhost:5173/)。下方示例使用 Vite 默认端口，若端口被占用，请以终端输出的地址为准。

- **读一站**　按 `/`、`⌘ K` 或 `Ctrl K` 打开搜索。输入站名、拼音首字母、英文，或试试“水背”“望天湖”“鱼灯舞”。搜“牛角龙”可以找到[锦龙](http://localhost:5173/?station=sz-锦龙)，对照公示名、正式站名和通车日。
- **看换乘**　点[车公庙](http://localhost:5173/?station=sz-%E8%BD%A6%E5%85%AC%E5%BA%99)，1、7、9、11 号线一起亮起。在站名上方选一条线，按 `←` `→` 沿它阅读。出站换乘保留提示，步行接驳与贯通运营单独说明。
- **读一条线**　点轨道、编号牌或图例，看现行运营单位、建设节点、分段通车日期和沿线各站。[13 号线](http://localhost:5173/?line=line-13)还列出北延段的合作运营安排。
- **看年代**　从 [2004 年](http://localhost:5173/?view=era&year=2004)播放到 2026 年，或直接选 [2022 年](http://localhost:5173/?view=era&year=2022)看当年新开区段。试试在 [2007 年的 4 号线](http://localhost:5173/?line=line-4&view=era&year=2007)按一次 `→`，看皇岗站换成福田口岸站。按住 `Shift` 加方向键，可跳到上一次或下一次有区段开通的年份。点文章里的线路通车日期进入档案，返回时继续读原站。
- **分享**　地址栏记录打开的线路、站点与图层。按 `Esc` 逐层返回，按 `0` 回到全图。

## 地图旁的城市

右上角「图层」可以分别打开以下内容。默认全部关闭，也可[一起预览](http://localhost:5173/?districts=1&roads=1&hk=1)。

| 图层 | 范围 |
| --- | --- |
| [港铁东铁线](http://localhost:5173/?hk=1) | 步行过关后，福田口岸接[落马洲](http://localhost:5173/?station=hk-lok-ma-chau&hk=1)，罗湖口岸接[香港罗湖](http://localhost:5173/?station=hk-lo-wu&hk=1)，两支在[上水](http://localhost:5173/?station=hk-sheung-shui&hk=1)汇合。三站都有独立文章，支持简体、繁体和英文搜索，单独计数。 |
| [主要道路](http://localhost:5173/?roads=1) | 18 段高速、18 段快速路与通道、47 段主干道。全图先看高速，放大看编号与路名。可在[西乡一带](http://localhost:5173/?station=sz-西乡&roads=1)对照京港澳、机荷、南光高速和周边道路。 |
| [区域边界](http://localhost:5173/?districts=1) | 深圳九个行政区及大鹏新区的近似轮廓。大鹏相关边界含 © OpenStreetMap 贡献者提供的[开放数据](https://www.openstreetmap.org/copyright)。 |

图层随线网示意图调整。道路交叉处不表示出入口，区界不用于判断站点归属，未绘实时路况。口岸段以[港铁过境安排](https://www.mtr.com.hk/ch/customer/services/to_from_lw_lmc.html)为准。[深圳湾口岸](http://localhost:5173/?station=sz-深圳湾口岸&roads=1)标注[巴士接驳](https://www.td.gov.hk/tc/transport_in_hong_kong/land_based_cross_boundary_transport/access_to_shenzhen_bay_port/index.html)，[港深西部铁路](https://www.info.gov.hk/gia/general/202612/11/P2026121100255.htm)仍在规划中。

## 开发

React、TypeScript、Vite 与 SVG。站表、文章、图层和年代资料分城存放在 [data/cities](data/cities/)，浏览器按需加载。应用无后端，无需密钥。

```sh
npm test
npm run build
npm run preview
```

构建输出位于 `dist/`，可由静态文件服务器提供。重新托管前请阅读[资料使用说明](NOTICE.md)。**MIT 仅适用于本项目的自有软件代码**，数据、风物文章及第三方资料的使用范围单独说明。
