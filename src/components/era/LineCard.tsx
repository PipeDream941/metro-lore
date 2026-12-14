/** A line's file in the 年代 view: its strip of stops as of that year, and its dated milestones with sources. */
import { motion } from 'motion/react'
import { forwardRef, type CSSProperties } from 'react'
import { dotDate, lineExtentAt, milestoneTime, stretchName, type EraLineModel, type EraModel, type EraYearState } from '../../lib/era'
import { bezierTimeAt } from '../../lib/timing'
import type { Line } from '../../types/network'
import { ChevronIcon, CloseIcon, ExternalIcon } from '../ui/icons'
import { LineMark } from '../ui/LineChip'
import { Refs } from './Refs'

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')
/** Same curve the map draws with, so the strip fills as the stroke reaches each stop. */
const drawTime = bezierTimeAt(0.45, 0, 0.25, 1)

interface Props {
  era: EraModel
  line?: EraLineModel
  lines: Line[]
  onPick(id: string | null): void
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

/** The yearly index links to the exact line and keeps unusually busy years scrollable. */
function YearIndex({ era, state, onPick }: Props) {
  const events = [...state.fresh].sort((a, b) => a.opened.localeCompare(b.opened))
  const changed = new Set(events.map((s) => s.lineId))
  const active = era.lines.filter((l) => state.byLine.has(l.line.id) && !changed.has(l.line.id))
  return (
    <>
      {events.length > 0 && (
        <section className="era-list">
          <h3>当年开通</h3>
          {events.map((s) => {
            const line = era.lines.find((l) => l.line.id === s.lineId)!.line
            return (
              <button type="button" key={s.id} onClick={() => onPick(s.lineId)} aria-label={line.name + ' ' + stretchName(s)}>
                <LineMark line={line} size="sm" />
                <span>{stretchName(s)}</span>
                <time dateTime={s.opened}>{s.opened.length === 7 ? `${Number(s.opened.slice(5))} 月` : dotDate(s.opened.slice(5))}</time>
                <ChevronIcon />
              </button>
            )
          })}
        </section>
      )}
      {active.length > 0 && (
        <section className="era-list">
          <h3>{events.length ? '其他运营线路' : '当年运营线路'}</h3>
          {active.map((l) => {
            const ext = lineExtentAt(l, state)
            return (
              <button type="button" key={l.line.id} onClick={() => onPick(l.line.id)} aria-label={l.line.name + '档案'}>
                <LineMark line={l.line} size="sm" />
                <span>{state.nameOf(ext.first!)} — {state.nameOf(ext.last!)}{l.routes.length > 1 ? ' 等' : ''}</span>
                <span>{ext.count} 站</span>
                <ChevronIcon />
              </button>
            )
          })}
        </section>
      )}
      <footer className="era-card-foot">
        <p>选择线路，查看建设、运营与通车记录和出处。</p>
        <p>{era.data.convention}{era.data.coverage.note}</p>
      </footer>
    </>
  )
}

/** The same selector stays in reach inside the compact sheet and the desktop archive. */
export const LineCard = forwardRef<HTMLElement, Props>(function LineCard(props, ref) {
  const { line, lines, era, state, compact, onClose, onPick } = props
  const trunk = line?.routes[0] ?? []
  const title = line?.line.name ?? '全部线路'
  return (
    <motion.aside
      ref={ref}
      className={cls('era-card glass lc', compact && 'is-sheet')}
      style={{ '--c': line?.line.color ?? 'var(--accent)' } as CSSProperties}
      aria-label={title + '档案'}
      {...(compact ? sheet : panel)}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
    >
      <header className="era-card-head">
        {line && <LineMark line={line.line} />}
        <div className="era-card-titles">
          <h2 className="era-card-title">
            {title}
            <ChevronIcon />
            <select aria-label="年代线路" value={line?.line.id ?? ''} onChange={(e) => {
              onPick(e.target.value || null)
              e.target.blur()
            }}>
              <option value="">全部线路</option>
              {lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </h2>
          <p className="era-card-sub">
            {line ? <>现图 · {era.nameAt(trunk[0]!)} — {era.nameAt(trunk[trunk.length - 1]!)}{line.routes.length > 1 ? ' 等' : ''} · {line.stationIds.length} 站</>
              : <>{state.year} 年 · {state.byLine.size} 条运营线路 · {state.stations.size} 个站点</>}
          </p>
        </div>
        {onClose && (
          <button type="button" className="era-card-close" onClick={onClose} aria-label="收起档案">
            <CloseIcon />
          </button>
        )}
      </header>
      <div className="era-card-scroll" key={line?.line.id ?? state.year}>
        {line ? <LineHistory {...props} line={line} /> : <YearIndex {...props} />}
      </div>
    </motion.aside>
  )
})

/** Dates and references for the line currently isolated on the map. */
function LineHistory({ era, line, state, highlight, onSource }: Props & { line: EraLineModel }) {
  const ids = line.stationIds
  const ext = lineExtentAt(line, state)
  const operator = line.data.operator
  const cited = new Set<string>([
    ...operator.sources,
    ...line.data.sections.flatMap((s) => s.sources),
    ...line.data.phases.flatMap((p) => p.milestones.flatMap((m) => m.sources ?? [])),
    ...(era.data.yearNotes ?? []).flatMap((n) => n.sources ?? []),
  ])
  const sources = era.data.sources.map((s, i) => ({ ...s, n: i + 1 })).filter((s) => cited.has(s.id))
  const arrive = new Map<string, number>()
  for (const s of state.fresh) for (const stop of s.stops) arrive.set(stop.id, Math.round(120 + drawTime(stop.at) * s.dur))
  const now = state.year >= era.asOfYear ? `截至 ${era.data.asOf.slice(0, 4)} 年 ${Number(era.data.asOf.slice(5, 7))} 月` : `截至 ${state.year} 年底`

  return (
    <>
      <section className="era-now">
        <p className="era-now-cap">{now}</p>
        <p className="era-now-text">
          {ext.count ? (
            <>
              {state.nameOf(ext.first!)}
              <span className="era-dash">—</span>
              {state.nameOf(ext.last!)}{line.routes.length > 1 ? ' 等' : ''}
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
              title={state.nameOf(id)}
            />
          ))}
        </div>
      </section>

      <section className="era-operator">
        <h3>现行运营单位</h3>
        <p>{operator.name}<Refs era={era} ids={operator.sources} onSource={onSource} /></p>
        {operator.note && <p>{operator.note}</p>}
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
        <p>{era.data.coverage.note}</p>
      </footer>
    </>
  )
}
