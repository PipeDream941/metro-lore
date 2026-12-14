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
 * While a new drawing is made the old one stays up, so for a moment both are held. The browser has
 * the same memory for a large window as for a small one, and in a large sharp one the lines and
 * both languages made again together do not fit: it drops whole areas of the map for a few frames.
 * So the drawings take turns, and English leaves a flight that ends without it at the start.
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
/** Lines and stops fill every tile. Leave some headroom under three screens of pixels. */
const SMALLER = 1.65
/** The English layer keeps travelling during its fade. Limit it to two screens when the fade starts. */
const ENGLISH_FADE_LIMIT = LOD_ENGLISH * Math.SQRT2
/** Sparse names take less to hold except when drawn from very close up. */
const SMALLER_NAMES = 3
const SMALLER_CLOSE = 2
const CLOSE = 3
/** Screens of up to this many device pixels have room for the above. */
const ROOMY = 8.5e6
/**
 * A larger one takes more memory for each screen of a drawing, out of the same sum. There drawings
 * may be zoomed out less far, by this factor, so that they take the same number of pixels.
 */
export const tightness = (pixels: number) => Math.min(1, Math.sqrt(ROOMY / pixels))
/** A map at rest has names this far beyond the screen, px. */
const REACH = 500
/** Names have to be there before they come this close to the screen, px. */
const EDGE = 64

/** Long enough for a new drawing to be up and the memory of the old one given back, ms. */
export const TURN = 48
/** A drawing this much finer than the screen takes more memory to keep than to replace out of turn. */
const OVERDUE = 2.5

/**
 * Which names the network shows at a zoom: none, 2 for Chinese, 3 for English as well. On a flight
 * that will `end` without English, it goes at once: it has faded before the rest is drawn again.
 */
export const detailAt = (k: number, end = k) => (k < LOD_LABELS ? 0 : Math.min(k, end) < LOD_ENGLISH ? 2 : 3)

/** Whether the names of a language show at zoom `k`, on a flight that will `end` at another. */
export const shows = (tongue: Tongue, k: number, end = k) => detailAt(k, end) === (tongue === 'cn' ? 2 : 3)

/**
 * Has drawings that are due give way to coarser ones one at a time. Asked for each with the zoom
 * it was made at, the zoom and time of now; a drawing that is refused is asked for again later.
 */
export function inTurn() {
  let last = -Infinity
  return (drawn: number, k: number, now: number) => {
    // Zooming in, the drawing given up is the small one, and the blur should not last.
    if (drawn <= k) {
      // Names that take over on the way out are new, and the others wait for them.
      if (!drawn) last = now
      return true
    }
    // Even an overdue layer must leave the current update to the one already drawing.
    if (now === last || (now < last + TURN && drawn <= k * OVERDUE)) return false
    last = now
    return true
  }
}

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
export function isFine(drawn: number, k: number, resting = false, tight = 1) {
  if (!detailAt(k) !== !detailAt(drawn)) return false
  return !detailAt(k) || (resting ? k === drawn : lasts(drawn, k, LOD_LABELS, SMALLER * tight))
}

/** The same for the names of one language, of which `drawn` is 0 before the first drawing. Never again just to fade out. */
export function namesAreFine(tongue: Tongue, drawn: number, k: number, resting = false, tight = 1) {
  const from = SHOWN_FROM[tongue]
  if (k < from) return true
  if (resting) return k === drawn
  if (tongue === 'en' && drawn > ENGLISH_FADE_LIMIT) {
    // Take one step halfway down the zoom range, or wait until the new drawing will fit.
    // That leaves room for the new track tiles without drawing either language during its fade.
    const next = Math.min(ENGLISH_FADE_LIMIT, Math.sqrt(drawn * from))
    return k > next && k <= drawn * LARGER
  }
  return lasts(drawn, k, from, (drawn > CLOSE ? SMALLER_CLOSE : SMALLER_NAMES) * tight)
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
