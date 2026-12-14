/**
 * The map of the 年代 view: track draws itself as the years go by, over a faint print of
 * today's network. Progress is written straight to the DOM, not through React state.
 */
import { animate } from 'motion/react'
import { forwardRef, memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Camera, type Insets, type View } from '../../lib/camera'
import { dotDate, eraAt, type EraModel, type EraStretch, type EraYearState } from '../../lib/era'
import { bindGestures } from '../../lib/gestures'
import { placeLabels, type LabelInput, type Obstacles, type Placement } from '../../lib/labels'
import type { NetworkModel } from '../../lib/model'
import { boxesOverlap, emptyBox, growBox, unionBox, type Box, type Pt } from '../../lib/path'
import { canvasMeasure } from '../map/scene'
import { carrier, grow, REST } from './drawing'

export interface EraMapHandle {
  fit(): void
  zoomBy(factor: number): void
}

interface Props {
  model: NetworkModel
  era: EraModel
  state: EraYearState
  /** Bumped to draw the current year's stretches again from nothing. */
  replay: number
  /** False while the timeline is being dragged: the camera waits for the hand to settle. */
  settled: boolean
  reducedMotion: boolean
  /** Screen space covered by panels, and breathing room inside what is left. */
  insets: Insets
  pad: Insets
  onInteract(): void
}

const R = 4.2
const R_END = 4.9
const FS = 13
const DRAW_EASE: [number, number, number, number] = [0.45, 0, 0.25, 1]
const LOD_NAMES = 0.62
const MAX_FIT = 1.7
/** Zoomed out past this (a whole line on a phone), track, stops and the head keep their on-screen size. */
const FLOOR_MARKS = 0.6
const CITY_MARKS = 0.38
/** Likewise for the names at the ends of open track: never smaller than FS × 0.82 ≈ 10.7 px. */
const FLOOR_NAMES = 0.82

const vars = (v: Record<string, string | number>) => v as CSSProperties

interface EraLabel {
  id: string
  p: Placement
  /** The station: labels are drawn relative to it, so they can grow around it. */
  x: number
  y: number
}

/** Names for every covered station, placed once against all of today's track. */
function layoutLabels(model: NetworkModel, era: EraModel): Map<string, EraLabel> {
  const measure = canvasMeasure()
  const segments: Obstacles['segments'] = []
  for (const [lineId, polys] of model.drawn) {
    const covered = era.lines.some((l) => l.line.id === lineId)
    const pad = covered ? (model.lineById.get(lineId)?.kind === 'metro' ? 5.4 : 3.4) / 2 + 0.8 : 1.2
    for (const poly of polys) for (let i = 1; i < poly.pts.length; i++) segments.push({ a: poly.pts[i - 1]!, b: poly.pts[i]!, owner: lineId, pad })
  }
  const ids = [...new Set(era.lines.flatMap((l) => l.stationIds))]
  const markers = ids.map((id) => ({ id, ...model.stationById.get(id)!.coord, r: R_END + 0.6 }))
  const ends = new Set(era.stretches.flatMap((s) => [s.stationIds[0]!, s.stationIds[s.stationIds.length - 1]!]))
  const prev = new Map<string, string>()
  for (const l of era.lines) for (const route of l.routes) route.forEach((id, i) => i > 0 && prev.set(id, route[i - 1]!))
  const inputs: LabelInput[] = ids.map((id) => {
    const s = model.stationById.get(id)!
    return {
      id,
      x: s.coord.x,
      y: s.coord.y,
      r: R_END,
      cn: s.name,
      en: [],
      fsCn: FS,
      fsEn: 0,
      wCn: measure(s.name, FS, 600) + s.name.length * FS * 0.03,
      wEn: 0,
      priority: ends.has(id) ? 0 : 100,
      prev: prev.get(id),
    }
  })
  const placed = placeLabels(inputs, { segments, markers }, { passes: 3 })
  const out = new Map<string, EraLabel>()
  for (const id of ids) {
    const p = placed.get(id)
    const s = model.stationById.get(id)!
    if (p) out.set(id, { id, p, x: s.coord.x, y: s.coord.y })
  }
  return out
}

