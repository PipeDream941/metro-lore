/** Station search, opened with / or ⌘K. */
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { NetworkModel } from '../../lib/model'
import { addPinyin, buildSearchIndex, searchStations } from '../../lib/search'
import { SearchIcon } from './icons'
import { LineMark } from './LineChip'

const spring = { type: 'spring' as const, stiffness: 420, damping: 34 }

/** Mark only the matched text in either the name or the article excerpt. */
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
  const inputRef = useRef<HTMLInputElement>(null)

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
  const examples = useMemo(
    () => model.city.context?.searchExamples?.filter((word) => items.some((it) => it.story.includes(word))) ?? [],
    [model, items],
  )
  // Spread the opening suggestions across the city instead of listing the start of the first line.
  const featured = useMemo(() => {
    const entries = items.filter((it) => it.hasLore && !it.railway)
    const count = Math.min(entries.length, examples.length ? 6 : 12)
    return Array.from({ length: count }, (_, i) => entries[Math.floor((i * entries.length) / count)]!)
  }, [items, examples])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const pick = (id: string) => {
    onPick(id)
    onClose()
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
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
            aria-label="搜索站名与风物"
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.14 } }}
            transition={spring}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="palette-field">
              <SearchIcon className="palette-icon" width={20} height={20} />
              <input
                ref={inputRef}
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKey}
                placeholder="站名、拼音、英文或风物"
                aria-label="搜索站名与风物"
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
                      {r.excerpt ? (
                        <span className="pi-excerpt" title={r.excerpt}>
                          <Highlight text={r.excerpt} query={query} />
                        </span>
                      ) : (
                        <span className="pi-en">{r.nameEn}</span>
                      )}
                      <span className="pi-lines">
                        {r.railway && <span className="pi-crossing">{r.railway}</span>}
                        {r.lines.map((id) => {
                          const l = model.lineById.get(id)
                          return l ? <LineMark key={id} line={l} size="sm" /> : null
                        })}
                      </span>
                      <span className={`pi-lore${r.hasNote ? ' is-on' : ''}`} title={r.hasNote ? '有风物小记' : undefined} />
                    </li>
                  ))
                ) : (
                  <li className="palette-empty">没有找到「{query.trim()}」</li>
                )}
              </ul>
            ) : (
              featured.length > 0 && (
                <div className="palette-featured">
                  {examples.length > 0 && (
                    <>
                      <span className="pf-cap">试试旧地名或风物</span>
                      <div className="pf-list pf-keywords">
                        {examples.map((word) => (
                          <button key={word} type="button" className="pf-chip" onClick={() => {
                            setQuery(word)
                            inputRef.current?.focus()
                          }}>
                            {word}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <span className="pf-cap">从一站读起</span>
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
