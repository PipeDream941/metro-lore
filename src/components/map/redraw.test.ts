/** Check how often the map is drawn again as the camera moves, and that names are there in time. */
import { expect, it } from 'vitest'
import { Camera, type View } from '../../lib/camera'
import { detailAt, hasNames, inTurn, isFine, namesAlong, namesAreFine, namesAround, shows, SHOWN_FROM, TURN, type Tongue } from './redraw'

const camera = new Camera()
camera.width = 1664
camera.height = 844

/** The views of a zoom towards a point, as a flight or a wheel passes through them. */
const zoom = (from: number, to: number, steps = 40): View[] =>
  Array.from({ length: steps + 1 }, (_, i) => camera.viewAt({ x: 900 + i * 8, y: 1400 - i * 10 }, from * (to / from) ** (i / steps)))

/** The zooms at which lines and stops are drawn again along the views, and the most screens a drawing filled. */
function travel(views: View[]) {
  let drawn = views[0]!.k
  let screens = 1
  const drawings: number[] = []
  for (const { k } of views) {
    if (!isFine(drawn, k)) drawings.push((drawn = k))
    screens = Math.max(screens, (drawn / k) ** 2)
  }
  return { drawings, screens }
}

/** The zooms at which the names of one language are drawn again along the views. */
function travelNames(tongue: Tongue, views: View[]) {
  let drawn = views[0]!.k < SHOWN_FROM[tongue] ? 0 : views[0]!.k
  const drawings: number[] = []
  for (const { k } of views) if (!namesAreFine(tongue, drawn, k)) drawings.push((drawn = k))
  return drawings
}

it('keeps the track drawing under three screens of pixels on the way back', () => {
  for (const from of [4, 3, 2.9, 2.8, 2.64, 2.55]) {
    const { drawings, screens } = travel(zoom(from, 0.72, 100))
    expect(screens).toBeLessThan(3)
    expect(drawings.length).toBeLessThanOrEqual(3)
  }
})

it('draws lines and stops to size when they enter or leave the overview, not when English comes or goes', () => {
  for (const views of [zoom(4, 0.72), zoom(0.72, 4)]) {
    const { drawings } = travel(views)
    const crossings = views.filter((v, i) => i && !detailAt(v.k) !== !detailAt(views[i - 1]!.k)).map((v) => v.k)
    expect(crossings).toHaveLength(1)
    expect(drawings).toEqual(expect.arrayContaining(crossings))
  }
  expect(travel(zoom(1.7, 1.8)).drawings).toEqual([])
})

it('keeps the Chinese names on the way out except from the closest zooms', () => {
  expect(travelNames('cn', zoom(2.64, 0.72))).toEqual([])
  const drawings = travelNames('cn', zoom(4, 0.72))
  expect(drawings).toHaveLength(1)
  expect(drawings[0]).toBeGreaterThan(SHOWN_FROM.cn * 1.4)
})

it('allows at most two screens of English names when their fade starts, without drawing during it', () => {
  expect(travelNames('en', zoom(2.4, 0.72))).toEqual([])
  for (const from of [2.55, 2.64, 2.8, 3, 4]) {
    const drawings = travelNames('en', zoom(from, 0.72))
    expect(drawings).toHaveLength(1)
    expect(drawings[0]).toBeGreaterThan(SHOWN_FROM.en)
    expect((drawings[0]! / SHOWN_FROM.en) ** 2).toBeLessThanOrEqual(2)
  }
})

it('draws names as they appear, and never shows them much larger than they were drawn', () => {
  for (const tongue of ['cn', 'en'] as const) {
    const views = zoom(0.72, 4)
    const drawings = travelNames(tongue, views)
    expect(drawings[0]).toBe(views.find((v) => v.k >= SHOWN_FROM[tongue])!.k)
    for (const { k } of views) {
      const drawn = drawings.findLast((d) => d <= k)
      if (drawn) expect(k / drawn).toBeLessThanOrEqual(2)
    }
  }
})

