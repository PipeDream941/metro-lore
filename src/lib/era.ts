/**
 * The 年代 view: which stretches of track were running at the end of each year.
 * Pure and DOM-free; geometry comes from the network model's drawn sequences.
 */
import type { CityEras, EraLine, EraMilestone, EraSource } from '../types/era'
import type { Line } from '../types/network'
import type { NetworkModel } from './model'
import { emptyBox, growBox, Polyline, type Box, type Pt } from './path'

/** A station the stretch opens, and how far along the stroke (0–1) it sits. */
export interface EraStop {
  id: string
  at: number
}

export interface EraStretch {
  id: string
  lineId: string
  color: string
  /** Stroke width in map units, matching the main map. */
  lw: number
  year: number
  opened: string
  /** Track in drawing order: it grows out of the end that touches older track. */
  poly: Polyline
  d: string
  /** How long the stroke takes to draw, ms. */
  dur: number
  /** Every station along the stretch, in drawing order. */
  stationIds: string[]
  /** Stations this stretch opened (the shared end with older track excluded). */
  stops: EraStop[]
  /** Names of the two ends in the order the data gives them. */
  fromName: string
  toName: string
  /** Count the sources state; tests hold it against the network's station order. */
  stated: number
  sources: string[]
  note?: string
}

export interface EraLineModel {
  line: Line
  data: EraLine
  stretches: EraStretch[]
  /** Stations along the line's trunk, in network order. */
  stationIds: string[]
}

export interface EraModel {
  data: CityEras
  start: number
  end: number
  /** Year of the data check: that year reads 至今 rather than 年底. */
  asOfYear: number
  lines: EraLineModel[]
  stretches: EraStretch[]
  /** The stretch that first opened each covered station. */
  openedBy: Map<string, EraStretch>
  /** Today's name of every covered station. */
  names: Map<string, string>
  sources: Map<string, EraSource>
  eventYears: Map<number, EraStretch[]>
  /** Lines of the city with no sourced stretches. */
  missing: Line[]
  /** True only when the data claims the whole network and no line is missing. */
  network: boolean
  scopeLabel: string
  bounds: Box
}

export interface EraYearState {
  year: number
  open: EraStretch[]
  fresh: EraStretch[]
  stations: Set<string>
  freshStations: Set<string>
  /** Stations at the ends of each covered line's open track. */
  ends: Set<string>
  bounds: Box
}

const warn = (...args: unknown[]) => {
  if (import.meta.env?.DEV) console.warn('[metro-lore:era]', ...args)
}

export const yearOf = (date: string) => Number(date.slice(0, 4))

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/** The part of a polyline between two arc lengths, as points in that direction. */
export function slicePolyline(poly: Polyline, from: number, to: number): Pt[] {
  const a = clamp(Math.min(from, to), 0, poly.length)
  const b = clamp(Math.max(from, to), 0, poly.length)
  const pts: Pt[] = [poly.pointAt(a)]
  for (let i = 0; i < poly.pts.length; i++) {
    const c = poly.cum[i]!
    if (c > a + 1e-6 && c < b - 1e-6) pts.push(poly.pts[i]!)
  }
  pts.push(poly.pointAt(b))
  const clean = pts.map(({ x, y }) => ({ x, y }))
  return from <= to ? clean : clean.reverse()
}

