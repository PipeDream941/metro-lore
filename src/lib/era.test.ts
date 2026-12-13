import { describe, expect, it } from 'vitest'
import erasJson from '../../data/cities/shenzhen/eras.json'
import networkJson from '../../data/cities/shenzhen/network.json'
import type { CityEras } from '../types/era'
import type { CityNetwork } from '../types/network'
import { buildEra, eraAt, lineExtentAt, milestoneTime } from './era'
import { buildModel } from './model'

const eras = erasJson as unknown as CityEras
const model = buildModel(networkJson as unknown as CityNetwork)
const era = buildEra(model, eras)

describe('shenzhen eras data', () => {
  it('cites a listed source for every stretch and every dated milestone', () => {
    const ids = new Set(eras.sources.map((s) => s.id))
    for (const line of eras.lines) {
      for (const sec of line.sections) {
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
      return [ext.count, ext.first && model.stationById.get(ext.first)!.name, ext.last && model.stationById.get(ext.last)!.name, st.fresh.map((s) => s.id)]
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
