/** Generate the public chronology from the same operators, milestones and openings as the map. */
import { readFileSync } from 'node:fs'

/** Load the same Shenzhen data used by the application. */
const read = (file) => JSON.parse(readFileSync(new URL(`../data/cities/shenzhen/${file}.json`, import.meta.url), 'utf8'))
const { stations, lines } = read('network')
const archive = read('eras')
const station = new Map(stations.map((s) => [s.id, s.name]))
const line = new Map(lines.map((l) => [l.id, l.name]))
const sources = new Map(archive.sources.map((s, i) => [s.id, { ...s, n: i + 1 }]))
const milestones = archive.lines.flatMap((l) => l.phases.flatMap((p) => p.milestones))
const renames = milestones.filter((m) => m.date && m.formerName).sort((a, b) => a.date.localeCompare(b.date))
const openings = archive.lines.flatMap((l) => l.sections.map((s) => ({ ...s, lineId: l.lineId })))

/** Match the numbered sources in the interactive line file. */
function refs(ids) {
  return ids.map((id) => {
    if (!sources.get(id)?.url) throw new Error(`没有可访问的来源 ${id}`)
    return `[${sources.get(id).n}][${id}]`
  }).join('、')
}

/** Each row links to the line in the year in which passengers first used it. */
function summary({ lineId, operator, phases, sections }) {
  const first = sections[0].opened
  const build = phases.flatMap((p) => p.milestones).find((m) => m.date && ['先行工程', '开工', '开工仪式', '施工进度'].includes(m.kind))
  const event = build ? `${build.date} · ${build.kind} ${refs(build.sources)}` : '—'
  const link = `http://localhost:5173/?line=${lineId}&view=era&year=${first.slice(0, 4)}`
  return `| [${line.get(lineId)}](${link}) | ${operator.name} ${refs(operator.sources)} | ${event} | ${first} |`
}

/** A later opening at a single station must not look like a new stretch of track. */
function opening(s) {
  const name = (id) => renames.find((m) => m.date > s.opened && m.formerName.stationId === id)?.formerName.name ?? station.get(id)
  const a = name(s.from), b = name(s.to)
  if (!a || !b) throw new Error(`找不到区段端点 ${s.id}`)
  const route = a === b ? `${a}站增停` : `${a}—${b}`
  return `| ${s.opened} | ${line.get(s.lineId)} | ${route} | ${s.newStations} | ${s.note ? s.note + ' ' : ''}${refs(s.sources)} |`
}

/** Keep overlapping construction phases in date order within each line's collapsible file. */
function timeline({ lineId, phases }) {
  const events = phases.flatMap((p) => p.milestones.map((m) => ({ ...m, phase: p.name })))
    .sort((a, b) => (a.date ?? '待考').localeCompare(b.date ?? '待考', 'en'))
  return [
    '<details>',
    `<summary>${line.get(lineId)} · ${events.length} 条记录</summary>`,
    '',
    ...events.map((m) => `- **${m.date ?? '日期待考'}**　${m.phase} · ${m.kind}　${m.text}${m.note ?? ''} ${refs(m.sources ?? [])}`.trimEnd()),
    '',
    '</details>',
    '',
  ]
}

const output = [
  '# 深圳线路档案',
  '',
  `资料核对至 ${archive.asOf}。共 ${archive.lines.length} 条线路、${milestones.length} 条分期记录，其中 ${openings.length} 条涉及首次载客或增停。整理自[年代资料](../data/cities/shenzhen/eras.json)，站名按[当前示意图](../data/cities/shenzhen/network.json)核对，有更名记录的区段使用通车时的名字。地方沿革、拟名和命名出处见[风物索引](shenzhen-coverage.md)。`,
  '',
  '## 谁在运营，何时开始建设',
  '',
  '点线路名在[本地地图](../README.md#本地运行)打开首通年份，点数字看原始资料。表中列出当前客运分工，资产归属与施工单位可能不同。建设栏摘录一个有依据的早期节点，先行工程、开工仪式和施工进度各按原意标出。只知道年份或月份时保留原精度。',
  '',
  '| 线路 | 现行运营单位 | 建设记录 | 首次载客 |',
  '| --- | --- | --- | --- |',
  ...archive.lines.map(summary),
  '',
  ...archive.lines.filter((l) => l.operator.note).map((l) => `- **${line.get(l.lineId)}**　${l.operator.note} ${refs(l.operator.sources)}`),
  '',
  '## 按线路看沿革',
  '',
  '展开一条线路，查看各期工程和车站变化。也可直接跳到[全网通车日期表](#按首次载客日期查区段)。',
  '',
  ...archive.lines.flatMap(timeline),
  '## 按首次载客日期查区段',
  '',
  '新增站数按本线计，延伸段不重复计入原端点。换乘站可在不同线路分别出现，不能直接相加当作全市站数。通车日期按公众首次可乘车的日期记录，受邀试乘另列在档案内。个别车站另行启用，已知例外见备注。',
  '',
  '| 日期 | 线路 | 路段或车站 | 本线新增站数 | 备注及来源 |',
  '| --- | --- | --- | ---: | --- |',
  ...openings.sort((a, b) => a.opened.localeCompare(b.opened)).map(opening),
  '',
  '## 资料',
  '',
  '序号与地图中的线路档案相同。核对每段的施工和通车事件时，先看该条记录所列的序号。同一份报告的不同页可能分列。',
  '',
  ...[...sources.values()].map((s) => `${s.n}. [${s.title}][${s.id}] · ${s.publisher}${s.locator ? '，' + s.locator : ''}`),
  '',
  '修改资料后，运行 `node scripts/line-history.mjs > docs/shenzhen-lines.md` 重新生成此页。',
  '',
  ...[...sources.values()].map((s) => `[${s.id}]: <${s.url}>`),
]
console.log(output.join('\n'))
