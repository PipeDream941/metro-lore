/**
 * The reading panel: a drawer on the right, or a sheet from below on a phone. It holds a
 * station's page (here) or a line's (LineArticle), over a footer to travel along the line.
 */
import { animate, AnimatePresence, motion, useDragControls, useMotionValue, type Variants } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { serves, serviceEnds, stationLines } from '../../lib/line'
import { nearestLore, sequenceOf, stepFrom, type NetworkModel, type Sequence } from '../../lib/model'
import { dotDate, stationOpenings, type EraModel } from '../../lib/era'
import type { CrossingStop, LoreEntry, RailCrossing, Station } from '../../types/network'
import { crossingStops } from '../../lib/crossing'
import { ArrowIcon, ChevronIcon, CloseIcon, ExternalIcon, WalkIcon } from '../ui/icons'
import { LineChip, LineMark } from '../ui/LineChip'
import { LineArticle } from './LineArticle'
import { item, SectionHead } from './parts'

export const DRAWER_WIDTH = 408

const spring = { type: 'spring' as const, stiffness: 340, damping: 34, mass: 0.9 }

/** How one page gives way to the next. */
interface Turn {
  /** The way travelled along the line, 0 for up or down a level. */
  dir: number
  /** The next page opens scrolled to the stop the reader came back from, not at its top. */
  midway: boolean
}

/**
 * The old page fades as a whole, the new one block by block. Were a page and its blocks to fade
 * at once, the two would multiply and leave next to nothing to read halfway. Blocks come in one
 * after another from the top, except on a page that opens midway: all it shows there is its last
 * block, and the panel would stay blank until the turn of that one. The short wait it has keeps
 * the two pages from being read through each other.
 */
const article: Variants = {
  enter: ({ dir }: Turn) => ({ opacity: 1, x: dir * 26, y: dir ? 0 : 10 }),
  center: ({ midway }: Turn) => ({ opacity: 1, x: 0, y: 0, transition: { ...spring, ...(midway ? { delayChildren: 0.04 } : { staggerChildren: 0.045, delayChildren: 0.03 }) } }),
  exit: ({ dir }: Turn) => ({ opacity: 0, x: dir * -22, transition: { duration: 0.16, ease: 'easeIn' } }),
}

const EVIDENCE: Record<string, string> = {
  'place-history': '地名沿革',
  landmark: '相关地标',
  partial: '词源待考',
}

interface Props {
  model: NetworkModel
  /** The open station; without one the drawer shows the page of the line itself. */
  station?: Station
  borderStop?: CrossingStop
  lineId: string
  seqKey?: string
  archive: EraModel | null
  /** The stop the reader came back from to the line's page. */
  place: string | null
  direction: number
  compact: boolean
  viewportHeight: number
  onLineChange(lineId: string): void
  /** Open a line's own page. */
  onLine(lineId: string): void
  /** Start reading at one stop of the open line; `dir` when setting off from an end. */
  onBoard(stationId: string, seqKey?: string, dir?: 1 | -1): void
  onPeek(stationId: string | null): void
  onEra(year: number, platformLine?: string): void
  onStep(dir: 1 | -1): void
  onAlong(stationId: string): void
  onJump(stationId: string): void
  onShowPorts(): void
  onClose(): void
  onSheetChange(full: boolean): void
}

/** A page about one open station. */
type StationProps = Props & { station: Station }

