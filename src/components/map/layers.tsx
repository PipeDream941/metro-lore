/** The SVG of the map, one memoised layer for each kind of thing in scene.ts. */
import { animate, AnimatePresence, usePresence, usePresenceData, useReducedMotion } from 'motion/react'
import { Fragment, memo, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import type { DistrictOverlay } from '../../types/network'
import type { Tongue } from './redraw'
import type { OverviewLabel, Scene, SceneStation } from './scene'

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')
const vars = (v: Record<string, string | number>) => v as CSSProperties

/** One reusable SVG group per set of lines, so a transfer belongs to either spotlight. */
function byLines<T extends { lines: string }>(kind: string, items: T[], render: (item: T) => ReactNode) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const group = groups.get(item.lines)
    if (group) group.push(item)
    else groups.set(item.lines, [item])
  }
  return Array.from(groups, ([lines, group]) => (
    <g key={lines} id={groupId(kind, lines)}>
      {group.map(render)}
    </g>
  ))
}

/** Tracks and stops use map units, badges and overview names use screen pixels. */
interface LayerProps {
  scene: Scene
  lines?: string[]
}

/** A shared marker, name or connection is painted once, even at a four-line station. */
const belongs = (group: string, lines: string[]) => group.split(' ').some((id) => lines.includes(id))

/** Match a highlight to its source without copying paths, text or live station classes. */
const groupId = (kind: string, lines: string) => `metro-${kind}-${lines.replaceAll(' ', '+')}`

/** What a highlight shows: a set of lines, with no names, Chinese ones or both languages (see detailAt). */
interface Lit {
  lines: string
  detail: number
}

const opacityOf = (el: Element) => Number(getComputedStyle(el).opacity)

/** Crossfade whole sets, leaving the backing layer untouched. */
function Highlight({ lines, detail = 0, children }: { lines: string[]; detail?: number; children: ReactNode }) {
  const lit: Lit = { lines: lines.join(' '), detail }
  return (
    <g className="map-highlight">
      <AnimatePresence custom={lit}>
        <HighlightSet key={`${lit.lines}|${detail}`} {...lit}>
          {children}
        </HighlightSet>
      </AnimatePresence>
    </g>
  )
}

/**
 * One set, painted over those it takes over from. Two sets of the same lines differ only in their
 * names. Faded through each other the lines would dim halfway, so the one with fewer names is
 * there in full throughout, and only the names that differ are seen to come or go.
 */
function HighlightSet({ lines, detail, children }: Lit & { children: ReactNode }) {
  const ref = useRef<SVGGElement>(null)
  const reduced = useReducedMotion()
  const [present, remove] = usePresence()
  const next = usePresenceData() as Lit
  const seen = useRef(false)
  const to = present || (next.lines === lines && next.detail > detail) ? 1 : 0
  useLayoutEffect(() => {
    const g = ref.current!
    const below = g.previousElementSibling as SVGGElement | null
    let from = 1
    if (seen.current) from = opacityOf(g)
    else if (below) from = below.dataset.lines === lines && Number(below.dataset.detail) > detail ? opacityOf(below) : 0
    seen.current = true
    const show = (opacity: number) => (g.style.opacity = String(opacity))
    const end = () => {
      show(to)
      if (!present) remove()
    }
    // One replaced before it was ever seen has nothing to fade, and need not be drawn.
    if (reduced || (from === to && (present || !to))) return end()
    show(from)
    // Faded by hand rather than by the browser, which makes a drawing that is new and already in
    // an animation of its own at two sizes as the camera sets off, for twice the memory.
    const fade = animate(from, to, { duration: present ? 0.36 : 0.24, ease: [0.22, 1, 0.36, 1], onUpdate: show, onComplete: end })
    return () => fade.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present, to])
  return (
    <g ref={ref} data-lines={lines} data-detail={detail}>
      {children}
    </g>
  )
}

