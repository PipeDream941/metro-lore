import { memo, type CSSProperties } from 'react'
import type { DistrictOverlay } from '../../types/network'
import type { OverviewLabel, Scene } from './scene'

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')
const vars = (v: Record<string, string | number>) => v as CSSProperties

export const Districts = memo(function Districts({ overlay, visible }: { overlay: DistrictOverlay; visible: boolean }) {
  return (
    <g className="district-layer" data-visible={visible}>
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

export const Lines = memo(function Lines({ scene, playing }: { scene: Scene; playing: boolean }) {
  const draw = playing ? 'ln-draw' : ''
  const len = playing ? { pathLength: 1 } : {}
  return (
    <g className="lines">
      {scene.lines.map((l) => {
        const trunkTiming = vars({ '--delay': `${l.delay}ms`, '--dur': `${l.dur}ms` })
        const plannedTiming = vars({ '--delay': `${l.delay + l.dur}ms` })
        return (
          <g key={l.id} className="ln-g lc" data-line={l.id} style={vars({ '--c': l.color, '--lw': `${l.lw}px` })}>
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

export const Links = memo(function Links({ scene, playing }: { scene: Scene; playing: boolean }) {
  const end = scene.introEnd - 700
  return (
    <g className={cls('links', playing && 'fade-draw')} style={vars({ '--delay': `${end}ms` })}>
      {scene.through.map((t, i) => (
        <g key={t.key} className="thru" data-lines={t.lines} style={vars({ '--lw': `${t.lw}px` })}>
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
      {scene.outOfGate.map((o) => (
        <line key={o.key} className="xfer-link" data-lines={o.lines} x1={o.a.x} y1={o.a.y} x2={o.b.x} y2={o.b.y} />
      ))}
    </g>
  )
})

export const Stations = memo(function Stations({ scene }: { scene: Scene }) {
  return (
    <g className="stations">
      {scene.stations.map((s) => (
        <g
          key={s.id}
          className={cls('st lc', s.xfer && 'is-xfer', s.planned && 'is-planned')}
          data-sid={s.id}
          data-lines={s.lines}
          transform={`translate(${s.x} ${s.y})`}
          style={vars({ '--c': s.color, '--d': `${Math.round(s.delay)}ms` })}
        >
          <g className="st-pop">
            {s.lore && <circle className="st-glow" r={s.r + 5.5} />}
            <circle className="st-ring" r={s.r} />
            {s.lore && <circle className="st-lore" r={s.xfer ? 2 : 1.55} />}
          </g>
        </g>
      ))}
    </g>
  )
})

/**
 * Chinese and English names live in two flat layers so a zoom-level change fades
 * two groups instead of starting hundreds of per-label transitions mid-flight.
 */
export const Labels = memo(function Labels({ scene }: { scene: Scene }) {
  return (
    <g className="labels">
      <g className="lb-layer lb-layer-cn">
        {scene.labels.map((l) => (
          <text
            key={l.id}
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
        ))}
      </g>
      <g className="lb-layer lb-layer-en">
        {scene.labels.map((l) =>
          l.en.length ? (
            <text key={l.id} className={cls('lb lb-en', l.halo && 'has-halo')} data-sid={l.id} data-lines={l.lines} fontSize={l.fsEn} textAnchor={l.p.anchor}>
              {l.en.map((t, i) => (
                <tspan key={i} x={l.p.tx} y={l.p.enY[i]}>
                  {t}
                </tspan>
              ))}
            </text>
          ) : null,
        )}
      </g>
    </g>
  )
})

export const Badges = memo(function Badges({ scene }: { scene: Scene }) {
  return (
    <g className="badges">
      {scene.badges.map((b) => (
        <g key={b.key} className="bdg-wrap" data-lines={b.lineId}>
          <g className="bdg lc" style={vars({ '--x': `${b.x}px`, '--y': `${b.y}px`, '--c': b.color, '--d': `${Math.round(b.delay)}ms` })}>
            <g className="bdg-body" transform={`translate(${b.ox} ${b.oy})`}>
              <rect x={-b.w / 2} y={-b.h / 2} width={b.w} height={b.h} rx={3.6} />
              <text y={3.6} textAnchor="middle" fill={b.ink}>
                {b.text}
              </text>
            </g>
          </g>
        </g>
      ))}
    </g>
  )
})

export const Overview = memo(function Overview({ scene, items }: { scene: Scene; items: OverviewLabel[] }) {
  return (
    <g className="ov">
      {items.map((o) => {
        const s = scene.stationById.get(o.id)!
        return (
          <g key={o.id} className="ov-item" data-sid={o.id} data-lines={o.lines} style={vars({ '--x': `${s.x}px`, '--y': `${s.y}px`, '--d': `${Math.round(s.delay + 260)}ms` })}>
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