export function LoreDrawer(props: Props) {
  const { model, station, lineId, place, direction, compact, viewportHeight, onClose } = props
  const scrollRef = useRef<HTMLDivElement>(null)
  const scrolled = useRef(0)
  const line = model.lineById.get(lineId)
  const { borderStop } = props
  const crossing = model.city.context?.crossing
  const page = borderStop?.id ?? station?.id ?? `line:${lineId}`
  const label = borderStop ? `${borderStop.name} · ${crossing?.name}` : station ? `${station.name} · 站点风物` : `${line?.name ?? ''} · 线路`

  // Return to the stop the reader left, including when a layout change replaces the scroll container.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const pages = [...el.querySelectorAll<HTMLElement>('.drawer-article')]
    const entering = pages.find((a) => a.dataset.page === page)
    if (entering) entering.style.translate = ''
    const here = entering?.querySelector('.is-here')
    const top = here ? el.scrollTop + here.getBoundingClientRect().top - el.getBoundingClientRect().top : 0
    el.scrollTop = top - el.clientHeight * 0.3
    const moved = el.scrollTop - scrolled.current
    scrolled.current = el.scrollTop
    // The page on its way out holds still while the scroll moves under it.
    for (const a of pages) if (a !== entering) a.style.translate = `0 ${(parseFloat(a.style.translate.split(' ')[1] ?? '') || 0) + moved}px`
  }, [page, compact])

  const turn: Turn = { dir: direction, midway: !station && !borderStop && !!place }

  const body = (
    <>
      <div ref={scrollRef} className="drawer-scroll" onScroll={(e) => void (scrolled.current = e.currentTarget.scrollTop)}>
        {/* Not popLayout, which adds a stylesheet to the document for every page that leaves and
            takes it out again. After either, the same style update of the map takes a third longer,
            within the click. .drawer-article[inert] in panels.css takes the page out of the flow. */}
        <AnimatePresence initial={false} custom={turn}>
          <motion.article
            key={page}
            data-page={page}
            className="drawer-article"
            custom={turn}
            variants={article}
            initial="enter"
            animate="center"
            exit="exit"
            aria-live={station || borderStop ? 'polite' : undefined}
          >
            {borderStop && crossing ? (
              <CrossingArticle stop={borderStop} crossing={crossing} onJump={props.onJump} />
            ) : station ? (
              <StationArticle {...props} station={station} />
            ) : (
              <LineArticle
                model={model}
                lineId={lineId}
                eras={props.archive}
                place={place}
                onLine={props.onLine}
                onBoard={props.onBoard}
                onPeek={props.onPeek}
                onEra={props.onEra}
              />
            )}
          </motion.article>
        </AnimatePresence>
      </div>
      {borderStop && crossing ? (
        <nav className="crossing-nav" aria-label={crossing.name}>
          {crossingStops(crossing).map((s) => (
            <button key={s.id} type="button" aria-current={s === borderStop ? 'page' : undefined} onClick={() => props.onJump(s.id)}>{s.name}</button>
          ))}
        </nav>
      ) : station ? <TourBar {...props} station={station} /> : <BoardBar model={model} lineId={lineId} onBoard={props.onBoard} />}
    </>
  )

  if (compact) return <Sheet viewportHeight={viewportHeight} onClose={onClose} onFull={props.onSheetChange} label={label}>{body}</Sheet>

  return (
    <motion.aside
      className="drawer"
      style={{ width: DRAWER_WIDTH }}
      aria-label={label}
      initial={{ opacity: 0, x: 40, scale: 0.985 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.985, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } }}
      transition={spring}
    >
      <button type="button" className="drawer-close" onClick={onClose} aria-label="关闭">
        <CloseIcon />
      </button>
      {body}
    </motion.aside>
  )
}

function Sheet({ children, viewportHeight, onClose, onFull, label }: { children: ReactNode; viewportHeight: number; onClose(): void; onFull(full: boolean): void; label: string }) {
  const controls = useDragControls()
  const height = Math.round(viewportHeight * 0.9)
  const peek = Math.round(viewportHeight * 0.5)
  const rest = height - peek
  const y = useMotionValue(height)

  useEffect(() => {
    const a = animate(y, rest, spring)
    return () => a.stop()
  }, [y, rest])

  return (
    <motion.aside
      className="drawer is-sheet"
      style={{ y, height }}
      aria-label={label}
      exit={{ y: height, transition: { duration: 0.28, ease: [0.4, 0, 1, 1] } }}
      drag="y"
      dragListener={false}
      dragControls={controls}
      dragConstraints={{ top: 0, bottom: height }}
      dragElastic={{ top: 0.04, bottom: 0.2 }}
      dragMomentum={false}
      onDragEnd={(_, info) => {
        const projected = y.get() + info.velocity.y * 0.2
        if (projected > height - peek * 0.45) return onClose()
        const full = projected < rest / 2
        onFull(full)
        animate(y, full ? 0 : rest, spring)
      }}
    >
      <div className="sheet-grip" onPointerDown={(e) => controls.start(e)}>
        <span />
        <button type="button" className="drawer-close" onClick={onClose} aria-label="关闭">
          <CloseIcon />
        </button>
      </div>
      {children}
    </motion.aside>
  )
}

