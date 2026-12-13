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
  planned: number
  /** Lines whose trains run on from this one. */
  through: string[]
}

function linksAt(model: NetworkModel, s: Station, lineId: string): StopLink[] {
  const links = new Map<string, StopLink>()
  const add = (link: StopLink) => {
    if (link.lineId !== lineId && model.lineById.has(link.lineId) && !links.has(link.lineId)) links.set(link.lineId, link)
  }
  for (const id of s.lines) add({ lineId: id, kind: 'transfer' })
  for (const t of model.through) {
    if (t.a === s.id && t.lineA === lineId) add({ lineId: t.lineB, kind: 'through' })
    if (t.b === s.id && t.lineB === lineId) add({ lineId: t.lineA, kind: 'through' })
  }
  for (const [a, b] of model.outOfGate) {
    const other = a === s.id ? b : b === s.id ? a : null
    for (const id of other ? model.stationById.get(other)!.lines : []) add({ lineId: id, kind: 'out-of-gate' })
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
  const trunk = runs.find((r) => r.key === lineId)?.stops ?? []
  const stops = [...new Map(runs.flatMap((r) => r.stops).map((s) => [s.station.id, s])).values()]
  const through = model.through.flatMap((t) => (t.lineA === lineId ? [t.lineB] : t.lineB === lineId ? [t.lineA] : []))
  return {
    runs,
    first: trunk[0]?.station,
    last: trunk[trunk.length - 1]?.station,
    stations: stops.length,
    transfers: stops.filter((s) => s.station.lines.length > 1).length,
    lore: stops.filter((s) => model.lore.has(s.station.id)).length,
    planned: stops.filter((s) => s.planned).length,
    through: [...new Set(through)],
  }
}
