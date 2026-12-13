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
  publisherCredit?: string
  receivedDate?: string
  scope?: string
}

export interface DistrictOverlay {
  scope: string
  bounds?: { x0: number; y0: number; x1: number; y1: number }
  references: { title: string; url: string }[]
  regions: { id: string; name: string; boundary: string; label: Coord }[]
}

export interface CityNetwork {
  cityId: string
  name: string
  /** [minX, minY, width, height] of the schematic canvas. */
  viewBox: [number, number, number, number]
  source?: NetworkSource
  districtOverlay?: DistrictOverlay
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
