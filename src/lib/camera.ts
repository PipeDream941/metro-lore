/**
 * A small 2D camera for the schematic: screen = map * k + (x, y).
 *
 * One driver moves it at a time — a van Wijk flight, a smoothed wheel zoom,
 * drag inertia, or a "chase" that eases toward a moving point (the tour marker).
 * Any new user input cancels whatever is running.
 */
import type { Box, Pt } from './path'

export interface View {
  x: number
  y: number
  k: number
}

export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

type Listener = (view: View) => void
type Ease = (t: number) => number

export const easeInOutCubic: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)
const RHO = 1.25

/** van Wijk & Nuij smooth zoom between two (cx, cy, width) views. */
function interpolateZoom(p0: [number, number, number], p1: [number, number, number]) {
  const [ux0, uy0, w0] = p0
  const [ux1, uy1, w1] = p1
  const dx = ux1 - ux0
  const dy = uy1 - uy0
  const d2 = dx * dx + dy * dy
  const rho2 = RHO * RHO
  const rho4 = rho2 * rho2
  if (d2 < 1e-9) {
    const S = Math.log(w1 / w0) / RHO
    return { S: Math.abs(S), at: (t: number): [number, number, number] => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(RHO * t * S)] }
  }
  const d1 = Math.sqrt(d2)
  const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1)
  const b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1)
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0)
  const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1)
  const S = (r1 - r0) / RHO
  return {
    S,
    at: (t: number): [number, number, number] => {
      const s = t * S
      const coshr0 = Math.cosh(r0)
      const u = (w0 / (rho2 * d1)) * (coshr0 * Math.tanh(RHO * s + r0) - Math.sinh(r0))
      return [ux0 + u * dx, uy0 + u * dy, (w0 * coshr0) / Math.cosh(RHO * s + r0)]
    },
  }
}

export class Camera {
  view: View = { x: 0, y: 0, k: 1 }
  width = 1
  height = 1
  insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
  content: Box = { x0: 0, y0: 0, x1: 1, y1: 1 }
  kMin = 0.05
  kMax = 4

  private listeners = new Set<Listener>()
  private raf = 0
  private last = 0
  private mode: 'idle' | 'flight' | 'zoom' | 'inertia' | 'chase' = 'idle'
  /** Return true if the current view needs one paint before the flight starts moving. */
  onFlight?: () => boolean
  private flight?: { t0: number; hold: boolean; dur: number; to: View; at: (t: number) => [number, number, number]; ease: Ease; done?: () => void }
  private zoomTarget?: { k: number; px: number; py: number; mx: number; my: number }
  private velocity: Pt = { x: 0, y: 0 }
  private chaseTarget?: { x: number; y: number; k: number }

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  private emit() {
    for (const fn of this.listeners) fn(this.view)
  }

  /** Screen rect not covered by panels. */
  visible() {
    const { top, right, bottom, left } = this.insets
    return { x0: left, y0: top, x1: Math.max(left + 1, this.width - right), y1: Math.max(top + 1, this.height - bottom) }
  }

  private visibleCenter(): Pt {
    const v = this.visible()
    return { x: (v.x0 + v.x1) / 2, y: (v.y0 + v.y1) / 2 }
  }

  toMap(px: number, py: number, view = this.view): Pt {
    return { x: (px - view.x) / view.k, y: (py - view.y) / view.k }
  }

  toScreen(x: number, y: number, view = this.view): Pt {
    return { x: x * view.k + view.x, y: y * view.k + view.y }
  }

  /** Map point currently at the centre of the visible rect. */
  center(view = this.view): Pt {
    const c = this.visibleCenter()
    return this.toMap(c.x, c.y, view)
  }

  clamp(v: View): View {
    const k = clamp(v.k, this.kMin, this.kMax)
    const vis = this.visible()
    const mx = Math.min(180, (vis.x1 - vis.x0) * 0.3)
    const my = Math.min(180, (vis.y1 - vis.y0) * 0.3)
    const { x0, y0, x1, y1 } = this.content
    const x = clamp(v.x, vis.x0 + mx - x1 * k, vis.x1 - mx - x0 * k)
    const y = clamp(v.y, vis.y0 + my - y1 * k, vis.y1 - my - y0 * k)
    return { x, y, k }
  }

