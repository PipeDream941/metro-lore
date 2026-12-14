/** Road labels yield to stations and appear only when the corresponding road is visible. */
import { expect, it } from 'vitest'
import network from '../../../data/cities/shenzhen/network.json'
import districts from '../../../data/cities/shenzhen/districts.json'
import context from '../../../data/cities/shenzhen/context.json'
import { buildModel } from '../../lib/model'
import type { CityNetwork, Road } from '../../types/network'
import { roadAtlas, roadMarks, roadZoom, visibleFrom } from './roads'
import { buildOverview, buildScene, LOD_LABELS } from './scene'

const atlas = roadAtlas(context.roads as Road[])
const model = buildModel({ ...network, districtOverlay: districts, context } as unknown as CityNetwork)
const measure = (name: string, size: number) => name.length * size
const scene = buildScene(model, measure)

it('uses the same zoom bands for the road surface and its captions', () => {
  for (const zoom of [0.13, 0.31, 0.38, 0.5, 0.66, 0.92, 1.32, 2.2, 4]) {
    const k = roadZoom(zoom)
    expect(k).toBeLessThanOrEqual(zoom)
    const hubs = k && k < LOD_LABELS ? buildOverview(model, scene, k, measure) : []
    const marks = roadMarks(atlas, k, scene, hubs, districts)
    if (!k) expect(marks).toHaveLength(0)
    else expect(marks.length).toBeGreaterThan(0)
    for (const mark of marks) {
      expect(visibleFrom[mark.road.kind]).toBeLessThanOrEqual(k)
      expect(mark.angle).toBeGreaterThan(-90)
      expect(mark.angle).toBeLessThanOrEqual(90)
      if (mark.shieldWidth) expect(mark.text).toBe(mark.road.code)
      else if (mark.road.kind === 'arterial') expect(k).toBeGreaterThanOrEqual(LOD_LABELS)
    }
    const hits = marks.filter(({ x, y }) => scene.stations.some((s) => Math.hypot(s.x - x, s.y - y) < s.r + 8 / k))
    expect(hits).toHaveLength(0)
  }
})

it('preserves the western highway numbers at reading distance and both parts of S86', () => {
  const marks = roadMarks(atlas, roadZoom(1.32), scene, [], districts)
  const west = marks.filter((m) => m.x < 850 && m.y > 660 && m.y < 1350)
  expect(west.map((m) => m.text)).toEqual(expect.arrayContaining(['G4', 'G15', 'S33']))
  expect(atlas.routes.find(({ road }) => road.code === 'S86')!.parts).toHaveLength(2)
  const { x0, x1, y0, y1 } = atlas.bounds
  expect(marks.every(({ x, y }) => x >= x0 && x <= x1 && y >= y0 && y <= y1)).toBe(true)
})

it('keeps hub names in place when the reader toggles roads', () => {
  const layers = { districts: true, hk: true, roads: false }
  const labels = (roads: boolean) => buildOverview(model, scene, 0.4, measure, { ...layers, roads })
  expect(labels(true)).toEqual(labels(false))
})
