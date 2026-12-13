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

/** Supplementary geography has no route IDs, stops, fares or tour steps of its own. */
export interface MapContext {
  /** Old place names and themes found in the station texts. */
  searchExamples?: string[]
  roads?: {
    name: string
    extent: string
    path: string
    label: Coord & { angle?: number }
    reference: MapReference
  }[]
  crossing?: {
    name: string
    ports: (Coord & { name: string; checkpoint: string; stationIds: string[] })[]
    via: Coord & { name: string }
    towards: string
    references: MapReference[]
  }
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
