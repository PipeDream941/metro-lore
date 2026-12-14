/** Look up crossing articles separately, without merging two places called 罗湖. */
import type { CrossingStop, RailCrossing } from '../types/network'

/** Keep the junction between the two branches in the reading order. */
export function crossingStops(crossing?: RailCrossing): CrossingStop[] {
  if (!crossing) return []
  return [...crossing.ports.slice(0, 1), crossing.via, ...crossing.ports.slice(1)]
}

/** A deep link may target a station on the neighbouring railway. */
export function crossingStop(crossing: RailCrossing | undefined, id?: string | null) {
  return id ? crossingStops(crossing).find((stop) => stop.id === id) : undefined
}
