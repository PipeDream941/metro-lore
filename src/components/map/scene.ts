/**
 * Everything the SVG needs, derived once per network: label placement,
 * terminal badges, inset frames and intro timings.
 */
import { inkOn } from '../../lib/color'
import { serves } from '../../lib/line'
import { labelsTouching, placeLabels, wrapEnglish, type Dir, type LabelInput, type Obstacles, type Placement } from '../../lib/labels'
import type { NetworkModel } from '../../lib/model'
import { emptyBox, growBox, nearestOn, unionBox, type Box, type Pt } from '../../lib/path'
import { bezierTimeAt } from '../../lib/timing'
import type { CityNetwork, Coord, MapLayers } from '../../types/network'

export const LOD_LABELS = 0.92
export const LOD_ENGLISH = 1.75
export const FOCUS_ZOOM = 1.32

const DRAW_EASE = bezierTimeAt(0.45, 0, 0.25, 1)

export interface SceneLine {
  id: string
  color: string
  lw: number
  trunk: string
  planned?: string
  branches: { d: string; delay: number; dur: number }[]
  delay: number
  dur: number
}

export interface SceneStation {
  id: string
  x: number
  y: number
  r: number
  color: string
  lines: string
  xfer: boolean
  planned: boolean
  /** The red mark singles out an additional local story, beyond the name itself. */
  hasNote: boolean
  /** Distance to the closest neighbouring stop on any of its lines, map units. */
  gap: number
  delay: number
}

/** One straight piece of drawn track, for finding the line under the pointer. */
export interface SceneTrack {
  lineId: string
  a: Pt
  b: Pt
  /** Half the stroke width. */
  half: number
}

export interface SceneLabel {
  id: string
  lines: string
  xfer: boolean
  planned: boolean
  cn: string
  en: string[]
  fsCn: number
  fsEn: number
  p: Placement
  /** Something passes close enough that the name needs a paper halo to stay legible. */
  halo: boolean
}

export interface SceneBadge {
  key: string
  lineId: string
  color: string
  ink: string
  text: string
  /** Anchor on the station rim, in map units. */
  x: number
  y: number
  /** Badge centre offset from the anchor, in screen px. */
  ox: number
  oy: number
  w: number
  h: number
  delay: number
}

export interface SceneFrame {
  key: string
  box: Box
  title: string
}

export interface SceneThrough {
  key: string
  a: Pt
  b: Pt
  colorA: string
  colorB: string
  lines: string
  lw: number
}

export interface Scene {
  lines: SceneLine[]
  tracks: SceneTrack[]
  stations: SceneStation[]
  aboveTracks: Set<SceneStation>
  stationById: Map<string, SceneStation>
  labels: SceneLabel[]
  labelById: Map<string, SceneLabel>
  badges: SceneBadge[]
  frames: SceneFrame[]
  through: SceneThrough[]
  outOfGate: { key: string; a: Pt; b: Pt; lines: string }[]
  obstacles: Obstacles
  bounds: Box
  introEnd: number
}

/** A bright track can cover a station it does not serve. Include the casing and ring in the test. */
function crossesStop(s: SceneStation, { a, b, half, lineId }: SceneTrack) {
  // Match the largest .st-ring and the extra width of .ln-casing in map.css.
  const reach = s.r * 1.35 + 2.55 / 2 + half + 3.6 / 2
  if (s.x < Math.min(a.x, b.x) - reach || s.x > Math.max(a.x, b.x) + reach) return false
  if (s.y < Math.min(a.y, b.y) - reach || s.y > Math.max(a.y, b.y) + reach) return false
  if (s.lines.split(' ').includes(lineId)) return false
  const at = nearestOn(a, b, s)
  return Math.hypot(at.x - s.x, at.y - s.y) < reach
}

export type Measure = (text: string, size: number, weight: number, latin?: boolean) => number

export function canvasMeasure(): Measure {
  const ctx = document.createElement('canvas').getContext('2d')
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif'
  const latin = `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif`
  return (text, size, weight, isLatin = false) => {
    if (!ctx) return text.length * size * (isLatin ? 0.55 : 1)
    ctx.font = `${weight} ${size * 10}px ${isLatin ? latin : family}`
    return ctx.measureText(text).width / 10
  }
}

const DIR_BY_ANGLE: Dir[] = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']
const dirOf = (v: Pt): Dir => DIR_BY_ANGLE[((Math.round(Math.atan2(v.y, v.x) / (Math.PI / 4)) % 8) + 8) % 8]!

