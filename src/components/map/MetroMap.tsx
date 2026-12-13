import { animate } from 'motion/react'
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Camera, type View } from '../../lib/camera'
import { bindGestures } from '../../lib/gestures'
import { lineFacts } from '../../lib/line'
import { tourPath, type NetworkModel } from '../../lib/model'
import { emptyBox, growBox, unionBox, type Polyline } from '../../lib/path'
import { LineMark } from '../ui/LineChip'
import { Badges, Districts, Frames, Fx, Labels, Lines, Links, Overview, Stations } from './layers'
import { pickAt, type Hit, type Pointer } from './pick'
import { buildOverview, buildScene, canvasMeasure, FOCUS_ZOOM, LOD_ENGLISH, LOD_LABELS } from './scene'

export type NavVia = 'map' | 'search' | 'tour' | 'link' | 'url'

/** One navigation request; `n` makes repeated requests for the same station distinct. */
export interface MapNav {
  id: string
  via: NavVia
  from?: string
  lineId?: string
  n: number
}

/** The spotlit line: pointed at, open as a page, or toured while a station is read. */
export interface Spot {
  lineId: string
  mode: 'hover' | 'line' | 'read'
}

export interface MetroMapHandle {
  zoomBy(factor: number): void
  fitAll(): void
}

interface Props {
  model: NetworkModel
  nav: MapNav | null
  /** The line whose page is showing. */
  line: string | null
  /** A stop pointed at in that page. */
  peek: string | null
  spot: Spot | null
  /** Screen space covered by the lore panel, so focus lands in what is still visible. */
  occlusion: { right: number; bottom: number }
  intro: boolean
  reducedMotion: boolean
  compact: boolean
  districtsVisible: boolean
  onSelect(id: string): void
  onSelectLine(id: string): void
  /** A line rested on with the pointer, or null once it has left. */
  onHoverLine(id: string | null): void
  onInteract(): void
}

/** A whole line in view stays below the zoom that brings in English names. */
const FRAME_ZOOM = 1.7
/** The pointer rests on a line this long before the rest of the network recedes, ms. */
const DWELL = 120
const GRACE = 80

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3

/**
 * Overview names hold a constant screen size, so their layout depends on zoom. The
 * zoomed-out range is cut into bands a factor OV_STEP apart, and each band is laid out
 * at its smallest zoom, where names crowd the most.
 */
const OV_STEP = 1.25
const overviewBand = (k: number) => Math.max(1, Math.ceil(Math.log(LOD_LABELS / k) / Math.log(OV_STEP)))

/** Toggle a class on every SVG node of one station (marker, label, overview label). */
function useStationClass(root: RefObject<HTMLDivElement | null>, id: string | null, className: string, dep: unknown) {
  useEffect(() => {
    if (!id || !root.current) return
    const nodes = root.current.querySelectorAll(`[data-sid="${CSS.escape(id)}"]`)
    nodes.forEach((n) => n.classList.add(className))
    return () => nodes.forEach((n) => n.classList.remove(className))
  }, [root, id, className, dep])
}

/** The latest non-null value, so a card keeps its words while it fades out. */
function useLast<T>(value: T | undefined): T | undefined {
  const last = useRef(value)
  if (value !== undefined) last.current = value
  return last.current
}

