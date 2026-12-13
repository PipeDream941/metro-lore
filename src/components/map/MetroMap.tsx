/**
 * The map: camera, what a tap or a resting pointer means, the spotlight, and the marker that
 * glides along the track. What is drawn is worked out in scene.ts and rendered by layers.tsx.
 */
import { animate } from 'motion/react'
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Camera, type View } from '../../lib/camera'
import { bindGestures } from '../../lib/gestures'
import { lineFacts, stationLines } from '../../lib/line'
import { tourPath, type NetworkModel } from '../../lib/model'
import { boxesOverlap, emptyBox, growBox, unionBox, type Polyline } from '../../lib/path'
import type { MapLayers } from '../../types/network'
import { LineMark } from '../ui/LineChip'
import { Crossing, Roads } from './Geography'
import { Districts, Frames, Fx, Pins, Stops, Tracks } from './layers'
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

/** One active route for navigation, possibly several illuminated tracks. */
export interface Spot {
  lineId: string
  lines: string[]
  mode: 'hover' | 'line' | 'read'
}

export interface MetroMapHandle {
  clearHover(): void
  zoomBy(factor: number): void
  fitAll(): void
  showPorts(): void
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
  layers: MapLayers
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

/** Keep the previous content in place until its fade completes. */
function useLast<T>(value: T | undefined): T | undefined {
  const last = useRef(value)
  if (value !== undefined) last.current = value
  return last.current
}

export const MetroMap = forwardRef<MetroMapHandle, Props>(function MetroMap(props, ref) {
  const { model, nav, line, peek, spot, occlusion, intro, reducedMotion, compact, layers } = props
  const { crossing, roads } = model.city.context ?? {}
  const containerRef = useRef<HTMLDivElement>(null)
  const backgroundRef = useRef<SVGGElement>(null)
  const networkRef = useRef<SVGSVGElement>(null)
  const pinsRef = useRef<SVGGElement>(null)
  const fxRef = useRef<SVGGElement>(null)
  const trainRef = useRef<SVGGElement>(null)
  const trailRef = useRef<SVGPathElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const lineCardRef = useRef<HTMLDivElement>(null)

  const cam = useMemo(() => new Camera(), [])
  const measure = useMemo(() => canvasMeasure(), [])
  const scene = useMemo(() => buildScene(model, measure), [model, measure])
  const [band, setBand] = useState(0)
  const bandCache = useMemo(() => new Map<number, ReturnType<typeof buildOverview>>(), [scene, layers])
  const overview = useMemo(() => {
    if (!band) return []
    let items = bandCache.get(band)
    if (!items) bandCache.set(band, (items = buildOverview(model, scene, LOD_LABELS / OV_STEP ** band, measure, layers)))
    return items
  }, [model, scene, band, bandCache, measure, layers])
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

  const padding = () => (live.current.props.compact ? { top: 88, right: 18, bottom: 96, left: 18 } : { top: 104, right: 56, bottom: 92, left: 56 })
  const districtBounds = layers.districts ? model.city.districtOverlay?.bounds : undefined

  /** The view that shows a whole line in the open part of the screen. */
  const lineView = (lineId: string): View | null => {
    let box = emptyBox()
    for (const poly of model.drawn.get(lineId) ?? []) for (const p of poly.pts) growBox(box, p.x, p.y)
    for (const l of scene.labels) if (l.lines.split(' ').includes(lineId)) box = unionBox(box, l.p.box)
    if (!isFinite(box.x0)) return null
    // Clear of the masthead, or of the toolbar where a narrow window moves it down; and on a
    // phone, of the legend riding on the sheet.
    const clear = live.current.props.compact ? { bottom: 60 } : { top: cam.width <= 1020 ? 160 : 132 }
    const fit = cam.fitView(box, { ...padding(), ...clear })
    return fit.k > FRAME_ZOOM ? cam.viewAt({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 }, FRAME_ZOOM) : fit
  }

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
  const cardSize = useRef(new Map<HTMLElement, { w: number; h: number }>())
  const placeCards = (v: View = cam.view) => {
    const place = (card: HTMLDivElement | null, x: number, y: number, rise: number) => {
      if (!card) return
      const p = cam.toScreen(x, y, v)
      const { w, h } = cardSize.current.get(card) ?? { w: 0, h: 0 }
      const { x0, x1 } = cam.visible()
      const left = p.x < x0 || p.x > x1 ? p.x : Math.max(x0 + w / 2 + 10, Math.min(p.x, x1 - w / 2 - 10))
      // Above its point, or below it where the masthead or the toolbar would cover the card.
      const below = p.y - rise - h < (left - w / 2 < 400 ? 130 : 64)
      card.style.transform = `translate(${left}px, ${p.y + (below ? rise + 8 : -rise)}px) translate(-50%, ${below ? 0 : -100}%)`
    }
    const id = live.current.hover
    const s = id ? scene.stationById.get(id) : undefined
    if (s) place(cardRef.current, s.x, s.y, s.r * v.k * 1.35 + 10)
    const t = onTrack.current
    if (t) place(lineCardRef.current, t.x, t.y, t.rise + 12)
  }

  useLayoutEffect(() => {
    const background = backgroundRef.current!
    const network = networkRef.current!
    const fx = fxRef.current!
    const el = containerRef.current!
    // Even offscreen SVG text participates in layer composition. Use the existing
    // label boxes, never a DOM measurement inside a camera frame.
    const labels = Array.from(network.querySelectorAll<SVGTextElement>('.lb'), (node) => ({
      node,
      box: scene.labelById.get(node.dataset.sid!)!.p.box,
      hidden: node.style.visibility === 'hidden',
    }))
    /** Bring names in before they reach the edge and retire them a little farther out. */
    const showNearbyNames = (v: View) => {
      // The overscan is in screen pixels. Label boxes are in map coordinates.
      const bounds = (pad: number) => ({
        x0: (-v.x - pad) / v.k,
        y0: (-v.y - pad) / v.k,
        x1: (cam.width - v.x + pad) / v.k,
        y1: (cam.height - v.y + pad) / v.k,
      })
      const enter = bounds(96)
      const keep = bounds(192)
      for (const label of labels) {
        const hidden = !boxesOverlap(label.box, label.hidden ? enter : keep)
        if (hidden === label.hidden) continue
        label.hidden = hidden
        label.node.style.visibility = hidden ? 'hidden' : ''
      }
    }
    let lod = -1
    let ks = ''
    let bandNow = 0
    const apply = (v: View) => {
      // Transform the network as a single image. Changing its inner SVG coordinate
      // system would lay out hundreds of station names on every zoom frame.
      network.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`
      const transform = `translate(${v.x} ${v.y}) scale(${v.k})`
      background.setAttribute('transform', transform)
      fx.setAttribute('transform', transform)
      const nextKs = (1 / v.k).toFixed(4)
      if (nextKs !== ks) {
        ks = nextKs
        background.style.setProperty('--ks', ks)
        const detail = v.k < 0.27 ? 'small' : v.k < 0.52 ? 'medium' : 'large'
        if (el.dataset.detail !== detail) el.dataset.detail = detail
      }
      const next = v.k < LOD_LABELS ? 0 : v.k < LOD_ENGLISH ? 2 : 3
      if (next) showNearbyNames(v)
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
    // The unsized camera starts at k=1. Showing it would flash every Chinese
    // name before the first ResizeObserver callback fits the overview.
    if (cam.width > 1) apply(cam.view)
    return cam.subscribe(apply)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, scene])

  // Badges and hub names stay at screen size. Move just their anchors, without
  // scaling the text and then undoing that scale on every descendant.
  useLayoutEffect(() => {
    const pins = Array.from(pinsRef.current!.querySelectorAll<SVGGElement>('[data-x]'), (node) => ({
      node,
      x: Number(node.dataset.x),
      y: Number(node.dataset.y),
      outside: false,
    }))
    const place = (view: View) => {
      for (const pin of pins) {
        const { x, y } = cam.toScreen(pin.x, pin.y, view)
        // Park offscreen labels beyond the top left so resizing can't expose a stale position.
        const outside = x < -120 || x > cam.width + 120 || y < -120 || y > cam.height + 120
        if (outside && pin.outside) continue
        pin.outside = outside
        pin.node.setAttribute('transform', outside ? 'translate(-120 -120)' : `translate(${x} ${y})`)
      }
    }
    place(cam.view)
    return cam.subscribe(place)
  }, [cam, overview])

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
        const { line } = live.current.props
        if (line && !live.current.userMoved) {
          cam.stop()
          cam.set(lineView(line) ?? fit)
        } else cam.set(cam.viewAt(center, cam.view.k))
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
  const leaveMap = useRef<(() => void) | null>(null)
  useEffect(() => {
    const el = containerRef.current!
    const pick = (px: number, py: number, pointer: Pointer): Hit | null => {
      const { props, overview } = live.current
      return pickAt(scene, cam.toMap(px, py), {
        k: cam.view.k,
        pointer,
        names: overview,
        openLine: props.line,
        visiblePlates: el.dataset.detail === 'small' && props.layers.districts ? props.spot?.lines ?? [] : undefined,
      })
    }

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
    leaveMap.current = leave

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
          // A lit line stays lit while the pointer passes over its own stops.
          const along = stop && lit && model.stationById.get(stop)!.lines.includes(lit)
          light(along ? lit : null, GRACE)
        }
      },
      onHoverEnd: leave,
      onInteract: () => {
        leave()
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

  // A new page moves the map under a pointer at rest: what it was on is no longer there.
  useEffect(() => leaveMap.current?.(), [nav?.n, line])

  // New words, new size: measure the cards, then set them in place.
  useLayoutEffect(() => {
    for (const card of [cardRef.current, lineCardRef.current]) if (card) cardSize.current.set(card, { w: card.offsetWidth, h: card.offsetHeight })
    placeCards()
  }, [hover, overLine]) // eslint-disable-line react-hooks/exhaustive-deps

  useStationClass(containerRef, hover, 'is-hover', scene)
  useStationClass(containerRef, selectedId, 'is-selected', scene)

  // ── Focus & tour ──
  const focusStation = (id: string, delay = 0) => {
    const s = scene.stationById.get(id)
    if (!s) return
    const go = () => moveDirectly(cam.viewAt(s, Math.max(cam.view.k, FOCUS_ZOOM)))
    if (delay) window.setTimeout(go, delay)
    else go()
  }

  const frameLine = (lineId: string) => {
    const target = lineView(lineId)
    if (!target) return
    live.current.userMoved = false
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
      clearHover() {
        leaveMap.current?.()
      },
      zoomBy(factor) {
        const v = cam.visible()
        cam.zoomAround((v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2, factor, true)
      },
      fitAll() {
        cam.flyTo(cam.fitView(cam.content, padding()))
      },
      showPorts() {
        if (!crossing) return
        const box = emptyBox()
        for (const port of crossing.ports) {
          for (const id of port.stationIds) {
            const stop = model.stationById.get(id)
            if (stop) growBox(box, stop.coord.x, stop.coord.y, 72)
          }
        }
        growBox(box, crossing.via.x, crossing.via.y + 70, 32)
        const view = cam.fitView(box, padding(), false)
        moveDirectly(view, 620)
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cam, scene, model, compact, crossing],
  )

  // Pointed at in the list, a stop only needs its name here; the list has the rest.
  const card = useLast(hover ? { station: model.stationById.get(hover), brief: !pointed } : undefined)
  const hovered = card?.station
  const hoverRoutes = hovered ? stationLines(model, hovered, hovered.lines[0]!) : []
  const hoveredLine = useLast(overLine ? model.lineById.get(overLine) : undefined)
  const facts = useMemo(() => hoveredLine && lineFacts(model, hoveredLine.id), [model, hoveredLine])
  const highlight = useLast(spot?.lines)

  return (
    <div
      ref={containerRef}
      className="map"
      data-lod="0"
      data-districts={layers.districts}
      data-spot={spot?.lineId}
      data-spot-lines={spot?.lines.join(' ')}
      data-spot-mode={spot?.mode}
      role="application"
      aria-label={`${model.city.name}轨道交通线网图`}
    >
      <svg aria-hidden="true">
        <g ref={backgroundRef}>
          {model.city.districtOverlay && <Districts overlay={model.city.districtOverlay} visible={layers.districts} />}
          {layers.roads && roads && <Roads roads={roads} />}
          {layers.hk && crossing && <Crossing crossing={crossing} />}
          <Frames scene={scene} />
        </g>
      </svg>
      <svg ref={networkRef} className={playing ? 'map-network intro' : 'map-network'} aria-hidden="true">
        <Tracks scene={scene} lines={highlight} playing={playing} />
        <path ref={trailRef} className="ln train-trail lc" pointerEvents="none" />
        <Stops scene={scene} lines={highlight} />
        <g ref={trainRef} className="train lc">
          <circle className="train-glow" r={13} />
          <circle className="train-body" r={5.2} />
          <circle className="train-core" r={2.1} />
        </g>
      </svg>
      <svg className={playing ? 'intro' : undefined} aria-hidden="true">
        <g ref={pinsRef}>
          <Pins scene={scene} lines={highlight} items={overview} />
        </g>
        <g ref={fxRef}>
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
      <div ref={cardRef} className={`hover-card${hover ? ' is-on' : ''}${card?.brief ? ' is-brief' : ''}`} aria-hidden="true">
        {hovered && (
          <>
            <div className="hc-name">{hovered.name}</div>
            {!card?.brief && (
              <>
                {hovered.nameEn && <div className="hc-en">{hovered.nameEn}</div>}
                <div className="hc-lines">
                  {hoverRoutes.map((id) => {
                    const l = model.lineById.get(id)
                    return l ? <span key={id} className="hc-line lc" style={{ '--c': l.color } as CSSProperties} /> : null
                  })}
                  <span className="hc-line-names">{hoverRoutes.map((id) => model.lineById.get(id)?.name).join(' · ')}</span>
                </div>
                {model.lore.has(hovered.id) && <div className="hc-lore">点击阅读风物</div>}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
})
