// A stationary map must not start a separate fade for every track, station group and label.
const size = [1664, 844]
await open('/?line=line-2&station=sz-景田', { size })
await page.cdp('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 2, mobile: false })
const anchor = await stop('景田')
for (let i = 0; i < 2; i++) {
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...anchor, modifiers: 2, deltaX: 0, deltaY: -31.5 })
}
await settle()
await page.evaluate(() => {
  const map = document.querySelector('.map')
  window.fades = new Set()
  map.addEventListener('transitionrun', (e) => {
    if (e.propertyName === 'opacity' && e.target instanceof SVGElement) window.fades.add(e.target)
  })
})

/** Sample the rendered track, since the right data-spot alone cannot catch a missing highlight. */
const ink = async ({ x, y }) => {
  const { data } = await page.cdp('Page.captureScreenshot', { clip: { x: x - 2, y: y - 2, width: 4, height: 4, scale: 1 } })
  return page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const ctx = new OffscreenCanvas(2, 1).getContext('2d')
    ctx.fillStyle = getComputedStyle(document.body).backgroundColor
    ctx.fillRect(0, 0, 1, 1)
    ctx.drawImage(img, 1, 0, 1, 1)
    const p = ctx.getImageData(0, 0, 2, 1).data
    return Math.hypot(p[4] - p[0], p[5] - p[1], p[6] - p[2])
  }, data)
}

// The map receives the pointer. The thousands of passive SVG nodes keep a fixed cursor.
const own = await track('line-2', '香梅北', '景田')
const crossing = await track('line-9', '梅景', '景田')
const interchange = await Promise.all([ink(own), ink(crossing)])
await rest(own)
await expect('hover the line being read', { spot: 'line-2/hover', card: '2号线' })
await expect('cursor changes only on the hit surface', { surface: 'pointer', drawing: 'default' }, await page.evaluate(() => ({
  surface: getComputedStyle(document.querySelector('.map')).cursor,
  drawing: getComputedStyle(document.querySelector('.st-ring')).cursor,
})))
const lit = await ink(own)
await rest(crossing)
await expect('hover a crossing line', { spot: 'line-9/hover', card: '9号线' })
await expect('the visible highlight moves to the crossing track', { switched: true }, {
  switched: lit > 2 * (await ink(own)) && (await ink(crossing)) > lit / 2,
})
await rest({ x: 2, y: 2 })
await expect('leaving restores both lines at the station', { spot: 'line-2/read' })
const restored = await Promise.all([ink(own), ink(crossing)])
await expect('both tracks are in full colour before and after hover', { both: true }, {
  both: interchange[0] > lit * 0.9 && interchange[1] > lit / 2 && restored.every((value, i) => value > interchange[i] * 0.9),
})
await expect('only whole layers fade during a spotlight change', { bounded: true }, await page.evaluate(() => ({
  bounded: window.fades.size > 0 && window.fades.size < 12,
})))
await press(await stop('莲花西'))
await expect('switch station at high zoom', { spot: 'line-2/read', page: '莲花西' })
await key('Escape')
await expect('return to line overview', { spot: 'line-2/line', page: '2号线' })
