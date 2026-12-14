/**
 * Minimal SVG path geometry: flatten path data into polylines and measure them.
 * Everything here is DOM-free so it runs in tests and before first paint.
 */

export interface Pt {
  x: number
  y: number
}

/** The closest point to p on the segment ab, including either end. */
export function nearestOn(a: Pt, b: Pt, p: Pt): Pt {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return { x: a.x + dx * t, y: a.y + dy * t }
}

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

const TOKEN = /[MmLlHhVvQqTtCcSsAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g

/** Flatten SVG path data into one polyline per subpath. Arcs degrade to straight segments. */
export function flattenPath(d: string): Pt[][] {
  const tokens = d.match(TOKEN) ?? []
  const out: Pt[][] = []
  let current: Pt[] = []
  let i = 0
  let cmd = ''
  let cx = 0
  let cy = 0
  let startX = 0
  let startY = 0
  // Reflection points for the smooth (S/T) variants.
  let lastQ: Pt | null = null
  let lastC: Pt | null = null

  const isCmd = (t: string | undefined) => t !== undefined && /^[a-zA-Z]$/.test(t)
  const num = () => Number(tokens[i++])
  const flush = () => {
    if (current.length > 1) out.push(current)
    current = []
  }
  const push = (x: number, y: number) => {
    const last = current[current.length - 1]
    if (!last || last.x !== x || last.y !== y) current.push({ x, y })
  }
  const quad = (x1: number, y1: number, x: number, y: number) => {
    const n = Math.max(4, Math.ceil((Math.hypot(x1 - cx, y1 - cy) + Math.hypot(x - x1, y - y1)) / 3))
    for (let s = 1; s <= n; s++) {
      const t = s / n
      const u = 1 - t
      push(u * u * cx + 2 * u * t * x1 + t * t * x, u * u * cy + 2 * u * t * y1 + t * t * y)
    }
  }
  const cubic = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    const span = Math.hypot(x1 - cx, y1 - cy) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x - x2, y - y2)
    const n = Math.max(6, Math.ceil(span / 3))
    for (let s = 1; s <= n; s++) {
      const t = s / n
      const u = 1 - t
      push(
        u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x,
        u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y,
      )
    }
  }

  while (i < tokens.length) {
    if (isCmd(tokens[i])) cmd = tokens[i++]!
    else if (!cmd) {
      i++
      continue
    }
    const rel = cmd === cmd.toLowerCase()
    const ox = rel ? cx : 0
    const oy = rel ? cy : 0
    const upper = cmd.toUpperCase()
    if (upper !== 'Z' && !isFinite(Number(tokens[i]))) {
      // Malformed data: skip the token rather than looping forever.
      i++
      continue
    }
    switch (upper) {
      case 'M': {
        flush()
        cx = num() + ox
        cy = num() + oy
        startX = cx
        startY = cy
        push(cx, cy)
        cmd = rel ? 'l' : 'L'
        lastQ = lastC = null
        break
      }
      case 'L': {
        cx = num() + ox
        cy = num() + oy
        push(cx, cy)
        lastQ = lastC = null
        break
      }
      case 'H': {
        cx = num() + ox
        push(cx, cy)
        lastQ = lastC = null
        break
      }
      case 'V': {
        cy = num() + oy
        push(cx, cy)
        lastQ = lastC = null
        break
      }
      case 'Q': {
        const x1 = num() + ox
        const y1 = num() + oy
        const x = num() + ox
        const y = num() + oy
        quad(x1, y1, x, y)
        lastQ = { x: x1, y: y1 }
        lastC = null
        cx = x
        cy = y
        break
      }
      case 'T': {
        const x1: number = lastQ ? 2 * cx - lastQ.x : cx
        const y1: number = lastQ ? 2 * cy - lastQ.y : cy
        const x = num() + ox
        const y = num() + oy
        quad(x1, y1, x, y)
        lastQ = { x: x1, y: y1 }
        lastC = null
        cx = x
        cy = y
        break
      }
      case 'C': {
        const x1 = num() + ox
        const y1 = num() + oy
        const x2 = num() + ox
        const y2 = num() + oy
        const x = num() + ox
        const y = num() + oy
        cubic(x1, y1, x2, y2, x, y)
        lastC = { x: x2, y: y2 }
        lastQ = null
        cx = x
        cy = y
        break
      }
      case 'S': {
        const x1: number = lastC ? 2 * cx - lastC.x : cx
        const y1: number = lastC ? 2 * cy - lastC.y : cy
        const x2 = num() + ox
        const y2 = num() + oy
        const x = num() + ox
        const y = num() + oy
        cubic(x1, y1, x2, y2, x, y)
        lastC = { x: x2, y: y2 }
        lastQ = null
        cx = x
        cy = y
        break
      }
      case 'A': {
        i += 5 // rx ry rotation large-arc sweep
        cx = num() + ox
        cy = num() + oy
        push(cx, cy)
        lastQ = lastC = null
        break
      }
      case 'Z': {
        push(startX, startY)
        cx = startX
        cy = startY
        lastQ = lastC = null
        break
      }
    }
  }
  flush()
  return out
}

