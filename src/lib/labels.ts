/**
 * Greedy-then-refine station label placement.
 *
 * Each label tries eight positions around its station, on three rings, and pays
 * for the track running underneath it, other stations and other labels. Labels
 * are placed in priority order, then every label is re-placed against the final
 * layout a few times so early choices do not lock later ones into collisions.
 */
import { boxesOverlap, clipLength, overlapArea, type Box, type Pt } from './path'

export type Dir = 'E' | 'W' | 'N' | 'S' | 'NE' | 'NW' | 'SE' | 'SW'
export type Anchor = 'start' | 'middle' | 'end'

export interface LabelInput {
  id: string
  x: number
  y: number
  /** Marker radius the label keeps clear of. */
  r: number
  cn: string
  en: string[]
  fsCn: number
  fsEn: number
  wCn: number
  wEn: number
  /** Lower is placed first. */
  priority: number
  /** Previous station along a line: sharing its side reads as one tidy run. */
  prev?: string
  avoid?: Dir[]
}

export interface Placement {
  id: string
  dir: Dir
  anchor: Anchor
  /** Text x for the given anchor. */
  tx: number
  cnY: number
  enY: number[]
  box: Box
  cost: number
  /** Candidate ring the spot came from (0 hugs the marker). */
  ring: number
}

type Candidate = Omit<Placement, 'id' | 'cost' | 'ring'>

export interface Obstacles {
  /** Track segments, already inflated by half their stroke width via `pad`. */
  segments: { a: Pt; b: Pt; owner: string; pad: number }[]
  markers: { id: string; x: number; y: number; r: number }[]
  /** Hard keep-out areas (inset frames, captions). */
  zones?: Box[]
  canvas?: Box
}

export interface PlaceOptions {
  /** Drop labels whose best spot still costs this much (used for the sparse overview layer). */
  cullAbove?: number
  passes?: number
}

const DIRS: Dir[] = ['E', 'W', 'N', 'S', 'NE', 'NW', 'SE', 'SW']
const BASE: Record<Dir, number> = { E: 0, W: 0.45, N: 0.9, S: 1.15, NE: 2.2, SE: 2.4, NW: 2.6, SW: 2.8 }
const GAP = 2.6
/** Extra distance and cost of each looser ring of candidates. */
const RINGS = [
  { push: 0, cost: 0 },
  { push: 6, cost: 3.2 },
  { push: 13, cost: 9 },
]
/** A track under a label: a fixed charge per line plus its length inside the box. */
/** Bonus for sharing the previous station's side, so runs of labels line up. */
const CONSISTENCY = 0.85
const COST_TRACK = 12
const COST_TRACK_LEN = 1.1
const COST_MARKER = 42
const COST_LABEL = 110
const COST_ZONE = 60
const COST_CANVAS = 18
/** Labels still costing this much after refinement try to trade spots with a neighbour. */
const EJECT_ABOVE = 20

class Grid<T> {
  private cells = new Map<number, Set<T>>()
  constructor(private size = 48) {}
  private keys(b: Box): number[] {
    const out: number[] = []
    const gx0 = Math.floor(b.x0 / this.size)
    const gx1 = Math.floor(b.x1 / this.size)
    const gy0 = Math.floor(b.y0 / this.size)
    const gy1 = Math.floor(b.y1 / this.size)
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) out.push(gx * 100003 + gy)
    return out
  }
  insert(b: Box, item: T) {
    for (const k of this.keys(b)) {
      let cell = this.cells.get(k)
      if (!cell) this.cells.set(k, (cell = new Set()))
      cell.add(item)
    }
  }
  remove(b: Box, item: T) {
    for (const k of this.keys(b)) this.cells.get(k)?.delete(item)
  }
  query(b: Box): Set<T> {
    const out = new Set<T>()
    for (const k of this.keys(b)) for (const item of this.cells.get(k) ?? []) out.add(item)
    return out
  }
}

export function layoutCandidate(L: LabelInput, dir: Dir, push = 0): Candidate {
  const g = L.r + GAP + push
  const d = g * 0.74
  const hCn = L.fsCn
  const lineEn = L.fsEn * 1.2
  const hEn = L.en.length ? 1.4 + L.en.length * lineEn : 0
  const h = hCn + hEn
  const w = Math.max(L.wCn, L.wEn)
  let x0: number
  let y0: number
  let anchor: Anchor
  switch (dir) {
    case 'E':
      ;[x0, y0, anchor] = [L.x + g, L.y - hCn / 2, 'start']
      break
    case 'W':
      ;[x0, y0, anchor] = [L.x - g - w, L.y - hCn / 2, 'end']
      break
    case 'N':
      ;[x0, y0, anchor] = [L.x - w / 2, L.y - g - h, 'middle']
      break
    case 'S':
      ;[x0, y0, anchor] = [L.x - w / 2, L.y + g, 'middle']
      break
    case 'NE':
      ;[x0, y0, anchor] = [L.x + d, L.y - d - h, 'start']
      break
    case 'NW':
      ;[x0, y0, anchor] = [L.x - d - w, L.y - d - h, 'end']
      break
    case 'SE':
      ;[x0, y0, anchor] = [L.x + d, L.y + d, 'start']
      break
    case 'SW':
      ;[x0, y0, anchor] = [L.x - d - w, L.y + d, 'end']
      break
  }
  const box = { x0, y0, x1: x0 + w, y1: y0 + h }
  const tx = anchor === 'start' ? x0 : anchor === 'end' ? x0 + w : x0 + w / 2
  return {
    dir,
    anchor,
    tx,
    cnY: y0 + hCn * 0.86,
    enY: L.en.map((_, i) => y0 + hCn + 1.4 + i * lineEn + L.fsEn * 0.86),
    box,
  }
}

