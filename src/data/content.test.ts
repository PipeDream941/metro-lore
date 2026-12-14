/** The written content of every city: each entry lands on the map, cites its sources and fits the page. */
import { describe, expect, it } from 'vitest'
import { buildModel } from '../lib/model'
import type { CityNetwork, LoreEntry } from '../types/network'

const networks = import.meta.glob<{ default: CityNetwork }>('../../data/cities/*/network.json', { eager: true })
const lores = import.meta.glob<{ default: LoreEntry[] }>('../../data/cities/*/lore.json', { eager: true })

/** Collects every miss before failing, so one run lists all there is to fix. */
const none = (misses: string[]) => expect(misses, `\n${misses.join('\n')}\n`).toEqual([])

/** A public citation can link straight to a page, with no embedded credentials. */
function isPublicLink(value: string) {
  if (/\s/.test(value) || !URL.canParse(value)) return false
  const url = new URL(value)
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
}

describe.each(Object.entries(networks).map(([path, m]) => [path.split('/').at(-2)!, path, m.default] as const))('%s', (_, path, network) => {
  const lore = lores[path.replace('network.json', 'lore.json')]?.default ?? []
  const model = buildModel(network, lore)
  const each = (miss: (e: LoreEntry) => string | false | undefined) => lore.flatMap((e) => miss(e) || []).map(String)

  it('puts every entry on the map, one for each station', () => {
    const reached = new Set([...model.lore.values()])
    none(each((e) => !reached.has(e) && `${e.stationId}: no station shows this entry`))
    const seen = new Set<string>()
    none(each((e) => (seen.has(e.stationId) ? `${e.stationId}: entered twice` : (seen.add(e.stationId), false))))
  })

  it('cites a source for every entry', () => {
    none(each((e) => !e.references?.length && `${e.stationId}: no references`))
    none(each((e) => e.references?.some((r) => !r.title?.trim() || !r.publisher?.trim()) && `${e.stationId}: a reference without title or publisher`))
    none(each((e) => e.references?.some((r) => r.url && !isPublicLink(r.url)) && `${e.stationId}: a reference with a broken link`))
    none(each((e) => {
      const links = e.references?.map((r) => r.url).filter(Boolean) ?? []
      return new Set(links).size !== links.length && `${e.stationId}: duplicate link`
    }))
  })

  it('links dated local records to their own source and retains the supplied precision', () => {
    for (const e of lore) {
      const seen = new Set<string>()
      for (const ref of e.references ?? []) for (const row of ref.records ?? []) {
        expect(ref.url && isPublicLink(ref.url), e.stationId).toBe(true)
        expect(row.kind.trim() && row.text.trim(), e.stationId).toBeTruthy()
        expect(row.date, e.stationId).toMatch(/^\d{4}(-\d{2}(-\d{2})?)?$/)
        const date = new Date(row.date)
        expect(date.toISOString().slice(0, row.date.length), e.stationId).toBe(row.date)
        const key = row.date + row.text
        expect(seen.has(key), e.stationId).toBe(false)
        seen.add(key)
      }
    }
  })

  // Folklore may stay empty: better none than one without a source.
  it('says where the name comes from, and how sure that is', () => {
    none(each((e) => (['summary', 'etymology'] as const).some((k) => !e[k]?.trim()) && `${e.stationId}: no summary or no etymology`))
    none(each((e) => !['place-history', 'landmark', 'partial'].includes(e.namingEvidence ?? '') && `${e.stationId}: unknown namingEvidence ${e.namingEvidence}`))
  })

  it('is typeset as Chinese: full-width punctuation, no stray spaces', () => {
    const han = '[\\u4e00-\\u9fff]'
    const slip = new RegExp(`${han}[,;:?!]|[,;:?!]${han}|${han} +${han}|[，。；：]{2}`)
    none(each((e) => [e.summary, e.etymology, e.folklore].map((s) => s?.match(slip)?.[0]).filter(Boolean).map((s) => `${e.stationId}: “${s}”`).join() || false))
  })

  it('keeps summaries to the two lines they get in a list', () => {
    none(each((e) => (e.summary?.length ?? 0) > 40 && `${e.stationId}: ${e.summary!.length} characters`))
  })
})