/** A measured polyline with arc-length lookups. */
export class Polyline {
  readonly pts: Pt[]
  /** Cumulative length at each vertex. */
  readonly cum: number[]
  readonly length: number

  constructor(points: Pt[]) {
    const pts: Pt[] = []
    for (const p of points) {
      const last = pts[pts.length - 1]
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-6) pts.push(p)
    }
    if (pts.length === 1) pts.push({ ...pts[0]! })
    this.pts = pts
    this.cum = [0]
    for (let i = 1; i < pts.length; i++) {
      this.cum.push(this.cum[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y))
    }
    this.length = this.cum[this.cum.length - 1] ?? 0
  }

  /** Index of the segment containing arc length `len`. */
  private segmentAt(len: number): number {
    let lo = 0
    let hi = this.cum.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.cum[mid]! <= len) lo = mid
      else hi = mid
    }
    return lo
  }

  pointAt(len: number): Pt & { angle: number } {
    const l = Math.min(Math.max(len, 0), this.length)
    const i = Math.min(this.segmentAt(l), this.pts.length - 2)
    const a = this.pts[i]!
    const b = this.pts[i + 1]!
    const seg = this.cum[i + 1]! - this.cum[i]!
    const t = seg > 0 ? (l - this.cum[i]!) / seg : 0
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) }
  }

  /**
   * Arc length of the point nearest to `p`, searching forward from `from`.
   * Returns the first match closer than `snap` so a route that later passes
   * near the same spot again cannot steal an earlier station.
   */
  project(p: Pt, from = 0, snap = 2.5): { len: number; dist: number } {
    let best = { len: from, dist: Infinity }
    const start = Math.min(this.segmentAt(from), this.pts.length - 2)
    for (let i = start; i < this.pts.length - 1; i++) {
      const a = this.pts[i]!
      const b = this.pts[i + 1]!
      const dx = b.x - a.x
      const dy = b.y - a.y
      const seg2 = dx * dx + dy * dy
      let t = seg2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / seg2 : 0
      t = Math.min(Math.max(t, 0), 1)
      let len = this.cum[i]! + t * Math.sqrt(seg2)
      if (len < from) len = from
      const q = this.pointAt(len)
      const dist = Math.hypot(q.x - p.x, q.y - p.y)
      if (dist < best.dist) best = { len, dist }
      if (dist <= snap) return best
    }
    return best
  }

  /** Vertices between two arc lengths (either order), endpoints included. */
  slice(a: number, b: number): Pt[] {
    const lo = Math.min(a, b)
    const hi = Math.max(a, b)
    const pts: Pt[] = [this.pointAt(lo)]
    for (let i = 0; i < this.pts.length; i++) {
      if (this.cum[i]! > lo && this.cum[i]! < hi) pts.push(this.pts[i]!)
    }
    pts.push(this.pointAt(hi))
    return a <= b ? pts : pts.reverse()
  }

  toPath(): string {
    return pointsToPath(this.pts)
  }
}

export function pointsToPath(pts: Pt[]): string {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${round(p.x)} ${round(p.y)}`).join('')
}

export const round = (n: number) => Math.round(n * 100) / 100

export function emptyBox(): Box {
  return { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
}

export function growBox(box: Box, x: number, y: number, pad = 0): Box {
  box.x0 = Math.min(box.x0, x - pad)
  box.y0 = Math.min(box.y0, y - pad)
  box.x1 = Math.max(box.x1, x + pad)
  box.y1 = Math.max(box.y1, y + pad)
  return box
}

export function unionBox(a: Box, b: Box): Box {
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0
}

export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
  return w > 0 && h > 0 ? w * h : 0
}

/** Liang–Barsky: length of segment ab that lies inside the box (0 when it misses). */
export function clipLength(a: Pt, b: Pt, box: Box): number {
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const edges: [number, number][] = [
    [-dx, a.x - box.x0],
    [dx, box.x1 - a.x],
    [-dy, a.y - box.y0],
    [dy, box.y1 - a.y],
  ]
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return 0
      continue
    }
    const r = q / p
    if (p < 0) t0 = Math.max(t0, r)
    else t1 = Math.min(t1, r)
    if (t0 > t1) return 0
  }
  return (t1 - t0) * Math.hypot(dx, dy)
}
