// Check gestures, large layer count and the alignment of visible pins and labels during zoom.
const size = [1664, 844]
await open('/?line=line-2&station=sz-景田', { size })
await page.cdp('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 2, mobile: false })
await settle()

const zoomOf = () => page.evaluate(() => window.__view().k)
const hinted = () => page.evaluate(() => [...document.querySelectorAll('.map-network, .map-names')].some((svg) => svg.style.willChange))
await expect('a link opens at reading distance', { near: true }, { near: Math.abs((await zoomOf()) - 1.32) < 0.02 })

// With a wheel listener or touch-action around the drawing, each name and stop in it counts
// again towards the regions for wheels and touches, on every frame of a move.
const around = []
for (const css of ['.map', '.map-network', '.map-names.is-cn', '.map-names.is-en', '.map-surface']) {
  const { result } = await page.cdp('Runtime.evaluate', { expression: `document.querySelector('${css}')` })
  const { listeners } = await page.cdp('DOMDebugger.getEventListeners', { objectId: result.objectId })
  const touch = await page.evaluate((css) => getComputedStyle(document.querySelector(css)).touchAction, css)
  if (touch !== 'auto' || listeners.some((l) => /wheel|touch/.test(l.type))) around.push(css)
}
await expect('gestures are taken beside the drawing', { by: '.map-surface' }, { by: around.join() })

// The first pin can have the right screen coordinates yet be missing from Chromium's painting.
// Keep its containing SVG on an independent, unscaled transform as the map passes beneath it.
await expect('pins keep their own unscaled transform', { separate: true }, await page.evaluate(() => {
  const transform = getComputedStyle(document.querySelector('.bdg').ownerSVGElement).transform
  return { separate: transform !== 'none' && new DOMMatrixReadOnly(transform).isIdentity }
}))

const wheel = async (at, deltaY, times) => {
  for (let i = 0; i < times; i++) await page.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, modifiers: 2, deltaX: 0, deltaY })
  await settle()
}
const anchor = await stop('景田')
await wheel(anchor, -36, 8)
const after = await stop('景田')
await expect('the closest view, around the pointer', { closest: true, anchored: true, hinted: false }, {
  closest: Math.abs((await zoomOf()) - 4) < 0.01,
  anchored: Math.hypot(after.x - anchor.x, after.y - anchor.y) < 2,
  // With the hint still on, the browser would never draw the names at this size.
  hinted: await hinted(),
})

// Count large layers as a regression signal, since the browser's tile budget depends on the device.
// Between lines two highlights show at once, and on a busy machine a third may still be fading.
await page.cdp('LayerTree.enable')
const own = await track('line-2', '香梅北', '景田')
const crossing = await track('line-9', '梅景', '景田')
for (let i = 0; i < 2; i++) for (const p of [own, crossing, { x: 850, y: 300 }]) await rest(p)
await page.waitForFunction(() => [...document.querySelectorAll('.map-network > .map-highlight')].every((h) => h.children.length === 1))
await page.evaluate(() => new Promise((done) => setTimeout(done, 400)))
const trees = (await page.events()).map((e) => e.params ?? e).filter((e) => Array.isArray(e.layers))
await page.cdp('LayerTree.disable')
const large = trees.map(({ layers }) => layers.filter((l) => l.drawsContent && l.width * l.height > 200_000).length)
// One highlight adds three drawings: tracks with stops, Chinese names and English names.
// A separate highlight just for stops can exhaust the tile budget on a large display.
const most = Math.max(...large)
await expect('few large layers', { seen: true, atRest: true, betweenLines: true, together: true }, {
  seen: large.length > 0,
  atRest: large.at(-1) <= 15 || large.at(-1),
  betweenLines: most <= 21 || most,
  together: await page.evaluate(() => {
    const group = document.querySelector('.map-network > .map-highlight > g')
    const uses = [...group.querySelectorAll('use')].map((el) => el.getAttribute('href'))
    const trail = uses.indexOf('#metro-trail')
    return uses[0].startsWith('#metro-track-') && trail > 0 && uses[trail + 1]?.startsWith('#metro-stop-')
  }),
})

