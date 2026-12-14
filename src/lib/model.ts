/**
 * The network as the app uses it: stations and lines by id, each route as an ordered run of
 * stops on its drawn track, and the steps between stops, through services included.
 */
import type { CityNetwork, Line, LoreEntry, Station } from '../types/network'
import { Polyline, emptyBox, flattenPath, growBox, type Box, type Pt } from './path'

/** An ordered run of stations along one drawn route (a line's trunk or one of its branches). */
export interface Sequence {
  key: string
  lineId: string
  branchName?: string
  stationIds: string[]
  poly: Polyline
  /** Arc length along `poly` for each station. */
  at: number[]
}

export interface ThroughLink {
  a: string
  b: string
  lineA: string
  lineB: string
  description?: string
}

export interface WalkLink {
  from: string
  lineId: string
  to?: string
  meters?: number
}

export interface Terminal {
  lineId: string
  stationId: string
  /** Outward unit direction, snapped to 45°. */
  dir: Pt
}

/** A cluster of lines drawn as a schematic inset (trams, people movers) rather than in place. */
export interface InsetGroup {
  key: string
  lineIds: string[]
  title: string
}

export interface NetworkModel {
  city: CityNetwork
  lines: Line[]
  lineById: Map<string, Line>
  stations: Station[]
  stationById: Map<string, Station>
  sequences: Sequence[]
  sequencesByLine: Map<string, Sequence[]>
  drawn: Map<string, Polyline[]>
  bounds: Box
  insets: InsetGroup[]
  insetOf: Map<string, string>
  outOfGate: [string, string][]
  through: ThroughLink[]
  walking: WalkLink[]
  terminals: Terminal[]
  lore: Map<string, LoreEntry>
}

export interface Step {
  id: string
  lineId: string
  seqKey?: string
}

const warn = (...args: unknown[]) => {
  if (import.meta.env?.DEV) console.warn('[metro-lore]', ...args)
}

function joinSubpaths(subpaths: Pt[][]): Pt[] {
  const pts: Pt[] = []
  for (const sub of subpaths) {
    const last = pts[pts.length - 1]
    const first = sub[0]
    pts.push(...(last && first && Math.hypot(last.x - first.x, last.y - first.y) < 0.75 ? sub.slice(1) : sub))
  }
  return pts
}

function buildSequence(key: string, lineId: string, stationIds: string[], d: string, stations: Map<string, Station>, branchName?: string): Sequence | null {
  const coords = stationIds.map((id) => stations.get(id)!.coord)
  let pts = joinSubpaths(flattenPath(d))
  if (pts.length < 2) pts = coords.map((c) => ({ ...c }))
  if (pts.length < 2) return null
  let poly = new Polyline(pts)
  const first = coords[0]!
  const head = poly.pts[0]!
  const tail = poly.pts[poly.pts.length - 1]!
  if (stationIds.length > 1 && Math.hypot(first.x - tail.x, first.y - tail.y) < Math.hypot(first.x - head.x, first.y - head.y)) {
    poly = new Polyline([...poly.pts].reverse())
  }
  const at: number[] = []
  let from = 0
  for (const [i, c] of coords.entries()) {
    const hit = poly.project(c, from)
    if (hit.dist > 6) warn(`${stationIds[i]} sits ${hit.dist.toFixed(1)} units off ${key}`)
    at.push(hit.len)
    from = hit.len
  }
  return { key, lineId, branchName, stationIds, poly, at }
}

function snapDir(dx: number, dy: number): Pt {
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  return { x: Math.round(Math.cos(angle) * 1e6) / 1e6, y: Math.round(Math.sin(angle) * 1e6) / 1e6 }
}

/** Station id → readable name, also for ids that only exist in lore ("sz-湖贝" for "sz-湖贝-2"). */
function nameFromId(id: string, stations: Map<string, Station>): string {
  return stations.get(id)?.name ?? id.replace(/^[a-z]+-/i, '').split('-')[0]!
}