  set(view: View) {
    this.view = this.clamp(view)
    this.emit()
  }

  /** View that centres a map point in the visible rect at zoom k. */
  viewAt(p: Pt, k: number): View {
    const c = this.visibleCenter()
    const kk = clamp(k, this.kMin, this.kMax)
    return { k: kk, x: c.x - p.x * kk, y: c.y - p.y * kk }
  }

  /** View that fits a box inside the visible rect (or the whole viewport) with padding (px). */
  fitView(box: Box = this.content, pad: Partial<Insets> = {}, withinPanels = true): View {
    const vis = withinPanels ? this.visible() : { x0: 0, y0: 0, x1: this.width, y1: this.height }
    const top = pad.top ?? 24
    const right = pad.right ?? 24
    const bottom = pad.bottom ?? 24
    const left = pad.left ?? 24
    const w = Math.max(40, vis.x1 - vis.x0 - left - right)
    const h = Math.max(40, vis.y1 - vis.y0 - top - bottom)
    const k = Math.min(w / Math.max(1, box.x1 - box.x0), h / Math.max(1, box.y1 - box.y0))
    return {
      k,
      x: vis.x0 + left + w / 2 - ((box.x0 + box.x1) / 2) * k,
      y: vis.y0 + top + h / 2 - ((box.y0 + box.y1) / 2) * k,
    }
  }

  stop() {
    this.mode = 'idle'
    this.flight = undefined
    this.zoomTarget = undefined
    this.chaseTarget = undefined
  }

  get busy() {
    return this.mode !== 'idle'
  }

  /** A late animation frame is not a pause. While moving, the next frame will call the drawing again. */
  redrawAfter(ms: number, draw: Listener) {
    if (this.busy) return 0
    return window.setTimeout(() => {
      if (!this.busy) draw(this.view)
    }, ms)
  }

  /** Where a flight under way will land, unless something cuts it short. */
  get destination(): View | undefined {
    return this.flight?.to
  }

  /** The view a flight passes through, `t` of the way along its course. */
  private along(at: (t: number) => [number, number, number], t: number): View {
    const [cx, cy, w] = at(t)
    const vis = this.visible()
    const k = (vis.x1 - vis.x0) / w
    const c = this.visibleCenter()
    return { k, x: c.x - cx * k, y: c.y - cy * k }
  }

  /** The whole course of the flight under way, in `steps` views from its start to its end. */
  course(steps = 24): View[] {
    const f = this.flight
    return f ? Array.from({ length: steps + 1 }, (_, i) => this.along(f.at, i / steps)) : []
  }

  panBy(dx: number, dy: number) {
    this.stop()
    this.set({ ...this.view, x: this.view.x + dx, y: this.view.y + dy })
  }

  /** Zoom keeping the map point under (px, py) fixed. `smooth` eases toward the target. */
  zoomAround(px: number, py: number, factor: number, smooth = true) {
    const base = this.mode === 'zoom' && this.zoomTarget ? this.zoomTarget.k : this.view.k
    const k = clamp(base * factor, this.kMin, this.kMax)
    // Wheel momentum at a limit must not put settled layers back in motion.
    // An input during a flight or fling still needs to take over.
    if (!this.busy && k === this.view.k) return
    const m = this.toMap(px, py)
    if (!smooth) {
      this.stop()
      this.set({ k, x: px - m.x * k, y: py - m.y * k })
      return
    }
    this.flight = undefined
    this.chaseTarget = undefined
    this.zoomTarget = { k, px, py, mx: m.x, my: m.y }
    this.mode = 'zoom'
    this.kick()
  }

  fling(vx: number, vy: number) {
    if (Math.hypot(vx, vy) < 0.05) return
    this.stop()
    this.velocity = { x: vx, y: vy }
    this.mode = 'inertia'
    this.kick()
  }

