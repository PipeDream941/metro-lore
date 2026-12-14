/** A line's page: its ends and figures, when it opened, and every stop along it. */
import { motion } from 'motion/react'
import { useMemo, type CSSProperties } from 'react'
import { dotDate, stretchName, yearOf, type EraModel, type EraStretch } from '../../lib/era'
import { lineFacts, type LineStop, type StopLink } from '../../lib/line'
import type { NetworkModel } from '../../lib/model'
import { ArrowIcon, ChevronIcon } from '../ui/icons'
import { LineMark } from '../ui/LineChip'
import { item, SectionHead } from './parts'

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

interface Props {
  model: NetworkModel
  lineId: string
  eras: EraModel | null
  /** The stop the reader came back from, marked in the list. */
  place: string | null
  onLine(lineId: string): void
  onBoard(stationId: string, seqKey?: string): void
  /** A stop pointed at in the list, to be shown on the map. */
  onPeek(stationId: string | null): void
  onEra(year: number): void
}

export function LineArticle({ model, lineId, eras, place, onLine, onBoard, onPeek, onEra }: Props) {
  const facts = useMemo(() => lineFacts(model, lineId), [model, lineId])
  const history = eras?.lines.find((l) => l.line.id === lineId)
  const archive = history?.data
  const openings = history?.stretches ?? []
  const build = archive?.phases.flatMap((p) => p.milestones)
    .find((m) => m.date && ['先行工程', '开工', '开工仪式', '施工进度'].includes(m.kind))

  const line = model.lineById.get(lineId)
  if (!line) return null
  const { first, last } = facts
  const figures = [
    { label: '车站', value: facts.stations - facts.planned },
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
            <i className="lp-dash">—</i>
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
          另有 {facts.planned} 站尚未办理本线客运，沿线站表中单独标出。
        </motion.p>
      )}

      {archive && openings[0] && (
        <motion.section variants={item} className="sec">
          <SectionHead cn="线路档案" en="History" />
          <dl className="lp-facts">
            <dt>运营</dt>
            <dd>{archive.operator.name}{archive.operator.note && <small>{archive.operator.note}</small>}</dd>
            {build?.date && (
              <>
                <dt>{build.kind}</dt>
                <dd>
                  <time dateTime={build.date}>{dotDate(build.date)}</time>
                  <small>{build.text}</small>
                </dd>
              </>
            )}
          </dl>
          <div className="lp-history">
            <span>分段通车</span>
            <button type="button" onClick={() => onEra(yearOf(openings[0]!.opened))}>年代与出处 <ChevronIcon /></button>
          </div>
          <div className="conn">
            {openings.map((s, i) => (
              <Opening key={s.id} section={s} first={i === 0} onOpen={() => onEra(s.year)} />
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
                return (
                  <Stop
                    key={stop.station.id}
                    model={model}
                    stop={stop}
                    here={stop.station.id === place}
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
function Opening({ section, first, onOpen }: { section: EraStretch; first: boolean; onOpen(): void }) {
  return (
    <button type="button" className="conn-row is-link" onClick={onOpen} title={`在年代里看 ${yearOf(section.opened)} 年`}>
      <time className="lp-date" dateTime={section.opened}>
        {dotDate(section.opened)}
      </time>
      <span className="conn-text">
        {stretchName(section)}
        {section.serviceLabel && <small className="block">{section.serviceLabel}</small>}
      </span>
      <span className="lp-added">{first ? '' : '+'}{section.stated} 站</span>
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
  model,
  stop,
  here,
  before,
  after,
  onOpen,
  onLine,
  onPeek,
}: {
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