/** Read a cross-border station in the regular drawer without offering a through train. */
function CrossingArticle({ stop, crossing, onJump }: { stop: CrossingStop; crossing: RailCrossing; onJump(id: string): void }) {
  const port = crossing.ports.find((p) => p.id === stop.id)
  const lore = { stationId: stop.id, summary: stop.summary, etymology: stop.history, folklore: stop.note, references: stop.references }
  return (
    <>
      <motion.div variants={item} className="border-kicker">香港 · {crossing.name}</motion.div>
      <motion.h2 variants={item} className="st-name">{stop.name}</motion.h2>
      <motion.p variants={item} className="st-en">
        {stop.localName !== stop.name && <span lang="zh-Hant">{stop.localName} · </span>}
        <span lang="en">{stop.nameEn}</span>
      </motion.p>
      {port?.stationIds[0] && (
        <motion.button variants={item} className="port-link" type="button" onClick={() => onJump(port.stationIds[0]!)}>
          <span>步行过关 · 查看深圳{port.checkpoint}</span><ArrowIcon width={14} height={14} />
        </motion.button>
      )}
      <LoreBody lore={lore} railway />
    </>
  )
}

/** Interleave documented place names with service dates without turning a draft into an operating name. */
function StationHistory({ model, station, paired, archive, onEra }: Pick<StationProps, 'model' | 'station' | 'archive' | 'onEra'> & { paired?: string }) {
  const openings = archive ? stationOpenings(archive, station.id, paired) : []
  const refs = model.lore.get(station.id)?.references ?? []
  const records = refs.flatMap((ref) => (ref.records ?? []).map((event) => ({ ...event, ref })))
  const events = [...records, ...openings.map((stretch) => ({ date: stretch.opened, stretch }))]
  if (!events.length) return null
  events.sort((a, b) => a.date.localeCompare(b.date))
  return (
    <motion.section variants={item} className="sec station-history">
      {records.length ? <SectionHead cn="本站沿革" en="Timeline" /> : <SectionHead cn="本站通车" en="Openings" />}
      <div className="conn">
        {events.map((event) => {
          const when = <time className="lp-date" dateTime={event.date}>{dotDate(event.date)}</time>
          if ('ref' in event) {
            const { date, ref, text, kind } = event
            return (
              <a key={date + text} className="conn-row is-link" href={ref.url} target="_blank" rel="noreferrer"
                title={ref.title} aria-label={date + ' ' + kind + ' ' + text + '，查看' + ref.title}>
                {when}
                <span className="history-kind">{kind}</span>
                <span className="conn-text">{text}</span>
                <ExternalIcon width={13} height={13} />
              </a>
            )
          }
          const s = event.stretch
          const line = model.lineById.get(s.lineId)!
          const action = s.serviceLabel || '通车'
          return (
            <button type="button" key={s.id} className="conn-row is-link" data-line={line.id}
              onClick={() => onEra(s.year, line.id)} title={`查看${line.name}${s.year}年档案与出处`}>
              {when}
              <LineMark line={line} size="sm" />
              <span className="conn-text">
                {line.name}{records.length > 0 && ' · ' + action}
                {!station.lines.includes(line.id) && <small>出站换乘</small>}
              </span>
              <ChevronIcon width={14} height={14} />
            </button>
          )
        })}
      </div>
    </motion.section>
  )
}