export function placeLabels(inputs: LabelInput[], obstacles: Obstacles, options: PlaceOptions = {}): Map<string, Placement> {
  const { cullAbove = Infinity, passes = 3 } = options
  const cull = isFinite(cullAbove)
  const segGrid = new Grid<number>()
  obstacles.segments.forEach((s, i) =>
    segGrid.insert(
      { x0: Math.min(s.a.x, s.b.x) - s.pad, y0: Math.min(s.a.y, s.b.y) - s.pad, x1: Math.max(s.a.x, s.b.x) + s.pad, y1: Math.max(s.a.y, s.b.y) + s.pad },
      i,
    ),
  )
  const markerGrid = new Grid<number>()
  obstacles.markers.forEach((m, i) => markerGrid.insert({ x0: m.x - m.r, y0: m.y - m.r, x1: m.x + m.r, y1: m.y + m.r }, i))
  const labelGrid = new Grid<string>()
  const placed = new Map<string, Placement>()

  /** Overlap charge between two label boxes (the second one padded). */
  const pairCost = (box: Box, o: Box) => {
    const area = overlapArea(box, { x0: o.x0 - 1.5, y0: o.y0 - 1, x1: o.x1 + 1.5, y1: o.y1 + 1 })
    return area > 0 ? COST_LABEL + area * 0.4 : 0
  }

  /** Everything a spot costs except overlap with other labels. */
  const own = (L: LabelInput, c: Candidate, ring: number) => {
    let cost = BASE[c.dir] + RINGS[ring]!.cost
    if (L.avoid?.includes(c.dir)) cost += 40
    const prev = L.prev ? placed.get(L.prev) : undefined
    if (prev && prev.dir === c.dir) cost -= CONSISTENCY
    const box = c.box
    const under = new Map<string, number>()
    for (const i of segGrid.query(box)) {
      const s = obstacles.segments[i]!
      const len = clipLength(s.a, s.b, { x0: box.x0 - s.pad, y0: box.y0 - s.pad, x1: box.x1 + s.pad, y1: box.y1 + s.pad })
      if (len > 0) under.set(s.owner, (under.get(s.owner) ?? 0) + len)
    }
    for (const len of under.values()) cost += COST_TRACK + len * COST_TRACK_LEN
    for (const i of markerGrid.query(box)) {
      const m = obstacles.markers[i]!
      if (m.id === L.id) continue
      const pad = m.r + 1
      if (boxesOverlap(box, { x0: m.x - pad, y0: m.y - pad, x1: m.x + pad, y1: m.y + pad })) cost += COST_MARKER
    }
    for (const z of obstacles.zones ?? []) if (boxesOverlap(box, z)) cost += COST_ZONE
    const cv = obstacles.canvas
    if (cv && (box.x0 < cv.x0 || box.y0 < cv.y0 || box.x1 > cv.x1 || box.y1 > cv.y1)) cost += COST_CANVAS
    return cost
  }

  /** Labels a box would collide with, and what that costs. */
  const clashes = (id: string, box: Box) => {
    let cost = 0
    const ids: string[] = []
    for (const other of labelGrid.query(box)) {
      const o = other === id ? undefined : placed.get(other)
      const c = o ? pairCost(box, o.box) : 0
      if (c > 0) {
        cost += c
        ids.push(other)
      }
    }
    return { cost, ids }
  }

  const score = (L: LabelInput, c: Candidate, ring: number) => own(L, c, ring) + clashes(L.id, c.box).cost

  const best = (L: LabelInput): Placement => {
    let winner: Placement | null = null
    for (let r = 0; r < RINGS.length; r++) {
      const ring = RINGS[r]!
      for (const dir of DIRS) {
        const c = layoutCandidate(L, dir, ring.push)
        const cost = score(L, c, r)
        if (!winner || cost < winner.cost) winner = { id: L.id, cost, ring: r, ...c }
      }
      // Nothing further out can beat a spot that is already cheaper than the next ring's floor.
      const next = RINGS[r + 1]
      if (!next || winner!.cost <= next.cost - CONSISTENCY) break
    }
    return winner!
  }

  const commit = (p: Placement) => {
    placed.set(p.id, p)
    labelGrid.insert(p.box, p.id)
  }
  const lift = (id: string) => {
    const p = placed.get(id)
    if (!p) return
    labelGrid.remove(p.box, id)
    placed.delete(id)
  }

  const order = [...inputs].sort((a, b) => a.priority - b.priority)
  for (const L of order) {
    const p = best(L)
    if (p.cost >= cullAbove) continue
    commit(p)
  }
  for (let pass = 1; pass < passes; pass++) {
    for (const L of order) {
      if (!placed.has(L.id) && cull) continue
      lift(L.id)
      const p = best(L)
      if (p.cost >= cullAbove) continue
      commit(p)
    }
  }
  if (!cull) eject(order)
  return placed

  /**
   * A label still sitting on a track or a marker may take a clean spot from up to two
   * neighbouring labels, if they can move somewhere that leaves the whole group cheaper.
   */
  function eject(labels: LabelInput[]) {
    const byId = new Map(labels.map((L) => [L.id, L]))
    // Cost of a group as it stands: own costs, clashes with outsiders, clashes inside once.
    const energy = (ids: string[]) => {
      let e = 0
      ids.forEach((id, i) => {
        const p = placed.get(id)
        if (!p) return
        e += own(byId.get(id)!, p, p.ring)
        for (const other of clashes(id, p.box).ids) {
          const j = ids.indexOf(other)
          if (j < 0 || j > i) e += pairCost(p.box, placed.get(other)!.box)
        }
      })
      return e
    }
    const restore = (saved: Placement[]) => {
      for (const p of saved) lift(p.id)
      for (const p of saved) commit(p)
    }
    for (const L of labels) {
      const cur = placed.get(L.id)
      if (!cur || cur.cost < EJECT_ABOVE) continue
      let plan: { gain: number; spot: Placement; blockers: string[] } | null = null
      for (let r = 0; r < RINGS.length; r++) {
        for (const dir of DIRS) {
          const c = layoutCandidate(L, dir, RINGS[r]!.push)
          const blockers = clashes(L.id, c.box).ids
          if (!blockers.length || blockers.length > 2 || own(L, c, r) >= cur.cost) continue
          const group = [L.id, ...blockers]
          const saved = group.map((id) => placed.get(id)!)
          const before = energy(group)
          lift(L.id)
          const spot: Placement = { id: L.id, cost: 0, ring: r, ...c }
          commit(spot)
          for (const id of blockers) {
            lift(id)
            commit(best(byId.get(id)!))
          }
          const gain = before - energy(group)
          if (gain > 1 && (!plan || gain > plan.gain)) plan = { gain, spot, blockers }
          restore(saved)
        }
      }
      if (!plan) continue
      lift(L.id)
      commit(plan.spot)
      for (const id of plan.blockers) {
        lift(id)
        commit(best(byId.get(id)!))
      }
      // Record honest costs for everyone involved.
      for (const id of [L.id, ...plan.blockers]) {
        const p = placed.get(id)!
        lift(id)
        commit({ ...p, cost: score(byId.get(id)!, p, p.ring) })
      }
    }
  }
}

