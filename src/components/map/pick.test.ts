import { describe, expect, it } from 'vitest'
import networkJson from '../../../data/cities/shenzhen/network.json'
import type { CityNetwork } from '../../types/network'
import { buildModel } from '../../lib/model'
import type { Pt } from '../../lib/path'
import { pickAt, type PickView } from './pick'
import { buildOverview, buildScene, LOD_LABELS } from './scene'

const model = buildModel(networkJson as unknown as CityNetwork)
// Rough metrics: CJK glyphs are square, Latin ones a little over half as wide.
const measure = (text: string, size: number, _weight: number, latin = false) =>
  [...text].reduce((w, ch) => w + (latin || /[\x00-\x7f]/.test(ch) ? size * 0.56 : size), 0)
const scene = buildScene(model, measure)

/** The whole network on a desktop screen, one line framed, a phone's overview, and up close. */
const HOME = 0.34
const CLOSE = 1.32
const overviews = new Map<number, PickView['names']>()
const view = (k: number, v: Partial<PickView> = {}): PickView => {
  if (!overviews.has(k)) overviews.set(k, k < LOD_LABELS ? buildOverview(model, scene, k, measure) : [])
  return { k, pointer: 'mouse', names: overviews.get(k)!, ...v }
}

const idOf = (lineId: string, name: string) => {
  const id = model.lineById.get(lineId)!.stationIds.find((s) => model.stationById.get(s)!.name === name)
  if (!id) throw new Error(`${name} is not on ${lineId}`)
  return id
}
const at = (lineId: string, name: string): Pt => model.stationById.get(idOf(lineId, name))!.coord
/** Halfway along the track between two neighbouring stops. */
const between = (lineId: string, a: string, b: string): Pt => {
  const seq = model.sequencesByLine.get(lineId)![0]!
  const [i, j] = [seq.stationIds.indexOf(idOf(lineId, a)), seq.stationIds.indexOf(idOf(lineId, b))]
  return seq.poly.pointAt((seq.at[i]! + seq.at[j]!) / 2)
}
const off = (p: Pt, dx: number, dy: number, k: number): Pt => ({ x: p.x + dx / k, y: p.y + dy / k })

describe('picking on the map', () => {
  it('reads the track between two stops as the line', () => {
    for (const k of [HOME, 0.6, CLOSE]) {
      expect(pickAt(scene, between('line-1', '固戍', '西乡'), view(k)), `k ${k}`).toMatchObject({ kind: 'line', id: 'line-1' })
    }
  })

  it('still reads a stop as the station, unless a number plate covers it', () => {
    for (const k of [HOME, 0.6, CLOSE]) {
      const covered = (p: Pt) => scene.badges.some((b) => Math.abs((p.x - b.x) * k - b.ox) <= b.w / 2 + 1 && Math.abs((p.y - b.y) * k - b.oy) <= b.h / 2 + 1)
      const stops = scene.stations.filter((s) => !covered(s))
      expect(stops.length).toBeGreaterThan(370)
      for (const s of stops) expect(pickAt(scene, s, view(k)), `${s.id} at ${k}`).toEqual({ kind: 'station', id: s.id })
    }
  })

  it('reads a number plate at the end of a track as its line', () => {
    for (const b of scene.badges) {
      expect(pickAt(scene, { x: b.x + b.ox / HOME, y: b.y + b.oy / HOME }, view(HOME)), b.key).toMatchObject({ kind: 'line' })
    }
  })

  it('ignores hidden plates at district scale but still picks highlighted plates', () => {
    const k = 0.14
    const b = scene.badges.find((badge) => badge.lineId === 'line-3')!
    const p = off(b, b.ox, b.oy, k)
    expect(pickAt(scene, p, view(k, { visiblePlates: [] }))).toEqual(pickAt({ ...scene, badges: [] }, p, view(k)))
    expect(pickAt(scene, p, view(k, { visiblePlates: ['line-3'] }))).toMatchObject({ kind: 'line', id: 'line-3' })
  })

  it('reads a name as its station, zoomed out and in', () => {
    const names = view(HOME).names
    expect(names.length).toBeGreaterThan(10)
    for (const n of names) {
      const s = scene.stationById.get(n.id)!
      const p = { x: s.x + (n.box.x0 + n.box.x1) / 2 / HOME, y: s.y + (n.box.y0 + n.box.y1) / 2 / HOME }
      expect(pickAt(scene, p, view(HOME)), n.text).toMatchObject({ kind: 'station' })
    }
    const label = scene.labelById.get(idOf('line-1', '固戍'))!.p.box
    expect(pickAt(scene, { x: (label.x0 + label.x1) / 2, y: (label.y0 + label.y1) / 2 }, view(CLOSE))).toEqual({ kind: 'station', id: idOf('line-1', '固戍') })
  })

  it('forgives a near miss and ignores blank paper', () => {
    expect(pickAt(scene, off(between('line-1', '固戍', '西乡'), 7, 0, CLOSE), view(CLOSE))).toMatchObject({ kind: 'line', id: 'line-1' })
    expect(pickAt(scene, off(at('line-1', '固戍'), 14, 0, CLOSE), view(CLOSE))).toEqual({ kind: 'station', id: idOf('line-1', '固戍') })
    expect(pickAt(scene, { x: scene.bounds.x0 - 200, y: scene.bounds.y0 - 200 }, view(CLOSE))).toBeNull()
  })

  it('answers with the line on a phone, where stops are too close to tap', () => {
    const phone = view(0.156, { pointer: 'touch' })
    expect(pickAt(scene, at('line-1', '白石洲'), phone)).toMatchObject({ kind: 'line', id: 'line-1' })
    // …but a hub named on screen can still be tapped.
    expect(phone.names.map((n) => n.text)).toContain('前海湾')
    expect(pickAt(scene, at('line-1', '前海湾'), phone)).toEqual({ kind: 'station', id: idOf('line-1', '前海湾') })
  })

  it('gives the open line to its stops, ahead of the plates of lines that receded', () => {
    const framed = view(0.28, { pointer: 'touch', openLine: 'line-1' })
    for (const id of model.lineById.get('line-1')!.stationIds) {
      expect(pickAt(scene, model.stationById.get(id)!.coord, framed), id).toEqual({ kind: 'station', id })
    }
    const mid = between('line-1', '固戍', '西乡')
    expect(pickAt(scene, mid, framed)).toMatchObject({ kind: 'station' })
    expect(pickAt(scene, mid, view(CLOSE, { openLine: 'line-1' }))).toBeNull()
    // Other lines stay one click away.
    expect(pickAt(scene, between('line-11', '福永', '机场北'), view(CLOSE, { openLine: 'line-1' }))).toMatchObject({ kind: 'line', id: 'line-11' })
  })
})