/** Follow a station across its platforms, port connections, article and dated sources. */
function StationArticle({ model, station, lineId, seqKey, onLineChange, onLine, onJump, onAlong, onShowPorts, archive, onEra }: StationProps) {
  const lore = model.lore.get(station.id)
  const crossing = model.city.context?.crossing
  const access = crossing?.roadAccess
  const port = crossing?.ports.find((p) => p.stationIds.includes(station.id))
  const lines = stationLines(model, station, lineId).map((id) => model.lineById.get(id)!)
  const paired = model.outOfGate.find((pair) => pair.includes(station.id))?.find((id) => id !== station.id)
  const history = <StationHistory model={model} station={station} paired={paired} archive={archive} onEra={onEra} />
  const isTerminal = model.terminals.some((t) => t.stationId === station.id)
  const pills: { text: string; tone?: 'accent' | 'quiet' }[] = []
  if (lines.length > 1) pills.push({ text: paired ? '出站换乘' : `换乘站 · ${lines.length} 线` })
  if (isTerminal) pills.push({ text: '线路端点', tone: 'quiet' })
  if (!serves(model, station, lineId)) pills.push({ text: `${lines[0]?.name ?? ''}暂未开通`, tone: 'quiet' })
  if (lore?.namingEvidence && EVIDENCE[lore.namingEvidence]) pills.push({ text: EVIDENCE[lore.namingEvidence]!, tone: 'accent' })

  return (
    <>
      <motion.div variants={item} className="st-lines">
        {lines.map((l) => {
          const other = !station.lines.includes(l.id) && paired
          return (
            <LineChip
              key={l.id}
              line={l}
              active={l.id === lineId}
              compact={lines.length > 2}
              onClick={() => other ? onJump(other) : (l.id === lineId ? onLine : onLineChange)(l.id)}
              title={other ? `出站换乘${l.name}` : l.id === lineId ? `查看${l.name}` : `沿${l.name}漫游`}
            />
          )
        })}
      </motion.div>
      <motion.h2 variants={item} className="st-name">
        {station.name}
      </motion.h2>
      {station.nameEn && (
        <motion.p variants={item} className="st-en" lang="en">
          {station.nameEn}
        </motion.p>
      )}
      {pills.length > 0 && (
        <motion.div variants={item} className="st-meta">
          {pills.map((p) => (
            <span key={p.text} className={`pill${p.tone ? ` pill-${p.tone}` : ''}`}>
              {p.text}
            </span>
          ))}
        </motion.div>
      )}
      {crossing && port && (
        <motion.button type="button" variants={item} className="port-link" onClick={onShowPorts} aria-label="查看两处口岸示意">
          <span>经{port.checkpoint}过关后，可在{crossing.name}{port.name}站乘车，经{crossing.via.name}往{crossing.towards}。</span>
          <ArrowIcon width={14} height={14} />
        </motion.button>
      )}
      {access?.stationId === station.id && (
        <motion.section variants={item} className="port-access">
          <strong>过关后 · 巴士接驳</strong>
          <p>{access.text}</p>
          {access.references.map((ref) => <a key={ref.url} href={ref.url} target="_blank" rel="noreferrer">{ref.title} ↗</a>)}
        </motion.section>
      )}
      {lore ? (
        <LoreBody lore={lore}>{history}</LoreBody>
      ) : (
        <>
          <Pending model={model} station={station} lineId={lineId} seqKey={seqKey} onAlong={onAlong} />
          {history}
        </>
      )}
      <Connections model={model} station={station} onJump={onJump} />
    </>
  )
}

function paragraphs(text: string) {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
}

function LoreBody({ lore, railway, children }: { lore: LoreEntry; railway?: boolean; children?: ReactNode }) {
  const refs = (lore.references ?? []).filter((r) => r?.title)
  return (
    <>
      {lore.summary && (
        <motion.p variants={item} className="lede">
          {lore.summary}
        </motion.p>
      )}
      {lore.etymology?.trim() && (
        <motion.section variants={item} className="sec">
          {railway ? <SectionHead cn="沿革" en="History" />
            : lore.namingEvidence === 'partial' ? <SectionHead cn="线索" en="Clues" />
            : lore.namingEvidence === 'landmark' ? <SectionHead cn="地标" en="Landmark" />
              : <SectionHead cn="地名" en="Place name" />}
          {paragraphs(lore.etymology).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </motion.section>
      )}
      {lore.folklore?.trim() && (
        <motion.section variants={item} className="sec">
          <SectionHead cn="风物小记" en="Local life" />
          {paragraphs(lore.folklore).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </motion.section>
      )}
      {children}
      {refs.length > 0 && (
        <motion.section variants={item} className="sec">
          <SectionHead cn="出处" en="Sources" />
          <ol className="refs">
            {refs.map((r, i) => (
              <li key={i} className="ref">
                <span className="ref-n">{i + 1}</span>
                <div>
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer noopener">
                      {r.title}
                      <ExternalIcon className="ref-ext" />
                    </a>
                  ) : (
                    <span className="ref-title">{r.title}</span>
                  )}
                  {r.publisher && <div className="ref-pub">{r.publisher}</div>}
                </div>
              </li>
            ))}
          </ol>
        </motion.section>
      )}
    </>
  )
}