export const MetroMap = forwardRef<MetroMapHandle, Props>(function MetroMap(props, ref) {
  const { model, nav, line, peek, spot, occlusion, intro, reducedMotion, compact, districtsVisible } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<SVGGElement>(null)
  const trainRef = useRef<SVGGElement>(null)
  const trailRef = useRef<SVGPathElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const lineCardRef = useRef<HTMLDivElement>(null)

  const cam = useMemo(() => new Camera(), [])
  const measure = useMemo(() => canvasMeasure(), [])
  const scene = useMemo(() => buildScene(model, measure), [model, measure])
  const [band, setBand] = useState(0)
  const bandCache = useMemo(() => new Map<number, ReturnType<typeof buildOverview>>(), [scene])
  const overview = useMemo(() => {
    if (!band) return []
    let items = bandCache.get(band)
    if (!items) bandCache.set(band, (items = buildOverview(model, scene, LOD_LABELS / OV_STEP ** band, measure)))
    return items
  }, [model, scene, band, bandCache, measure])
  const [playing, setPlaying] = useState(intro && !reducedMotion)
  /** The camera knows the size of the screen, so it can be pointed at things. */
  const [sized, setSized] = useState(false)
  const [pointed, setPointed] = useState<string | null>(null)
  const [overLine, setOverLine] = useState<string | null>(null)
  const [ripple, setRipple] = useState<{ id: string; n: number; color: string } | null>(null)
  const selectedId = nav?.id ?? null
  /** The station to single out: under the pointer, or pointed at in the line's page. */
  const hover = pointed ?? peek

  // Latest props for long-lived listeners.
  const live = useRef({ props, selectedId, pointed, hover, overview, userMoved: false })
  Object.assign(live.current, { props, selectedId, pointed, hover, overview })

  const padding = () => (compact ? { top: 88, right: 18, bottom: 96, left: 18 } : { top: 104, right: 56, bottom: 92, left: 56 })
  const districtBounds = districtsVisible ? model.city.districtOverlay?.bounds : undefined

  const moveDirectly = (target: View, duration?: number) => {
    if (live.current.props.reducedMotion) {
      cam.stop()
      cam.set(target)
    } else {
      cam.flyTo(target, { duration, zoom: 'direct' })
    }
  }

  useLayoutEffect(() => {
    const previous = cam.content
    cam.content = districtBounds ? unionBox(scene.bounds, districtBounds) : scene.bounds
    if (cam.width <= 2 || live.current.selectedId) return
    const pad = padding()
    const previousFit = cam.fitView(previous, pad, false)
    const { x, y, k } = cam.view
    // Keep the whole overlay in view at home. Leave a reader's custom viewport in place.
    if (Math.abs(k / previousFit.k - 1) < 0.02 && Math.hypot(x - previousFit.x, y - previousFit.y) < 12) {
      moveDirectly(cam.fitView(cam.content, pad, false), 480)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, scene.bounds, districtBounds])

  // ── Camera ↔ DOM ──
  /** Where the pointer meets the line it is over. */
  const onTrack = useRef<{ x: number; y: number; rise: number } | null>(null)
  const placeCards = (v: View = cam.view) => {
    const place = (card: HTMLDivElement | null, x: number, y: number, rise: number) => {
      const p = cam.toScreen(x, y, v)
      if (card) card.style.transform = `translate(${p.x}px, ${p.y - rise}px) translate(-50%, -100%)`
    }
    const id = live.current.hover
    const s = id ? scene.stationById.get(id) : undefined
    if (s) place(cardRef.current, s.x, s.y, s.r * v.k * 1.35 + 10)
    const t = onTrack.current
    if (t) place(lineCardRef.current, t.x, t.y, t.rise + 12)
  }

  useLayoutEffect(() => {
    const g = viewportRef.current!
    const el = containerRef.current!
    // Only the screen-size layers read --ks; setting it on the root would restyle every node per frame.
    const screenSized = g.querySelectorAll<SVGGElement>(':scope > .district-layer, :scope > .frames, :scope > .badges, :scope > .ov')
    let lod = -1
    let ks = ''
    let bandNow = 0
    const apply = (v: View) => {
      g.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k})`)
      const nextKs = (1 / v.k).toFixed(4)
      if (nextKs !== ks) {
        ks = nextKs
        screenSized.forEach((n) => n.style.setProperty('--ks', ks))
      }
      const next = v.k < LOD_LABELS ? 0 : v.k < LOD_ENGLISH ? 2 : 3
      if (next !== lod) {
        lod = next
        el.dataset.lod = String(next)
      }
      const b = next === 0 ? overviewBand(v.k) : bandNow
      if (b !== bandNow) {
        bandNow = b
        setBand(b)
      }
      placeCards(v)
    }
    apply(cam.view)
    return cam.subscribe(apply)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, scene])

  useLayoutEffect(() => {
    const el = containerRef.current!
    let first = true
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width < 2 || height < 2) return
      const center = first ? null : cam.center()
      cam.width = width
      cam.height = height
      const fit = cam.fitView(cam.content, padding(), false)
      cam.kMin = fit.k * 0.75
      cam.kMax = Math.max(4, fit.k * 9)
      if (first) {
        first = false
        setSized(true)
        if (playing) {
          cam.set(cam.viewAt(cam.center(fit), fit.k * 1.1))
          cam.flyTo(fit, { duration: 2800, ease: easeOutCubic })
        } else {
          cam.set(fit)
        }
      } else if (center) {
        cam.set(cam.viewAt(center, cam.view.k))
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, scene])

  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setPlaying(false), scene.introEnd)
    return () => clearTimeout(t)
  }, [playing, scene.introEnd])

  // ── Gestures, hit-testing, hover ──
  useEffect(() => {
    const el = containerRef.current!
    const pick = (px: number, py: number, pointer: Pointer): Hit | null =>
      pickAt(scene, cam.toMap(px, py), { k: cam.view.k, pointer, names: live.current.overview, openLine: live.current.props.line })

    // The spotlight follows a pointer that rests on a line, not one that sweeps across the map.
    let lit: string | null = null
    let wanted: string | null = null
    let timer = 0
    const light = (id: string | null, wait: number) => {
      if (id === wanted && wait) return
      window.clearTimeout(timer)
      wanted = id
      const tell = () => {
        if (id === lit) return
        lit = id
        live.current.props.onHoverLine(id)
      }
      if (wait) timer = window.setTimeout(tell, wait)
      else tell()
    }
    const leave = () => {
      setPointed(null)
      setOverLine(null)
      light(null, 0)
      el.classList.remove('is-pointing')
    }

    const unbind = bindGestures(el, cam, {
      onTap: (px, py, type) => {
        const hit = pick(px, py, type === 'touch' ? 'touch' : 'mouse')
        if (!hit) return
        leave()
        if (hit.kind === 'station') live.current.props.onSelect(hit.id)
        else live.current.props.onSelectLine(hit.id)
      },
      onHover: (px, py) => {
        const hit = pick(px, py, 'mouse')
        el.classList.toggle('is-pointing', !!hit)
        const stop = hit?.kind === 'station' ? hit.id : null
        if (stop !== live.current.pointed) setPointed(stop)
        if (hit?.kind === 'line') {
          onTrack.current = { ...hit.at, rise: hit.rise }
          setOverLine(hit.id)
          placeCards()
          light(hit.id, DWELL)
        } else {
          setOverLine(null)
          // A line stays lit while the pointer passes over its own stops.
          const along = stop && wanted && model.stationById.get(stop)!.lines.includes(wanted)
          if (!along) light(null, GRACE)
        }
      },
      onHoverEnd: leave,
      onInteract: () => {
        live.current.userMoved = true
        live.current.props.onInteract()
      },
    })
    return () => {
      window.clearTimeout(timer)
      unbind()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, scene, model])

  useLayoutEffect(() => placeCards(), [hover]) // eslint-disable-line react-hooks/exhaustive-deps

  useStationClass(containerRef, hover, 'is-hover', scene)
  useStationClass(containerRef, selectedId, 'is-selected', scene)

  useEffect(() => {
    const el = containerRef.current!
    if (spot) {
      el.dataset.spot = spot.lineId
      el.dataset.spotMode = spot.mode
    } else {
      delete el.dataset.spot
      delete el.dataset.spotMode
    }
  }, [spot?.lineId, spot?.mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Focus & tour ──
  const focusStation = (id: string, delay = 0) => {
    const s = scene.stationById.get(id)
    if (!s) return
    const go = () => moveDirectly(cam.viewAt(s, Math.max(cam.view.k, FOCUS_ZOOM)))
    if (delay) window.setTimeout(go, delay)
    else go()
  }

  const frameLine = (lineId: string) => {
    let box = emptyBox()
    for (const poly of model.drawn.get(lineId) ?? []) for (const p of poly.pts) growBox(box, p.x, p.y)
    for (const l of scene.labels) if (l.lines.split(' ').includes(lineId)) box = unionBox(box, l.p.box)
    if (!isFinite(box.x0)) return
    // Clear of the masthead, where a line may end; and on a phone, of the legend riding on the sheet.
    const fit = cam.fitView(box, { ...padding(), ...(compact ? { bottom: 60 } : { top: 132 }) })
    const target = fit.k > FRAME_ZOOM ? cam.viewAt({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 }, FRAME_ZOOM) : fit
    if (live.current.props.reducedMotion) {
      cam.stop()
      cam.set(target)
    } else cam.flyTo(target)
  }

  // Panels opening or resizing: keep the open station in the visible part of the map.
  useEffect(() => {
    cam.insets = { top: 0, left: 0, right: occlusion.right, bottom: occlusion.bottom }
    const id = live.current.selectedId
    const s = id ? scene.stationById.get(id) : undefined
    if (s && !cam.busy) moveDirectly(cam.viewAt(s, cam.view.k), 520)
  }, [occlusion.right, occlusion.bottom]) // eslint-disable-line react-hooks/exhaustive-deps

  const trainAnim = useRef<{ stop(): void } | null>(null)
  const trainAt = useRef<{ poly: Polyline | null; len: number }>({ poly: null, len: 0 })

  const stopTrain = () => {
    trainAnim.current?.stop()
    trainAnim.current = null
    trainAt.current = { poly: null, len: 0 }
    trainRef.current?.classList.remove('is-on')
    trailRef.current?.classList.remove('is-on')
  }

  const runTrain = (from: string, to: string, lineId: string) => {
    const geo = tourPath(model, from, to, lineId)
    const train = trainRef.current
    const trail = trailRef.current
    const line = model.lineById.get(lineId)
    if (!geo || !train || !trail || !line) return focusStation(to)
    trainAnim.current?.stop()
    live.current.userMoved = false
    const lw = line.kind === 'metro' ? 5.4 : 3.4
    for (const el of [train, trail]) {
      el.style.setProperty('--c', line.color)
      el.style.setProperty('--lw', `${lw}px`)
    }
    trail.setAttribute('d', geo.poly.toPath())
    const start = trainAt.current.poly === geo.poly ? trainAt.current.len : geo.a
    const forward = geo.b >= start
    const kTarget = cam.view.k < LOD_LABELS ? FOCUS_ZOOM : cam.view.k
    train.classList.add('is-on')
    trail.classList.add('is-on')
    const step = (len: number) => {
      const p = geo.poly.pointAt(len)
      train.setAttribute('transform', `translate(${p.x} ${p.y})`)
      const tail = forward ? Math.max(start, len - 90) : Math.min(start, len + 90)
      const a = Math.min(tail, len)
      const b = Math.max(tail, len)
      trail.style.strokeDasharray = `${b - a} ${geo.poly.length + 400}`
      trail.style.strokeDashoffset = `${-a}`
      trainAt.current = { poly: geo.poly, len }
      if (!live.current.userMoved) cam.chase(p, kTarget)
    }
    step(start)
    const distance = Math.abs(geo.b - start)
    trainAnim.current = animate(start, geo.b, {
      duration: Math.min(2.4, 0.5 + distance / 420),
      ease: [0.42, 0, 0.18, 1],
      onUpdate: step,
      onComplete: () => {
        train.classList.remove('is-on')
        trail.classList.remove('is-on')
        trainAt.current = { poly: null, len: 0 }
        setRipple({ id: to, n: performance.now(), color: line.color })
      },
    })
  }

  useEffect(() => {
    if (!nav || !sized) return
    if (nav.via === 'tour' && nav.from && nav.lineId && !reducedMotion) return runTrain(nav.from, nav.id, nav.lineId)
    stopTrain()
    focusStation(nav.id, nav.via === 'url' && playing ? 1100 : 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav?.n, sized])

  // A line's page opens with the whole line in view, beside or above the panel. One the URL
  // opened waits for the intro to get under way.
  const opening = useRef(true)
  useEffect(() => {
    if (!sized) return
    const wait = opening.current && playing ? 1100 : 0
    opening.current = false
    if (!line) return
    stopTrain()
    if (!wait) return frameLine(line)
    const t = window.setTimeout(() => frameLine(line), wait)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, sized, occlusion.right, occlusion.bottom])

  useEffect(() => () => trainAnim.current?.stop(), [])

  useImperativeHandle(
    ref,
    () => ({
      zoomBy(factor) {
        const v = cam.visible()
        cam.zoomAround((v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2, factor, true)
      },
      fitAll() {
        cam.flyTo(cam.fitView(cam.content, padding()))
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cam, scene, model, compact],
  )

  const hovered = useLast(hover ? model.stationById.get(hover) : undefined)
  const hoveredLine = useLast(overLine ? model.lineById.get(overLine) : undefined)
  const facts = useMemo(() => hoveredLine && lineFacts(model, hoveredLine.id), [model, hoveredLine])

  return (
    <div ref={containerRef} className="map" data-lod="0" role="application" aria-label={`${model.city.name}轨道交通线网图`}>
      <style>{scene.spotCss}</style>
      <svg className={playing ? 'intro' : undefined} aria-hidden="true">
        <g ref={viewportRef}>
          {model.city.districtOverlay && <Districts overlay={model.city.districtOverlay} visible={districtsVisible} />}
          <Frames scene={scene} />
          <Lines scene={scene} playing={playing} />
          <Links scene={scene} playing={playing} />
          <path ref={trailRef} className="ln train-trail lc" pointerEvents="none" />
          <Stations scene={scene} />
          <g ref={trainRef} className="train lc">
            <circle className="train-glow" r={13} />
            <circle className="train-body" r={5.2} />
            <circle className="train-core" r={2.1} />
          </g>
          <Labels scene={scene} />
          <Badges scene={scene} />
          <Overview scene={scene} items={overview} />
          <Fx scene={scene} selectedId={selectedId} ripple={ripple} />
        </g>
      </svg>
      <div ref={lineCardRef} className={`hover-card is-line${overLine ? ' is-on' : ''}`} aria-hidden="true">
        {hoveredLine && facts && (
          <>
            <div className="hc-name">
              <LineMark line={hoveredLine} size="sm" />
              {hoveredLine.name}
            </div>
            <div className="hc-route">
              {facts.first?.name} — {facts.last?.name} · {facts.stations} 站
            </div>
            {facts.lore > 0 && <div className="hc-lore">{facts.lore} 则风物 · 点击阅读</div>}
          </>
        )}
      </div>
      <div ref={cardRef} className={`hover-card${hover ? ' is-on' : ''}`} aria-hidden="true">
        {hovered && (
          <>
            <div className="hc-name">{hovered.name}</div>
            {hovered.nameEn && <div className="hc-en">{hovered.nameEn}</div>}
            <div className="hc-lines">
              {hovered.lines.map((id) => {
                const l = model.lineById.get(id)
                return l ? <span key={id} className="hc-line lc" style={{ '--c': l.color } as CSSProperties} /> : null
              })}
              <span className="hc-line-names">{hovered.lines.map((id) => model.lineById.get(id)?.name).join(' · ')}</span>
            </div>
            {model.lore.has(hovered.id) && <div className="hc-lore">有考据 · 点击阅读</div>}
          </>
        )}
      </div>
    </div>
  )
})
