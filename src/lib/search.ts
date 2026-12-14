/** Search names first, then the sourced text so a historic name can lead to a modern stop. */
import { crossingStops } from './crossing'
import type { NetworkModel } from './model'

export interface SearchItem {
  id: string
  name: string
  nameEn: string
  lines: string[]
  hasLore: boolean
  hasNote: boolean
  story: string
  en: string
  py: string
  initials: string
  railway?: string
  aliases?: string[]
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
    const entry = m.lore.get(s.id)
    const seen = byName.get(s.name)
    if (seen) {
      for (const id of s.lines) if (!seen.lines.includes(id)) seen.lines.push(id)
      continue
    }
    byName.set(s.name, {
      id: s.id,
      name: s.name,
      nameEn: s.nameEn ?? '',
      lines: [...s.lines],
      hasLore: !!entry,
      hasNote: !!entry?.folklore?.trim(),
      story: entry ? [
        entry.summary, entry.etymology, entry.folklore,
        ...(entry.references ?? []).flatMap((ref) => ref.records?.map((r) => r.text) ?? []),
      ].filter(Boolean).join('\n') : '',
      en: norm(s.nameEn ?? ''),
      py: '',
      initials: '',
    })
  }
  const crossing = m.city.context?.crossing
  const items = [...byName.values()]
  if (crossing) for (const stop of crossingStops(crossing)) {
    items.push({
      id: stop.id, name: stop.name, nameEn: stop.nameEn, railway: crossing.name,
      aliases: [stop.name, stop.localName].flatMap((n) => [n, '香港' + n, '港铁' + n, '港鐵' + n]),
      lines: [], hasLore: true, hasNote: !!stop.note,
      story: [stop.summary, stop.history, stop.note].join('\n'),
      en: norm(stop.nameEn), py: '', initials: '',
    })
  }
  return items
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

export type SearchHit = SearchItem & { excerpt?: string }

/** Keep the match near the start of the preview, even on a narrow phone. */
function excerptAt(story: string, index: number, length: number): string {
  const from = Math.max(story.lastIndexOf('\n', index), story.lastIndexOf('。', index - 1)) + 1
  const start = Math.max(from, index - 5)
  const rest = story.slice(index + length).split(/\n|(?<=。)/, 1)[0]!
  const tail = rest.length > 22 ? rest.slice(0, 22) + '…' : rest
  return (start > from ? '…' : '') + story.slice(start, index + length) + tail
}

/** A single common character would swamp the name matches with incidental mentions. */
export function searchStations(items: SearchItem[], query: string, limit = 8): SearchHit[] {
  const q = query.trim()
  if (!q) return []
  const ql = norm(q)
  const hasHan = /\p{Script=Han}/u.test(q)
  const inStories = q.length >= 2 && hasHan
  const scored: { it: SearchHit; s: number }[] = []
  for (const it of items) {
    let s = 0
    if (it.name === q || it.aliases?.includes(q)) s = 100
    else if (it.aliases?.some((n) => n.startsWith(q))) s = 89
    else if (it.name.startsWith(q)) s = 90
    else if (it.name.includes(q)) s = 70
    if (ql && !hasHan) {
      if (it.initials === ql) s = Math.max(s, 88)
      else if (it.initials.startsWith(ql)) s = Math.max(s, 80)
      if (it.py.startsWith(ql)) s = Math.max(s, 78)
      if (it.en.startsWith(ql)) s = Math.max(s, 76)
      else if (ql.length >= 3 && it.en.includes(ql)) s = Math.max(s, 52)
      if (ql.length >= 3 && it.py.includes(ql)) s = Math.max(s, 50)
    }
    if (s) scored.push({ it, s: s + (it.hasLore ? 3 : 0) + it.lines.length * 0.5 })
    else if (inStories) {
      const index = it.story.indexOf(q)
      if (index >= 0) scored.push({ it: { ...it, excerpt: excerptAt(it.story, index, q.length) }, s: 20 + 1 / (index + 1) })
    }
  }
  scored.sort((a, b) => b.s - a.s || a.it.name.length - b.it.name.length)
  return scored.slice(0, limit).map((x) => x.it)
}