const pathOf = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${Math.round(p.x * 10) / 10} ${Math.round(p.y * 10) / 10}`).join(' ')

export function buildEra(model: NetworkModel, data: CityEras): EraModel {
  const [start, end] = data.range
  const sources = new Map(data.sources.map((s) => [s.id, s]))
  const lines: EraLineModel[] = []
  const stretches: EraStretch[] = []
  const openedBy = new Map<string, EraStretch>()

  for (const entry of data.lines) {
    const line = model.lineById.get(entry.lineId)
    if (!line) {
      warn(`unknown line ${entry.lineId}`)
      continue
    }
    const seqs = model.sequencesByLine.get(line.id) ?? []
    const lw = line.kind === 'metro' ? 5.4 : 3.4
    const own: EraStretch[] = []
    const opened = new Set<string>()
    const ordered = [...entry.sections].sort((a, b) => a.opened.localeCompare(b.opened))
    for (const sec of ordered) {
      const seq = seqs.find((s) => s.stationIds.includes(sec.from) && s.stationIds.includes(sec.to))
      if (!seq) {
        warn(`${sec.id}: ${sec.from} and ${sec.to} are not on one route of ${line.id}`)
        continue
      }
      for (const id of sec.sources) if (!sources.has(id)) warn(`${sec.id} cites unknown source ${id}`)
      const i = seq.stationIds.indexOf(sec.from)
      const j = seq.stationIds.indexOf(sec.to)
      // Grow out of the end that already has track; a first stretch draws from `from`.
      const reverse = opened.has(sec.to) && !opened.has(sec.from)
      const [i0, i1] = reverse ? [j, i] : [i, j]
      const a0 = seq.at[i0]!
      const a1 = seq.at[i1]!
      const poly = new Polyline(slicePolyline(seq.poly, a0, a1))
      const span = Math.max(1e-6, Math.abs(a1 - a0))
      const step = i1 >= i0 ? 1 : -1
      const stationIds: string[] = []
      const stops: EraStop[] = []
      for (let k = i0; ; k += step) {
        const id = seq.stationIds[k]!
        stationIds.push(id)
        if (!opened.has(id)) stops.push({ id, at: clamp(Math.abs(seq.at[k]! - a0) / span, 0, 1) })
        if (k === i1) break
      }
      const stretch: EraStretch = {
        id: sec.id,
        lineId: line.id,
        color: line.color,
        lw,
        year: yearOf(sec.opened),
        opened: sec.opened,
        poly,
        d: pathOf(poly.pts),
        dur: Math.round(clamp(700 + poly.length * 1.2, 1000, 2600)),
        stationIds,
        stops,
        fromName: model.stationById.get(sec.from)?.name ?? sec.from,
        toName: model.stationById.get(sec.to)?.name ?? sec.to,
        stated: sec.newStations,
        sources: sec.sources,
        note: sec.note,
      }
      for (const s of stops) {
        opened.add(s.id)
        if (!openedBy.has(s.id)) openedBy.set(s.id, stretch)
      }
      own.push(stretch)
    }
    stretches.push(...own)
    const trunk = seqs.find((s) => s.key === line.id) ?? seqs[0]
    lines.push({ line, data: entry, stretches: own, stationIds: trunk?.stationIds ?? line.stationIds })
  }
  stretches.sort((a, b) => a.opened.localeCompare(b.opened))

  for (const l of data.lines) {
    for (const p of l.phases) for (const m of p.milestones) for (const id of m.sources ?? []) if (!sources.has(id)) warn(`${l.lineId} milestone cites unknown source ${id}`)
  }

  const eventYears = new Map<number, EraStretch[]>()
  for (const s of stretches) eventYears.set(s.year, [...(eventYears.get(s.year) ?? []), s])

  const { missing, network, label: scopeLabel } = scopeOf(model, data)

  let bounds = emptyBox()
  for (const s of stretches) for (const p of s.poly.pts) growBox(bounds, p.x, p.y)
  if (!isFinite(bounds.x0)) bounds = { ...model.bounds }

  const names = new Map<string, string>()
  for (const l of lines) for (const id of l.stationIds) names.set(id, model.stationById.get(id)?.name ?? id)

  return {
    data,
    start,
    end,
    asOfYear: yearOf(data.asOf),
    lines,
    stretches,
    openedBy,
    names,
    sources,
    eventYears,
    missing,
    network,
    scopeLabel,
    bounds,
  }
}

/**
 * How much of the city the data covers. Only a complete, explicitly claimed set
 * of lines may be called the whole network; anything else is named by its lines.
 */
export function scopeOf(model: NetworkModel, data: CityEras) {
  const covered = data.lines.map((l) => model.lineById.get(l.lineId)).filter((l): l is Line => !!l)
  const ids = new Set(covered.map((l) => l.id))
  const missing = model.lines.filter((l) => !ids.has(l.id))
  const network = data.coverage.kind === 'network' && missing.length === 0
  if (data.coverage.kind === 'network' && !network) warn(`coverage claims the whole network but ${missing.length} lines are missing`)
  const named = `${covered.map((l) => l.name.replace(/号线$/, ' 号线')).join('、')}有据预览`
  return { covered, missing, network, label: !network && /全网/.test(data.coverage.label) ? named : data.coverage.label }
}

/** What was running on 31 December of `year`, and what was new that year. */
export function eraAt(era: EraModel, year: number): EraYearState {
  const open = era.stretches.filter((s) => s.year <= year)
  const fresh = open.filter((s) => s.year === year)
  const stations = new Set(open.flatMap((s) => s.stationIds))
  const freshStations = new Set(fresh.flatMap((s) => s.stops.map((p) => p.id)))
  const ends = new Set<string>()
  for (const l of era.lines) {
    const on = l.stationIds.filter((id) => stations.has(id))
    if (on.length) {
      ends.add(on[0]!)
      ends.add(on[on.length - 1]!)
    }
  }
  let bounds = emptyBox()
  for (const s of open) for (const p of s.poly.pts) growBox(bounds, p.x, p.y)
  if (!isFinite(bounds.x0)) bounds = { ...era.bounds }
  return { year, open, fresh, stations, freshStations, ends, bounds }
}

/** Open stretch of one line at a year, as its two end names and station count. */
export function lineExtentAt(l: EraLineModel, state: EraYearState) {
  const on = l.stationIds.filter((id) => state.stations.has(id))
  return { count: on.length, first: on[0], last: on[on.length - 1] }
}

export type MilestoneTime = 'past' | 'now' | 'future' | 'pending'

export function milestoneTime(m: EraMilestone, year: number): MilestoneTime {
  if (!m.date) return 'pending'
  const y = yearOf(m.date)
  return y < year ? 'past' : y === year ? 'now' : 'future'
}

/** 2004.12.28 · 1998.05 · 2005 */
export function dotDate(date: string): string {
  return date.split('-').join('.')
}

/** 12 月 28 日 · 5 月 (no year: shown next to the year itself). */
export function monthDay(date: string): string {
  const [, m, d] = date.split('-')
  if (!m) return ''
  return d ? `${Number(m)} 月 ${Number(d)} 日` : `${Number(m)} 月`
}

