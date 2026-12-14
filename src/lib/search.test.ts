/** Station names, historical spellings and local practices all lead to the same reader. */
import { describe, expect, it } from 'vitest'
import network from '../../data/cities/shenzhen/network.json'
import lore from '../../data/cities/shenzhen/lore.json'
import context from '../../data/cities/shenzhen/context.json'
import type { CityNetwork, LoreEntry } from '../types/network'
import { buildModel } from './model'
import { addPinyin, buildSearchIndex, searchStations } from './search'

const model = buildModel(network as unknown as CityNetwork, lore as LoreEntry[])
const items = buildSearchIndex(model)

describe('reading by name or story', () => {
  it('distinguishes the two Lo Wu stations and finds traditional names and English', () => {
    const index = buildSearchIndex(buildModel({ ...network, context } as unknown as CityNetwork, lore as LoreEntry[]))
    expect(searchStations(index, '罗湖').slice(0, 2).map((s) => s.id)).toEqual(['sz-罗湖', 'hk-lo-wu'])
    for (const word of ['香港羅湖', 'Lo Wu', '羅湖']) expect(searchStations(index, word)[0]?.id).toBe('hk-lo-wu')
    expect(searchStations(index, '落馬洲')[0]?.id).toBe('hk-lok-ma-chau')
    expect(searchStations(index, 'Sheung Shui')[0]?.id).toBe('hk-sheung-shui')
  })

  it.each([['水背', '水贝'], ['望天湖', '民治'], ['鱼灯舞', '沙头角']])('finds %s in the article for %s', (term, name) => {
    const [hit] = searchStations(items, ` ${term} `)
    expect(hit?.name).toBe(name)
    expect(hit?.excerpt).toContain(term)
    expect(hit?.excerpt).not.toMatch(/\n/)
  })

  it('keeps the search suggestions grounded in the texts', () => {
    for (const term of context.searchExamples) {
      expect(searchStations(items, term).some((hit) => hit.excerpt?.includes(term)), term).toBe(true)
    }
  })

  it('includes proposed names and the wording of dated records in full text', () => {
    for (const [query, name] of [['牛角龙', '锦龙'], ['牛角龙站', '锦龙'], ['臣田站', '宝田一路'], ['皇岗站正式开通', '福田口岸']] as const) {
      const match = searchStations(items, query)[0]
      expect(match?.name).toBe(name)
      expect(match?.excerpt).toContain(query)
    }
  })

  it('ranks the name before incidental mentions and ignores single-character article matches', () => {
    const hits = searchStations(items, '罗湖', 100)
    expect(hits[0]?.name).toBe('罗湖')
    expect(hits[0]?.excerpt).toBeUndefined()
    expect(hits.some((hit) => hit.excerpt)).toBe(true)
    expect(searchStations(items, '水', 100).every((hit) => hit.name.includes('水'))).toBe(true)
    expect(searchStations(items, 'A水')).toEqual([])
    expect(searchStations(items, '  ')).toEqual([])
  })

  it('keeps both routes together and retains English, pinyin and initials', async () => {
    const bilingual = buildSearchIndex(model)
    await addPinyin(bilingual)
    const hits = searchStations(bilingual, 'Futian Checkpoint')
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ name: '福田口岸', lines: ['line-4', 'line-10'] })
    expect(searchStations(bilingual, 'che gong miao')[0]?.name).toBe('车公庙')
    expect(searchStations(bilingual, 'CGM')[0]?.name).toBe('车公庙')
  })
})
