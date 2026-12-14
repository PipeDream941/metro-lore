/** The year axis under the 年代 map, to drag, step or play, with the news of the year above it. */
import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { lineExtentAt, monthDay, stretchName, type EraModel, type EraYearState } from '../../lib/era'
import { FitIcon } from '../ui/icons'
import { LineMark } from '../ui/LineChip'
import { ArchiveIcon, PauseIcon, PlayIcon, ReplayIcon } from './icons'
import { Refs } from './Refs'

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')
const vars = (v: Record<string, string | number>) => v as CSSProperties
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)
/** Matches `--inset` on `.era-track`. */
const TRACK_INSET = 12
/** Closest two year labels may sit, centre to centre: a four-digit label plus air. */
const LABEL_GAP = 34

/*
 * What leaves the dock gives up its place by way of [inert] in era.css, not popLayout. That adds a
 * stylesheet to the document for each digit and each year's news, measures them, and takes it out
 * again: on every change of year, the whole map is styled and laid out once more before it shows.
 */
const roll = {
  enter: (dir: number) => ({ y: dir < 0 ? '-0.7em' : '0.7em', opacity: 0 }),
  center: { y: '0em', opacity: 1 },
  exit: (dir: number) => ({ y: dir < 0 ? '0.7em' : '-0.7em', opacity: 0 }),
}

/** Odometer: only the digits that change roll, in the direction time moved. */
function RollingYear({ year, dir }: { year: number; dir: number }) {
  return (
    <span className="era-digits">
      {String(year)
        .split('')
        .map((d, i) => (
          <span key={i} className="era-digit-slot">
            <AnimatePresence initial={false} custom={dir}>
              <motion.span
                key={d}
                className="era-digit"
                custom={dir}
                variants={roll}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.7 }}
              >
                {d}
              </motion.span>
            </AnimatePresence>
          </span>
        ))}
    </span>
  )
}

interface Props {
  era: EraModel
  state: EraYearState
  dir: number
  playing: boolean
  compact: boolean
  cardOpen: boolean
  onYear(year: number): void
  onScrub(active: boolean): void
  onPlay(): void
  onFit(): void
  onCard(): void
  onSource(id: string): void
}

