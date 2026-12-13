import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { NetworkModel } from '../../lib/model'
import { addPinyin, buildSearchIndex, searchStations } from '../../lib/search'
import { SearchIcon } from './icons'
import { LineMark } from './LineChip'

const spring = { type: 'spring' as const, stiffness: 420, damping: 34 }

function Highlight({ text, query }: { text: string; query: string }) {
  const i = query ? text.indexOf(query.trim()) : -1
  if (i < 0) return <>{text}</>
  const q = query.trim()
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  )
}

export function SearchPalette({ open, model, onClose, onPick }: { open: boolean; model: NetworkModel; onClose(): void; onPick(id: string): void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [pinyinReady, setPinyinReady] = useState(false)
  const items = useMemo(() => buildSearchIndex(model), [model])
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!open || pinyinReady) return
    let alive = true
    addPinyin(items)
      .then(() => alive && setPinyinReady(true))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [open, items, pinyinReady])

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  // pinyinReady re-runs the search once initials become available.
  const results = useMemo(() => searchStations(items, query, 8), [items, query, pinyinReady]) // eslint-disable-line react-hooks/exhaustive-deps
  const featured = useMemo(() => items.filter((it) => it.hasLore).slice(0, 12), [items])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const pick = (id: string) => {
    onPick(id)
    onClose()
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, Math.max(0, results.length - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault()
      pick(results[active]!.id)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="palette-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onPointerDown={onClose}>
          <motion.div
            className="palette glass"
            role="dialog"
            aria-modal="true"
            aria-label="搜索站名"
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.14 } }}
            transition={spring}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="palette-field">
              <SearchIcon className="palette-icon" width={20} height={20} />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKey}
                placeholder="站名、拼音首字母或英文"
                role="combobox"
                aria-expanded={results.length > 0}
                aria-controls="palette-list"
                aria-activedescendant={results[active] ? `palette-opt-${active}` : undefined}
                aria-autocomplete="list"
                spellCheck={false}
                autoComplete="off"
              />
              <kbd>esc</kbd>
            </div>
            {query.trim() ? (
              <ul id="palette-list" ref={listRef} role="listbox" className="palette-list">
                {results.length ? (
                  results.map((r, i) => (
                    <li
                      key={r.id}
                      id={`palette-opt-${i}`}
                      role="option"
                      aria-selected={i === active}
                      className="palette-item"
                      onPointerMove={() => setActive(i)}
                      onClick={() => pick(r.id)}
                    >
                      <span className="pi-name">
                        <Highlight text={r.name} query={query} />
                      </span>
                      <span className="pi-en">{r.nameEn}</span>
                      <span className="pi-lines">
                        {r.lines.map((id) => {
                          const l = model.lineById.get(id)
                          return l ? <LineMark key={id} line={l} size="sm" /> : null
                        })}
                      </span>
                      <span className={`pi-lore${r.hasLore ? ' is-on' : ''}`} title={r.hasLore ? '有考据' : undefined} />
                    </li>
                  ))
                ) : (
                  <li className="palette-empty">没有找到「{query.trim()}」</li>
                )}
              </ul>
            ) : (
              featured.length > 0 && (
                <div className="palette-featured">
                  <span className="pf-cap">已考据的车站</span>
                  <div className="pf-list">
                    {featured.map((it) => (
                      <button key={it.id} type="button" className="pf-chip" onClick={() => pick(it.id)}>
                        {it.name}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