/** The whole network, as it recedes under a spotlight. */
export const Network = memo(function Network({ scene, playing }: { scene: Scene; playing: boolean }) {
  return (
    <g className="map-base">
      <Lines scene={scene} playing={playing} />
      <Links scene={scene} playing={playing} />
      <Stations scene={scene} />
    </g>
  )
})

/**
 * The lines in the spotlight, with their tour trail, stops and names in paint order. All of it is
 * one drawing: tracks, names and each language apart, every one took as much memory as the whole map.
 */
export const Spotlight = memo(function Spotlight({ scene, lines, detail }: LayerProps & { detail: number }) {
  const groups = lines && meeting(scene, lines)
  return (
    <>
      {lines && groups && (
        <Highlight lines={lines} detail={detail}>
          {scene.lines.map((l) => lines.includes(l.id) && <use key={`track-${l.id}`} href={`#metro-track-${l.id}`} />)}
          {scene.through.map((t, i) => belongs(t.lines, lines) && <use key={t.key} href={`#metro-through-${i}`} />)}
          {scene.outOfGate.map((t, i) => belongs(t.lines, lines) && <use key={t.key} href={`#metro-transfer-${i}`} />)}
          <use href="#metro-trail" />
          {groups.map((group) => <use key={group} href={`#${groupId('stop', group)}`} />)}
          {detail > 0 && groups.map((group) => <use key={`name-${group}`} href={`#${groupId(detail > 2 ? 'en' : 'cn', group)}`} />)}
        </Highlight>
      )}
      {/* Only these few stops need to sit above unrelated tracks. Fade each in its own small
          bounds rather than keeping a second drawing of the entire network. */}
      {Array.from(scene.aboveTracks, (s) => (
        <g key={s.id} className="map-base" style={{ opacity: lines && belongs(s.lines, lines) ? 1 : undefined }}>
          {marker(s)}
        </g>
      ))}
    </>
  )
})

/** The sets of lines that meet any of these, each a group of stops and names to light up as one. */
function meeting(scene: Scene, lines: string[]) {
  const groups = new Set<string>()
  for (const s of scene.stations) if (belongs(s.lines, lines)) groups.add(s.lines)
  return Array.from(groups)
}

/**
 * The lines' own pins are drawn again rather than referenced like the rest: each move of the
 * camera sets every pin, and a reference is torn down and rebuilt whenever its source changes.
 */
export const Pins = memo(function Pins({ scene, lines, items }: LayerProps & { items: OverviewLabel[] }) {
  return (
    <>
      <g className="map-base">
        <Badges scene={scene} />
        <Overview scene={scene} items={items} />
      </g>
      {lines && (
        <Highlight lines={lines}>
          <Badges scene={scene} lines={lines} />
          <Overview scene={scene} items={items} lines={lines} />
        </Highlight>
      )}
    </>
  )
})

export const Districts = memo(function Districts({ overlay }: { overlay: DistrictOverlay }) {
  return (
    <g className="districts">
      {overlay.regions.map((district) => (
        <g key={district.id}>
          <path className="district-boundary" d={district.boundary} />
          <g className="pin" style={vars({ '--x': `${district.label.x}px`, '--y': `${district.label.y}px` })}>
            <text className="district-label" textAnchor="middle" dominantBaseline="middle">{district.name}</text>
          </g>
        </g>
      ))}
    </g>
  )
})

export const Frames = memo(function Frames({ scene }: { scene: Scene }) {
  return (
    <g className="frames">
      {scene.frames.map((f) => (
        <g key={f.key}>
          <rect className="inset-frame" x={f.box.x0} y={f.box.y0} width={f.box.x1 - f.box.x0} height={f.box.y1 - f.box.y0} rx={12} />
          <g className="pin" style={vars({ '--x': `${f.box.x0 + 10}px`, '--y': `${f.box.y0 + 8}px` })}>
            <text className="inset-cap" x={4} y={13}>
              {f.title}
            </text>
          </g>
        </g>
      ))}
    </g>
  )
})