/** Today's network, faint: where the city is, not what was running. */
const Ghost = memo(function Ghost({ model, era }: { model: NetworkModel; era: EraModel }) {
  const covered = new Set(era.lines.map((l) => l.line.id))
  return (
    <g className="era-ghost" aria-hidden="true">
      {model.lines.map((l) => {
        const ds = [l.path, l.unopenedPath, ...(l.branches ?? []).map((b) => b.path)].filter((d): d is string => !!d)
        if (era.lines.length === 1 && covered.has(l.id))
          return (
            <g key={l.id} className="era-future lc" style={vars({ '--c': l.color })}>
              {ds.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
          )
        return ds.map((d, i) => <path key={`${l.id}${i}`} className="era-ghost-line" d={d} />)
      })}
    </g>
  )
})

export const EraMap = forwardRef<EraMapHandle, Props>(function EraMap(props, ref) {
  const { model, era, state, replay, settled, reducedMotion, insets } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<SVGGElement>(null)
  const networkRef = useRef<SVGSVGElement>(null)
  const namesRef = useRef<SVGSVGElement>(null)
  const endsRef = useRef<SVGSVGElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const cam = useMemo(() => new Camera(), [])
  const labels = useMemo(() => layoutLabels(model, era), [model, era])
  /** Stations that are a terminus in some year: those with a name in the drawing of termini too. */
  const termini = useMemo(() => new Set([...era.eventYears.keys()].flatMap((year) => [...eraAt(era, year).ends])), [era])
  const [tip, setTip] = useState<{ id: string; pinned: boolean } | null>(null)

  const live = useRef({ props, userMoved: false, sized: false })
  live.current.props = props

  // ── Imperative drawing: progress 0–1 per stretch ──
  const progress = useRef(new Map<string, number>())
  const anims = useRef(new Map<string, { stop(): void }>())
  const els = useRef<{
    sec: Map<string, { body: SVGGElement; paths: SVGPathElement[]; head: SVGGElement; ripple: SVGCircleElement }>
    st: Map<string, SVGGElement>
    lb: Map<string, SVGTextElement[]>
  }>({ sec: new Map(), st: new Map(), lb: new Map() })

  useLayoutEffect(() => {
    const root = containerRef.current!
    const sec = new Map<string, { body: SVGGElement; paths: SVGPathElement[]; head: SVGGElement; ripple: SVGCircleElement }>()
    for (const s of era.stretches) {
      const body = root.querySelector<SVGGElement>(`[data-body="${CSS.escape(s.id)}"]`)!
      const head = root.querySelector<SVGGElement>(`[data-head="${CSS.escape(s.id)}"]`)!
      const ripple = root.querySelector<SVGCircleElement>(`[data-ripple="${CSS.escape(s.id)}"]`)!
      sec.set(s.id, { body, paths: [...body.querySelectorAll('path')], head, ripple })
    }
    const st = new Map<string, SVGGElement>()
    root.querySelectorAll<SVGGElement>('.era-st').forEach((n) => st.set(n.dataset.sid!, n))
    const lb = new Map<string, SVGTextElement[]>()
    root.querySelectorAll<SVGTextElement>('.era-lb').forEach((n) => lb.set(n.dataset.sid!, [...(lb.get(n.dataset.sid!) ?? []), n]))
    els.current = { sec, st, lb }
    for (const s of era.stretches) apply(s, progress.current.get(s.id) ?? 0, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [era])

  const apply = (s: EraStretch, p: number, drawing: boolean) => {
    const el = els.current.sec.get(s.id)
    if (!el) return
    const len = s.poly.length
    const offset = String(len * (1 - p))
    for (const path of el.paths) path.style.strokeDashoffset = offset
    el.body.classList.toggle('is-empty', p < 0.0005)
    if (drawing && len > 0 && p > 0 && p < 1) {
      const at = s.poly.pointAt(p * len)
      el.head.setAttribute('transform', `translate(${at.x} ${at.y})`)
      el.head.classList.add('is-on')
    } else {
      el.head.classList.remove('is-on')
    }
    for (const stop of s.stops) {
      // Several stretches can refer to one interchange. Only the first arrival
      // owns the station marker, so later line animations cannot switch it off.
      if (era.openedBy.get(stop.id) !== s) continue
      const on = p > 0 && p >= stop.at - 1e-4
      els.current.st.get(stop.id)?.classList.toggle('is-on', on)
      for (const name of els.current.lb.get(stop.id) ?? []) name.classList.toggle('is-on', on)
    }
    progress.current.set(s.id, p)
  }

  const ripple = (s: EraStretch) => {
    const r = els.current.sec.get(s.id)?.ripple
    if (!r) return
    r.classList.remove('is-on')
    void r.getBoundingClientRect()
    r.classList.add('is-on')
  }

  // Year (or replay) changed: this year's stretches draw, older ones settle in, later ones withdraw.
  const lastReplay = useRef(replay)
  useEffect(() => {
    const redraw = lastReplay.current !== replay
    lastReplay.current = replay
    for (const s of era.stretches) {
      const target = s.year <= state.year ? 1 : 0
      const fresh = s.year === state.year
      if (redraw && fresh) apply(s, 0, false)
      const from = progress.current.get(s.id) ?? 0
      anims.current.get(s.id)?.stop()
      anims.current.delete(s.id)
      if (reducedMotion || Math.abs(target - from) < 1e-4) {
        apply(s, target, false)
        continue
      }
      const drawing = target === 1 && fresh
      const onUpdate = (p: number) => apply(s, p, drawing)
      const onComplete = () => {
        apply(s, target, false)
        anims.current.delete(s.id)
        if (drawing) ripple(s)
      }
      const a = drawing
        ? animate(from, 1, { duration: (s.dur * (1 - from)) / 1000, ease: from === 0 ? DRAW_EASE : 'easeOut', delay: from === 0 ? 0.12 : 0, onUpdate, onComplete })
        : target === 1
          ? animate(from, 1, { duration: 0.24, ease: 'easeOut', onUpdate, onComplete })
          : animate(from, 0, { duration: Math.min(0.55, 0.22 + s.dur / 6000), ease: 'easeIn', onUpdate, onComplete })
      anims.current.set(s.id, a)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.year, replay, era, reducedMotion])

  useEffect(() => () => anims.current.forEach((a) => a.stop()), [])

  // ── Camera ──
  const fitFor = (st: EraYearState): View => {
    let box: Box = { ...st.bounds }
    for (const id of st.stations) {
      const l = labels.get(id)
      if (l) box = unionBox(box, l.p.box)
    }
    const fit = (b: Box) => {
      const v = cam.fitView({ x0: b.x0 - 12, y0: b.y0 - 12, x1: b.x1 + 12, y1: b.y1 + 12 }, live.current.props.pad)
      return v.k > MAX_FIT ? cam.viewAt({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, MAX_FIT) : v
    }
    let v = fit(box)
    // That far out the end names are drawn larger than placed (FLOOR_NAMES), so leave room for them.
    for (let i = 0; i < 5 && grow(FLOOR_NAMES, v.k) > 1; i++) {
      const s = grow(FLOOR_NAMES, v.k)
      let grown = box
      for (const id of st.ends) {
        const l = labels.get(id)
        if (l) grown = unionBox(grown, { x0: l.x + (l.p.box.x0 - l.x) * s, y0: l.y + (l.p.box.y0 - l.y) * s, x1: l.x + (l.p.box.x1 - l.x) * s, y1: l.y + (l.p.box.y1 - l.y) * s })
      }
      const next = fit(grown)
      const stable = Math.abs(next.k - v.k) < v.k * 0.002
      v = next
      if (stable) break
    }
    // Fixed-size names can need more than the usual zoom-out margin on a narrow screen.
    cam.kMin = Math.min(cam.kMin, v.k)
    return v
  }

  const near = (a: View, b: View) => Math.abs(a.k - b.k) / b.k < 0.015 && Math.hypot(a.x - b.x, a.y - b.y) < 3

  /** Is this map box inside the visible part of the screen? */
  const inView = (box: Box) => {
    const vis = cam.visible()
    const a = cam.toScreen(box.x0, box.y0)
    const b = cam.toScreen(box.x1, box.y1)
    return a.x >= vis.x0 - 4 && a.y >= vis.y0 - 4 && b.x <= vis.x1 + 4 && b.y <= vis.y1 + 4
  }

  /**
   * Size the camera from the container and the panels as they are now. A resize and the panel change
   * it causes (sheet ↔ side card) arrive in either order, and a flight planned on one visible width
   * but played on another zooms wildly.
   *
   * A new year leaves the size as it was and goes without `measure`. Asked right after the year's
   * changes, the browser has to lay them all out to answer, within the key press or tap.
   */
  const sync = (measure = true) => {
    const el = containerRef.current
    if (!el) return false
    const [width, height] = measure ? [el.clientWidth, el.clientHeight] : [cam.width, cam.height]
    if (width < 2 || height < 2) return false
    const { insets, pad } = live.current.props
    cam.width = width
    cam.height = height
    cam.insets = { ...insets }
    cam.content = { ...model.bounds }
    const all = cam.fitView(model.bounds, pad)
    cam.kMin = all.k * 0.8
    cam.kMax = Math.max(4, all.k * 9)
    return true
  }

  const frame = (smooth: boolean, measure = true) => {
    if (!sync(measure)) return
    const target = fitFor(live.current.props.state)
    // A flight under way is headed for the old target: always replan it.
    if (!cam.busy && near(cam.view, target)) return
    if (!smooth || live.current.props.reducedMotion) {
      cam.stop()
      cam.set(target)
    } else cam.flyTo(target, { duration: 1150 })
  }

  useLayoutEffect(() => {
    const el = containerRef.current!
    const ghost = ghostRef.current!
    const carry = [
      // 3% of a track two pixels wide can't be seen. Of a name it can: it would tremble.
      carrier(networkRef.current!, { floor: era.lines.length > 1 ? CITY_MARKS : FLOOR_MARKS, slack: 0.03 }),
      carrier(namesRef.current!),
      carrier(endsRef.current!, { floor: FLOOR_NAMES, slack: 0 }),
    ]
    let lod = ''
    let resting = 0
    const move = (v: View, rest = false) => {
      window.clearTimeout(resting)
      if (!rest) resting = cam.redrawAfter(REST, (view) => move(view, true))
      for (const to of carry) to(v, rest)
    }
    const paint = (v: View) => {
      move(v)
      // Hairlines, as wide at any zoom: a few paths, quick to draw each time.
      ghost.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k})`)
      const next = v.k < LOD_NAMES ? 'far' : 'near'
      if (next !== lod) el.dataset.lod = lod = next
      placeTip(v)
    }
    // Until it is sized the camera is at k = 1, which would have every name flash on the way in.
    if (cam.width > 1) paint(cam.view)
    const off = cam.subscribe(paint)
    return () => {
      off()
      window.clearTimeout(resting)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam])

  // End names stay legible at phone scale. Give this year's termini first
  // choice of space and hide names that would cover a station or another name.
  useLayoutEffect(() => {
    if (era.lines.length < 2) return
    const ends = [...state.ends].sort((a, b) => Number(state.freshStations.has(b)) - Number(state.freshStations.has(a)))
    const stations = [...state.stations].map((id) => model.stationById.get(id)!.coord)
    let last = 0
    const place = ({ k }: View) => {
      const step = Math.min(FLOOR_NAMES, Math.floor(k * 50) / 50)
      if (step === last) return
      last = step
      const factor = grow(FLOOR_NAMES, Math.max(0.01, step))
      const taken: Box[] = []
      const halo = R * grow(CITY_MARKS, Math.max(0.01, step))
      for (const id of ends) {
        const label = labels.get(id)
        if (!label) continue
        const { x, y, p: { box } } = label
        const area = {
          x0: x + (box.x0 - x) * factor, x1: x + (box.x1 - x) * factor,
          y0: y + (box.y0 - y) * factor, y1: y + (box.y1 - y) * factor,
        }
        const busy = factor > 1 && (taken.some((b) => boxesOverlap(b, area)) || stations.some((s) =>
          s.x > area.x0 - halo && s.x < area.x1 + halo && s.y > area.y0 - halo && s.y < area.y1 + halo))
        for (const name of els.current.lb.get(id) ?? []) name.toggleAttribute('data-crowded', busy)
        if (!busy) taken.push(area)
      }
    }
    place(cam.view)
    return cam.subscribe(place)
  }, [cam, model, era, state, labels])

  useLayoutEffect(() => {
    const el = containerRef.current!
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return
      if (!sync()) return
      if (!live.current.sized) {
        live.current.sized = true
        const target = fitFor(live.current.props.state)
        if (live.current.props.reducedMotion) cam.set(target)
        else {
          cam.set(cam.viewAt(cam.center(target), target.k * 0.9))
          cam.flyTo(target, { duration: 1500, ease: (t) => 1 - (1 - t) ** 3 })
        }
      } else if (!live.current.userMoved) frame(cam.busy)
    })
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, model])

  // Panels opening or closing change what is visible.
  useEffect(() => {
    if (!live.current.sized) return
    if (live.current.userMoved) sync()
    else frame(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insets.top, insets.right, insets.bottom, insets.left])

  // A new year reframes, unless the reader has moved the map and the new track is already in view.
  useEffect(() => {
    if (!live.current.sized || !settled) return
    const freshBox = emptyBox()
    for (const s of state.fresh) for (const p of s.poly.pts) growBox(freshBox, p.x, p.y)
    if (live.current.userMoved && (!isFinite(freshBox.x0) || inView(freshBox))) return
    live.current.userMoved = false
    frame(true, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.year, settled])

  // ── Gestures & the station tip ──
  const coords = useMemo(() => {
    const m = new Map<string, Pt>()
    for (const l of era.lines) for (const id of l.stationIds) m.set(id, model.stationById.get(id)!.coord)
    return m
  }, [model, era])

  useEffect(() => {
    const el = surfaceRef.current!
    const pick = (px: number, py: number, radius: number) => {
      const v = cam.view
      const p = cam.toMap(px, py)
      const open = live.current.props.state.stations
      let best: string | null = null
      let bestD = radius
      for (const id of open) {
        const c = coords.get(id)
        if (!c) continue
        const d = (Math.hypot(c.x - p.x, c.y - p.y) - R) * v.k
        if (d < bestD) {
          bestD = d
          best = id
        }
      }
      if (best || v.k < LOD_NAMES) return best
      for (const id of open) {
        const b = labels.get(id)?.p.box
        if (b && p.x >= b.x0 - 2 && p.x <= b.x1 + 2 && p.y >= b.y0 - 2 && p.y <= b.y1 + 2) return id
      }
      return null
    }
    return bindGestures(el, cam, {
      onTap: (px, py, type) => {
        const id = pick(px, py, type === 'touch' ? 22 : 12)
        setTip((t) => (id ? (t?.id === id && t.pinned ? null : { id, pinned: true }) : null))
      },
      onHover: (px, py) => {
        const id = pick(px, py, 10)
        el.classList.toggle('is-pointing', !!id)
        setTip((t) => (t?.pinned ? t : id ? (t?.id === id ? t : { id, pinned: false }) : null))
      },
      onHoverEnd: () => {
        el.classList.remove('is-pointing')
        setTip((t) => (t?.pinned ? t : null))
      },
      onInteract: () => {
        live.current.userMoved = true
        live.current.props.onInteract()
      },
    })
  }, [cam, coords, labels])

  // A tip for a station that closed (scrubbing back) goes away.
  useEffect(() => {
    if (tip && !state.stations.has(tip.id)) setTip(null)
  }, [state, tip])

  const placeTip = (v: View = cam.view) => {
    const card = tipRef.current
    const id = card?.dataset.sid
    const c = id ? coords.get(id) : undefined
    if (!card || !c) return
    const p = cam.toScreen(c.x, c.y, v)
    card.style.transform = `translate(${p.x}px, ${p.y - R * v.k * grow(FLOOR_MARKS, v.k) * 1.4 - 10}px) translate(-50%, -100%)`
  }
  useLayoutEffect(() => placeTip(), [tip]) // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(
    ref,
    () => ({
      fit() {
        live.current.userMoved = false
        frame(true)
      },
      zoomBy(factor) {
        const v = cam.visible()
        cam.zoomAround((v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2, factor, true)
        live.current.userMoved = true
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cam, labels],
  )

  const tipStation = tip ? model.stationById.get(tip.id) : undefined
  const tipStretch = tip ? era.openedBy.get(tip.id) : undefined
  const tipLines = tip ? era.lines.filter((l) => state.byLine.get(l.line.id)?.has(tip.id)) : []

  const label = (l: EraLabel, bold: boolean) => {
    const end = state.ends.has(l.id) || undefined
    return (
      <g key={l.id} transform={`translate(${l.x} ${l.y})`}>
        <text
          className="era-lb"
          data-sid={l.id}
          data-end={bold ? end : undefined}
          data-covered={bold ? undefined : end}
          data-fresh={state.freshStations.has(l.id) || undefined}
          x={l.p.tx - l.x}
          y={l.p.cnY - l.y}
          fontSize={FS}
          textAnchor={l.p.anchor}
        >
          {state.nameOf(l.id)}
        </text>
      </g>
    )
  }

  return (
    <div ref={containerRef} className="era-map" data-lod="far" role="application" aria-label={`${era.scopeLabel} · ${state.year} 年底`}>
      <svg aria-hidden="true">
        <g ref={ghostRef}>
          <Ghost model={model} era={era} />
        </g>
      </svg>
      <svg ref={networkRef} className="era-carried" aria-hidden="true">
          <g className="era-tracks">
            {era.stretches.map((s) => {
              const len = s.poly.length
              const dash = vars({ strokeDasharray: `${len} ${len + 40}`, strokeDashoffset: len })
              return (
                <g key={s.id} className={state.fresh.includes(s) ? 'era-sec lc is-fresh' : 'era-sec lc'} data-line={s.lineId} style={vars({ '--c': s.color, '--lw': `${s.lw}px` })}>
                  <g className="era-sec-body is-empty" data-body={s.id}>
                    <path className="era-glow" d={s.d} style={dash} />
                    <path className="era-casing" d={s.d} style={dash} />
                    <path className="era-stroke" d={s.d} style={dash} />
                  </g>
                </g>
              )
            })}
          </g>
          <g className="era-stations">
            {[...coords].map(([id, c]) => {
              const opening = era.openedBy.get(id)!
              const end = state.ends.has(id)
              return (
                <g
                  key={id}
                  className="era-st lc"
                  data-sid={id}
                  data-end={end || undefined}
                  data-fresh={state.freshStations.has(id) || undefined}
                  data-tip={tip?.id === id || undefined}
                  transform={`translate(${c.x} ${c.y})`}
                  style={vars({ '--c': opening.color })}
                >
                  <g className="era-st-pop">
                    <circle r={end ? R_END : R} />
                  </g>
                </g>
              )
            })}
          </g>
          <g className="era-heads">
            {era.stretches.map((s) => {
              const tail = s.poly.pointAt(s.poly.length)
              return (
                <g key={s.id} className="lc" style={vars({ '--c': s.color })}>
                  <g className="era-head" data-head={s.id}>
                    <circle className="era-head-glow" r={13} />
                    <circle className="era-head-body" r={5} />
                  </g>
                  <circle className="era-ripple" data-ripple={s.id} cx={tail.x} cy={tail.y} r={R_END + 2} />
                </g>
              )
            })}
          </g>
      </svg>
      <svg ref={namesRef} className="era-carried era-names" aria-hidden="true">
        {[...labels.values()].map((l) => label(l, false))}
      </svg>
      <svg ref={endsRef} className="era-carried era-ends" aria-hidden="true">
        {[...labels.values()].filter((l) => termini.has(l.id)).map((l) => label(l, true))}
      </svg>
      {/* Takes every gesture, beside the drawings rather than around them: see .era-surface. */}
      <div ref={surfaceRef} className="era-surface" />
      <div ref={tipRef} className={`era-tip${tipStation ? ' is-on' : ''}`} data-sid={tip?.id} aria-hidden="true">
        {tipStation && (
          <>
            <div className="era-tip-name">
              {state.nameOf(tipStation.id)}
              {state.nameOf(tipStation.id) !== tipStation.name && `（今${tipStation.name}）`}
            </div>
            <div className="era-tip-meta">
              {tipLines.map((l) => (
                <span key={l.line.id} className="era-tip-line lc" style={vars({ '--c': l.line.color })} />
              ))}
              {tipStretch ? <span>{dotDate(tipStretch.opened)} {tipStretch.fromName === tipStretch.toName ? '启站' : '区段通车'}</span> : null}
              {state.freshStations.has(tipStation.id) && <span className="era-tip-new">当年新站</span>}
            </div>
          </>
        )}
      </div>
    </div>
  )
})
