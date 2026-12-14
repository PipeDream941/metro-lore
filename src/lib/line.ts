/** What a line's page says, read off the network: its runs of stops, their transfers, the counts. */
import type { Station } from '../types/network'
import type { NetworkModel } from './model'

/** How a stop connects to another line. */
export type LinkKind = 'transfer' | 'out-of-gate' | 'walk' | 'through'

export interface StopLink {
  lineId: string
  kind: LinkKind
  /** Walking distance, when the map gives one. */
  meters?: number
}

export interface LineStop {
  station: Station
  links: StopLink[]
  /** This line does not stop here yet, though another line may. */
  planned: boolean
  /** The track from the previous stop to this one is not in service yet. */
  plannedTrack: boolean
}

/** The trunk, or one branch starting from the stop where it leaves the trunk. */
export interface LineRun {
  key: string
  branchName?: string
  stops: LineStop[]
}

export interface LineFacts {
  runs: LineRun[]
  first?: Station
  last?: Station
  /** Counts over the whole line, branches included, each stop once. */
  stations: number
  transfers: number
  lore: number
  notes: number
  planned: number
  /** Lines whose trains run on from this one. */
  through: string[]
}

/** A planned platform at an otherwise open station does not yet make an interchange. */
export function serves(model: NetworkModel, station: Station, lineId: string): boolean {
  const line = model.lineById.get(lineId)
  return !!line && station.lines.includes(lineId) && station.status !== 'not-open' && !line.unopenedStationIds?.includes(station.id)
}

/** Only stops already taking passengers can be advertised as today's termini. */
export function serviceEnds(model: NetworkModel, lineId: string) {
  const trunk = model.sequencesByLine.get(lineId)?.[0]
  const stops = trunk?.stationIds.map((id) => model.stationById.get(id)!).filter((s) => serves(model, s, lineId)) ?? []
  return { first: stops[0], last: stops.at(-1) }
}

/** Lines at this stop, including explicit out-of-gate pairs but not nearby stops or through trains. */
export function stationLines(model: NetworkModel, station: Station, current: string): string[] {
  if (!serves(model, station, current)) return [current]
  const lines = new Set(station.lines.filter((id) => serves(model, station, id)))
  for (const [a, b] of model.outOfGate) {
    const other = station.id === a ? b : station.id === b ? a : null
    if (!other) continue
    const paired = model.stationById.get(other)!
    for (const id of paired.lines) if (serves(model, paired, id)) lines.add(id)
  }
  return [...lines]
}

/** Keep different kinds of connection distinct in the line directory. */
function linksAt(model: NetworkModel, s: Station, lineId: string): StopLink[] {
  const links = new Map<string, StopLink>()
  const add = (link: StopLink) => {
    if (link.lineId !== lineId && model.lineById.has(link.lineId) && !links.has(link.lineId)) links.set(link.lineId, link)
  }
  for (const id of stationLines(model, s, lineId)) add({ lineId: id, kind: s.lines.includes(id) ? 'transfer' : 'out-of-gate' })
  for (const t of model.through) {
    if (t.a === s.id && t.lineA === lineId) add({ lineId: t.lineB, kind: 'through' })
    if (t.b === s.id && t.lineB === lineId) add({ lineId: t.lineA, kind: 'through' })
  }
  for (const w of model.walking) {
    if (w.from === s.id) add({ lineId: w.lineId, kind: 'walk', meters: w.meters })
    if (w.to === s.id) for (const id of model.stationById.get(w.from)?.lines ?? []) add({ lineId: id, kind: 'walk', meters: w.meters })
  }
  return [...links.values()]
}

export function lineFacts(model: NetworkModel, lineId: string): LineFacts {
  const line = model.lineById.get(lineId)
  const closed = new Set(line?.unopenedStationIds)
  const runs = (model.sequencesByLine.get(lineId) ?? []).map((seq): LineRun => {
    // Track past the last stop in service is planned; a closed stop before it is just passed by.
    const lastOpen = seq.stationIds.findLastIndex((id) => !closed.has(id))
    return {
      key: seq.key,
      branchName: seq.branchName,
      stops: seq.stationIds.map((id, i) => {
        const station = model.stationById.get(id)!
        return { station, links: linksAt(model, station, lineId), planned: closed.has(id), plannedTrack: i > lastOpen }
      }),
    }
  })
  const stops = [...new Map(runs.flatMap((r) => r.stops).map((s) => [s.station.id, s])).values()]
  const through = model.through.flatMap((t) => (t.lineA === lineId ? [t.lineB] : t.lineB === lineId ? [t.lineA] : []))
  return {
    runs,
    ...serviceEnds(model, lineId),
    stations: stops.length,
    transfers: stops.filter((s) => s.links.some((l) => l.kind === 'transfer' || l.kind === 'out-of-gate')).length,
    lore: stops.filter((s) => model.lore.has(s.station.id)).length,
    notes: stops.filter((s) => model.lore.get(s.station.id)?.folklore?.trim()).length,
    planned: stops.filter((s) => s.planned).length,
    through: [...new Set(through)],
  }
}