const Lines = memo(function Lines({ scene, playing }: { scene: Scene; playing: boolean }) {
  const draw = playing ? 'ln-draw' : ''
  const len = playing ? { pathLength: 1 } : {}
  return (
    <g className="lines">
      {scene.lines.map((l) => {
        const trunkTiming = vars({ '--delay': `${l.delay}ms`, '--dur': `${l.dur}ms` })
        const plannedTiming = vars({ '--delay': `${l.delay + l.dur}ms` })
        return (
          <g key={l.id} id={`metro-track-${l.id}`} className="ln-g lc" data-line={l.id} style={vars({ '--c': l.color, '--lw': `${l.lw}px` })}>
            <path className={cls('ln ln-casing', draw)} d={l.trunk} style={trunkTiming} {...len} />
            {l.branches.map((b, i) => (
              <path key={i} className={cls('ln ln-casing', draw)} d={b.d} style={vars({ '--delay': `${b.delay}ms`, '--dur': `${b.dur}ms` })} {...len} />
            ))}
            {l.planned && <path className={cls('ln ln-casing', playing && 'fade-draw')} d={l.planned} style={plannedTiming} />}
            <path className={cls('ln ln-stroke', draw)} d={l.trunk} style={trunkTiming} {...len} />
            {l.branches.map((b, i) => (
              <path key={i} className={cls('ln ln-stroke', draw)} d={b.d} style={vars({ '--delay': `${b.delay}ms`, '--dur': `${b.dur}ms` })} {...len} />
            ))}
            {l.planned && <path className={cls('ln ln-planned', playing && 'fade-draw')} d={l.planned} style={plannedTiming} />}
          </g>
        )
      })}
    </g>
  )
})

const Links = memo(function Links({ scene, playing }: { scene: Scene; playing: boolean }) {
  const end = scene.introEnd - 700
  return (
    <g className={cls('links', playing && 'fade-draw')} style={vars({ '--delay': `${end}ms` })}>
      {scene.through.map((t, i) => (
        <g key={t.key} id={`metro-through-${i}`} style={vars({ '--lw': `${t.lw}px` })}>
          <defs>
            <linearGradient id={`thru-${i}`} gradientUnits="userSpaceOnUse" x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y}>
              <stop className="lc" offset="0" style={vars({ '--c': t.colorA, stopColor: 'var(--lc)' })} />
              <stop className="lc" offset="1" style={vars({ '--c': t.colorB, stopColor: 'var(--lc)' })} />
            </linearGradient>
          </defs>
          <line className="ln ln-casing" x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} />
          <line className="ln ln-through" x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} stroke={`url(#thru-${i})`} />
        </g>
      ))}
      {scene.outOfGate.map((o, i) => (
        <line key={o.key} id={`metro-transfer-${i}`} className="xfer-link" x1={o.a.x} y1={o.a.y} x2={o.b.x} y2={o.b.y} />
      ))}
    </g>
  )
})

/**
 * Stops are placed by their centres and shaded by their fill. With a transform or an opacity
 * each, the browser splits them over a dozen layers as large as the map, and close up those
 * alone take a good part of the memory it has for drawings.
 */
function marker(s: SceneStation) {
  return (
    <g
      key={s.id}
      className={cls('st lc', s.xfer && 'is-xfer', s.planned && 'is-planned')}
      data-sid={s.id}
      data-lines={s.lines}
      style={vars({ '--c': s.color, '--r': `${s.r}px`, '--d': `${Math.round(s.delay)}ms` })}
    >
      <g className="st-pop">
        {s.hasNote && <circle className="st-glow" cx={s.x} cy={s.y} r={s.r + 5.5} />}
        <circle className="st-ring" cx={s.x} cy={s.y} r={s.r} />
        {s.hasNote && <circle className="st-lore" cx={s.x} cy={s.y} r={s.xfer ? 2 : 1.55} />}
      </g>
    </g>
  )
}