export function buildModel(city: CityNetwork, loreEntries: LoreEntry[] = []): NetworkModel {
  const stationById = new Map<string, Station>()
  for (const s of city.stations ?? []) {
    if (stationById.has(s.id)) warn(`duplicate station ${s.id}`)
    else stationById.set(s.id, s)
  }
  const stations = [...stationById.values()]

  const lines: Line[] = []
  for (const raw of city.lines ?? []) {
    const known = (ids: string[] = []) =>
      ids.filter((id) => {
        if (!stationById.has(id)) warn(`${raw.id} lists unknown station ${id}`)
        return stationById.has(id)
      })
    lines.push({
      ...raw,
      stationIds: known(raw.stationIds),
      branches: raw.branches?.map((b) => ({ ...b, stationIds: known(b.stationIds) })),
    })
  }
  const lineById = new Map(lines.map((l) => [l.id, l]))

  const drawn = new Map<string, Polyline[]>()
  const sequences: Sequence[] = []
  const sequencesByLine = new Map<string, Sequence[]>()
  const bounds = emptyBox()

  for (const line of lines) {
    const polys = [line.path, line.unopenedPath, ...(line.branches ?? []).map((b) => b.path)]
      .filter((d): d is string => !!d)
      .flatMap((d) => flattenPath(d).map((pts) => new Polyline(pts)))
    drawn.set(line.id, polys)
    for (const p of polys) for (const pt of p.pts) growBox(bounds, pt.x, pt.y)

    const seqs: Sequence[] = []
    if (line.stationIds.length) {
      const trunk = buildSequence(line.id, line.id, line.stationIds, [line.path, line.unopenedPath ?? ''].join(' '), stationById)
      if (trunk) seqs.push(trunk)
    }
    line.branches?.forEach((b, i) => {
      if (b.stationIds.length < 2) return
      const seq = buildSequence(`${line.id}#${i}`, line.id, b.stationIds, b.path, stationById, b.name)
      if (seq) seqs.push(seq)
    })
    sequences.push(...seqs)
    sequencesByLine.set(line.id, seqs)
  }
  for (const s of stations) growBox(bounds, s.coord.x, s.coord.y)

  // Connected components: lines that share a station, an out-of-gate transfer or a through service.
  const parent = new Map(lines.map((l) => [l.id, l.id]))
  const find = (id: string): string => {
    let r = id
    while (parent.get(r) !== r) r = parent.get(r)!
    parent.set(id, r)
    return r
  }
  const union = (a?: string, b?: string) => {
    if (a && b && parent.has(a) && parent.has(b)) parent.set(find(a), find(b))
  }
  for (const s of stations) for (let i = 1; i < s.lines.length; i++) union(s.lines[0], s.lines[i])

  const outOfGate = (city.outOfGateTransfers ?? []).filter(
    (pair): pair is [string, string] => pair.length === 2 && pair.every((id) => stationById.has(id)),
  )
  for (const [a, b] of outOfGate) union(stationById.get(a)!.lines[0], stationById.get(b)!.lines[0])

  const through: ThroughLink[] = []
  for (const t of city.throughServices ?? []) {
    const [a, b] = t.stationIds
    const [l1, l2] = t.lines
    if (!a || !b || !l1 || !l2 || !stationById.has(a) || !stationById.has(b)) continue
    const aOn1 = stationById.get(a)!.lines.includes(l1)
    through.push({ a, b, lineA: aOn1 ? l1 : l2, lineB: aOn1 ? l2 : l1, description: t.description })
    union(l1, l2)
  }

  const groups = new Map<string, string[]>()
  for (const l of lines) groups.set(find(l.id), [...(groups.get(find(l.id)) ?? []), l.id])
  const insets: InsetGroup[] = []
  const insetOf = new Map<string, string>()
  for (const [key, ids] of groups) {
    if (ids.every((id) => lineById.get(id)!.kind !== 'metro')) {
      insets.push({ key, lineIds: ids, title: ids.map((id) => lineById.get(id)!.name).join(' · ') })
      for (const id of ids) insetOf.set(id, key)
    }
  }

  const walking: WalkLink[] = []
  for (const w of city.walkingConnections ?? []) {
    if (!stationById.has(w.stationId)) continue
    const to = w.station
      ? stations.find((s) => s.name === w.station && s.lines.includes(w.lineId))?.id
      : undefined
    walking.push({ from: w.stationId, lineId: w.lineId, to, meters: w.approxMeters })
  }

  const terminals: Terminal[] = []
  for (const seq of sequences) {
    if (insetOf.has(seq.lineId)) continue
    const isBranch = seq.key !== seq.lineId
    const ends: [number, number, number][] = isBranch ? [[seq.stationIds.length - 1, seq.poly.length, -1]] : [[0, 0, 1], [seq.stationIds.length - 1, seq.poly.length, -1]]
    for (const [index, len, inward] of ends) {
      const p = seq.poly.pointAt(len)
      const q = seq.poly.pointAt(len + inward * Math.min(16, seq.poly.length / 2))
      terminals.push({ lineId: seq.lineId, stationId: seq.stationIds[index]!, dir: snapDir(p.x - q.x, p.y - q.y) })
    }
  }

  // Lore: exact station id first, then any entry for a same-named station
  // (out-of-gate pairs such as 湖贝 and inset stops share one story).
  const loreById = new Map<string, LoreEntry>()
  const loreByName = new Map<string, LoreEntry>()
  for (const entry of loreEntries) {
    if (!entry?.stationId) continue
    loreById.set(entry.stationId, entry)
    const name = nameFromId(entry.stationId, stationById)
    if (!loreByName.has(name)) loreByName.set(name, entry)
    if (!stationById.has(entry.stationId) && !stations.some((s) => s.name === name)) warn(`lore for unknown station ${entry.stationId}`)
  }
  const lore = new Map<string, LoreEntry>()
  for (const s of stations) {
    const entry = loreById.get(s.id) ?? loreByName.get(s.name)
    if (entry) lore.set(s.id, entry)
  }

  return {
    city,
    lines,
    lineById,
    stations,
    stationById,
    sequences,
    sequencesByLine,
    drawn,
    bounds,
    insets,
    insetOf,
    outOfGate,
    through,
    walking,
    terminals,
    lore,
  }
}