/** Watches every frame of what `act` sets off, and adds up what was wrong in any of them. */
const during = async (act) => {
  await page.evaluate(() => {
    const map = document.querySelector('.map')
    const seen = { frames: 0, missing: 0, astray: 0, crowded: 0, details: new Set() }
    let last = ''
    window.__seen = seen
    const shown = { 0: [], 2: ['cn'], 3: ['cn', 'en'] }
    const look = () => {
      if (window.__seen !== seen) return
      const { k, x, y } = window.__view()
      const { lod } = map.dataset
      seen.frames++
      seen.details.add(lod)
      for (const kind of shown[lod]) {
        for (const name of document.querySelectorAll(`.lb-${kind}`)) {
          if (name.style.visibility !== 'hidden') continue
          const r = name.getBoundingClientRect()
          if (r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight) seen.missing++
        }
      }
      // Lines and names are drawings apart, which move as one.
      const { transform } = map.querySelector('.map-network').style
      for (const names of map.querySelectorAll('.map-names')) if (names.style.transform !== transform) seen.astray++
      // Made again in the same frame, they need more memory than a large window leaves them.
      // English should have gone by then, as it takes as much as the others even while it fades.
      const again = [...map.querySelectorAll('.map-network, .map-names')].filter((svg) => !svg.style.willChange && +getComputedStyle(svg).opacity > 0.01)
      if (last && transform !== last && again.length > 1) seen.crowded++
      last = transform
      // The old names are still visible for a few frames after the level changes.
      const pins = [...map.querySelectorAll('.bdg')]
      for (const group of map.querySelectorAll('.ov')) {
        if (+getComputedStyle(group).opacity > 0.01) pins.push(...group.querySelectorAll('.ov-item'))
      }
      for (const pin of pins) {
        const at = pin.getScreenCTM()
        if (at.e < 0 || at.f < 0) continue
        if (Math.hypot(pin.dataset.x * k + x - at.e, pin.dataset.y * k + y - at.f) > 1) seen.astray++
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await act()
  return page.evaluate(() => {
    const { frames, missing, astray, crowded, details } = window.__seen
    window.__seen = null
    return { moved: frames > 10, missing, astray, crowded, details: [...details].join(' ') }
  })
}

// A pinch or wheel ends who knows where, so there English is still up when the rest is made again.
const out = await during(() => wheel(anchor, 36, 3))
await expect('zoomed out by hand, one drawing at a time', { moved: true, missing: 0, astray: 0, crowded: 0, details: '3 2' }, out)
await wheel(await stop('景田'), -36, 8)
await expect('at rest, all are drawn to size', { closest: true, hinted: false }, { closest: Math.abs((await zoomOf()) - 4) < 0.01, hinted: await hinted() })
for (const name of ['莲花西', '香梅北', '景田']) {
  await expect(`to ${name} close up`, { moved: true, missing: 0, astray: 0, details: '3' }, await during(async () => press(await stop(name))))
}
const back = await during(() => key('Escape'))
await expect('back to the line, names and pins in every frame', { moved: true, missing: 0, astray: 0, crowded: 0, details: '3 2 0' }, back)
await expect('the line is spotlit', { spot: 'line-2/line' })
// Changing the spotlight rebuilds the list of pins mid-flight. The fading names must keep moving.
const tile = await el('.legend-btn', '13号线')
const inward = await during(async () => {
  const at = await stop('景田')
  await move(at)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await page.cdp('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 })
  }
  await page.waitForFunction(() => document.querySelector('.map').dataset.lod === '2')
  await rest(tile)
})
await expect('change spotlight as overview names fade', { moved: true, missing: 0, astray: 0, details: '0 2' }, inward)
await expect('the legend preview took over', { spot: 'line-13/hover', page: '景田' })

// Check the ring at full size too: a selected stop grows while a different line is previewed.
for (const [line, names] of [[11, ['市民中心', '临海', '下沙', '深湾']], [8, ['莲塘']], [6, ['白石龙']], [14, ['八卦岭']]]) {
  await rest(await el(`.legend-btn[title="${line}号线"]`))
  const covered = await page.evaluate(({ line, names }) => {
    const track = document.querySelector(`.map-highlight use[href="#metro-track-line-${line}"]`)
    return names.filter((name) => {
      const rings = document.querySelectorAll(`.st[data-sid="sz-${name}"] .st-ring`)
      return rings.length !== 1 || !(track?.compareDocumentPosition(rings[0]) & Node.DOCUMENT_POSITION_FOLLOWING)
    })
  }, { line, names })
  await expect(`other stops above line ${line}`, { covered: '' }, { covered: covered.join() })
}