/** All stops safe to paint below the bright tracks share the same dimming layer as the lines. */
const Stations = memo(function Stations({ scene }: { scene: Scene }) {
  return (
    <g className="stations">
      {byLines('stop', scene.stations, (s) => scene.aboveTracks.has(s) ? null : marker(s))}
    </g>
  )
})

/** The names along the lines: the Chinese ones, or both languages in one drawing. See redraw.ts. */
export const Names = memo(function Names({ scene, tongue }: { scene: Scene; tongue: Tongue }) {
  return (
    <g className="labels">
      {byLines(tongue, scene.labels, (l) => (
        <Fragment key={l.id}>
          <text
            className={cls('lb lb-cn', l.xfer && 'is-xfer', l.planned && 'is-planned', l.halo && 'has-halo')}
            data-sid={l.id}
            data-lines={l.lines}
            x={l.p.tx}
            y={l.p.cnY}
            fontSize={l.fsCn}
            textAnchor={l.p.anchor}
          >
            {l.cn}
          </text>
          {tongue === 'en' && l.en.length > 0 && (
            <text className={cls('lb lb-en', l.halo && 'has-halo')} data-sid={l.id} data-lines={l.lines} fontSize={l.fsEn} textAnchor={l.p.anchor}>
              {l.en.map((t, i) => (
                <tspan key={i} x={l.p.tx} y={l.p.enY[i]}>
                  {t}
                </tspan>
              ))}
            </text>
          )}
        </Fragment>
      ))}
    </g>
  )
})

const Badges = memo(function Badges({ scene, lines }: LayerProps) {
  const badges = lines ? scene.badges.filter((b) => lines.includes(b.lineId)) : scene.badges
  return (
    <g className="badges">
      {badges.map((b) => (
        <g key={b.key} className="bdg lc" data-x={b.x} data-y={b.y} style={vars({ '--c': b.color, '--d': `${Math.round(b.delay)}ms` })}>
          <g className="bdg-body" transform={`translate(${b.ox} ${b.oy})`}>
            <rect x={-b.w / 2} y={-b.h / 2} width={b.w} height={b.h} rx={3.6} />
            <text y={3.6} textAnchor="middle" fill={b.ink}>
              {b.text}
            </text>
          </g>
        </g>
      ))}
    </g>
  )
})

const Overview = memo(function Overview({ scene, items, lines }: LayerProps & { items: OverviewLabel[] }) {
  const names = lines ? items.filter((o) => belongs(o.lines, lines)) : items
  return (
    <g className="ov">
      {names.map((o) => {
        const s = scene.stationById.get(o.id)!
        return (
          <g key={o.id} className="ov-item" data-sid={o.id} data-lines={o.lines} data-x={s.x} data-y={s.y} style={vars({ '--d': `${Math.round(s.delay + 260)}ms` })}>
            <text className={cls(o.halo && 'has-halo')} x={o.dx} y={o.dy} textAnchor={o.anchor}>
              {o.text}
            </text>
          </g>
        )
      })}
    </g>
  )
})

export function Fx({ scene, selectedId, ripple }: { scene: Scene; selectedId: string | null; ripple: { id: string; n: number; color: string } | null }) {
  const s = selectedId ? scene.stationById.get(selectedId) : undefined
  const r = ripple ? scene.stationById.get(ripple.id) : undefined
  return (
    <g className="fx" pointerEvents="none">
      {s && (
        <g key={s.id} className="fx-sel" transform={`translate(${s.x} ${s.y})`}>
          <circle className="fx-pulse" r={s.r + 4} />
          <circle className="fx-ring" r={s.r + 4.2} />
        </g>
      )}
      {r && ripple && (
        <g key={ripple.n} className="lc" transform={`translate(${r.x} ${r.y})`} style={vars({ '--c': ripple.color })}>
          <circle className="fx-ripple" r={r.r + 2} />
        </g>
      )}
    </g>
  )
}