export function EraDock(props: Props) {
  const { era, state, dir, playing, compact, cardOpen } = props
  const { start, end } = era
  const span = Math.max(1, end - start)
  const frac = (y: number) => (y - start) / span
  const trackRef = useRef<HTMLDivElement>(null)
  const grip = useRef<number | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [trackW, setTrackW] = useState(0)

  useLayoutEffect(() => {
    const el = trackRef.current!
    const measure = () => setTrackW(el.getBoundingClientRect().width)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fromPointer = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect()
    return clamp((clientX - r.left - TRACK_INSET) / Math.max(1, r.width - TRACK_INSET * 2), 0, 1)
  }
  const follow = (clientX: number) => {
    const f = fromPointer(clientX)
    setDrag(f)
    props.onYear(start + Math.round(f * span))
  }
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    grip.current = e.pointerId
    props.onScrub(true)
    follow(e.clientX)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (grip.current === e.pointerId) follow(e.clientX)
  }
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (grip.current !== e.pointerId) return
    grip.current = null
    setDrag(null)
    props.onScrub(false)
  }

  const years = Array.from({ length: end - start + 1 }, (_, i) => start + i)
  // Year labels in order of priority (the two ends, years that open track, every fifth year),
  // each kept only if it clears the labels already placed at this track width.
  const usable = Math.max(1, trackW - TRACK_INSET * 2)
  // One column per year on a narrow track. Even seven lines in 2022 fit above the rail.
  const stack = usable / span < 28
  const dotWidth = Math.max(2, Math.min(6, Math.floor(usable / span) - 1))
  const labelled: number[] = []
  for (const y of [start, end, ...[...era.eventYears.keys()].sort((a, b) => a - b), ...years.filter((y) => y % 5 === 0)])
    if (!labelled.includes(y) && labelled.every((s) => (Math.abs(s - y) / span) * usable >= LABEL_GAP)) labelled.push(y)
  const atEnd = state.year >= end
  const notes = (era.data.yearNotes ?? []).filter((n) => n.year === state.year)
  const lineOf = (id: string) => era.lines.find((l) => l.line.id === id)!.line

  return (
    <div className="era-dock">
      <div className="era-news" aria-live="polite">
        <AnimatePresence initial={false}>
          <motion.ul
            key={state.year}
            className="era-news-list"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.16 } }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          >
            {era.lines.length > 1 || state.fresh.length > 1 ? (
              <li className="era-news-item">
                <span className="era-news-route">{state.byLine.size} 条线路</span>
                <span className="era-news-meta">
                  {state.fresh.length ? `当年新增 ${state.freshStations.size} 站` : '当年没有新开区段'}
                </span>
              </li>
            ) : state.fresh.map((s) => (
              <li key={s.id} className="era-news-item lc" style={vars({ '--c': s.color })}>
                <LineMark line={lineOf(s.lineId)} size="sm" />
                <span className="era-news-route">{stretchName(s)}</span>
                <span className="era-news-meta">
                  {monthDay(s.opened)}{s.serviceLabel || '开通'} · 新增 {s.stops.length} 站
                </span>
                <Refs era={era} ids={s.sources} onSource={props.onSource} />
              </li>
            ))}
            {era.lines.length === 1 && !state.fresh.length && (
              <li className="era-news-item is-quiet">
                <span>{state.stations.size ? '当年运营范围' : `${era.scopeLabel}尚未通车`}</span>
                {era.lines.map((l) => {
                  const ext = lineExtentAt(l, state)
                  if (!ext.count) return null
                  return (
                    <span key={l.line.id} className="era-news-meta">
                      {l.line.name} {state.nameOf(ext.first!)}—{state.nameOf(ext.last!)} · {ext.count} 站
                    </span>
                  )
                })}
              </li>
            )}
            {notes.map((n, i) => (
              <li key={`note${i}`} className="era-news-item is-note">
                <span>{n.text}</span>
                <Refs era={era} ids={n.sources} onSource={props.onSource} />
              </li>
            ))}
          </motion.ul>
        </AnimatePresence>
      </div>

      <div className="era-bar glass">
        <div className="era-when" aria-hidden="true">
          <RollingYear year={state.year} dir={dir} />
          <span className="era-when-suffix">{state.year >= era.asOfYear ? '至今' : '年底'}</span>
        </div>

        <button
          type="button"
          className={cls('era-btn era-play', playing && 'is-on')}
          onClick={props.onPlay}
          aria-label={playing ? '暂停' : atEnd ? '从头播放' : '播放'}
          title={playing ? '暂停（空格）' : atEnd ? '从头播放（空格）' : '播放（空格）'}
        >
          <AnimatePresence initial={false}>
            <motion.span
              key={playing ? 'pause' : atEnd ? 'replay' : 'play'}
              className="era-btn-icon"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            >
              {playing ? <PauseIcon /> : atEnd ? <ReplayIcon /> : <PlayIcon />}
            </motion.span>
          </AnimatePresence>
        </button>

        <div
          ref={trackRef}
          className={cls('era-track', drag !== null && 'is-dragging', stack && 'is-stacked')}
          style={vars({ '--dot-width': dotWidth + 'px' })}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <span className="era-rail" />
          <span className="era-rail-fill" style={vars({ '--f': drag ?? frac(state.year) })} />
          {years.map((y) => {
            const events = era.eventYears.get(y)
            const routes = new Map(events?.map((s) => [s.lineId, s.color]))
            const major = y % 5 === 0
            const label = labelled.includes(y)
            return (
              <span
                key={y}
                className={cls('era-tick', events && 'has-event', major && 'is-major', y <= state.year && 'is-past', y === state.year && 'is-current')}
                style={vars({ '--f': frac(y) })}
                aria-hidden="true"
              >
                {events && (
                  <span className="era-tick-dots" style={vars({ '--routes': routes.size })}>
                    {[...routes].map(([id, color]) => (
                      <i key={id} className="lc" style={vars({ '--c': color })} />
                    ))}
                  </span>
                )}
                {label && <span className="era-tick-label">{y}</span>}
              </span>
            )
          })}
          <div
            className="era-thumb"
            role="slider"
            tabIndex={0}
            aria-label="年份"
            aria-valuemin={start}
            aria-valuemax={end}
            aria-valuenow={state.year}
            aria-valuetext={`${state.year} 年底`}
            style={vars({ '--f': drag ?? frac(state.year) })}
          >
            <span className="era-thumb-bubble">{state.year}</span>
            <span className="era-thumb-needle" />
          </div>
        </div>

        <button type="button" className="era-btn" onClick={props.onFit} aria-label="重新取景" title="重新取景（0）">
          <FitIcon />
        </button>
        {compact && (
          <button type="button" className={cls('era-btn', cardOpen && 'is-on')} onClick={props.onCard} aria-label="线路档案" aria-expanded={cardOpen}>
            <ArchiveIcon />
          </button>
        )}
      </div>
    </div>
  )
}
