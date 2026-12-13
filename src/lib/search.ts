import type { NetworkModel } from './model'

export interface SearchItem {
  id: string
  name: string
  nameEn: string
  lines: string[]
  hasLore: boolean
  en: string
  py: string
  initials: string
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '')

/** One entry per station name: out-of-gate pairs such as 福田口岸 (4 / 10) read as one place. */
export function buildSearchIndex(m: NetworkModel): SearchItem[] {
  const byName = new Map<string, SearchItem>()
  for (const s of m.stations) {
    const seen = byName.get(s.name)
    if (seen) {
      for (const id of s.lines) if (!seen.lines.includes(id)) seen.lines.push(id)
      seen.hasLore ||= m.lore.has(s.id)
      continue
    }
    byName.set(s.name, {
      id: s.id,
      name: s.name,
      nameEn: s.nameEn ?? '',
      lines: [...s.lines],
      hasLore: m.lore.has(s.id),
      en: norm(s.nameEn ?? ''),
      py: '',
      initials: '',
    })
  }
  return [...byName.values()]
}

let pinyinLib: Promise<typeof import('pinyin-pro')> | null = null

/** Adds full pinyin and initials (e.g. "cgm" for 车公庙). The dictionary loads on first use. */
export async function addPinyin(items: SearchItem[]): Promise<void> {
  pinyinLib ??= import('pinyin-pro')
  const { pinyin } = await pinyinLib
  for (const it of items) {
    const syllables = pinyin(it.name, { toneType: 'none', type: 'array' }) as string[]
    it.py = norm(syllables.join(''))
    it.initials = syllables.map((s) => norm(s).charAt(0)).join('')
  }
}

export function searchStations(items: SearchItem[], query: string, limit = 8): SearchItem[] {
  const q = query.trim()
  if (!q) return []
  const ql = norm(q)
  const scored: { it: SearchItem; s: number }[] = []
  for (const it of items) {
    let s = 0
    if (it.name === q) s = 100
    else if (it.name.startsWith(q)) s = 90
    else if (it.name.includes(q)) s = 70
    if (ql) {
      if (it.initials === ql) s = Math.max(s, 88)
      else if (it.initials.startsWith(ql)) s = Math.max(s, 80)
      if (it.py.startsWith(ql)) s = Math.max(s, 78)
      if (it.en.startsWith(ql)) s = Math.max(s, 76)
      else if (ql.length >= 3 && it.en.includes(ql)) s = Math.max(s, 52)
      if (ql.length >= 3 && it.py.includes(ql)) s = Math.max(s, 50)
    }
    if (s) scored.push({ it, s: s + (it.hasLore ? 3 : 0) + it.lines.length * 0.5 })
  }
  scored.sort((a, b) => b.s - a.s || a.it.name.length - b.it.name.length)
  return scored.slice(0, limit).map((x) => x.it)
}
