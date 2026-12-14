/**
 * When the parts of the 年代 map are drawn afresh while the camera moves. In between, the last
 * drawing is only carried along as a picture. Drawing a few hundred names anew on every frame is
 * what made a zoom stutter.
 *
 * A picture gets blurred when shown too large, and fills more pixels than the browser will hold
 * when made for a much closer view. So it is made again on the way, and to size once at rest.
 *
 * Far out, marks and the names of termini stop shrinking with the map. Such a drawing looks
 * different at every zoom and can't be carried far, except along with a drag. The map is small
 * there, and there is little to draw.
 */
import type { View } from '../../lib/camera'

/** A drawing is shown up to this much larger than it was made. */
const LARGER = 2
/** Or this much smaller, which takes up to three screens of pixels. */
const SMALLER = 1.7
/** The camera has come to rest after this long without a move, ms. */
export const REST = 120

/** What a drawing has that stops shrinking with the map. */
export interface Marks {
  /** Below this zoom they keep their size on screen. */
  floor: number
  /** How far off that size they may be while the camera moves, as a share of it. */
  slack: number
  /** Their sizes are in percent of the drawing, 1% for each px on the map. See `carrier`. */
  percent?: boolean
}

/** Whether what was drawn at zoom `drawn` still does at zoom `k` while the camera moves. */
export function isFine(drawn: number, k: number, { floor, slack }: Marks) {
  if (k === drawn) return true
  if (!drawn) return false
  if (Math.min(k, drawn) < floor) return Math.max(k / drawn, drawn / k) <= 1 + slack
  return k <= drawn * LARGER && k * SMALLER >= drawn
}

/** How much larger than the map something is drawn, so as to be no smaller than at zoom `floor`. */
export const grow = (floor: number, k: number) => Math.max(1, floor / k)

/**
 * Moves one drawing with the camera. The factor its marks grow by is set on this drawing alone, and
 * only when it is drawn again.
 *
 * Names get it as --grow, which has the style of everything below worked out again. For the tracks
 * and stops of the whole city that took half of every frame on a flight far out. Those have their
 * sizes in percent instead: the drawing, 100 px wide and high, is made larger, and the browser
 * measures what is in it without a look at its style.
 */
export function carrier(svg: Pick<SVGSVGElement, 'style'>, marks: Marks = { floor: 0, slack: 0 }) {
  let drawn = 0
  let grown = 1
  return (v: View, resting: boolean) => {
    // At rest always: a drag may end between two pixels, which softens the names of a picture.
    const redraw = resting || !isFine(drawn, v.k, marks)
    svg.style.transform = `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.k})`
    // With the hint the browser keeps the picture it has. A frame without, and it draws at the zoom of now.
    svg.style.willChange = redraw ? '' : 'transform'
    if (!redraw) return
    drawn = v.k
    const g = grow(marks.floor, drawn)
    if (g === grown) return
    grown = g
    if (marks.percent) svg.style.width = svg.style.height = `${100 * g}px`
    else svg.style.setProperty('--grow', String(g))
  }
}
