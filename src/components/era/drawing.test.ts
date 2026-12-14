/** Check how often the 年代 map is drawn again as it is zoomed, and that marks keep their size far out. */
import { expect, it } from 'vitest'
import { carrier, grow, isFine, type Marks } from './drawing'

const zoom = (from: number, to: number, steps = 60) => Array.from({ length: steps + 1 }, (_, i) => from * (to / from) ** (i / steps))

/** What a zoom leads to: how often it is drawn again, and how far pictures and marks get from their true size. */
function travel(zooms: number[], marks: Marks) {
  let drawn = 0
  let drawings = 0
  const seen = { largest: 1, screens: 1, off: 0 }
  for (const k of zooms) {
    if (!isFine(drawn, k, marks)) {
      drawn = k
      drawings++
    }
    seen.largest = Math.max(seen.largest, k / drawn)
    seen.screens = Math.max(seen.screens, (drawn / k) ** 2)
    const size = k * grow(marks.floor, drawn)
    seen.off = Math.max(seen.off, Math.abs(size / (k * grow(marks.floor, k)) - 1))
  }
  return { ...seen, drawings }
}

const names: Marks = { floor: 0, slack: 0 }
const tracks: Marks = { floor: 0.38, slack: 0.03 }
const termini: Marks = { floor: 0.82, slack: 0 }

it('draws names a few times in a whole zoom, never too coarse nor over three screens of pixels', () => {
  for (const [from, to] of [[0.3, 5.4], [5.4, 0.3], [0.62, 2.4], [2.4, 0.62]] as const) {
    const { drawings, largest, screens } = travel(zoom(from, to), names)
    expect(drawings).toBeLessThanOrEqual(7)
    expect(largest).toBeLessThanOrEqual(2)
    expect(screens).toBeLessThan(3)
  }
})

it('lets tracks and stops be off by 3% far out, which saves drawing them as a zoom eases out', () => {
  for (const zooms of [zoom(0.1, 1.2), zoom(1.2, 0.1)]) expect(travel(zooms, tracks).off).toBeLessThanOrEqual(0.0301)
  const easing = Array.from({ length: 30 }, (_, i) => 0.3 * (1 + 0.1 * 0.8 ** i))
  expect(travel(easing, tracks).drawings).toBeLessThan(6)
})

it('keeps the names of termini at their exact size in every frame', () => {
  for (const zooms of [zoom(0.1, 1.2), zoom(1.2, 0.1)]) expect(travel(zooms, termini).off).toBeLessThan(1e-9)
})

it('carries any drawing along with a drag', () => {
  for (const marks of [names, tracks, termini]) for (const k of [0.2, 0.5, 3]) {
    expect(isFine(k, k, marks)).toBe(true)
    expect(isFine(0, k, marks)).toBe(false)
  }
})

it('grows tracks and stops by the size of their drawing alone, which leaves the styles in it be', () => {
  const set = new Map<string, string>()
  const style = { setProperty: (name: string, value: string) => void set.set(name, value) } as unknown as CSSStyleDeclaration
  const move = carrier({ style }, { ...tracks, percent: true })
  move({ x: 0, y: 0, k: 0.19 }, false)
  expect([style.width, style.height]).toEqual(['200px', '200px'])
  // Within the slack nothing changes, until the map comes to rest.
  move({ x: 0, y: 0, k: 0.186 }, false)
  expect(style.width).toBe('200px')
  move({ x: 0, y: 0, k: 0.76 }, true)
  expect(style.width).toBe('100px')
  expect(set.size).toBe(0)
})
