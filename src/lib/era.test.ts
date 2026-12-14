import { describe, expect, it } from 'vitest'
import erasJson from '../../data/cities/shenzhen/eras.json'
import networkJson from '../../data/cities/shenzhen/network.json'
import type { CityEras } from '../types/era'
import type { CityNetwork } from '../types/network'
import { buildEra, eraAt, lineExtentAt, milestoneTime, stationOpenings } from './era'
import { buildModel } from './model'

const eras = erasJson as unknown as CityEras
const model = buildModel(networkJson as unknown as CityNetwork)
const era = buildEra(model, eras)

describe('shenzhen eras data', () => {
  it('uses a passenger name until the day it changed and keeps proposed names off the map', () => {
    const port = 'sz-福田口岸-4'
    expect(era.openedBy.get(port)?.toName).toBe('皇岗')
    expect(eraAt(era, 2007).nameOf(port)).toBe('皇岗')
    expect(era.nameAt(port, '2008-08-14')).toBe('皇岗')
    expect(era.nameAt(port, '2008-08-15')).toBe('福田口岸')
    expect(eraAt(era, 2008).nameOf(port)).toBe('福田口岸')
    expect(eraAt(era, 2022).nameOf('sz-锦龙')).toBe('锦龙')
    for (const l of era.lines) for (const p of l.data.phases) for (const m of p.milestones) {
      if (!m.formerName) continue
      expect(m.kind).toBe('更名')
      expect(m.date).toBeTruthy()
      expect(l.stationIds).toContain(m.formerName.stationId)
      expect(era.openedBy.get(m.formerName.stationId)!.opened < m.date!).toBe(true)
    }
  })

  it('indexes the first passenger service of each platform, including deferred and separate stations', () => {
    const dates = (s: string, pair?: string) => stationOpenings(era, s, pair).map((e) => [e.lineId, e.opened])
    expect(dates('sz-车公庙')).toEqual([
      ['line-1', '2004-12-28'], ['line-11', '2016-06-28'], ['line-7', '2016-10-28'], ['line-9', '2016-10-28'],
    ])
    expect(dates('sz-福田口岸-4', 'sz-福田口岸-10')).toEqual([['line-4', '2007-06-20'], ['line-10', '2020-08-18']])
    expect(dates('sz-岗厦北')).toContainEqual(['line-10', '2022-10-28'])
    expect(dates('sz-前海湾').filter(([id]) => id === 'line-5')).toHaveLength(1)
    expect(dates('sz-西丽高铁站')).toHaveLength(0)
    expect(dates('sz-东角头')).toEqual([['line-2', '2010-12-28']])
    expect(dates('hk-lo-wu')).toHaveLength(0)
  })

  it('cites a listed source for every stretch and every dated milestone', () => {
    const ids = new Set(eras.sources.map((s) => s.id))
    expect(ids.size).toBe(eras.sources.length)
    for (const source of eras.sources) expect(source.url).toMatch(/^https?:\/\//)
    for (const line of eras.lines) {
      expect(line.operator.name).toBeTruthy()
      expect(line.operator.sources.length).toBeGreaterThan(0)
      for (const id of line.operator.sources) expect(ids.has(id), id).toBe(true)
      expect(line.sections.map((s) => s.opened)).toEqual(line.sections.map((s) => s.opened).sort())
      for (const sec of line.sections) {
        expect(line.phases.some((p) => p.milestones.some((m) => m.kind === '通车' && m.date === sec.opened)), sec.id).toBe(true)
        expect(sec.sources.length, sec.id).toBeGreaterThan(0)
        for (const id of sec.sources) expect(ids.has(id), `${sec.id} → ${id}`).toBe(true)
      }
      for (const phase of line.phases) {
        for (const m of phase.milestones) {
          for (const id of m.sources ?? []) expect(ids.has(id), `${m.text} → ${id}`).toBe(true)
          if (m.date) expect(m.sources?.length, `${m.kind} ${m.date} needs a source`).toBeGreaterThan(0)
        }
      }
    }
  })

  it('covers every passenger route, including the tram branch and excluding unopened stops', () => {
    expect(era.lines.map((l) => l.line.id)).toEqual(model.lines.map((l) => l.id))
    expect(new Set(era.stretches.map((s) => s.id)).size).toEqual(eras.lines.flatMap((l) => l.sections).length)
    const current = eraAt(era, era.end)
    for (const l of era.lines) {
      const listed = model.sequencesByLine.get(l.line.id)!.flatMap((seq) => seq.stationIds)
      const served = new Set(listed.filter((id) => !l.line.unopenedStationIds?.includes(id)))
      expect(current.byLine.get(l.line.id), l.line.id).toEqual(served)
      expect(lineExtentAt(l, current).count).toBe(served.size)
      for (const s of l.stretches) {
        expect(s.stops.length, s.id).toBe(s.stated)
        expect(s.poly.length > 0, s.id).toBe(s.fromName !== s.toName)
        expect(Number.isFinite(s.poly.pointAt(0).x), s.id).toBe(true)
        for (const id of s.sources) expect(era.sources.has(id)).toBe(true)
      }
    }
    expect(current.stations).toEqual(new Set(model.stations.filter((s) => s.status === 'open').map((s) => s.id)))
    expect(current.ends.has('sz-下围')).toBe(true)
    expect(current.ends.has('sz-大和')).toBe(false)
    expect(current.byLine.get('line-13')?.has('sz-东角头')).toBe(false)
    expect(current.stations.has('sz-东角头')).toBe(true)
  })

  it('counts the first interchange once and never paints an unopened branch', () => {
    const start = eraAt(era, 2004)
    expect(start.byLine.size).toBe(2)
    expect(start.stations.size).toBe(18)
    expect(start.stations.has('sz-福田口岸-4')).toBe(false)
    expect(eraAt(era, 2007).byLine.get('line-4')?.size).toBe(5)
    expect(era.openedBy.get('sz-少年宫')?.lineId).toBe('line-4')
    expect(lineExtentAt(era.lines[2]!, start).count).toBe(0)
    expect(eraAt(era, 2016).stations.has('sz-下围')).toBe(false)
    expect(eraAt(era, 2017).byLine.get('tram')?.size).toBe(20)
  })

  it('draws the line 8 boundary and the tracks through two skipped platforms', () => {
    const eight = buildEra(model, eras, 'line-8')
    expect(eight.stretches[0]?.poly.pts[0]).toEqual(model.stationById.get('sz-莲塘')?.coord)
    expect(eraAt(eight, 2020).stations.size).toBe(6)
    const ten = buildEra(model, eras, 'line-10')
    expect(eraAt(ten, 2020).stations.size).toBe(23)
    expect(eraAt(ten, 2021).stations.has('sz-岗厦北')).toBe(false)
    expect(eraAt(ten, 2022).freshStations).toEqual(new Set(['sz-岗厦北']))
    expect(eraAt(era, 2022).freshStations.has('sz-岗厦北')).toBe(false)
    expect(eraAt(era, 2025).byLine.get('line-13')?.size).toBe(15)
    expect(eraAt(era, 2026).byLine.get('line-13')?.size).toBe(26)
  })

  it('never calls partial coverage the whole network', () => {
    const covered = new Set(eras.lines.map((l) => l.lineId))
    const whole = model.lines.every((l) => covered.has(l.id))
    if (eras.coverage.kind === 'network') expect(whole).toBe(true)
    expect(era.network).toBe(whole && eras.coverage.kind === 'network')
    if (!era.network) {
      expect(era.scopeLabel).not.toMatch(/全网/)
      expect(eras.coverage.label).not.toMatch(/全网/)
    }
  })
})

describe('line 1 by year', () => {
  const line1 = era.lines.find((l) => l.line.id === 'line-1')!

  it('opens the station counts its sources state, in network order', () => {
    expect(line1.stretches.map((s) => [s.year, s.stops.length])).toEqual([
      [2004, 15],
      [2009, 3],
      [2011, 12],
    ])
    for (const s of line1.stretches) expect(s.stops.length, s.id).toBe(s.stated)
    expect(line1.stretches.reduce((n, s) => n + s.stops.length, 0)).toBe(line1.line.stationIds.length)
  })

  it('reads each year as its 31 December', () => {
    const at = (y: number) => {
      const st = eraAt(era, y)
      const ext = lineExtentAt(line1, st)
      return [ext.count, ext.first && model.stationById.get(ext.first)!.name, ext.last && model.stationById.get(ext.last)!.name, st.fresh.filter((s) => s.lineId === 'line-1').map((s) => s.id)]
    }
    expect(at(2003)).toEqual([0, undefined, undefined, []])
    expect(at(2004)).toEqual([15, '罗湖', '世界之窗', ['line-1@2004']])
    expect(at(2008)).toEqual([15, '罗湖', '世界之窗', []])
    expect(at(2009)).toEqual([18, '罗湖', '深大', ['line-1@2009']])
    expect(at(2010)).toEqual([18, '罗湖', '深大', []])
    expect(at(2011)).toEqual([30, '罗湖', '机场东', ['line-1@2011']])
    expect(at(2026)).toEqual([30, '罗湖', '机场东', []])
  })

  it('grows each extension out of the track already open', () => {
    const [first, second, third] = line1.stretches
    expect(first!.stationIds[0]).toBe('sz-罗湖')
    expect(second!.stationIds[0]).toBe('sz-世界之窗')
    expect(second!.stops.map((s) => s.id)).toEqual(['sz-白石洲', 'sz-高新园', 'sz-深大'])
    expect(third!.stationIds[0]).toBe('sz-深大')
    for (const s of line1.stretches) {
      const head = s.poly.pts[0]!
      const at = model.stationById.get(s.stationIds[0]!)!.coord
      expect(Math.hypot(head.x - at.x, head.y - at.y), s.id).toBeLessThan(3)
      const stops = s.stops.map((p) => p.at)
      expect(stops).toEqual([...stops].sort((a, b) => a - b))
    }
  })

  it('files milestones before, in and after the chosen year', () => {
    const all = line1.data.phases.flatMap((p) => p.milestones)
    const opening2009 = all.find((m) => m.date === '2009-09-28')!
    expect(milestoneTime(opening2009, 2004)).toBe('future')
    expect(milestoneTime(opening2009, 2009)).toBe('now')
    expect(milestoneTime(opening2009, 2011)).toBe('past')
    expect(all.filter((m) => !m.date).every((m) => milestoneTime(m, 2011) === 'pending')).toBe(true)
  })
})
