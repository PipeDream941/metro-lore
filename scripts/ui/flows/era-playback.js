// Jumps of many years in the 年代 view, playing again from the top, and changing course on the way.
// Dozens of stretches and hundreds of stops come and go at once, each from wherever it had got to.

/** What is drawn: the stops that show, and how many stretches are there in full or in part. */
const drawn = () => page.evaluate(() => {
  const shown = [...document.querySelectorAll('.era-st circle')].filter((c) => parseFloat(getComputedStyle(c).r) > 0.5)
  const left = [...document.querySelectorAll('.era-stroke')].map((p) => parseFloat(p.style.strokeDashoffset) / parseFloat(p.style.strokeDasharray))
  return {
    year: document.querySelector('.era-map').getAttribute('aria-label').match(/\d{4}/)[0],
    stops: shown.map((c) => c.parentNode.dataset.sid).join(' '),
    // A stretch of no length is a stop that opened later.
    full: left.filter((l) => l === 0).length,
    part: left.filter((l) => l > 0 && l < 1).length,
  }
})
/** Until every stretch has drawn or gone and every stop has its size. */
const still = async () => {
  await page.waitForFunction(() => {
    const now = document.querySelector('.era-network').style.willChange + [...document.querySelectorAll('.era-stroke')].map((p) => p.style.strokeDashoffset).join()
    if (now !== window.__last || document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.closest?.('.era-map'))) window.__since = performance.now()
    window.__last = now
    return performance.now() - window.__since > 300
  }, undefined, { timeout: 9000 })
  return drawn()
}
/** The same year, opened directly. What any way there has to lead to. */
const years = {}
for (const year of [2004, 2005, 2015, 2026]) {
  await open(`/?view=era&year=${year}`, { phone: true, still: true })
  years[year] = await drawn()
}
await expect('the years to compare with differ', { part: 0, more: true }, {
  part: Object.values(years).reduce((n, y) => n + y.part, 0),
  more: years[2004].full < years[2015].full && years[2015].full < years[2026].full,
})
await key('Home')
await key('End')
await expect('without motion a jump is there at once', years[2026], await drawn())

await open('/?view=era&year=2015', { phone: true })
await still()
await page.evaluate(() => {
  const network = document.querySelector('.era-network')
  const ring = (id) => document.querySelector(`.era-st[data-sid="${id}"] circle`)
  const [old, late] = [ring('sz-罗湖'), [...document.querySelectorAll('.era-st:not(.is-on) circle')][0]]
  const seen = { sizes: [], radii: new Set(), layers: 0, styled: 0 }
  window.__jump = seen
  const look = () => {
    if (window.__jump !== seen) return
    const k = new DOMMatrix(network.style.transform).a
    if (k < 0.38) seen.sizes.push(old.getBoundingClientRect().width)
    seen.radii.add(getComputedStyle(late).r)
    if (network.style.getPropertyValue('--grow')) seen.styled++
    seen.layers = Math.max(seen.layers, document.getAnimations().filter((a) => a.effect.target?.closest?.('.era-stations') && a.effect.getKeyframes().some((f) => 'transform' in f || 'opacity' in f)).length)
    requestAnimationFrame(look)
  }
  look()
})
await page.keyboard.press('End')
await expect('every line and stop is there after a jump to the end', years[2026], await still())
await expect('stops grow in, keep their size on screen, and take no layer each', { grew: true, steady: true, layers: 0, styled: 0 }, await page.evaluate(() => {
  const { sizes, radii, layers, styled } = window.__jump
  window.__jump = null
  // Within 3% on the way, give or take the swell as a terminus turns into a plain stop.
  const [low, high] = [Math.min(...sizes), Math.max(...sizes)]
  return { grew: radii.size > 4 || [...radii].join(), steady: (sizes.length > 10 && low > 3 && high / low < 1.26) || `${sizes.length}: ${low} to ${high}`, layers, styled }
}))

const play = await el('.era-play', '')
const tap = async () => {
  await page.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: play.x, y: play.y }] })
  await sleep(30)
  await page.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
await tap()
await page.waitForFunction(() => document.querySelector('.era-map').getAttribute('aria-label').includes('2005'), undefined, { timeout: 9000 })
await tap()
await expect('from the top only the first lines are left', years[2005], await still())

// Again and again before the last change is through.
for (const [k, ms] of [['End', 150], ['Home', 90], ['End', 320], ['PageDown', 60], ['Home', 200], ['End', 110], ['Home', 0]]) {
  await page.keyboard.press(k)
  await sleep(ms)
}
await expect('a change of course on the way leaves nothing behind', { ...years[2004], year: '2004' }, await still())

// Along the axis and back by finger, past most of the history.
const rail = await page.evaluate(() => {
  const r = document.querySelector('.era-rail').getBoundingClientRect()
  return { x: r.x, y: r.y + 1, w: r.width }
})
await page.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rail.x, y: rail.y }] })
for (const f of [0.2, 0.5, 0.8, 1, 0.9, 0.6, 0.3, 0.6, 1]) {
  await page.cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: rail.x + rail.w * f, y: rail.y }] })
  await sleep(50)
}
await page.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
await expect('a drag along the years ends where the finger left', years[2026], await still())
