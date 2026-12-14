/** Lay out the road atlas after the railway, giving every station, name and badge first choice. */
import { Polyline, boxesOverlap, emptyBox, flattenPath, growBox, type Box, type Pt } from '../../lib/path'
import type { DistrictOverlay, Road } from '../../types/network'
import { LOD_ENGLISH, LOD_LABELS, type OverviewLabel, type Scene } from './scene'

/** Lay out at the smallest scale in a band, so a pan never moves a caption. */
export const roadZoom = (k: number) => [3.5, 2.5, LOD_ENGLISH, 1.22, LOD_LABELS, 0.65, 0.46, 0.32, 0.27].find((z) => z <= k) ?? 0

/** The overview keeps only the trunk roads. Small streets would merge into a solid tint. */
export const visibleFrom = { motorway: 0, express: 0.27, arterial: 0.65 }

/** Keep both ends of a broken corridor apart, e.g. the two Shenzhen stretches of the outer ring. */
export function roadAtlas(roads: Road[]) {
  const bounds = emptyBox()
  const routes = roads.map((road) => {
    const parts = flattenPath(road.path).map((points) => {
      for (const p of points) growBox(bounds, p.x, p.y)
      const line = new Polyline(points)
      const projection = line.project(road.label)
      const centre = projection.dist < 1 ? projection.len : line.length / 2
      return { line, centre }
    })
    return { road, parts }
  })
  return { bounds, routes }
}
export type RoadAtlas = ReturnType<typeof roadAtlas>

export interface RoadMark extends Pt {
  text: string
  angle: number
  road: Road
  shieldWidth?: number
}

/** Centred rectangle in map coordinates. */
function rect(x: number, y: number, rx: number, ry = rx): Box {
  return { x0: x - rx, x1: x + rx, y0: y - ry, y1: y + ry }
}

/** Local buckets keep a close-up search independent of the total number of names on the map. */
function obstacles() {
  const cells = new Map<number, Box[]>()
  const visit = (b: Box, write: boolean) => {
    for (let i = Math.floor(b.x0 / 64); i <= Math.floor(b.x1 / 64); i++) {
      for (let j = Math.floor(b.y0 / 64); j <= Math.floor(b.y1 / 64); j++) {
        const id = i + j * 65536
        const row = cells.get(id)
        if (write) {
          if (row) row.push(b)
          else cells.set(id, [b])
        } else if (row?.some((item) => boxesOverlap(b, item))) return true
      }
    }
    return false
  }
  return { add: (b: Box) => visit(b, true), blocked: (b: Box) => visit(b, false) }
}

/** Keep text clear of both the moving overview names and the large, fixed bilingual ones. */
function railSpace(scene: Scene, k: number, hubs: OverviewLabel[], districts?: DistrictOverlay) {
  const space = obstacles()
  for (const s of scene.stations) space.add(rect(s.x, s.y, s.r + 2 / k))
  for (const { a, b, half } of scene.tracks) {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 10))
    const dx = (b.x - a.x) / n, dy = (b.y - a.y) / n
    for (let i = 0.5; i < n; i++) {
      space.add(rect(a.x + dx * i, a.y + dy * i, half + Math.abs(dx) / 2, half + Math.abs(dy) / 2))
    }
  }
  for (const b of scene.badges) space.add(rect(b.x + b.ox / k, b.y + b.oy / k, b.w / (2 * k), b.h / (2 * k)))
  for (const r of districts?.regions ?? []) space.add(rect(r.label.x, r.label.y, (r.name.length * 9 + 5) / k, 13 / k))
  for (const f of scene.frames) space.add(f.box)
  if (k >= LOD_LABELS) {
    for (const l of scene.labels) space.add(l.p.box)
  } else {
    for (const { id, box } of hubs) {
      const s = scene.stationById.get(id)!
      space.add({ x0: s.x + box.x0 / k, x1: s.x + box.x1 / k, y0: s.y + box.y0 / k, y1: s.y + box.y1 / k })
    }
  }
  return space
}

/** Prefer one clear number per route, then names and occasional repeats along long stretches. */
export function roadMarks(atlas: RoadAtlas, k: number, scene: Scene, hubs: OverviewLabel[], districts?: DistrictOverlay) {
  const marks: RoadMark[] = []
  if (!k) return marks
  const { add, blocked } = railSpace(scene, k, hubs, districts)
  const minimumGap = k < 0.46 ? 96 : 62
  // Shields stay upright. Names follow straight portions in the natural reading direction.
  for (const shield of [true, false]) for (const { road, parts } of atlas.routes) {
    if (shield ? !road.code : k < (road.kind === 'motorway' ? 0.46 : road.kind === 'express' ? 0.65 : LOD_LABELS)) continue
    const text = shield ? road.code! : road.name.split('（')[0]!
    const width = shield ? text.length * 6.6 + 10 : text.length * 12 + 2
    const margin = (shield ? 10 : width / 2) / k
    for (const { line, centre } of parts) {
      if (line.length < margin * 2) continue
      const step = 13 / k
      const count = Math.max(1, Math.floor(line.length * k / (shield ? 370 : 320)))
      const first = Math.max(margin, Math.min(line.length - margin, centre))
      let placed = 0
      for (let i = 0; i <= 2 * line.length / step && placed < count; i++) {
        const d = first + Math.ceil(i / 2) * (i % 2 ? -step : step)
        if (d < margin || d > line.length - margin) continue
        const { x, y, angle } = line.pointAt(d)
        if (blocked(rect(x, y, 8 / k))) continue
        if (marks.some((m) => Math.hypot(m.x - x, m.y - y) * k < (m.text === text ? 245 : minimumGap))) continue
        const boxes: Box[] = []
        if (shield) boxes.push(rect(x, y, (width / 2 + 3) / k, 10 / k))
        else {
          const a = line.pointAt(d - margin), b = line.pointAt(d + margin)
          if (Math.hypot(b.x - a.x, b.y - a.y) < margin * 1.985) continue
          for (let j = 0; j < text.length; j++) {
            const offset = (j - (text.length - 1) / 2) * 12 / k
            boxes.push(rect(x + offset * Math.cos(angle), y + offset * Math.sin(angle), 8 / k))
          }
        }
        if (boxes.some(blocked)) continue
        boxes.forEach(add)
        const degrees = Math.round(angle * 180 / Math.PI)
        marks.push({ x, y, text, road, angle: shield ? 0 : ((degrees + 269) % 180) - 89, shieldWidth: shield ? width : undefined })
        placed++
      }
    }
  }
  return marks
}