it('keeps one drawing throughout the overview, and draws to size at rest close up', () => {
  expect(travel(zoom(0.9, 0.2)).drawings).toEqual([])
  expect(travel(zoom(0.2, 0.9)).drawings).toEqual([])
  expect(isFine(0.9, 0.2, true)).toBe(true)
  expect(isFine(4, 3.9)).toBe(true)
  expect(isFine(4, 3.9, true)).toBe(false)
  expect(namesAreFine('cn', 4, 3.9, true)).toBe(false)
  expect(namesAreFine('en', 4, 1.3, true)).toBe(true)
})

it('carries the drawing through a pan and a small zoom', () => {
  for (const views of [zoom(1.32, 1.32), zoom(1.32, 1.6)]) {
    expect(travel(views).drawings).toEqual([])
    expect(travelNames('cn', views)).toEqual([])
  }
})

it('has every name a flight will pass from its start', () => {
  for (const views of [zoom(4, 0.72), zoom(0.72, 4), zoom(2.64, 2.64)]) {
    const course = views.filter((_, i) => i % 2 === 0)
    for (const tongue of ['cn', 'en'] as const) {
      const names = namesAlong(tongue, course, camera.width, camera.height)
      for (const v of views) if (v.k >= SHOWN_FROM[tongue]) expect(hasNames(names, v, camera.width, camera.height)).toBe(true)
    }
  }
  // Nothing to prepare in a language that never shows on the way.
  const none = namesAlong('en', zoom(0.3, 1.3), camera.width, camera.height)
  expect(none.x0 < none.x1).toBe(false)
})

it('has names on screen in every frame of a zoom, whatever was there before', () => {
  for (const views of [zoom(4, 0.95), zoom(0.95, 4)]) {
    let names = namesAround(views[0]!, camera.width, camera.height, false)
    for (const v of views) {
      if (!hasNames(names, v, camera.width, camera.height)) names = namesAround(v, camera.width, camera.height, true)
      expect(hasNames(names, v, camera.width, camera.height)).toBe(true)
    }
  }
})

it('leaves out names far from a map at rest', () => {
  const v = camera.viewAt({ x: 900, y: 1400 }, 4)
  const names = namesAround(v, camera.width, camera.height, false)
  expect((names.x1 - names.x0) * v.k).toBeCloseTo(camera.width + 1000)
})

it('drawings give way to coarser ones one at a time, and at once where waiting costs more', () => {
  const takes = inTurn()
  expect(takes(4, 2.4, 0)).toBe(true)
  expect(takes(4, 2.4, 0)).toBe(false)
  expect(takes(4, 2, TURN - 1)).toBe(false)
  expect(takes(4, 2, TURN)).toBe(true)
  // Zooming in, and after a leap out.
  expect(takes(1.5, 3, TURN + 1)).toBe(true)
  expect(takes(4, 1.2, TURN + 1)).toBe(true)
})

it('defers an overdue name layer when the same camera update already drew the lines', () => {
  const takes = inTurn()
  // A slow wheel zoom from 4x. The second frame starts too soon to update the names.
  expect(takes(4, 2.436, 100)).toBe(true)
  expect(takes(4, 1.811, 134)).toBe(false)
  expect(takes(2.436, 1.472, 198)).toBe(true)
  expect(takes(4, 1.472, 198)).toBe(false)
  // The names can still catch up on the very next frame.
  expect(takes(4, 1.4, 214)).toBe(true)
})

it('English leaves with a flight that ends without it, and stays with any other', () => {
  expect(shows('en', 4, 0.86)).toBe(false)
  expect(shows('en', 2.64, 1.32)).toBe(false)
  expect(shows('en', 4, 2.4)).toBe(true)
  expect(shows('en', 4)).toBe(true)
  // Chinese stays up to the zoom it belongs to, and nothing shows ahead of its zoom on the way in.
  expect(shows('cn', 4, 0.5)).toBe(true)
  expect(shows('cn', 0.8, 1.32)).toBe(false)
  expect(shows('en', 1.5, 4)).toBe(false)
})
