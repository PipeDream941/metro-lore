// A reader with no plan: presses whatever is on screen, and checks what must always hold.
//
// It knows no feature by name. A new control is found on the page like any other, so a new
// feature is covered the day it exists. What it checks is written once, in `broken` below.
const PLACES = ['车公庙', 'cgm', '罗湖', 'xili', '没有这一站']

// Same seed, same walk.
let seed = SEED
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = (list) => list[Math.floor(random() * list.length)]

/** What can be pressed right now, by kind. Links that leave the site are not followed. */
const within = () =>
  page.evaluate(() => {
    const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.title || e.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 24)
    const centre = (e) => {
      const r = e.getBoundingClientRect()
      const x = r.x + r.width / 2
      const y = r.y + r.height / 2
      const top = r.width && r.height ? document.elementFromPoint(x, y) : null
      return top && { x, y, top }
    }
    const controls = []
    const nameless = []
    for (const e of document.querySelectorAll('button:not(:disabled), [role="button"], [role="option"], a[href^="#"], summary')) {
      const at = centre(e)
      if (!at || !(e === at.top || e.contains(at.top))) continue
      if (!name(e)) nameless.push(e.className)
      controls.push({ name: name(e), x: at.x, y: at.y })
    }
    const free = ({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.map')
    const stops = [...document.querySelectorAll('.map .st')].map((e) => ({ name: e.dataset.sid.replace('sz-', ''), ...centre(e.querySelector('.st-ring')) })).filter((p) => p.x && free(p))
    const v = window.__view()
    const tracks = [...document.querySelectorAll('.map .ln-g')].flatMap((g) => {
      const path = g.querySelector('.ln-stroke')
      const n = path.getTotalLength()
      return [0.13, 0.37, 0.61, 0.86].map((t) => path.getPointAtLength(n * t)).map((p) => ({ name: g.dataset.line, x: p.x * v.k + v.x, y: p.y * v.k + v.y }))
    }).filter(free)
    return { controls, nameless, stops: stops.map(({ name, x, y }) => ({ name, x, y })), tracks, typing: !!document.querySelector('input:focus') }
  })

/** Takes one step, and says what it was: whether the mouse was left `pointing`, whether it moved the `camera`. */
const step = async () => {
  const here = await within()
  if (here.nameless.length) return { did: 'look around', nameless: here.nameless }
  const roll = random()
  if (here.typing && roll < 0.6) {
    const word = pick(PLACES)
    await page.cdp('Input.insertText', { text: word })
    await sleep(250)
    await key('Enter')
    return { did: `search ${word}` }
  }
  const at = (kind, verb) => {
    const t = pick(here[kind])
    return t && { t, did: `${verb} ${t.name}` }
  }
  if (!phone && roll < 0.14) {
    const { t, did } = at(pick(['stops', 'tracks', 'controls']), 'rest on') ?? {}
    if (t) return (await rest(t), { did, pointing: true })
  }
  if (!phone && roll < 0.36) {
    const k = pick(['Escape', 'Escape', 'ArrowRight', 'ArrowRight', 'ArrowLeft', '/', '+', '-', '0'])
    await key(k)
    return { did: `key ${k}`, camera: '+-0'.includes(k) }
  }
  const [w, h] = await page.evaluate(() => [innerWidth, innerHeight])
  if (roll < 0.42) {
    const p = { x: w * 0.3, y: h * 0.3 }
    if (phone) {
      await drag(p, pick([-90, 90]), pick([-60, 60]))
      return { did: 'drag the map', camera: true }
    }
    await move(p)
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...p, deltaX: 0, deltaY: pick([-240, 240]) })
    await sleep(220)
    await settle()
    return { did: 'wheel', camera: true, pointing: true }
  }
  const found = (roll < 0.58 ? at('stops', 'press') : roll < 0.7 ? at('tracks', 'press') : null) ?? at('controls', 'press')
  if (!found) {
    // Something covers the page: press beside it.
    await press({ x: w / 2, y: h - 6 })
    return { did: 'press beside' }
  }
  await press(found.t)
  return { did: found.did, camera: /放大|缩小|全图/.test(found.t.name) }
}

