/**
 * What a point of the map refers to: a station, or the line whose track runs there.
 *
 * Both sit on the same stroke, and zoomed out the stops are closer together than a
 * pointer is precise. So each stop claims only its share of the track around it, and the
 * stretch between two stops belongs to the line. Once that line is open there is nothing
 * more to ask of its track, and its stops take all the room they can get.
 */
import type { Pt } from '../../lib/path'
import { crossingStops } from '../../lib/crossing'
import type { RailCrossing } from '../../types/network'
import { LOD_LABELS, type OverviewLabel, type Scene, type SceneStation } from './scene'

export type Pointer = 'mouse' | 'touch'

export type Hit =
  | { kind: 'station'; id: string }
  /** `at` is the spot on the track (or plate), `rise` the px it stands above that spot. */
  | { kind: 'line'; id: string; at: Pt; rise: number }

export interface PickView {
  /** Zoom. */
  k: number
  pointer: Pointer
  /** Hub names on screen while zoomed out. */
  names: OverviewLabel[]
  /** The line whose page is showing. */
  openLine?: string | null
  /** At the smallest district view only highlighted terminal plates are visible. */
  visiblePlates?: string[]
  crossing?: RailCrossing
}

interface Reach {
  /** How far past its rim a stop is still meant, where no track is closer. */
  stop: number
  /** How far past its edge a track is still meant. */
  track: number
  /** Stops closer together than this cannot be told apart, so the track answers for them… */
  apart: number
  /** …except a hub named on screen, which keeps at least this much room. */
  named: number
  /** How far past its edge a number plate is still meant. */
  plate: number
}

/** Screen px. */
const REACH: Record<Pointer, Reach> = {
  mouse: { stop: 12, track: 5, apart: 6, named: 6, plate: 1 },
  touch: { stop: 22, track: 12, apart: 18, named: 12, plate: 5 },
}

/** Share of the way to its nearest neighbour that a stop claims along the track. */
const SHARE = 0.36

function nearestOn(a: Pt, b: Pt, p: Pt): Pt {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return { x: a.x + dx * t, y: a.y + dy * t }
}

/** `p` is in map units. */
export function pickAt(scene: Scene, p: Pt, { k, pointer, names, openLine, visiblePlates, crossing }: PickView): Hit | null {
  const reach = REACH[pointer]
  const overview = k < LOD_LABELS
  const named = new Set(overview ? names.map((n) => n.id) : [])
  const onOpenLine = (s: SceneStation) => !!openLine && s.lines.split(' ').includes(openLine)

  const full = (s: SceneStation) => s.r * k + reach.stop
  const claim = (s: SceneStation) => {
    if (onOpenLine(s)) return full(s)
    const gap = s.gap * k
    const share = gap < reach.apart ? 0 : Math.min(gap * SHARE, full(s))
    return named.has(s.id) ? Math.max(share, reach.named) : share
  }
  const nearest = (room: (s: SceneStation) => number) => {
    let found: SceneStation | null = null
    let best = Infinity
    for (const s of scene.stations) {
      const d = Math.hypot(s.x - p.x, s.y - p.y) * k
      if (d < best && d < room(s)) {
        best = d
        found = s
      }
    }
    return found
  }
  const station = (s: { id: string }): Hit => ({ kind: 'station', id: s.id })

  const stop = nearest(claim)
  // The two terminal labels sit above their markers, the junction label to its right.
  if (!stop && crossing) {
    const radius = pointer === 'touch' ? 22 : 13
    let nearestId: string | undefined
    let distance = Infinity
    for (const s of crossingStops(crossing)) {
      const x = (p.x - s.x) * k
      const y = (p.y - s.y) * k
      const d = Math.hypot(x, y)
      const onLabel = k >= 0.27 && (s === crossing.via
        ? x >= 10 && x <= 46 && Math.abs(y) <= 12
        : Math.abs(x) <= 24 && y >= -23 && y <= -4)
      if (d < distance && (d <= radius || onLabel)) {
        nearestId = s.id
        distance = d
      }
    }
    if (nearestId) return station({ id: nearestId })
  }
  // The open line's stops come first, even under the plate of a line that has receded.
  if (stop && onOpenLine(stop)) return station(stop)

  // A line's number plate at the end of its track is the line itself.
  for (const b of scene.badges) {
    if (b.lineId === openLine || (visiblePlates && !visiblePlates.includes(b.lineId))) continue
    const dx = (p.x - b.x) * k - b.ox
    const dy = (p.y - b.y) * k - b.oy
    if (Math.abs(dx) <= b.w / 2 + reach.plate && Math.abs(dy) <= b.h / 2 + reach.plate) {
      return { kind: 'line', id: b.lineId, at: { x: b.x + b.ox / k, y: b.y + b.oy / k }, rise: b.h / 2 }
    }
  }

  if (stop) return station(stop)

  // A name on the map stands for its station.
  if (overview) {
    const under = names.find((n) => {
      const s = scene.stationById.get(n.id)!
      const x = (p.x - s.x) * k
      const y = (p.y - s.y) * k
      return x >= n.box.x0 && x <= n.box.x1 && y >= n.box.y0 && y <= n.box.y1
    })
    if (under) return station(under)
  } else {
    const under = scene.labels.find(({ p: { box: b } }) => p.x >= b.x0 - 2 && p.x <= b.x1 + 2 && p.y >= b.y0 - 2 && p.y <= b.y1 + 2)
    if (under) return station(under)
  }

  let track: { lineId: string; at: Pt; half: number } | undefined
  let off = reach.track / k
  for (const t of scene.tracks) {
    const at = nearestOn(t.a, t.b, p)
    const d = Math.hypot(at.x - p.x, at.y - p.y) - t.half
    if (d <= off) {
      off = d
      track = { lineId: t.lineId, at, half: t.half }
    }
  }
  if (track && track.lineId !== openLine) return { kind: 'line', id: track.lineId, at: track.at, rise: track.half * k }

  const loose = nearest(full)
  return loose && station(loose)
}
