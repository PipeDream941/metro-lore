/**
 * The 年代 view, laid over the map: the network at the end of a chosen year. Owns the year,
 * its playback and its own keys, and keeps ?view=era&year= in the URL.
 */
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildEra, eraAt, yearOf, type EraModel } from '../../lib/era'
import type { NetworkModel } from '../../lib/model'
import { EraDock } from './EraDock'
import { EraMap, type EraMapHandle } from './EraMap'
import { LineCard } from './LineCard'

interface Props {
  model: NetworkModel
  archive: EraModel
  lineId: string | null
  onLine(id: string | null): void
  compact: boolean
  reducedMotion: boolean
  viewportHeight: number
  /** Year to open at, ahead of the one in the URL. */
  startYear?: number
  /** Another panel (About) has the keyboard. */
  paused: boolean
  onExit(): void
}

const CARD_W = 372

function initialYear(start: number, end: number, fallback: number, asked?: number) {
  const y = asked ?? Number(new URL(location.href).searchParams.get('year'))
  return Number.isInteger(y) && y >= start && y <= end ? y : fallback
}

export function EraView({ model, archive, lineId, onLine, compact, reducedMotion, viewportHeight, startYear, paused, onExit }: Props) {
  const present = useIsPresent()
  const eras = archive.data
  const lines = useMemo(() => archive.lines.map((l) => l.line), [archive])
  const focus = lineId && lines.some((l) => l.id === lineId) ? lineId : null
  const era = useMemo(() => focus ? buildEra(model, eras, focus) : archive, [model, archive, eras, focus])
  const [year, setYear] = useState(() => initialYear(era.start, era.end, era.stretches[0]?.year ?? era.start, startYear))
  const [dir, setDir] = useState(1)
  const [scrubbing, setScrubbing] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [replay, setReplay] = useState(0)
  const [cardOpen, setCardOpen] = useState(!compact)
  const [highlight, setHighlight] = useState<{ id: string; n: number } | null>(null)
  const mapRef = useRef<EraMapHandle>(null)
  const cardRef = useRef<HTMLElement>(null)
  const yearRef = useRef(year)
  yearRef.current = year
  const state = useMemo(() => eraAt(era, year), [era, year])
  const line = focus ? era.lines[0] : undefined

  useEffect(() => setCardOpen(!compact || !!startYear), [compact, startYear])

  const go = useCallback(
    (y: number, keepPlaying = false) => {
      const next = Math.min(Math.max(Math.round(y), era.start), era.end)
      if (!keepPlaying) setPlaying(false)
      if (next === yearRef.current) return
      setDir(Math.sign(next - yearRef.current))
      setYear(next)
    },
    [era],
  )

  /** Keep the year on a line change, unless nothing on that line was open yet. */
  const pickLine = (id: string | null) => {
    const first = eras.lines.find((l) => l.lineId === id)?.sections[0]
    go(first ? Math.max(year, yearOf(first.opened)) : year)
    setHighlight(null)
    onLine(id)
  }

  const togglePlay = useCallback(() => {
    if (playing) return setPlaying(false)
    if (yearRef.current >= era.end) {
      // From the top: the first year draws again from nothing.
      setDir(-1)
      setYear(era.start)
      setReplay((r) => r + 1)
    } else {
      go(yearRef.current + 1, true)
    }
    setPlaying(true)
  }, [playing, era, go])

  // Playback lingers on years that open track, long enough for the stroke to finish.
  useEffect(() => {
    if (!present || !playing) return
    const fresh = era.eventYears.get(year) ?? []
    const dwell = fresh.length && !reducedMotion ? Math.max(...fresh.map((s) => s.dur)) + 1300 : 620
    const t = window.setTimeout(() => {
      if (yearRef.current >= era.end) setPlaying(false)
      else go(yearRef.current + 1, true)
    }, dwell)
    return () => window.clearTimeout(t)
  }, [present, playing, year, replay, era, reducedMotion, go])

  const showSource = useCallback((id: string) => {
    setCardOpen(true)
    setHighlight((h) => ({ id, n: (h?.n ?? 0) + 1 }))
  }, [])

  useEffect(() => {
    if (!highlight) return
    const t = window.setTimeout(() => {
      const el = cardRef.current?.querySelector<HTMLElement>(`#era-src-${CSS.escape(highlight.id)}`)
      el?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' })
    }, 60)
    return () => window.clearTimeout(t)
  }, [highlight, reducedMotion])

  // Clear the archive link when exit starts. Effect cleanup can also run on mount in Strict Mode,
  // which used to remove and reinsert these keys after the line in a shared link.
  useEffect(() => {
    const url = new URL(location.href)
    if (present) {
      url.searchParams.delete('station')
      if (lineId) url.searchParams.set('line', lineId)
      else url.searchParams.delete('line')
      url.searchParams.set('view', 'era')
      url.searchParams.set('year', String(year))
    } else {
      url.searchParams.delete('view')
      url.searchParams.delete('year')
    }
    if (url.href !== location.href) history.replaceState(null, '', url)
  }, [present, lineId, year])

  useEffect(() => {
    if (paused || !present) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return
      const events = [...era.eventYears.keys()].sort((a, b) => a - b)
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowUp':
          e.preventDefault()
          go(e.shiftKey ? (events.find((y) => y > yearRef.current) ?? era.end) : yearRef.current + 1)
          break
        case 'ArrowLeft':
        case 'ArrowDown':
          e.preventDefault()
          go(e.shiftKey ? ([...events].reverse().find((y) => y < yearRef.current) ?? era.start) : yearRef.current - 1)
          break
        case 'PageUp':
          e.preventDefault()
          go(yearRef.current + 5)
          break
        case 'PageDown':
          e.preventDefault()
          go(yearRef.current - 5)
          break
        case 'Home':
          e.preventDefault()
          go(era.start)
          break
        case 'End':
          e.preventDefault()
          go(era.end)
          break
        case ' ':
          if (target?.closest?.('button, a')) return
          e.preventDefault()
          togglePlay()
          break
        case 'Escape':
          if (compact && cardOpen) setCardOpen(false)
          else onExit()
          break
        case '+':
        case '=':
          mapRef.current?.zoomBy(1.6)
          break
        case '-':
        case '_':
          mapRef.current?.zoomBy(1 / 1.6)
          break
        case '0':
          mapRef.current?.fit()
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [present, paused, era, go, togglePlay, compact, cardOpen, onExit])

  // What the panels cover, so new track is framed in the open part of the screen.
  const dock = compact ? 132 : 142
  const insets = useMemo(
    () =>
      compact
        ? { top: 0, left: 0, right: 0, bottom: dock + (cardOpen ? Math.round(viewportHeight * 0.46) : 0) }
        : { top: 0, left: 0, right: CARD_W + 44, bottom: dock },
    [compact, cardOpen, viewportHeight, dock],
  )
  const pad = useMemo(() => (compact ? { top: 92, right: 22, bottom: 16, left: 22 } : { top: 112, right: 40, bottom: 20, left: 48 }), [compact])

  const onInteract = useCallback(() => setPlaying(false), [])

  if (!era.lines.length) return null

  return (
    <motion.div className="era" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.25 } }} transition={{ duration: 0.45 }}>
      <EraMap
        key={focus ?? 'city'}
        ref={mapRef}
        model={model}
        era={era}
        state={state}
        replay={replay}
        settled={!scrubbing}
        reducedMotion={reducedMotion}
        insets={insets}
        pad={pad}
        onInteract={onInteract}
      />
      <EraDock
        era={era}
        state={state}
        dir={dir}
        playing={playing}
        compact={compact}
        cardOpen={cardOpen}
        onYear={(y) => go(y)}
        onScrub={setScrubbing}
        onPlay={togglePlay}
        onFit={() => mapRef.current?.fit()}
        onCard={() => setCardOpen((o) => !o)}
        onSource={showSource}
      />
      <AnimatePresence>
        {cardOpen && (
          <LineCard
            key="card"
            ref={cardRef}
            era={era}
            line={line}
            lines={lines}
            onPick={pickLine}
            state={state}
            compact={compact}
            highlight={highlight}
            onSource={showSource}
            onClose={compact ? () => setCardOpen(false) : undefined}
          />
        )}
      </AnimatePresence>
    </motion.div>
  )
}
