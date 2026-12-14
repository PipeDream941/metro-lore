// Turning pages in the reading panel: there is always something to read on the way, and the
// page that leaves holds still, and the one that stays is whole.

/** From the press on, how solid the most visible page is in each frame: 1 is in full, 0 a blank panel. */
const turn = async (go) => {
  await page.evaluate(() => {
    const scroll = document.querySelector('.drawer-scroll')
    const seen = (window.seen = { lowest: 1, turned: false, drift: 0 })
    const old = scroll.querySelector('.drawer-article')
    const from = old.dataset.page
    const at = old.getBoundingClientRect()
    const look = () => {
      if (window.seen !== seen) return
      const view = scroll.getBoundingClientRect()
      const pages = [...scroll.querySelectorAll('.drawer-article')].map((a) => {
        let shown = 0
        let solid = 0
        for (const b of (a.querySelector(':scope > .lc:not(.st-lines)') ?? a).children) {
          const r = b.getBoundingClientRect()
          const h = Math.max(0, Math.min(r.bottom, view.bottom, innerHeight) - Math.max(r.top, view.top))
          shown += h
          solid += h * getComputedStyle(b).opacity
        }
        return shown ? (getComputedStyle(a).opacity * solid) / shown : 0
      })
      const now = old.isConnected ? old.getBoundingClientRect() : at
      seen.drift = Math.max(seen.drift, Math.abs(now.top - at.top), Math.abs(now.width - at.width))
      seen.turned ||= !!scroll.querySelector(`.drawer-article:not([data-page="${from}"])`)
      seen.lowest = Math.min(seen.lowest, Math.max(...pages))
      requestAnimationFrame(look)
    }
    look()
  })
  await go()
  await settle()
  return page.evaluate(() => {
    const { lowest, turned, drift } = window.seen
    window.seen = null
    const scroll = document.querySelector('.drawer-scroll')
    const here = scroll.querySelector('.is-here')?.getBoundingClientRect()
    const view = scroll.getBoundingClientRect()
    return {
      lowest: +lowest.toFixed(2),
      turned,
      still: drift < 1,
      legible: lowest > 0.25,
      whole: [...scroll.querySelectorAll('.drawer-article, .drawer-article > *, .drawer-article > .lc > *')].every((e) => getComputedStyle(e).opacity === '1'),
      pages: scroll.querySelectorAll('.drawer-article').length,
      hereInView: here ? here.top >= view.top && here.bottom <= Math.min(view.bottom, innerHeight) : null,
    }
  })
}

for (const { phone, still } of [{}, { phone: true }, { phone: true, still: true }]) {
  const on = still ? 'phone with reduced motion: ' : phone ? 'phone: ' : ''
  // Its last block is all the line's page shows when it opens at a stop far down the list.
  await open('/?line=line-2&station=sz-景田', { phone, still })
  if (still) await page.evaluate(() => {
    window.delayed = new Set()
    document.addEventListener('transitionrun', (e) => {
      if (e.target.closest('.map, .drawer') && ['transform', 'translate', 'opacity'].includes(e.propertyName)) window.delayed.add(e.propertyName)
    })
  })
  const back = await turn(async () => press(await el('.chip.is-active')))
  await expect(`${on}back to the line, never blank (lowest ${back.lowest})`, { turned: true, still: true, legible: true, whole: true, pages: 1, hereInView: true }, back)
  await expect(`${on}at the stop it was left from`, { page: '2号线', here: '景田' })
  if (still) await expect('no CSS transition delays the new view by a frame', { delayed: '' }, await page.evaluate(() => ({ delayed: [...window.delayed].join() })))
}

// The same line page gets a new scroll container when a bottom sheet becomes a side panel or back.
for (const width of [1440, 390]) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 2, mobile: true })
  await page.waitForFunction((sheet) => document.querySelector('.drawer')?.classList.contains('is-sheet') === sheet, width === 390)
  await settle()
  await expect(`still at the station after resizing to ${width}`, { station: '景田', visible: true }, await page.evaluate(() => {
    const scroll = document.querySelector('.drawer-scroll')
    const here = scroll.querySelector('.is-here')
    const r = here.getBoundingClientRect()
    const view = scroll.getBoundingClientRect()
    return { station: here.querySelector('.lp-name').textContent, visible: r.top >= view.top && r.bottom <= Math.min(view.bottom, innerHeight) }
  }))
}

// And down again from the middle of the list: the list stays where it is while the page changes over it.
await open('/?line=line-2')
const row = await page.evaluate(() => {
  const r = document.querySelectorAll('.lp-open')[20]
  r.scrollIntoView({ block: 'center' })
  const { left, top } = r.getBoundingClientRect()
  return { x: left + 20, y: top + 10 }
})
const down = await turn(() => press(row))
await expect('a station from far down the list', { turned: true, still: true, whole: true, pages: 1 }, down)

// Turned faster than a page takes to settle: what is left over must not stay half faded.
await open('/?line=line-2&station=sz-景田')
const fast = await turn(async () => {
  for (const k of ['ArrowRight', 'Escape', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'Escape']) {
    await page.keyboard.press(k)
    await sleep(60)
  }
})
await expect('turned in a hurry, the last page is whole', { whole: true, pages: 1 }, fast)