/**
 * Labels whose box, grown by `margin`, touches a track, another station's marker or
 * another label. Only these need a halo; the rest sit on bare paper.
 */
export function labelsTouching(placed: Map<string, Placement>, obstacles: Obstacles, margin: number): Set<string> {
  const segGrid = new Grid<number>()
  obstacles.segments.forEach((s, i) =>
    segGrid.insert(
      { x0: Math.min(s.a.x, s.b.x) - s.pad, y0: Math.min(s.a.y, s.b.y) - s.pad, x1: Math.max(s.a.x, s.b.x) + s.pad, y1: Math.max(s.a.y, s.b.y) + s.pad },
      i,
    ),
  )
  const markerGrid = new Grid<number>()
  obstacles.markers.forEach((m, i) => markerGrid.insert({ x0: m.x - m.r, y0: m.y - m.r, x1: m.x + m.r, y1: m.y + m.r }, i))
  const labelGrid = new Grid<string>()
  for (const p of placed.values()) labelGrid.insert(p.box, p.id)

  const out = new Set<string>()
  for (const p of placed.values()) {
    const b = { x0: p.box.x0 - margin, y0: p.box.y0 - margin, x1: p.box.x1 + margin, y1: p.box.y1 + margin }
    const touches =
      [...segGrid.query(b)].some((i) => {
        const s = obstacles.segments[i]!
        return clipLength(s.a, s.b, { x0: b.x0 - s.pad, y0: b.y0 - s.pad, x1: b.x1 + s.pad, y1: b.y1 + s.pad }) > 0
      }) ||
      [...markerGrid.query(b)].some((i) => {
        const m = obstacles.markers[i]!
        return m.id !== p.id && boxesOverlap(b, { x0: m.x - m.r, y0: m.y - m.r, x1: m.x + m.r, y1: m.y + m.r })
      }) ||
      [...labelGrid.query(b)].some((id) => id !== p.id && boxesOverlap(b, placed.get(id)!.box))
    if (touches) out.add(p.id)
  }
  return out
}

/** Wrap long English names onto two lines at the space nearest the middle. */
export function wrapEnglish(text: string | undefined, max = 17): string[] {
  if (!text) return []
  if (text.length <= max) return [text]
  const mid = text.length / 2
  let cut = -1
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ' && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i
  }
  if (cut < 0) return [text]
  return [text.slice(0, cut), text.slice(cut + 1)]
}
