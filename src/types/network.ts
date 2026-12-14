/**
 * Shapes of the static city data under /data/cities/<cityId>/.
 * The data pipeline owns those files; the view only reads them, so every field
 * that is not strictly needed to draw a line is optional here.
 */

export interface Coord {
  x: number
  y: number
}

export interface Station {
  id: string
  name: string
  nameEn?: string
  coord: Coord
  lines: string[]
  status?: 'open' | 'not-open' | (string & {})
  transferNote?: string
}

export interface LineBranch {
  name?: string
  stationIds: string[]
  path: string
}

export interface Line {
  id: string
  name: string
  shortName: string
  color: string
  kind: 'metro' | 'tram' | 'skyshuttle' | (string & {})
  stationIds: string[]
  /** SVG path in schematic map coordinates, drawn through stationIds in order. */
  path: string
  unopenedStationIds?: string[]
  /** Continuation of `path` that is drawn but not yet in service. */
  unopenedPath?: string
  branches?: LineBranch[]
}

export interface ThroughService {
  lines: string[]
  stationIds: string[]
  description?: string
}

export interface WalkingConnection {
  stationId: string
  lineId: string
  /** Name of the station on `lineId` that is reachable on foot, when known. */
  station?: string
  approxMeters?: number
}

export interface NetworkSource {
  title?: string
  url?: string
  publisherCredit?: string
  receivedDate?: string
  scope?: string
}

export interface MapReference {
  title: string
  url: string
}

export interface DistrictOverlay {
  scope: string
  credit?: MapReference
  bounds?: { x0: number; y0: number; x1: number; y1: number }
  references: MapReference[]
  regions: { id: string; name: string; boundary: string; label: Coord }[]
}

/** A station beyond the city's network, with its own identifier even for a shared name. */
export interface CrossingStop extends Coord {
  id: string
  name: string
  localName: string
  nameEn: string
  summary: string
  history: string
  note: string
  references: LoreReference[]
}

/** These stations are readable but never participate in passenger routing or city totals. */
export interface RailCrossing {
  id: string
  name: string
  ports: (CrossingStop & { checkpoint: string; stationIds: string[] })[]
  via: CrossingStop
  towards: string
  references: MapReference[]
  roadAccess?: { stationId: string; text: string; references: MapReference[] }
}

/** One schematic corridor. The kind sets its visual priority, not its legal road class. */
export interface Road {
  name: string
  kind: 'motorway' | 'express' | 'arterial'
  code?: string
  extent: string
  path: string
  label: Coord & { angle?: number }
  reference: MapReference
}

/** Optional geographic context for a city. */
export interface MapContext {
  /** Old place names and themes found in the station texts. */
  searchExamples?: string[]
  roads?: Road[]
  crossing?: RailCrossing
}

export type MapLayers = Record<'districts' | 'roads' | 'hk', boolean>

export interface CityNetwork {
  cityId: string
  name: string
  /** [minX, minY, width, height] of the schematic canvas. */
  viewBox: [number, number, number, number]
  source?: NetworkSource
  districtOverlay?: DistrictOverlay
  context?: MapContext
  lines: Line[]
  stations: Station[]
  outOfGateTransfers?: [string, string][]
  throughServices?: ThroughService[]
  walkingConnections?: WalkingConnection[]
}

export interface LoreReference {
  title: string
  url?: string
  publisher?: string
  /** Local events supported by this page. Grouping them here keeps the link intact on reordering. */
  records?: { date: string; kind: string; text: string }[]
}

export interface LoreEntry {
  stationId: string
  summary?: string
  etymology?: string
  folklore?: string
  references?: LoreReference[]
  /** How the name is grounded: 'place-history' | 'landmark' | 'partial' | … */
  namingEvidence?: string
}
