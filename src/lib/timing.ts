/**
 * Inverse of a CSS cubic-bezier timing function: for a progress value in [0, 1],
 * the fraction of the duration at which the animation reaches it. Used to light
 * up each station exactly when the drawing stroke passes it.
 */
export function bezierTimeAt(x1: number, y1: number, x2: number, y2: number) {
  const bez = (a: number, b: number, t: number) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t * t + t * t * t
  return (progress: number) => {
    let lo = 0
    let hi = 1
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (bez(y1, y2, mid) < progress) lo = mid
      else hi = mid
    }
    return bez(x1, x2, (lo + hi) / 2)
  }
}