export function buildScene(model: NetworkModel, measure: Measure): Scene {
  const lineWidth = (id: string) => (model.lineById.get(id)?.kind === 'metro' ? 5.4 : 3.4)
  const colorOf = (id: string) => model.lineById.get(id)?.color ?? '#888888'

  // ── Lines & intro timing ──
  const lines: SceneLine[] = []
  const lineIndex = new Map(model.lines.map((l, i) => [l.id, i]))
  for (const line of model.lines) {
    const i = lineIndex.get(line.id)!
    const seqs = model.sequencesByLine.get(line.id) ?? []
    const trunk = seqs.find((s) => s.key === line.id)
    const len = trunk?.poly.length ?? 1000
    const delay = 220 + i * 70
    const dur = 820 + Math.min(1300, len * 0.5)
    const branches = (line.branches ?? []).map((b, bi) => {
      const seq = seqs.find((s) => s.key === `${line.id}#${bi}`)
      const junction = trunk && seq ? trunk.stationIds.indexOf(seq.stationIds[0]!) : -1
      const start = junction >= 0 && trunk ? delay + DRAW_EASE(trunk.at[junction]! / Math.max(1, len)) * dur : delay
      return { d: b.path, delay: start, dur: 600 + Math.min(900, (seq?.poly.length ?? 300) * 0.5) }
    })
    lines.push({ id: line.id, color: line.color, lw: lineWidth(line.id), trunk: line.path, planned: line.unopenedPath, branches, delay, dur })
  }
  const sceneLine = new Map(lines.map((l) => [l.id, l]))

  const arrival = new Map<string, number>()
  const gaps = new Map<string, number>()
  for (const seq of model.sequences) {
    const sl = sceneLine.get(seq.lineId)!
    const branch = seq.key === seq.lineId ? null : sl.branches[Number(seq.key.split('#')[1])]
    const delay = branch?.delay ?? sl.delay
    const dur = branch?.dur ?? sl.dur
    seq.stationIds.forEach((id, j) => {
      const t = delay + DRAW_EASE(seq.at[j]! / Math.max(1, seq.poly.length)) * dur - 40
      arrival.set(id, Math.min(arrival.get(id) ?? Infinity, t))
      if (j === 0) return
      const prev = seq.stationIds[j - 1]!
      const gap = seq.at[j]! - seq.at[j - 1]!
      for (const s of [prev, id]) gaps.set(s, Math.min(gaps.get(s) ?? Infinity, gap))
    })
  }

  // ── Stations ──
  const stations: SceneStation[] = model.stations.map((s) => {
    const inset = s.lines.every((id) => model.insetOf.has(id))
    const xfer = s.lines.filter((line) => serves(model, s, line)).length > 1
    return {
      id: s.id,
      x: s.coord.x,
      y: s.coord.y,
      r: xfer ? 5.6 : inset ? 3.1 : 3.9,
      color: colorOf(s.lines[0] ?? ''),
      lines: s.lines.join(' '),
      xfer,
      planned: s.status === 'not-open',
      hasNote: !!model.lore.get(s.id)?.folklore?.trim(),
      gap: gaps.get(s.id) ?? Infinity,
      delay: arrival.get(s.id) ?? 400,
    }
  })
  const stationById = new Map(stations.map((s) => [s.id, s]))

  // ── Track pieces: what the pointer can hit, and obstacles shared by both label layers ──
  const tracks: SceneTrack[] = []
  for (const [lineId, polys] of model.drawn) {
    const half = lineWidth(lineId) / 2
    for (const poly of polys) for (let i = 1; i < poly.pts.length; i++) tracks.push({ lineId, a: poly.pts[i - 1]!, b: poly.pts[i]!, half })
  }
  const segments: Obstacles['segments'] = tracks.map((t) => ({ a: t.a, b: t.b, owner: t.lineId, pad: t.half + 0.8 }))
  const through: SceneThrough[] = model.through.map((t) => ({
    key: `${t.a}~${t.b}`,
    a: model.stationById.get(t.a)!.coord,
    b: model.stationById.get(t.b)!.coord,
    colorA: colorOf(t.lineA),
    colorB: colorOf(t.lineB),
    lines: `${t.lineA} ${t.lineB}`,
    lw: lineWidth(t.lineA),
  }))
  for (const t of through) segments.push({ a: t.a, b: t.b, owner: t.key, pad: t.lw / 2 + 0.8 })
  // A through-running link belongs half to each line.
  model.through.forEach((m, i) => {
    const { a, b, lw } = through[i]!
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    tracks.push({ lineId: m.lineA, a, b: mid, half: lw / 2 }, { lineId: m.lineB, a: mid, b, half: lw / 2 })
  })
  const outOfGate = model.outOfGate.map(([a, b]) => {
    const sa = model.stationById.get(a)!
    const sb = model.stationById.get(b)!
    return { key: `${a}~${b}`, a: sa.coord, b: sb.coord, lines: [...sa.lines, ...sb.lines].join(' ') }
  })
  const markers = stations.map((s) => ({ id: s.id, x: s.x, y: s.y, r: s.r + 0.6 }))
  const canvas = { x0: model.city.viewBox[0], y0: model.city.viewBox[1], x1: model.city.viewBox[0] + model.city.viewBox[2], y1: model.city.viewBox[1] + model.city.viewBox[3] }
  const obstacles: Obstacles = { segments, markers, canvas }

  // ── Map labels ──
  const prevOf = new Map<string, string>()
  for (const seq of model.sequences) {
    seq.stationIds.forEach((id, j) => {
      if (j > 0 && !prevOf.has(id)) prevOf.set(id, seq.stationIds[j - 1]!)
    })
  }
  const avoid = new Map<string, Dir[]>()
  for (const t of model.terminals) avoid.set(t.stationId, [...(avoid.get(t.stationId) ?? []), dirOf(t.dir)])
  const terminalIds = new Set(model.terminals.map((t) => t.stationId))

  const inputs: LabelInput[] = []
  const labelMeta = new Map<string, { cn: string; en: string[]; fsCn: number; fsEn: number }>()
  for (const s of model.stations) {
    const st = stationById.get(s.id)!
    const inset = s.lines.every((id) => model.insetOf.has(id))
    const fsCn = inset ? 9.5 : st.xfer ? 12.5 : 12
    const fsEn = inset ? 4.8 : 5.8
    const weight = st.xfer ? 600 : 500
    const en = wrapEnglish(s.nameEn, inset ? 14 : 17)
    const wCn = measure(s.name, fsCn, weight) + s.name.length * fsCn * 0.02
    const wEn = Math.max(0, ...en.map((t) => measure(t, fsEn, 400, true) + t.length * fsEn * 0.01))
    labelMeta.set(s.id, { cn: s.name, en, fsCn, fsEn })
    inputs.push({
      id: s.id,
      x: st.x,
      y: st.y,
      r: st.r,
      cn: s.name,
      en,
      fsCn,
      fsEn,
      wCn,
      wEn,
      priority: (st.xfer ? 0 : terminalIds.has(s.id) ? 100 : 200) - s.lines.length * 10 + (inset ? 400 : 0),
      prev: prevOf.get(s.id),
      avoid: avoid.get(s.id),
    })
  }
  const placed = placeLabels(inputs, obstacles, { passes: 3 })
  // Stroked halos are the most expensive thing to paint mid-zoom, so only labels near ink get one.
  const crowded = labelsTouching(placed, obstacles, 1)
  const labels: SceneLabel[] = []
  for (const s of model.stations) {
    const p = placed.get(s.id)
    const meta = labelMeta.get(s.id)!
    const st = stationById.get(s.id)!
    if (p) labels.push({ id: s.id, lines: st.lines, xfer: st.xfer, planned: st.planned, ...meta, p, halo: crowded.has(s.id) })
  }

  // ── Terminal badges (screen-size, pushed outward along the track) ──
  const badges: SceneBadge[] = []
  const stack = new Map<string, number>()
  for (const t of model.terminals) {
    const line = model.lineById.get(t.lineId)!
    const st = stationById.get(t.stationId)!
    const text = line.shortName
    const w = Math.max(17, 9 + measure(text, 10, 700, true) * (/^[\x00-\x7f]+$/.test(text) ? 1 : 1.05))
    const h = 15
    const slot = `${t.stationId}|${dirOf(t.dir)}`
    const n = stack.get(slot) ?? 0
    stack.set(slot, n + 1)
    const along = 5 + Math.abs(t.dir.x) * (w / 2) + Math.abs(t.dir.y) * (h / 2)
    // Stack extra badges sideways (perpendicular to the track).
    const side = { x: -t.dir.y, y: t.dir.x }
    const shift = n * (Math.abs(side.x) * (w + 4) + Math.abs(side.y) * (h + 4))
    const sl = sceneLine.get(t.lineId)!
    badges.push({
      key: `${t.lineId}|${t.stationId}`,
      lineId: t.lineId,
      color: line.color,
      ink: inkOn(line.color),
      text,
      x: st.x + t.dir.x * st.r,
      y: st.y + t.dir.y * st.r,
      ox: t.dir.x * along + side.x * shift,
      oy: t.dir.y * along + side.y * shift,
      w,
      h,
      delay: sl.delay + sl.dur - 200,
    })
  }

  // ── Inset frames ──
  const frames: SceneFrame[] = []
  for (const g of model.insets) {
    const box = emptyBox()
    for (const id of g.lineIds) for (const poly of model.drawn.get(id) ?? []) for (const pt of poly.pts) growBox(box, pt.x, pt.y)
    for (const s of model.stations) {
      if (!s.lines.some((id) => g.lineIds.includes(id))) continue
      const lb = placed.get(s.id)
      if (lb) Object.assign(box, unionBox(box, lb.box))
    }
    if (!isFinite(box.x0)) continue
    frames.push({ key: g.key, title: g.title, box: { x0: box.x0 - 16, y0: box.y0 - 30, x1: box.x1 + 16, y1: box.y1 + 14 } })
  }

  // ── Bounds of everything drawn ──
  let bounds = { ...model.bounds }
  for (const l of labels) bounds = unionBox(bounds, l.p.box)
  for (const f of frames) bounds = unionBox(bounds, f.box)

  const introEnd = Math.max(0, ...lines.map((l) => Math.max(l.delay + l.dur, ...l.branches.map((b) => b.delay + b.dur)))) + 700

  return {
    lines,
    tracks,
    stations,
    aboveTracks: new Set(stations.filter((s) => tracks.some((t) => crossesStop(s, t)))),
    stationById,
    labels,
    labelById: new Map(labels.map((l) => [l.id, l])),
    badges,
    frames,
    through,
    outOfGate,
    obstacles,
    bounds,
    introEnd,
  }
}