  flyTo(target: View, opts: { duration?: number; ease?: Ease; done?: () => void; zoom?: 'direct' } = {}) {
    const vis = this.visible()
    const visW = vis.x1 - vis.x0
    const t = this.clamp(target)
    const c0 = this.center()
    const c1 = this.center(t)
    const w0 = visW / this.view.k
    const w1 = visW / t.k
    const zoom = interpolateZoom([c0.x, c0.y, w0], [c1.x, c1.y, w1])
    const dur = opts.duration ?? clamp(zoom.S * 620, 420, 1500)
    // Station focus pans and zooms in one direction, without switching back to overview labels.
    const at: typeof zoom.at =
      opts.zoom === 'direct'
        ? (p) => [c0.x + (c1.x - c0.x) * p, c0.y + (c1.y - c0.y) * p, w0 * (w1 / w0) ** p]
        : zoom.at
    this.stop()
    this.flight = { t0: performance.now(), hold: false, dur, to: t, at, ease: opts.ease ?? easeInOutCubic, done: opts.done }
    this.mode = 'flight'
    this.flight.hold = this.onFlight?.() ?? false
    this.kick()
  }

  /** Ease the visible centre toward a (moving) map point. */
  chase(p: Pt, k = this.chaseTarget?.k ?? this.view.k) {
    if (this.mode !== 'chase') {
      this.stop()
      this.mode = 'chase'
    }
    this.chaseTarget = { x: p.x, y: p.y, k: clamp(k, this.kMin, this.kMax) }
    this.kick()
  }

  private kick() {
    if (this.raf) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }

  private loop = (now: number) => {
    const dt = Math.min(64, Math.max(1, now - this.last))
    this.last = now
    let active = true
    switch (this.mode) {
      case 'flight': {
        const f = this.flight!
        // Paint newly prepared content at the current zoom. A callback timestamped before
        // the click can serve as that frame, but must never move the camera backwards.
        if (f.hold || now < f.t0) {
          f.hold = false
          this.raf = requestAnimationFrame(this.loop)
          return
        }
        const t = Math.min(1, (now - f.t0) / f.dur)
        this.view = this.along(f.at, f.ease(t))
        if (t >= 1) {
          this.view = this.clamp(this.view)
          this.mode = 'idle'
          this.flight = undefined
          f.done?.()
        }
        break
      }
      case 'zoom': {
        const z = this.zoomTarget!
        const a = 1 - Math.exp(-dt / 75)
        const k = this.view.k + (z.k - this.view.k) * a
        const done = Math.abs(z.k - k) / z.k < 0.0015
        const kk = done ? z.k : k
        this.view = this.clamp({ k: kk, x: z.px - z.mx * kk, y: z.py - z.my * kk })
        if (done) {
          this.mode = 'idle'
          this.zoomTarget = undefined
        }
        break
      }
      case 'inertia': {
        const v = this.velocity
        const before = this.view
        this.view = this.clamp({ ...before, x: before.x + v.x * dt, y: before.y + v.y * dt })
        const decay = Math.exp(-dt / 320)
        v.x = this.view.x === before.x + v.x * dt ? v.x * decay : 0
        v.y = this.view.y === before.y + v.y * dt ? v.y * decay : 0
        if (Math.hypot(v.x, v.y) < 0.012) this.mode = 'idle'
        break
      }
      case 'chase': {
        const target = this.chaseTarget!
        const a = 1 - Math.exp(-dt / 140)
        const c = this.center()
        const k = this.view.k + (target.k - this.view.k) * a
        const x = c.x + (target.x - c.x) * a
        const y = c.y + (target.y - c.y) * a
        this.view = this.viewAt({ x, y }, k)
        const settled = Math.hypot(target.x - x, target.y - y) * k < 0.4 && Math.abs(target.k - k) < 1e-3
        if (settled) {
          this.view = this.clamp(this.viewAt(target, target.k))
          this.mode = 'idle'
          this.chaseTarget = undefined
        }
        break
      }
      default:
        active = false
    }
    this.emit()
    if (active && this.mode !== 'idle') this.raf = requestAnimationFrame(this.loop)
    else this.raf = 0
  }
}
