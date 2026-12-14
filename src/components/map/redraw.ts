/**
 * When the map is drawn afresh while the camera moves. In between, the last drawing is only
 * carried along as a picture, which costs next to nothing.
 *
 * A drawing is as fine as the zoom it was made at. Too coarse, it blurs. Too fine, it costs more
 * than it shows: the drawing of the closest view, zoomed out to the whole city, takes some thirty
 * screens of pixels for every layer, more than the browser will hold, and whatever does not fit
 * stays blank. So it is made again on the way.
 *
 * Lines and stops are quick to draw. Names are not: every character has to be drawn anew for each
 * size, and a screenful takes longer than a few frames last. Nothing moves meanwhile, and parts of
 * the map are missing. So names are drawings apart, one for each language, made again as seldom
 * as can be and never just to fade out.
 *
 * Adding names to a drawing that is carried has the browser make all of it again, at the zoom of
 * that moment. A flight therefore has every name it will pass from the start.
 *
 * Out in the overview the whole map is small enough to hold. Its one drawing is kept at any zoom,
 * finer than the screen: thin rings come out crisper that way than when drawn to size.
 */
import type { View } from '../../lib/camera'
import { emptyBox, unionBox, type Box } from '../../lib/path'
import { LOD_ENGLISH, LOD_LABELS } from './scene'

export type Tongue = 'cn' | 'en'

/** A drawing is shown up to this much larger than it was made. */
const LARGER = 2
/** And this much smaller. Lines and stops fill every tile, so they are made again early. */
const SMALLER = 1.8
/** Names are mostly gaps and take less to hold. Drawn from closer than CLOSE they are made again
 *  once, early on the way out: both languages that large don't fit beside the rest. */
const SMALLER_NAMES = 3
const SMALLER_CLOSE = 2
const CLOSE = 3
/** A map at rest has names this far beyond the screen, px. */
const REACH = 500
/** Names have to be there before they come this close to the screen, px. */
const EDGE = 64

/** Which names the network shows at a zoom: none, 2 for Chinese, 3 for English as well. */
export const detailAt = (k: number) => (k < LOD_LABELS ? 0 : k < LOD_ENGLISH ? 2 : 3)

/** The zoom from which a language shows. */
export const SHOWN_FROM: Record<Tongue, number> = { cn: LOD_LABELS, en: LOD_ENGLISH }

/**
 * Whether a drawing made at zoom `drawn` is still good at zoom `k`, on the way out to `end` where
 * it is due again or gone. The way there is cut into equal stretches of at most `most`, so that
 * none is so short that a drawing is barely used.
 */
function lasts(drawn: number, k: number, end: number, most: number) {
  const way = drawn / end
  const stretch = way ** (1 / Math.max(1, Math.ceil(Math.log(way) / Math.log(most))))
  return k <= drawn * LARGER && k * stretch >= drawn
}

/** Whether lines and stops drawn at zoom `drawn` still do at zoom `k`. Close up, a map at rest is drawn to size. */
export function isFine(drawn: number, k: number, resting = false) {
  if (!detailAt(k) !== !detailAt(drawn)) return false
  return !detailAt(k) || (resting ? k === drawn : lasts(drawn, k, LOD_LABELS, SMALLER))
}

/** The same for the names of one language, of which `drawn` is 0 before the first drawing. Never again just to fade out. */
export function namesAreFine(tongue: Tongue, drawn: number, k: number, resting = false) {
  const from = SHOWN_FROM[tongue]
  return k < from || (resting ? k === drawn : lasts(drawn, k, from, drawn > CLOSE ? SMALLER_CLOSE : SMALLER_NAMES))
}

/** The part of the map on screen, and `pad` px beyond it. */
const around = (v: View, width: number, height: number, pad: number): Box => ({
  x0: (-v.x - pad) / v.k,
  y0: (-v.y - pad) / v.k,
  x1: (width - v.x + pad) / v.k,
  y1: (height - v.y + pad) / v.k,
})

/** Where on the map to have names. On the move that reaches as far as one drawing is zoomed out. */
export const namesAround = (v: View, width: number, height: number, moving: boolean): Box =>
  around(v, width, height, moving ? ((SMALLER - 1) * Math.max(width, height)) / 2 + SMALLER * EDGE : REACH)

/** Where a flight passes while the names of a language show. Its course is a few views along the way. */
export function namesAlong(tongue: Tongue, course: View[], width: number, height: number): Box {
  let box = emptyBox()
  const shown = (v?: View) => !!v && v.k >= SHOWN_FROM[tongue]
  // The view on either side of where they appear or go counts too: that is somewhere in between.
  course.forEach((v, i) => {
    if (shown(v) || shown(course[i - 1]) || shown(course[i + 1])) box = unionBox(box, around(v, width, height, 2 * EDGE))
  })
  return box
}

/** Whether every name on screen, or about to be, lies where there are names. */
export function hasNames(names: Box, v: View, width: number, height: number): boolean {
  const need = around(v, width, height, EDGE)
  return need.x0 >= names.x0 && need.y0 >= names.y0 && need.x1 <= names.x1 && need.y1 <= names.y1
}
