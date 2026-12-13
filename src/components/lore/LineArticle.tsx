import { motion } from 'motion/react'
import { useLayoutEffect, useMemo, useRef, type CSSProperties, type Ref } from 'react'
import { dotDate, yearOf } from '../../lib/era'
import { lineFacts, type LineStop, type StopLink } from '../../lib/line'
import type { NetworkModel } from '../../lib/model'
import type { CityEras, EraSection } from '../../types/era'
import { ArrowIcon, ChevronIcon } from '../ui/icons'
import { LineMark } from '../ui/LineChip'
import { item, SectionHead } from './parts'

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

interface Props {
  model: NetworkModel
  lineId: string
  eras: CityEras | null
  /** The stop the reader came back from: the list reopens there. */
  place: string | null
  onLine(lineId: string): void
  onBoard(stationId: string, seqKey?: string): void
  /** A stop pointed at in the list, to be shown on the map. */
  onPeek(stationId: string | null): void
  onEra(year: number): void
}

export function LineArticle({ model, lineId, eras, place, onLine, onBoard, onPeek, onEra }: Props) {
  const placeRef = useRef<HTMLLIElement>(null)
  const facts = useMemo(() => lineFacts(model, lineId), [model, lineId])
  const openings = useMemo(
    () => [...(eras?.lines.find((l) => l.lineId === lineId)?.sections ?? [])].sort((a, b) => a.opened.localeCompare(b.opened)),
    [eras, lineId],
  )

  useLayoutEffect(() => {
    const row = placeRef.current
    const scroller = row?.closest('.drawer-scroll')
    if (!row || !scroller) return
    const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    scroller.scrollTop += offset - scroller.clientHeight * 0.3
  }, [])

  const line = model.lineById.get(lineId)
  if (!line) return null
  const { first, last } = facts
  const figures = [
    { label: '车站', value: facts.stations },
    { label: '换乘', value: facts.transfers },
    { label: '小记', value: facts.notes },
    { label: '首通', value: openings[0] ? yearOf(openings[0].opened) : 0 },
  ].filter((f) => f.value > 0)

  return (
    <div className="lc" style={{ '--c': line.color } as CSSProperties}>
      <motion.div variants={item} className="st-lines">
        <LineMark line={line} size="lg" />
        {facts.through.map((id) => {
          const other = model.lineById.get(id)
          return (
            other && (
              <button key={id} type="button" className="chip is-link lc" style={{ '--c': other.color } as CSSProperties} onClick={() => onLine(id)}>
                <span className="lp-thru">贯通</span>
                <LineMark line={other} size="sm" />
                <span className="chip-name">{other.name}</span>
                <ChevronIcon className="chip-go" />
              </button>
            )
          )
        })}
      </motion.div>
      <motion.h2 variants={item} className="st-name">
        {line.name}
      </motion.h2>
      {first && last && (
        <motion.div variants={item} className="lp-ends">
          <p className="lp-route">
            {first.name}
            <i className="lp-dash" />
            {last.name}
          </p>
          {first.nameEn && last.nameEn && (
            <p className="lp-route-en" lang="en">
              {first.nameEn} — {last.nameEn}
            </p>
          )}
        </motion.div>
      )}
      <motion.dl variants={item} className="lp-figures">
        {figures.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </motion.dl>
      {facts.planned > 0 && (
        <motion.p variants={item} className="lp-note">
          其中 {facts.planned} 站暂未开通，图上以虚线标示。
        </motion.p>
      )}

      {openings.length > 0 && (
        <motion.section variants={item} className="sec">
          <SectionHead cn="年代" en="Openings" />
          <div className="conn">
            {openings.map((s, i) => (
              <Opening key={s.id} model={model} section={s} first={i === 0} onOpen={() => onEra(yearOf(s.opened))} />
            ))}
          </div>
        </motion.section>
      )}

      <motion.section variants={item} className="sec" onPointerLeave={() => onPeek(null)}>
        <SectionHead cn="沿线" en="Stations" />
        {facts.runs.map((run) => (
          <div key={run.key}>
            {run.branchName && <h3 className="lp-branch">{run.branchName}</h3>}
            <ol className="lp-stops">
              {run.stops.map((stop, i) => {
                const next = run.stops[i + 1]
                const here = stop.station.id === place
                return (
                  <Stop
                    key={stop.station.id}
                    ref={here ? placeRef : undefined}
                    model={model}
                    stop={stop}
                    here={here}
                    before={i === 0 ? undefined : stop.plannedTrack ? 'planned' : 'open'}
                    after={!next ? undefined : next.plannedTrack ? 'planned' : 'open'}
                    onOpen={() => onBoard(stop.station.id, run.key)}
                    onLine={onLine}
                    onPeek={onPeek}
                  />
                )
              })}
            </ol>
          </div>
        ))}
      </motion.section>
    </div>
  )
}

/** One stretch of the line and the day it opened; the 年代 view has the sources. */
function Opening({ model, section, first, onOpen }: { model: NetworkModel; section: EraSection; first: boolean; onOpen(): void }) {
  const name = (id: string) => model.stationById.get(id)?.name ?? id
  return (
    <button type="button" className="conn-row is-link" onClick={onOpen} title={`在年代里看 ${yearOf(section.opened)} 年`}>
      <time className="lp-date" dateTime={section.opened}>
        {dotDate(section.opened)}
      </time>
      <span className="conn-text">
        {name(section.from)} — {name(section.to)}
      </span>
      <span className="lp-added">{first ? `${section.newStations} 站` : `+${section.newStations} 站`}</span>
      <ArrowIcon className="conn-go" width={14} height={14} />
    </button>
  )
}

function linkTitle(link: StopLink, name: string) {
  switch (link.kind) {
    case 'transfer':
      return `换乘${name}`
    case 'through':
      return `与${name}贯通运营`
    case 'out-of-gate':
      return `出站换乘${name}`
    case 'walk':
      return `${link.meters ? `步行约 ${link.meters} 米` : '步行可达'} · ${name}`
  }
}

function Stop({
  ref,
  model,
  stop,
  here,
  before,
  after,
  onOpen,
  onLine,
  onPeek,
}: {
  ref?: Ref<HTMLLIElement>
  model: NetworkModel
  stop: LineStop
  here: boolean
  /** Track on either side, none at the ends. */
  before?: 'open' | 'planned'
  after?: 'open' | 'planned'
  onOpen(): void
  onLine(lineId: string): void
  onPeek(stationId: string | null): void
}) {
  const { station, links, planned } = stop
  const entry = model.lore.get(station.id)
  const summary = entry?.summary
  return (
    <li
      ref={ref}
      className={cls('lp-stop', here && 'is-here', planned && 'is-planned', links.some((l) => l.kind === 'transfer' || l.kind === 'out-of-gate') && 'is-xfer', !!entry?.folklore?.trim() && 'has-note')}
      data-before={before}
      data-after={after}
      onPointerEnter={(e) => e.pointerType === 'mouse' && onPeek(station.id)}
    >
      <i className="lp-dot" aria-hidden="true" />
      <button type="button" className="lp-open" onClick={onOpen} onFocus={() => onPeek(station.id)} onBlur={() => onPeek(null)}>
        <span className="lp-name">{station.name}</span>
        {planned ? (
          <span className="lp-closed">暂未开通</span>
        ) : (
          station.nameEn && (
            <span className="lp-en" lang="en">
              {station.nameEn}
            </span>
          )
        )}
      </button>
      {links.length > 0 && (
        <span className="lp-links">
          {links.map((link) => {
            const other = model.lineById.get(link.lineId)!
            const title = linkTitle(link, other.name)
            return (
              <button key={link.lineId} type="button" className="lp-link" data-kind={link.kind} title={title} aria-label={title} onClick={() => onLine(link.lineId)}>
                <LineMark line={other} size="sm" />
              </button>
            )
          })}
        </span>
      )}
      {summary && <p className="lp-summary">{summary}</p>}
    </li>
  )
}
