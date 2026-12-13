/**
 * Pointer, wheel and touch gestures → camera moves, plus tap/hover callbacks.
 * Trackpad two-finger scroll pans, pinch (ctrl+wheel) and mouse wheels zoom.
 */
import type { Camera } from './camera'

export interface GestureHandlers {
  onTap(px: number, py: number, pointerType: string): void
  onHover(px: number, py: number): void
  onHoverEnd(): void
  onInteract(): void
}

const TAP_SLOP = { mouse: 4, pen: 6, touch: 9 } as Record<string, number>

export function bindGestures(el: HTMLElement, cam: Camera, h: GestureHandlers): () => void {
  const pointers = new Map<number, { x: number; y: number; type: string }>()
  let down: { x: number; y: number; t: number; type: string } | null = null
  let dragging = false
  let multi = false
  let samples: { t: number; x: number; y: number }[] = []
  let lastTap = { t: 0, x: 0, y: 0 }
  let trackpadUntil = 0

  const local = (e: { clientX: number; clientY: number }) => {
    const r = el.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const p = local(e)
    el.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { ...p, type: e.pointerType })
    if (pointers.size === 1) {
      down = { ...p, t: performance.now(), type: e.pointerType }
      dragging = false
      multi = false
      samples = [{ t: performance.now(), ...p }]
      cam.stop()
    } else {
      multi = true
      dragging = true
    }
  }

  const onMove = (e: PointerEvent) => {
    const p = local(e)
    const prev = pointers.get(e.pointerId)
    if (!prev) {
      if (e.pointerType === 'mouse' && e.buttons === 0) h.onHover(p.x, p.y)
      return
    }
    if (pointers.size >= 2) {
      const ids = [...pointers.keys()].slice(0, 2)
      const [a0, b0] = ids.map((id) => pointers.get(id)!)
      pointers.set(e.pointerId, { ...p, type: e.pointerType })
      const [a1, b1] = ids.map((id) => pointers.get(id)!)
      const m0 = { x: (a0!.x + b0!.x) / 2, y: (a0!.y + b0!.y) / 2 }
      const m1 = { x: (a1!.x + b1!.x) / 2, y: (a1!.y + b1!.y) / 2 }
      const d0 = Math.hypot(a0!.x - b0!.x, a0!.y - b0!.y)
      const d1 = Math.hypot(a1!.x - b1!.x, a1!.y - b1!.y)
      cam.panBy(m1.x - m0.x, m1.y - m0.y)
      if (d0 > 0 && d1 > 0) cam.zoomAround(m1.x, m1.y, d1 / d0, false)
      h.onInteract()
      return
    }
    pointers.set(e.pointerId, { ...p, type: e.pointerType })
    if (!down) return
    if (!dragging && Math.hypot(p.x - down.x, p.y - down.y) > (TAP_SLOP[e.pointerType] ?? 5)) {
      dragging = true
      el.classList.add('is-grabbing')
      h.onHoverEnd()
    }
    if (dragging) {
      cam.panBy(p.x - prev.x, p.y - prev.y)
      const t = performance.now()
      samples.push({ t, ...p })
      while (samples.length > 2 && t - samples[0]!.t > 100) samples.shift()
      h.onInteract()
    }
  }

  const onUp = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return
    const p = local(e)
    pointers.delete(e.pointerId)
    if (pointers.size > 0) return
    el.classList.remove('is-grabbing')
    if (e.type === 'pointercancel') {
      down = null
      return
    }
    if (!dragging && !multi && down) {
      const t = performance.now()
      const isDouble = down.type === 'touch' && t - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 28
      if (isDouble) {
        cam.zoomAround(p.x, p.y, 2)
        h.onInteract()
        lastTap = { t: 0, x: 0, y: 0 }
      } else {
        lastTap = { t, x: p.x, y: p.y }
      }
      h.onTap(p.x, p.y, down.type)
    } else if (dragging && !multi && samples.length > 1) {
      const a = samples[0]!
      const b = samples[samples.length - 1]!
      const dt = Math.max(1, b.t - a.t)
      if (performance.now() - b.t < 60) cam.fling((b.x - a.x) / dt, (b.y - a.y) / dt)
    }
    down = null
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const p = local(e)
    const now = performance.now()
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
    const dx = e.deltaX * unit
    const dy = e.deltaY * unit
    h.onInteract()
    if (e.ctrlKey || e.metaKey) {
      // Trackpad pinch arrives as ctrl+wheel.
      cam.zoomAround(p.x, p.y, Math.exp(-Math.max(-50, Math.min(50, dy)) * 0.011), true)
      return
    }
    const looksLikeTrackpad = e.deltaMode === 0 && (dx !== 0 || !Number.isInteger(dy) || Math.abs(dy) < 30)
    if (looksLikeTrackpad) trackpadUntil = now + 450
    if (now < trackpadUntil) {
      cam.panBy(-dx, -dy)
      trackpadUntil = now + 450
      return
    }
    cam.zoomAround(p.x, p.y, Math.exp(-Math.max(-160, Math.min(160, dy)) * 0.0021), true)
  }

  const onDbl = (e: MouseEvent) => {
    const p = local(e)
    cam.zoomAround(p.x, p.y, e.shiftKey ? 0.5 : 2, true)
    h.onInteract()
  }

  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') h.onHoverEnd()
  }

  const prevent = (e: Event) => e.preventDefault()

  el.addEventListener('pointerdown', onDown)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
  el.addEventListener('pointerleave', onLeave)
  el.addEventListener('wheel', onWheel, { passive: false })
  el.addEventListener('dblclick', onDbl)
  el.addEventListener('gesturestart', prevent)
  el.addEventListener('gesturechange', prevent)
  return () => {
    el.removeEventListener('pointerdown', onDown)
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('pointercancel', onUp)
    el.removeEventListener('pointerleave', onLeave)
    el.removeEventListener('wheel', onWheel)
    el.removeEventListener('dblclick', onDbl)
    el.removeEventListener('gesturestart', prevent)
    el.removeEventListener('gesturechange', prevent)
  }
}