/** What must hold after any step, whatever it was. `moved`: the reader has moved the map since the page opened. */
const broken = async ({ pointing, nameless }, moved) => {
  const s = await state()
  const q = new URLSearchParams(s.url)
  const era = q.get('view') === 'era'
  const errs = await page.evaluate(() => window.__errors.splice(0))
  const fit = await page.evaluate(() => {
    const open = document.querySelector('.drawer-article')
    const ring = document.querySelector('.st.is-selected .st-ring')?.getBoundingClientRect()
    // A temporary layer menu can cover the ring. Still check the map underneath it,
    // including whether the station has slipped behind the sheet or off the screen.
    const under = ring && document.elementsFromPoint(ring.x + ring.width / 2, ring.y + ring.height / 2)
      .find((el) => !el.closest('.layer-menu'))
    return { wide: document.documentElement.scrollWidth > innerWidth || (!!open && open.scrollWidth > open.clientWidth), hidden: !!ring && !under?.closest('.map'), covered: !!document.querySelector('.about, .palette, [role="dialog"]') }
  })
  const lit = s.spot?.split('/')
  return [
    errs.length && `console: ${errs[0]}`,
    nameless && `a button without a name: ${nameless[0]}`,
    fit.wide && 'something is wider than the space it has',
    !era && q.has('station') !== (s.kind === 'station') && `the link says station ${q.get('station')}, the page is ${s.page}`,
    !era && !s.page && q.has('line') && `the link still names ${q.get('line')} with nothing open`,
    !era && !pointing && lit?.[1] === 'hover' && `${lit[0]} is lit as if pointed at`,
    !era && !pointing && !s.page && s.spot && `nothing is open, yet ${s.spot} is lit`,
    !era && s.page && !s.spot && `${s.page} is open, yet its line is not lit`,
    !era && q.has('station') && !moved && !fit.covered && fit.hidden && `${s.page} is open, yet its stop is out of sight`,
  ].filter(Boolean)
}

/** The same link opened afresh shows the same page. */
const reopened = async () => {
  const before = await state()
  await load('/' + before.url)
  const after = await state()
  return ['url', 'page'].filter((k) => before[k] !== after[k]).map((k) => `reopened from its link, ${k} is ${after[k]}, not ${before[k]}`)
}

await open('/', { phone: PHONE, still: true })
const trail = []
let moved = false
let wrong = []
let was = ''
for (let i = 1; i <= STEPS && !wrong.length; i++) {
  const took = await step()
  trail.push(took.did)
  const { url } = await state()
  // A layer switch edits the link but deliberately preserves a manually panned view.
  const location = new URLSearchParams(url)
  const place = [location.get('view'), location.get('line'), location.get('station')].join('/')
  if (place !== was) moved = false
  if (took.camera) moved = true
  was = place
  wrong = await broken(took, moved)
  checks++
  if (!wrong.length && i % 15 === 0) {
    wrong = await reopened()
    trail.push('reopen the link')
    moved = false
  }
}
// However deep a reader has gone, Esc leads back to the bare map.
if (!wrong.length && !PHONE) {
  for (let i = 0; i < 6; i++) await key('Escape')
  const s = await state()
  if (s.page || s.spot || /line|station|view/.test(s.url)) wrong = [`six Esc presses end at ${JSON.stringify(s)}`]
}
if (wrong.length) failed.push(`${PHONE ? 'phone' : 'desktop'}, seed ${SEED}: ${wrong.join('; ')}\n    after ${trail.slice(-12).join(' → ')}\n    ${await shot(`roam ${SEED} ${PHONE ? 'phone' : 'desktop'}`)}`)
