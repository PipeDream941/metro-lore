import { describe, expect, it } from 'vitest'
import networkJson from '../../data/cities/shenzhen/network.json'
import loreJson from '../../data/cities/shenzhen/lore.json'
import type { CityNetwork, LoreEntry } from '../types/network'
import { lineFacts, type LineFacts } from './line'
import { buildModel } from './model'

const model = buildModel(networkJson as unknown as CityNetwork, loreJson as unknown as LoreEntry[])
const stopOf = (facts: LineFacts, name: string) => facts.runs.flatMap((r) => r.stops).find((s) => s.station.name === name)!
const linksOf = (lineId: string, name: string) => stopOf(lineFacts(model, lineId), name).links

describe('line facts', () => {
  it('counts a line once per stop and names its ends', () => {
    const facts = lineFacts(model, 'line-1')
    expect(facts.runs).toHaveLength(1)
    expect([facts.first?.name, facts.last?.name]).toEqual(['罗湖', '机场东'])
    expect(facts).toMatchObject({ stations: 30, transfers: 13, lore: 30, planned: 0, through: [] })
  })

  it('never lists a line as its own transfer', () => {
    for (const line of model.lines) {
      for (const run of lineFacts(model, line.id).runs) {
        for (const stop of run.stops) {
          const ids = stop.links.map((l) => l.lineId)
          expect(ids, `${line.id} ${stop.station.name}`).not.toContain(line.id)
          expect(new Set(ids).size).toBe(ids.length)
        }
      }
    }
  })

  it('tells transfers in and out of the gates, on foot, and through trains apart', () => {
    expect(linksOf('line-1', '老街')).toContainEqual({ lineId: 'line-3', kind: 'transfer' })
    expect(linksOf('line-2', '湖贝')).toEqual([{ lineId: 'line-5', kind: 'out-of-gate' }])
    expect(linksOf('line-4', '清湖')).toContainEqual({ lineId: 'tram', kind: 'walk', meters: 50 })
    expect(linksOf('tram', '清湖')).toContainEqual({ lineId: 'line-4', kind: 'walk', meters: 50 })
    expect(linksOf('line-2', '莲塘')).toContainEqual({ lineId: 'line-8', kind: 'through' })
    expect(lineFacts(model, 'line-2').through).toEqual(['line-8'])
    expect(lineFacts(model, 'line-8').through).toEqual(['line-2'])
  })

  it('marks stops not in service, and only the track beyond the last one that is', () => {
    const facts = lineFacts(model, 'line-13')
    expect(facts.planned).toBe(4)
    expect(stopOf(facts, '西丽高铁站')).toMatchObject({ planned: true, plannedTrack: false })
    expect(facts.runs[0]!.stops.filter((s) => s.plannedTrack).map((s) => s.station.name)).toEqual(['潮汐公园', '歌剧院', '东角头'])
  })

  it('keeps a branch as its own run from the junction', () => {
    const facts = lineFacts(model, 'tram')
    expect(facts.runs.map((r) => r.branchName)).toEqual([undefined, '下围支线'])
    const [trunk, branch] = facts.runs
    expect(trunk!.stops.map((s) => s.station.id)).toContain(branch!.stops[0]!.station.id)
    expect(facts.stations).toBe(trunk!.stops.length + branch!.stops.length - 1)
  })
})