export interface OverviewLabel {
  id: string
  lines: string
  text: string
  /** Text anchor offset from the station, in screen px. */
  dx: number
  dy: number
  anchor: 'start' | 'middle' | 'end'
  /** The name's box around the station, in screen px. */
  box: Box
  halo: boolean
}

/** Reserve room for visible map captions in the same coordinate space as station labels. */
function captionZones(city: CityNetwork, layers: MapLayers | undefined, k: number): Box[] {
  const zones: Box[] = []
  const reserve = ({ x, y }: Coord, chars: number) => {
    const w = (chars * 8 + 4) / k
    const h = 11 / k
    zones.push({ x0: x - w, x1: x + w, y0: y - h, y1: y + h })
  }
  if (layers?.districts) for (const region of city.districtOverlay?.regions ?? []) reserve(region.label, region.name.length)
  // Road captions are placed last so turning roads on never moves a hub name.
  if (layers?.hk) for (const port of city.context?.crossing?.ports ?? []) reserve({ ...port, y: port.y - 14 / k }, port.name.length)
  return zones
}

/** Sparse, screen-size hub names for the zoomed-out view, laid out at zoom k. */
export function buildOverview(model: NetworkModel, scene: Scene, k: number, measure: Measure, layers?: MapLayers): OverviewLabel[] {
  const size = 11
  const fs = size / k
  const terminals = new Set(model.terminals.map((t) => t.stationId))
  const districtsFirst = layers?.districts && k < 0.22
  const candidates = model.stations.filter((s) => {
    if (districtsFirst) return s.lines.length >= 3
    return (scene.stationById.get(s.id)?.xfer || terminals.has(s.id)) && !s.lines.every((id) => model.insetOf.has(id))
  })
  const inputs: LabelInput[] = candidates.map((s) => {
    const st = scene.stationById.get(s.id)!
    return {
      id: s.id,
      x: st.x,
      y: st.y,
      r: st.r + 3 / k,
      cn: s.name,
      en: [],
      fsCn: fs,
      fsEn: 0,
      wCn: (measure(s.name, size, 600) + s.name.length * size * 0.04) / k,
      wEn: 0,
      priority: -s.lines.length * 10 + (terminals.has(s.id) ? 5 : 0) + s.name.length * 0.1,
    }
  })
  const obstacles: Obstacles = {
    segments: scene.obstacles.segments.map((s) => ({ ...s, pad: s.pad + 1.5 / k })),
    markers: scene.obstacles.markers,
    zones: scene.badges.map((b) => {
      const cx = b.x + b.ox / k
      const cy = b.y + b.oy / k
      return { x0: cx - b.w / 2 / k, y0: cy - b.h / 2 / k, x1: cx + b.w / 2 / k, y1: cy + b.h / 2 / k }
    }).concat(captionZones(model.city, layers, k)),
  }
  const placed = placeLabels(inputs, obstacles, { cullAbove: 40, passes: 2 })
  const crowded = labelsTouching(placed, obstacles, 1 / k)
  const out: OverviewLabel[] = []
  for (const s of candidates) {
    const p = placed.get(s.id)
    if (!p) continue
    const { x, y } = s.coord
    const box = { x0: (p.box.x0 - x) * k, y0: (p.box.y0 - y) * k, x1: (p.box.x1 - x) * k, y1: (p.box.y1 - y) * k }
    out.push({ id: s.id, lines: s.lines.join(' '), text: s.name, dx: (p.tx - x) * k, dy: (p.cnY - y) * k, anchor: p.anchor, box, halo: crowded.has(s.id) })
  }
  return out
}
