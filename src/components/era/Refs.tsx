import type { EraModel } from '../../lib/era'

/** Superscript source numbers; numbering follows the data's source list everywhere. */
export function Refs({ era, ids, onSource }: { era: EraModel; ids?: string[]; onSource(id: string): void }) {
  if (!ids?.length) return null
  const order = era.data.sources.map((s) => s.id)
  return (
    <sup className="era-refs">
      {ids.map((id) => {
        const n = order.indexOf(id) + 1
        const src = era.sources.get(id)
        if (!n || !src) return null
        return (
          <button key={id} type="button" className="era-ref" onClick={() => onSource(id)} title={`${src.title}${src.publisher ? ` · ${src.publisher}` : ''}`} aria-label={`来源 ${n}：${src.title}`}>
            {n}
          </button>
        )
      })}
    </sup>
  )
}
