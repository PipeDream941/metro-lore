// Zooming: which names show, what stays under the pointer, and what must not flash.

// The first frame must not show the detailed name layer before the viewport is measured.
const width = 1710
const height = 951
const intro = await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    sessionStorage.removeItem('metro-lore:data-reload')
    window.detailShown = false
    new MutationObserver((changes) => {
      if (changes.some((c) => c.oldValue === '2' || c.oldValue === '3' || c.target.dataset.lod !== '0')) window.detailShown = true
    }).observe(document, { subtree: true, attributeFilter: ['data-lod'], attributeOldValue: true })`,
})
await open('/', { size: [width, height] })
await expect('intro stays in overview', { detail: false }, await page.evaluate(() => ({ detail: window.detailShown })))
await page.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: intro.identifier })

// Pinch over 莲花北 with Line 9 open, crossing both label thresholds in each direction.
await open('/?line=line-9', { size: [width, height] })
await page.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
const anchor = await stop('莲花北')
await rest(anchor)
await page.evaluate(() => {
  window.stationFades = 0
  document.querySelector('.map').addEventListener('transitionrun', (e) => {
    if (e.propertyName === 'opacity' && e.target.matches('.st, .st-glow, .lb')) window.stationFades++
  })
})

const pinch = async (deltaY, lod) => {
  for (let i = 0; i < 12; i++) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...anchor, modifiers: 2, deltaX: 0, deltaY })
  }
  await settle()
  const p = await stop('莲花北')
  await expect(`pinch to level ${lod}`, { lod, anchored: true }, {
    lod: await page.evaluate(() => document.querySelector('.map').dataset.lod),
    anchored: Math.hypot(p.x - anchor.x, p.y - anchor.y) < 2,
  })
}

await pinch(-9, '3')
// Zoomed in, far-away names must not cost a paint on every pan. Those entering the
// viewport must already be visible, even after crossing into a different part of town.
const visibleNames = () => page.evaluate(() => {
  const visible = []
  let missing = 0
  let remote = 0
  for (const name of document.querySelectorAll('.lb')) {
    const r = name.getBoundingClientRect()
    const distance = Math.max(-r.right, -r.bottom, r.left - innerWidth, r.top - innerHeight)
    const shown = getComputedStyle(name).visibility === 'visible'
    if (distance < 0 && !shown) missing++
    if (distance > 600 && shown) remote++
    if (distance < 0 && shown) visible.push(name.dataset.sid)
  }
  return { missing, remote, visible }
})
const initial = await visibleNames()
await expect('only nearby names are painted', { missing: 0, remote: 0 }, initial)
await drag({ x: 1020, y: 400 }, -820, 0, { slow: true })
const moved = await visibleNames()
await expect('newly exposed stops have names', { missing: 0, remote: 0, entered: true }, {
  ...moved, entered: moved.visible.some((id) => !initial.visible.includes(id)),
})
await drag({ x: 200, y: 400 }, 820, 0, { slow: true })
await rest(await track('line-4', '上梅林', '莲花北'))
await expect('switch spotlight while zoomed in', { spot: 'line-4/hover', page: '9号线' })
await rest({ x: 2, y: 2 })
await pinch(9, '0')
await expect('zoom back to Line 9', { spot: 'line-9/line', page: '9号线' })
await expect('the zoom and spotlight fade groups together', { individualFades: 0, aligned: true }, await page.evaluate(() => {
  const names = [...document.querySelectorAll('.ov-item')].filter((n) => n.getScreenCTM().e > 0)
  const aligned = names.length > 0 && names.every((name) => {
    const a = name.getScreenCTM()
    const ring = document.querySelector(`.st[data-sid="${name.dataset.sid}"] .st-ring`)
    const b = new DOMPoint(ring.cx.baseVal.value, ring.cy.baseVal.value).matrixTransform(ring.getScreenCTM())
    return Math.hypot(a.e - b.x, a.f - b.y) < 1 && Math.abs(a.a - 1) < 0.001
  })
  return { individualFades: window.stationFades, aligned }
}))