function Pending({ model, station, lineId, seqKey, onAlong }: { model: NetworkModel; station: Station; lineId: string; seqKey?: string; onAlong(id: string): void }) {
  const near = nearestLore(model, station.id, lineId, seqKey)
  const line = model.lineById.get(lineId)
  const hint = (n: { id: string; hops: number } | undefined, dir: 'left' | 'right') =>
    n && (
      <button type="button" className="near-btn" onClick={() => onAlong(n.id)}>
        {dir === 'left' && <ArrowIcon dir="left" width={14} height={14} />}
        <span>{model.stationById.get(n.id)?.name}</span>
        <span className="near-hops">{n.hops} 站</span>
        {dir === 'right' && <ArrowIcon width={14} height={14} />}
      </button>
    )
  return (
    <motion.div variants={item} className="pending">
      <div className="pending-head">
        <span className="pending-seal" aria-hidden="true">待</span>
        <span>风物待考</span>
      </div>
      <p>这一站的站名由来与民俗还在查证。Metro Lore 只收录有出处的考据，宁缺毋滥。</p>
      {(near.prev || near.next) && line && (
        <div className="pending-near">
          <span className="pending-near-cap">沿{line.name}最近的考据</span>
          <div className="pending-near-row">
            {hint(near.prev, 'left')}
            {hint(near.next, 'right')}
          </div>
        </div>
      )}
    </motion.div>
  )
}

function Connections({ model, station, onJump }: { model: NetworkModel; station: Station; onJump(id: string): void }) {
  const rows: { key: string; icon?: 'walk'; text: string; to?: string; lineId?: string }[] = []
  for (const [a, b] of model.outOfGate) {
    const other = a === station.id ? b : b === station.id ? a : null
    if (!other) continue
    const s = model.stationById.get(other)!
    rows.push({ key: `oog-${other}`, text: `出站换乘 · ${s.lines.map((id) => model.lineById.get(id)?.name).join(' / ')} ${s.name}`, to: other, lineId: s.lines[0] })
  }
  for (const w of model.walking) {
    if (w.from === station.id) {
      const line = model.lineById.get(w.lineId)
      const target = w.to ? model.stationById.get(w.to) : undefined
      const dist = w.meters ? `步行约 ${w.meters} 米` : '步行可达'
      rows.push({ key: `walk-${w.lineId}-${w.to}`, icon: 'walk', text: `${dist} · ${line?.name ?? w.lineId}${target ? ` ${target.name}` : ''}`, to: w.to, lineId: w.lineId })
    } else if (w.to === station.id) {
      const from = model.stationById.get(w.from)
      if (!from) continue
      const dist = w.meters ? `步行约 ${w.meters} 米` : '步行可达'
      rows.push({ key: `walkback-${w.from}`, icon: 'walk', text: `${dist} · ${from.lines.map((id) => model.lineById.get(id)?.name).join(' / ')} ${from.name}`, to: w.from, lineId: from.lines[0] })
    }
  }
  for (const t of model.through) {
    if (t.a !== station.id && t.b !== station.id) continue
    rows.push({ key: `thru-${t.a}`, text: t.description ?? `${model.lineById.get(t.lineA)?.name}与${model.lineById.get(t.lineB)?.name}贯通运营` })
  }
  if (!rows.length) return null
  return (
    <motion.section variants={item} className="sec">
      <SectionHead cn="换乘" en="Connections" />
      <div className="conn">
        {rows.map((r) => {
          const line = r.lineId ? model.lineById.get(r.lineId) : undefined
          const content = (
            <>
              {r.icon === 'walk' ? <WalkIcon className="conn-icon" /> : line ? <LineMark line={line} size="sm" /> : <span className="conn-dot" />}
              <span className="conn-text">{r.text}</span>
              {r.to && <ArrowIcon className="conn-go" width={14} height={14} />}
            </>
          )
          return r.to ? (
            <button key={r.key} type="button" className="conn-row is-link" onClick={() => onJump(r.to!)}>
              {content}
            </button>
          ) : (
            <div key={r.key} className="conn-row">
              {content}
            </div>
          )
        })}
      </div>
    </motion.section>
  )
}