/** The sequence of `lineId` that contains `stationId`, preferring `prefer` at junctions. */
export function sequenceOf(m: NetworkModel, stationId: string, lineId: string, prefer?: string): Sequence | undefined {
  const seqs = (m.sequencesByLine.get(lineId) ?? []).filter((s) => s.stationIds.includes(stationId))
  return seqs.find((s) => s.key === prefer) ?? seqs[0]
}

/** Neighbouring stop along a line, continuing across through-services at the ends. */
export function stepFrom(m: NetworkModel, stationId: string, lineId: string, dir: 1 | -1, prefer?: string): Step | null {
  const seqs = (m.sequencesByLine.get(lineId) ?? []).filter((s) => s.stationIds.includes(stationId))
  seqs.sort((a, b) => (a.key === prefer ? -1 : b.key === prefer ? 1 : 0))
  for (const seq of seqs) {
    const j = seq.stationIds.indexOf(stationId) + dir
    if (j >= 0 && j < seq.stationIds.length) return { id: seq.stationIds[j]!, lineId, seqKey: seq.key }
  }
  for (const t of m.through) {
    if (dir === 1 && t.a === stationId && t.lineA === lineId) return { id: t.b, lineId: t.lineB }
    if (dir === -1 && t.b === stationId && t.lineB === lineId) return { id: t.a, lineId: t.lineA }
  }
  return null
}

/** Geometry the tour marker travels along between two stops. */
export function tourPath(m: NetworkModel, from: string, to: string, lineId: string): { poly: Polyline; a: number; b: number } | null {
  for (const seq of m.sequencesByLine.get(lineId) ?? []) {
    const i = seq.stationIds.indexOf(from)
    const j = seq.stationIds.indexOf(to)
    if (i >= 0 && j >= 0) return { poly: seq.poly, a: seq.at[i]!, b: seq.at[j]! }
  }
  const a = m.stationById.get(from)
  const b = m.stationById.get(to)
  if (!a || !b) return null
  const poly = new Polyline([a.coord, b.coord])
  return { poly, a: 0, b: poly.length }
}

/** Closest stations with lore along the same line, in both directions. */
export function nearestLore(m: NetworkModel, stationId: string, lineId: string, prefer?: string) {
  const seq = sequenceOf(m, stationId, lineId, prefer)
  if (!seq) return {}
  const i = seq.stationIds.indexOf(stationId)
  const find = (dir: 1 | -1) => {
    for (let j = i + dir, hops = 1; j >= 0 && j < seq.stationIds.length; j += dir, hops++) {
      if (m.lore.has(seq.stationIds[j]!)) return { id: seq.stationIds[j]!, hops }
    }
    return undefined
  }
  return { prev: find(-1), next: find(1) }
}

export function isTerminal(m: NetworkModel, stationId: string): boolean {
  return m.terminals.some((t) => t.stationId === stationId)
}
