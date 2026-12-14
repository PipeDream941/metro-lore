# 代码许可与资料来源

## 哪些内容适用 MIT

Metro Lore 自有的软件代码按 [MIT 许可证](LICENSE)发布，包含应用逻辑、组件、样式、开发脚本和项目配置中的自有代码。复制或再分发这些代码时请保留版权及许可声明。可对照 [Open Source Initiative 的 MIT 原文](https://opensource.org/license/mit)。

本次授权不包括 `data/` 内的线网、地理数据、年代和风物内容，也不授予第三方地图、标识、字体、图像、引文或文献的权利。项目文档中引用的材料、研究笔记和风物索引同样按资料处理。公开可读、注明出处和取得再分发许可是不同的事。打包后的站点同时包含代码与资料，使用整站时请分别核对。

## 深圳资料

| 文件 | 来源与处理 |
| --- | --- |
| [network.json](https://github.com/PipeDream941/metro-lore/blob/main/data/cities/shenzhen/network.json) | 据深圳市地铁集团有限公司、深圳市中世纵横标识有限公司编制的[《深圳市轨道交通运营线路网络图》](https://jtys.sz.gov.cn/attachment/1/1726/1726728/12601090.pdf)整理。以项目收到的图版为准，站序参照[深圳市交通运输局](https://jtys.sz.gov.cn/ydmh/jtcx/dtcx_180970/dtxl/content/post_12601090.html)。坐标属于示意图，原图及标识的权利归相应权利人。 |
| [districts.json](https://github.com/PipeDream941/metro-lore/blob/main/data/cities/shenzhen/districts.json) | 分区名称参考[深圳市民政局](https://mzj.sz.gov.cn/szmz/pc/bmxx/cyfwzy/content/post_2949169.html)。使用 [DataV 区县轮廓](https://geo.datav.aliyun.com/areas_v3/bound/440300_full.json)、[高德站点位置](https://map.amap.com/service/subway?srhdata=4403_drw_shenzhen.json)和下述大鹏边界。将轮廓对齐示意站位，简化海岸，压缩外围，移动区名以减少遮挡。 |
| [context.json](https://github.com/PipeDream941/metro-lore/blob/main/data/cities/shenzhen/context.json) · 道路 | 参考市交通运输局[各高速公路路段简介](https://www.sz.gov.cn/xxgk/sydwxxgk/jt/gsgl/ywxx/gsglxx/content/mpost_12922832.html)等公开资料，按线网示意坐标手绘高速、快速路与主干道。逐段附范围和参考链接。仅绘图内主要走向，未覆盖深汕特别合作区、匝道和实时路况。 |
| [context.json](https://github.com/PipeDream941/metro-lore/blob/main/data/cities/shenzhen/context.json) · 口岸 | 口岸支线参考港铁[过境服务](https://www.mtr.com.hk/ch/customer/services/to_from_lw_lmc.html)和[车站资料](https://www.mtr.com.hk/ch/customer/services/train_service_index.html)。香港罗湖、落马洲、上水各附出处。深圳湾口岸依据[香港运输署接驳资料](https://www.td.gov.hk/tc/transport_in_hong_kong/land_based_cross_boundary_transport/access_to_shenzhen_bay_port/index.html)标明巴士接驳，[港深西部铁路方案](https://www.info.gov.hk/gia/general/202612/11/P2026121100255.htm)未列入运营线网。 |
| [lore.json](https://github.com/PipeDream941/metro-lore/blob/main/data/cities/shenzhen/lore.json) | 每篇末尾列出出处，包含[深圳市第一批地名保护名录](https://www.sz.gov.cn/attachment/1/1440/1440081/11261522.pdf)、政府公报、地方志、非遗名录和报道等。沿革里的地方史、拟名和定名记录分别关联原文。部分资料只能按书名、卷页、文号或档案题名查找。 |
| [eras.json](https://github.com/PipeDream941/metro-lore/blob/main/data/cities/shenzhen/eras.json) | [线路档案](https://github.com/PipeDream941/metro-lore/blob/main/docs/shenzhen-lines.md)按现行运营单位、工程节点、分段首次载客、增停和运营更名列出来源。运营、投资和施工单位可能不同。年份图沿用现图站位，有据可查的更名按生效日期处理。 |

大鹏新区的轮廓使用 [OpenStreetMap 关系 3536166](https://www.openstreetmap.org/relation/3536166) 与区县轮廓相交求得，并在龙岗的示意范围中扣除这一部分。该部分数据来自 **© OpenStreetMap 贡献者**，适用 [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。处理后的路径在 `districts.json` 的 `dapeng` 和 `longgang` 项中。重用时请保留[署名与许可信息](https://www.openstreetmap.org/copyright)，并检查适用的[署名要求](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)。这项开放许可不替代其他数据源的使用条款。

## 复用与勘误

- 只复用程序时，可以换入自己有权使用的线网和文章。仓库没有为地图数据和风物文章设定统一开放许可。
- 依赖项保留各自许可。Instrument Serif 字体适用 [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/)。版本见 [package-lock.json](https://github.com/PipeDream941/metro-lore/blob/main/package-lock.json)。静态构建随附本说明、自有代码的 LICENSE、依赖清单 THIRD_PARTY_LICENSES.md 和字体等资源的 ASSET_LICENSES.txt。
- 地图是独立的文化阅读项目，未提供实时运营、出行导航或法定区划查询。发现错误或涉及权益的问题，请按[贡献指南](https://github.com/PipeDream941/metro-lore/blob/main/CONTRIBUTING.md)提供对应站名、文件和依据。