/** Reading along the line: where this station sits on it, and the stops either side. */
function TourBar({ model, station, lineId, seqKey, onStep, onAlong, onLine }: StationProps) {
  const line = model.lineById.get(lineId)
  const seq = sequenceOf(model, station.id, lineId, seqKey)
  const prev = stepFrom(model, station.id, lineId, -1, seqKey)
  const next = stepFrom(model, station.id, lineId, 1, seqKey)
  if (!line) return null
  const label = (s: typeof prev, end: string) => {
    if (!s) return { cap: end, name: '—' }
    const via = s.lineId !== lineId ? ` · 贯通${model.lineById.get(s.lineId)?.name ?? ''}` : ''
    return { cap: (end === '起点站' ? '上一站' : '下一站') + via, name: model.stationById.get(s.id)?.name ?? '' }
  }
  const p = label(prev, '起点站')
  const n = label(next, '终点站')
  const name = (id?: string) => model.stationById.get(id ?? '')?.name
  const noteCount = seq?.stationIds.filter((id) => model.lore.get(id)?.folklore?.trim()).length
  return (
    <footer className="tour lc" style={{ '--c': line.color } as CSSProperties}>
      {seq && (
        <LineStrip model={model} seq={seq} currentId={station.id} onStop={onAlong}>
          <span className="strip-title">
            <button type="button" className="strip-open" onClick={() => onLine(lineId)} title={`查看${line.name}`}>
              {seq.branchName ? `${line.name} · ${seq.branchName}` : line.name}
              <ChevronIcon className="strip-go" />
            </button>
            <span className="strip-count">
              {seq.stationIds.length} 站{noteCount ? ` · ${noteCount} 篇小记` : ''}
            </span>
          </span>
          <span className="strip-ends">
            {name(seq.stationIds[0])} — {name(seq.stationIds.at(-1))}
          </span>
        </LineStrip>
      )}
      <div className="tour-btns">
        <TourButton side="left" arrow="left" {...p} disabled={!prev} onClick={() => onStep(-1)} label={prev ? `上一站：${p.name}` : '已是起点站'} />
        <TourButton side="right" arrow="right" {...n} disabled={!next} onClick={() => onStep(1)} label={next ? `下一站：${n.name}` : '已是终点站'} />
      </div>
    </footer>
  )
}

/** The same footer on a line's page, before boarding: set off from either end. */
function BoardBar({ model, lineId, onBoard }: Pick<Props, 'model' | 'lineId' | 'onBoard'>) {
  const line = model.lineById.get(lineId)
  const seq = model.sequencesByLine.get(lineId)?.[0]
  if (!line || !seq) return null
  const ends = serviceEnds(model, lineId)
  if (!ends.first || !ends.last) return null
  const first = ends.first.id
  const last = ends.last.id
  const name = (id: string) => model.stationById.get(id)?.name ?? ''
  return (
    <footer className="tour lc" style={{ '--c': line.color } as CSSProperties}>
      <LineStrip model={model} seq={seq} onStop={(id) => onBoard(id, seq.key)}>
        <span className="strip-title">沿线漫游</span>
        <span className="strip-ends">任选一站，或从两端出发</span>
      </LineStrip>
      <div className="tour-btns">
        <TourButton side="left" arrow="right" cap="从起点出发" name={name(first)} onClick={() => onBoard(first, seq.key, 1)} label={`从起点站${name(first)}出发`} />
        <TourButton side="right" arrow="left" cap="从终点出发" name={name(last)} onClick={() => onBoard(last, seq.key, -1)} label={`从终点站${name(last)}出发`} />
      </div>
    </footer>
  )
}

/** `side` is the half of the footer it fills, `arrow` the way it travels along the strip above. */
function TourButton({ side, arrow, cap, name, label, disabled, onClick }: { side: 'left' | 'right'; arrow: 'left' | 'right'; cap: string; name: string; label: string; disabled?: boolean; onClick(): void }) {
  const icon = <ArrowIcon dir={arrow} className="tour-arrow" />
  return (
    <button type="button" className={`tour-btn is-${side}`} data-arrow={arrow} disabled={disabled} onClick={onClick} aria-label={label}>
      {arrow === 'left' && icon}
      <span className="tour-text">
        <span className="tour-cap">{cap}</span>
        <span className="tour-name">{name}</span>
      </span>
      {arrow === 'right' && icon}
    </button>
  )
}

/** Every stop of one route in a row; `children` caption it. */
function LineStrip({ model, seq, currentId, onStop, children }: { model: NetworkModel; seq: Sequence; currentId?: string; onStop(id: string): void; children: ReactNode }) {
  return (
    <div className="strip-wrap">
      <div className="strip-head">{children}</div>
      <div className="strip" role="group" aria-label={`${model.lineById.get(seq.lineId)?.name ?? ''}沿线站点`}>
        {seq.stationIds.map((id) => {
          const s = model.stationById.get(id)!
          const current = id === currentId
          return (
            <button
              key={id}
              type="button"
              className={['strip-stop', current && 'is-current', model.lore.get(id)?.folklore?.trim() && 'has-note', stationLines(model, s, seq.lineId).length > 1 && 'is-xfer'].filter(Boolean).join(' ')}
              data-name={s.name}
              aria-label={s.name}
              aria-current={current ? 'location' : undefined}
              onClick={() => !current && onStop(id)}
            >
              <i />
            </button>
          )
        })}
      </div>
    </div>
  )
}
