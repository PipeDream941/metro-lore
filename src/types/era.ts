/**
 * Shape of /data/cities/<cityId>/eras.json: when each stretch of a line opened,
 * and the dated milestones behind it. Every claim points at a source id.
 */

export type MilestoneKind = '筹建' | '立项' | '调整' | '开工' | '通车' | (string & {})

export interface EraSource {
  id: string
  title: string
  publisher?: string
  /** Publication date, YYYY-MM-DD. */
  date?: string
  /** Page or section inside the source. */
  locator?: string
  url?: string
}

/** A stretch of track, or one previously skipped stop (from === to). */
export interface EraSection {
  id: string
  from: string
  to: string
  /** YYYY-MM-DD (or YYYY-MM when the day is unknown). */
  opened: string
  /** Stations this stretch added, as stated by its sources. */
  newStations: number
  /** Shown with the date if first passenger service preceded the formal opening. */
  serviceLabel?: string
  /** The track is in service but these platforms do not yet take passengers. */
  deferredStationIds?: string[]
  sources: string[]
  note?: string
}

export interface EraMilestone {
  kind: MilestoneKind
  /** YYYY, YYYY-MM or YYYY-MM-DD; null when no source settles it (shown as 待考). */
  date: string | null
  text: string
  /** Only a name used in passenger service before this change, never a draft or working name. */
  formerName?: { stationId: string; name: string }
  sources?: string[]
  note?: string
}

export interface EraPhase {
  name: string
  extent: string
  milestones: EraMilestone[]
}

export interface EraLine {
  lineId: string
  /** Present-day passenger operator, including section-specific arrangements. */
  operator: { name: string; note?: string; sources: string[] }
  sections: EraSection[]
  phases: EraPhase[]
}

export interface EraCoverage {
  /**
   * 'network' may only be used when every line of the city is listed with every
   * stretch sourced; anything less is 'lines' and must not be called 全网.
   */
  kind: 'lines' | 'network'
  label: string
  note: string
}

export interface EraYearNote {
  year: number
  text: string
  sources?: string[]
}

export interface CityEras {
  cityId: string
  /** Date the data was last checked, YYYY-MM-DD. */
  asOf: string
  range: [number, number]
  convention: string
  coverage: EraCoverage
  sources: EraSource[]
  lines: EraLine[]
  yearNotes?: EraYearNote[]
}
