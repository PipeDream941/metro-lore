import { describe, expect, it } from 'vitest'
import networkJson from '../../data/cities/shenzhen/network.json'
import loreJson from '../../data/cities/shenzhen/lore.json'
import type { CityNetwork, LoreEntry } from '../types/network'
import { buildScene } from '../components/map/scene'
import { wrapEnglish } from './labels'
import { buildModel, nearestLore, stepFrom, tourPath } from './model'
import { clipLength, flattenPath, Polyline } from './path'

const network = networkJson as unknown as CityNetwork
const lore = loreJson as unknown as LoreEntry[]
const model = buildModel(network, lore)

describe('path geometry', () => {
  it('flattens absolute and relative commands with curves', () => {
    const [pts] = flattenPath('M0 0 L10 0 Q20 0 20 10 l0 10 h-5 v5 Z')
    expect(pts![0]).toEqual({ x: 0, y: 0 })
    expect(pts!.at(-1)).toEqual({ x: 0, y: 0 })
    expect(pts!.some((p) => p.x > 10 && p.x < 20 && p.y > 0 && p.y < 10)).toBe(true)
  })

  it('measures and projects along a polyline', () => {
    const poly = new Polyline([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ])
    expect(poly.length).toBe(20)
    expect(poly.pointAt(15)).toMatchObject({ x: 10, y: 5 })
    expect(poly.project({ x: 12, y: 4 }).len).toBeCloseTo(14)
  })
})

describe('shenzhen network model', () => {
  it('puts every station of every route on its drawn track', () => {
    for (const seq of model.sequences) {
      seq.stationIds.forEach((id, i) => {
        const s = model.stationById.get(id)!
        const p = seq.poly.pointAt(seq.at[i]!)
        expect(Math.hypot(p.x - s.coord.x, p.y - s.coord.y), `${id} on ${seq.key}`).toBeLessThan(3)
      })
      for (let i = 1; i < seq.at.length; i++) expect(seq.at[i]!, `${seq.key} order`).toBeGreaterThan(seq.at[i - 1]!)
    }
  })

  it('walks a line and continues across the 2/8 through service', () => {
    const line2 = model.lineById.get('line-2')!
    const last = line2.stationIds.at(-1)!
    const across = stepFrom(model, last, 'line-2', 1)
    expect(across?.lineId).toBe('line-8')
    expect(stepFrom(model, across!.id, 'line-8', -1)).toMatchObject({ id: last, lineId: 'line-2' })
    expect(stepFrom(model, line2.stationIds[0]!, 'line-2', -1)).toBeNull()
  })

  it('gives tour geometry between neighbours that follows the track', () => {
    const line1 = model.lineById.get('line-1')!
    const [a, b] = [line1.stationIds[5]!, line1.stationIds[6]!]
    const geo = tourPath(model, a, b, 'line-1')!
    expect(geo.b).toBeGreaterThan(geo.a)
  })

  it('treats the tram and people mover as insets', () => {
    const inset = new Set(model.insets.flatMap((g) => g.lineIds))
    for (const l of model.lines) expect(inset.has(l.id)).toBe(l.kind !== 'metro')
  })

  it('resolves lore by id and shares it across same-named stations', () => {
    expect(lore).toHaveLength(new Set(model.stations.map((s) => s.name)).size)
    expect(model.lore.size).toBe(model.stations.length)
    const articles = new Map<string, LoreEntry>()
    for (const { id, name } of model.stations) {
      const entry = model.lore.get(id)!
      if (articles.has(name)) expect(entry, name).toBe(articles.get(name))
      articles.set(name, entry)
    }
    for (const entry of lore) {
      if (model.stationById.has(entry.stationId)) expect(model.lore.get(entry.stationId)).toBe(entry)
    }
    for (const [id, entry] of model.lore) {
      const owner = model.stationById.get(entry.stationId)
      if (owner) expect(owner.name).toBe(model.stationById.get(id)!.name)
    }
  })

  it('finds neighbouring stories even if a future city is only partly researched', () => {
    const sample = buildModel(network, lore.filter((e) => e.stationId !== 'sz-车公庙'))
    const near = nearestLore(sample, 'sz-车公庙', 'line-1')
    expect(near.prev?.hops).toBe(1)
    expect(near.next?.hops).toBe(1)
  })
})

describe('labels', () => {
  it('wraps long English names in two balanced lines', () => {
    expect(wrapEnglish('Convention & Exhibition Center')).toEqual(['Convention &', 'Exhibition Center'])
    expect(wrapEnglish('Luohu')).toEqual(['Luohu'])
  })

  it('keeps labels apart from each other and off the tracks', () => {
    // Rough metrics: CJK glyphs are square, Latin ones a little over half as wide.
    const measure = (text: string, size: number, _weight: number, latin = false) =>
      [...text].reduce((w, ch) => w + (latin || /[\x00-\x7f]/.test(ch) ? size * 0.56 : size), 0)
    const scene = buildScene(model, measure)
    expect(scene.labels.length).toBe(model.stations.length)

    const boxes = scene.labels.map((l) => l.p.box)
    let overlaps = 0
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!
        const b = boxes[j]!
        if (a.x0 < b.x1 - 1 && a.x1 > b.x0 + 1 && a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1) overlaps++
      }
    expect(overlaps).toBe(0)

    const onTrack = scene.labels.filter((l) => {
      const b = l.p.box
      const under = scene.obstacles.segments.reduce((sum, s) => {
        const pad = s.pad - 0.8
        return sum + clipLength(s.a, s.b, { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad })
      }, 0)
      return under > 2
    })
    expect(onTrack.length / scene.labels.length, onTrack.map((l) => l.cn).join(' ')).toBeLessThan(0.02)
  })
})
