/** Geography stays schematic, sourced, and separate from the Shenzhen passenger graph. */
import { describe, expect, it } from 'vitest'
import context from '../../data/cities/shenzhen/context.json'
import districts from '../../data/cities/shenzhen/districts.json'
import network from '../../data/cities/shenzhen/network.json'
import { flattenPath, Polyline, type Pt } from '../lib/path'

/** Count crossings of a ray to the right of the label, including a closing edge. */
function contains(points: Pt[], { x, y }: Pt) {
  let inside = false
  let a = points.at(-1)!
  for (const b of points) {
    if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside
    a = b
  }
  return inside
}

describe('Shenzhen map layers', () => {
  it('keeps each area name inside its boundary and the complete overlay in the fit box', () => {
    const { regions, bounds, credit } = districts
    expect(new Set(regions.map((r) => r.id)).size).toBe(10)
    expect(credit.url).toBe('https://www.openstreetmap.org/copyright')
    for (const region of regions) {
      const paths = flattenPath(region.boundary)
      expect(paths.some((path) => contains(path, region.label)), region.name).toBe(true)
      expect(paths.flat().every(({ x, y }) => x >= bounds.x0 && x <= bounds.x1 && y >= bounds.y0 && y <= bounds.y1), region.name).toBe(true)
    }
  })

  it('keeps a familiar landmark inside each schematic region', () => {
    const anchors: Record<string, string> = {
      luohu: '老街', futian: '购物公园', nanshan: '南头古城', baoan: '机场东', longgang: '大运',
      yantian: '海山', longhua: '观澜', pingshan: '坪山广场', guangming: '公明广场', dapeng: '溪涌',
    }
    for (const { id, boundary } of districts.regions) {
      const stop = network.stations.find((s) => s.name === anchors[id])
      expect(stop, id).toBeDefined()
      expect(flattenPath(boundary).some((path) => contains(path, stop!.coord)), anchors[id]).toBe(true)
    }
  })

  it('places each road name on the indicated segment and cites a source', () => {
    expect(new Set(context.roads.map((r) => r.name)).size).toBe(context.roads.length)
    for (const road of context.roads) {
      expect(road.extent).toBeTruthy()
      expect(['motorway', 'express', 'arterial']).toContain(road.kind)
      if (road.code) expect(road.code).toMatch(/^[GS]\d{1,4}$/)
      expect(road.reference.title).toBeTruthy()
      expect(new URL(road.reference.url).protocol).toBe('https:')
      const paths = flattenPath(road.path)
      expect(paths.some((path) => new Polyline(path).project(road.label).dist < 1), road.name).toBe(true)
    }
  })

  it('keeps all Hong Kong stories out of Shenzhen station counts and the western road crossing off the East Rail Line', () => {
    const { ports, via, roadAccess } = context.crossing
    const stops = [...ports, via]
    expect(new Set(stops.map((s) => s.id)).size).toBe(3)
    for (const stop of stops) {
      expect(network.stations.some((s) => s.id === stop.id)).toBe(false)
      expect(stop.localName && stop.nameEn && stop.summary && stop.history).toBeTruthy()
      expect(stop.references.length).toBeGreaterThan(0)
      for (const r of stop.references) expect(new URL(r.url).protocol).toBe('https:')
    }
    expect(ports.flatMap((p) => p.stationIds)).not.toContain(roadAccess.stationId)
    expect(network.stations.find((s) => s.id === roadAccess.stationId)?.name).toBe('深圳湾口岸')
    expect(roadAccess.references.length).toBeGreaterThan(0)
    expect(context.roads.some((r) => r.name === '深圳湾公路大桥')).toBe(true)
  })

  it('matches both Shenzhen checkpoints to the correct MTR branch, including both Futian stops', () => {
    const { ports, via, references } = context.crossing
    expect(references.length).toBeGreaterThan(0)
    expect(ports.map((p) => p.name)).toEqual(['落马洲', '罗湖'])
    expect(via.name).toBe('上水')
    for (const port of ports) {
      const stops = network.stations.filter((s) => s.name === (port.name === '罗湖' ? '罗湖' : '福田口岸'))
      expect(port.stationIds.slice().sort()).toEqual(stops.map((s) => s.id).sort())
      expect(port.y).toBeLessThan(via.y)
      expect(stops.every((s) => s.coord.y < port.y)).toBe(true)
    }
  })
})
