import { motion } from 'motion/react'
import { forwardRef, type CSSProperties } from 'react'
import { dotDate, lineExtentAt, milestoneTime, type EraLineModel, type EraModel, type EraYearState } from '../../lib/era'
import { bezierTimeAt } from '../../lib/timing'
import { CloseIcon, ExternalIcon } from '../ui/icons'
import { LineMark } from '../ui/LineChip'
import { Refs } from './Refs'

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')
/** Same curve the map draws with, so the strip fills as the stroke reaches each stop. */
const drawTime = bezierTimeAt(0.45, 0, 0.25, 1)

interface Props {
  era: EraModel
  line: EraLineModel
  state: EraYearState
  compact: boolean
  /** Source to bring into view and mark, with a counter so the same one can be asked twice. */
  highlight: { id: string; n: number } | null
  onSource(id: string): void
  onClose?: () => void
}

const sheet = {
  initial: { y: 28, opacity: 0 },
  animate: { y: 0, opacity: 1 },
  exit: { y: 24, opacity: 0, transition: { duration: 0.18 } },
}
const panel = {
  initial: { x: 18, opacity: 0 },
  animate: { x: 0, opacity: 1 },
  exit: { x: 14, opacity: 0, transition: { duration: 0.16 } },
}

export const LineCard = forwardRef<HTMLElement, Props>(function LineCard({ era, line, state, compact, highlight, onSource, onClose }, ref) {
  const ids = line.stationIds
  const ext = lineExtentAt(line, state)
  const first = ids[0] ? era.names.get(ids[0]) : ''
  const last = ids.length ? era.names.get(ids[ids.length - 1]!) : ''
  const cited = new Set<string>([
    ...line.data.sections.flatMap((s) => s.sources),
    ...line.data.phases.flatMap((p) => p.milestones.flatMap((m) => m.sources ?? [])),
    ...(era.data.yearNotes ?? []).flatMap((n) => n.sources ?? []),
  ])
  const sources = era.data.sources.map((s, i) => ({ ...s, n: i + 1 })).filter((s) => cited.has(s.id))
  const arrive = new Map<string, number>()
  for (const s of state.fresh) for (const stop of s.stops) arrive.set(stop.id, Math.round(120 + drawTime(stop.at) * s.dur))
  const now = state.year >= era.asOfYear ? `截至 ${era.data.asOf.slice(0, 4)} 年 ${Number(era.data.asOf.slice(5, 7))} 月` : `截至 ${state.year} 年底`

  return (
    <motion.aside
      ref={ref}
      className={cls('era-card glass lc', compact && 'is-sheet')}
      style={{ '--c': line.line.color } as CSSProperties}
      aria-label={`${line.line.name}档案`}
      {...(compact ? sheet : panel)}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
    >
      <header className="era-card-head">
        <LineMark line={line.line} />
        <div className="era-card-titles">
          <h2 className="era-card-title">{line.line.name}</h2>
          <p className="era-card-sub">
            {first} — {last} · {ids.length} 站
          </p>
        </div>
        {onClose && (
          <button type="button" className="era-card-close" onClick={onClose} aria-label="收起档案">
            <CloseIcon />
          </button>
        )}
      </header>

      <div className="era-card-scroll">
        <section className="era-now">
          <p className="era-now-cap">{now}</p>
          <p className="era-now-text">
            {ext.count ? (
              <>
                {era.names.get(ext.first!)}
                <span className="era-dash">—</span>
                {era.names.get(ext.last!)}
                <span className="era-now-count">{ext.count} 站运营</span>
              </>
            ) : (
              '尚未开通'
            )}
          </p>
          <div className="era-strip" role="img" aria-label={`${ids.length} 站中已开通 ${ext.count} 站`}>
            {ids.map((id) => (
              <i
                key={id}
                className={cls(state.stations.has(id) && 'is-open', state.freshStations.has(id) && 'is-fresh')}
                style={arrive.has(id) ? ({ '--d': `${arrive.get(id)}ms` } as CSSProperties) : undefined}
                title={era.names.get(id)}
              />
            ))}
          </div>
        </section>

        {line.data.phases.map((phase) => (
          <section key={phase.name} className="era-phase">
            <h3 className="era-phase-head">
              <span>{phase.name}</span>
              <span className="era-phase-extent">{phase.extent}</span>
            </h3>
            <ol className="era-ms">
              {phase.milestones.map((m, i) => (
                <li key={i} className="era-m" data-time={milestoneTime(m, state.year)} data-kind={m.kind}>
                  <div className="era-m-when">{m.date ? <time dateTime={m.date}>{dotDate(m.date)}</time> : <span className="era-pending">待考</span>}</div>
                  <div className="era-m-body">
                    <span className="era-kind">{m.kind}</span>
                    <p className="era-m-text">
                      {m.text}
                      <Refs era={era} ids={m.sources} onSource={onSource} />
                    </p>
                    {m.note && <p className="era-m-note">{m.note}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}

        <section className="era-sources">
          <h3 className="era-sources-head">来源</h3>
          <ol>
            {sources.map((s) => (
              <li key={highlight?.id === s.id ? `${s.id}:${highlight.n}` : s.id} id={`era-src-${s.id}`} className={cls('era-src', highlight?.id === s.id && 'is-marked')} data-mark={highlight?.id === s.id ? highlight.n : undefined}>
                <span className="era-src-n">{s.n}</span>
                <div>
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.title}
                      <ExternalIcon className="ref-ext" />
                    </a>
                  ) : (
                    <span className="era-src-title">{s.title}</span>
                  )}
                  <p className="era-src-pub">{[s.publisher, s.date && dotDate(s.date), s.locator].filter(Boolean).join(' · ')}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <footer className="era-card-foot">
          <p>{era.data.convention}</p>
          <p>
            {era.network ? '' : `本预览只绘 ${era.lines.map((l) => l.line.name).join('、')}，其余 ${era.missing.length} 条线路尚未逐段核实。`}
            {era.data.coverage.note}
          </p>
        </footer>
      </div>
    </motion.aside>
  )
})
