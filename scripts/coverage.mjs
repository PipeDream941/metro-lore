/** Write the current Shenzhen reading index as Markdown, counting one article per place name. */
import { readFileSync } from 'node:fs'

/** Resolve files relative to the repository so the command can be run from any folder. */
const data = (file) => JSON.parse(readFileSync(new URL(`../data/cities/shenzhen/${file}.json`, import.meta.url), 'utf8'))
const { stations, lines } = data('network')
const lore = data('lore')
const names = new Map(stations.map((s) => [s.id, s.name]))
// An older article can have an unsuffixed ID, e.g. sz-红岭南 for the 9 and 11 platforms.
const byName = new Map(lore.map((e) => [names.get(e.stationId) ?? e.stationId.replace(/^sz-/, ''), e]))
if (byName.size !== lore.length || byName.size !== new Set(names.values()).size || stations.some((s) => !byName.has(s.name))) {
  throw new Error('请先用 npm test 核对同名站点和未匹配的风物。')
}

/** Each column of evidence is exclusive, while a local note can accompany any of the three. */
function row(name, articles) {
  const counts = ['place-history', 'landmark', 'partial'].map((kind) => articles.filter((e) => e.namingEvidence === kind).length)
  if (counts.reduce((a, b) => a + b) !== articles.length) throw new Error(`${name} 有未标记的条目`)
  return `| ${name} | ${[articles.length, ...counts, articles.filter((e) => e.folklore?.trim()).length].join(' | ')} |`
}

/** Trunk and branch share their junction. Transfers appear on each line but only once citywide. */
const routes = lines.map((line) => {
  const ids = [line, ...(line.branches ?? [])].flatMap((run) => run.stationIds)
  const stops = [...new Set(ids.map((id) => names.get(id)))]
  return { line, stops, articles: stops.map((name) => byName.get(name)) }
})

const refs = lore.flatMap((e) => e.references)
const links = new Set(refs.filter((r) => r.url).map((r) => r.url.split('#')[0]))
const brief = [
  '# 深圳风物索引',
  '',
  `[线网](../data/cities/shenzhen/network.json)中有 ${stations.length} 个站点，对应[风物库](../data/cities/shenzhen/lore.json)中的 ${lore.length} 个站名。共列 ${refs.length} 条引用，其中在线来源去掉页码锚点后涉及 ${links.size} 个不同网址，另有 ${refs.filter((r) => !r.url).length} 条以书目或档案定位的引用。`,
  '',
  '福田口岸、湖贝、红岭南在不同线路分设站点。清湖、坪山中心还分别出现在有轨电车、云巴图中。五对同名站共用文章，仍各自保留乘车位置。统计包含底图标为未开通的站点，不代表运营站数。',
  '',
  '## 按线阅读',
  '',
  '每篇只归入一种证据类型。地名沿革可包括旧称与聚落变迁，相关地标记录道路、机构或建筑，词源待考保留已知线索。风物小记是文章内另附的故事，与前三类有重叠。',
  '',
  '下表链接在本地启动后可用。分支交会站在线内只算一次，换乘站在每条线中各算一次，全市合计按站名去重。',
  '',
  '| 线路 | 站名 | 地名沿革 | 相关地标 | 词源待考 | 风物小记 |',
  '| --- | ---: | ---: | ---: | ---: | ---: |',
  ...routes.map(({ line, articles }) => row(`[${line.name}](http://localhost:5173/?line=${line.id})`, articles)),
  row('**全市去重**', lore),
  '',
  '## 哪些站还缺词源材料',
  '',
  '可以从熟悉的地方入手。若找到旧地图、地名志、村志或批复，欢迎按[贡献指南](../CONTRIBUTING.md)说明它能证明哪一句。',
  '',
  ...routes.flatMap(({ line, stops, articles }) => {
    const pending = stops.filter((_, i) => articles[i].namingEvidence === 'partial')
    return pending.length ? [`- **${line.name}**　${pending.join('、')}`] : []
  }),
  '',
  '修改风物或站表后，运行 `node scripts/coverage.mjs > docs/shenzhen-coverage.md` 重新生成此页。',
]
console.log(brief.join('\n'))
