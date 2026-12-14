// 年代 and back to the line it was opened from.

await open('/?line=line-1')
await press(await el('.conn-row.is-link', '2009'))
await expect('an opening leads to its own line and year', { url: '?line=line-1&view=era&year=2009', page: null })
await key('Escape')
await expect('and back to the line', { url: '?line=line-1', page: '1号线' })

// The main map has static transfer nodes. In the archive each line has its own dates.
const historyState = () => page.evaluate(() => {
  const stop = (id) => document.querySelector('.era-st[data-sid="sz-' + id + '"]')?.classList.contains('is-on') ?? false
  const drawer = document.querySelector('.era-card-scroll')
  const ends = [...document.querySelectorAll('.era-lb.is-on[data-end]:not([data-crowded])')].map((n) => n.getBoundingClientRect())
  return {
    line: document.querySelector('.era-card-title select')?.value,
    open: document.querySelectorAll('.era-st.is-on').length,
    hidden: !stop('西丽高铁站') && !stop('潮汐公园'),
    huanggang: stop('福田口岸-4'),
    portName: document.querySelector('.era-lb.is-on[data-sid="sz-福田口岸-4"]')?.textContent,
    gangxia: stop('岗厦北'),
    school: stop('少年宫'),
    sources: !!drawer?.querySelector('.era-sources a'),
    within: !drawer || drawer.scrollWidth <= drawer.clientWidth,
    clear: !ends.some((r, i) => ends.slice(i + 1).some((s) => r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top)),
  }
})
await open('/?view=era&year=2004', { still: true })
await expect('two lines share one transfer, neither extends to the port', { open: 18, huanggang: false, school: true, line: '' }, await historyState())
await press(await el('.era-list button[aria-label^="4号线"]'))
await expect('isolate the original four stops', { open: 4, line: 'line-4', sources: true, within: true }, await historyState())
await key('Shift+ArrowRight')
await expect('the original name appears when the terminal opens', { open: 5, huanggang: true, portName: '皇岗' }, await historyState())
await key('ArrowRight')
await expect('the same terminal has a new name the following year', { open: 5, portName: '福田口岸' }, await historyState())
await press(await el('.era-operator .era-ref'))
await expect('operator cites a link in the file', { marked: true }, await page.evaluate(() => ({ marked: !!document.querySelector('.era-src.is-marked a') })))
await open('/?view=era&year=2020&line=line-10', { still: true })
await expect('trains pass Gangxia North', { open: 23, line: 'line-10', gangxia: false }, await historyState())
await key('Shift+ArrowRight')
await expect('the later opening adds one stop', { open: 24, gangxia: true }, await historyState())
await open('/?view=era&year=2025&line=line-13', { still: true })
await expect('trains pass Xili High Speed Railway Station', { open: 15, line: 'line-13', hidden: true }, await historyState())
await key('End')
await expect('go north to the current terminus', { open: 26, hidden: true }, await historyState())
await key('Escape')
await expect('the line file opens with the current terminus', { ends: true, operator: true }, await page.evaluate(() => ({
  ends: document.querySelector('.lp-route').textContent.includes('深圳湾口岸'),
  operator: document.querySelector('.lp-facts').textContent.includes('合作运营'),
})))
await open('/?view=era&year=2022', { phone: true, still: true })
await expect('one column per year and a colour for every opening line', { clear: true, lines: 7 }, await page.evaluate(() => {
  const dots = [...document.querySelectorAll('.era-tick-dots')].map((n) => n.getBoundingClientRect())
  return {
    clear: dots.every((r, i) => !i || r.left > dots[i - 1].right),
    lines: document.querySelectorAll('.era-tick.is-current i').length,
  }
}))
await press(await el('.era-btn[aria-label="线路档案"]'))
await expect('busy year on a phone', { line: '', within: true, clear: true, gangxia: true }, await historyState())
await press(await el('.era-list button[aria-label^="14号线"]'))
await expect('a phone opens the source archive', { line: 'line-14', open: 18, sources: true, within: true }, await historyState())
await open('/?view=era&year=2022', { size: [320, 650], still: true })
await expect('termini fit on small screens with names at their minimum size', { fits: true }, await page.evaluate(() => {
  const ends = [...document.querySelectorAll('.era-lb.is-on[data-end]:not([data-crowded])')]
  return { fits: ends.length > 0 && ends.every((n) => {
    const r = n.getBoundingClientRect()
    return r.left >= 0 && r.right <= innerWidth
  }) }
}))

// What leaves the dock fades where it stood, line breaks and all, with the next already in its place.
// It must not add a stylesheet to the document: every change of year would style the whole map again.
await open('/?view=era&year=2004&line=line-4', { phone: true })
await page.evaluate(() => {
  const seen = { left: 0, strayed: 0, sheets: 0 }
  const was = new Map()
  const parts = (e) => {
    const { m41, m42 } = new DOMMatrix(getComputedStyle(e).transform)
    return [e, ...e.querySelectorAll('li *')].slice(e.matches('ul') ? 1 : 0).map((n) => {
      const r = n.getBoundingClientRect()
      return [r.x - m41, r.y - m42]
    })
  }
  new MutationObserver((all) => all.forEach((m) => (seen.sheets += m.addedNodes.length))).observe(document.head, { childList: true })
  const look = () => {
    if (window.__leaving !== seen) return
    for (const e of document.querySelectorAll('.era-news-list, .era-digit')) {
      const now = parts(e)
      if (!e.inert) was.set(e, now)
      else if (was.has(e)) {
        seen.left++
        if (was.get(e).some(([x, y], i) => Math.hypot(x - now[i][0], y - now[i][1]) > 0.5)) seen.strayed++
      }
    }
    requestAnimationFrame(look)
  }
  window.__leaving = seen
  look()
})
await key('Shift+ArrowRight')
await key('ArrowRight')
for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowRight']) {
  await page.keyboard.press(k)
  await sleep(60)
}
await page.waitForFunction(() => !document.querySelector('.era-dock [inert]'), undefined, { timeout: 3000 })
await expect('the old year leaves from where it stood', { seen: true, strayed: 0, sheets: 0, digits: '2007', news: 1 }, await page.evaluate(() => {
  const { left, strayed, sheets } = window.__leaving
  window.__leaving = null
  return { seen: left > 10, strayed, sheets, digits: document.querySelector('.era-digits').textContent, news: document.querySelectorAll('.era-news-list').length }
}))

// A new year takes the size of the map as known. Here it comes in the same moment as a new size, before
// the map has heard of that, and must still be framed for it.
const framed = () => page.evaluate(() => document.querySelector('.era-map > svg > g').getAttribute('transform').match(/-?[\d.]+/g).map((n) => Number(n).toFixed(1)).join(' '))
await open('/?view=era&year=2016', { size: [390, 560], still: true })
const fresh = await framed()
await open('/?view=era&year=2015', { size: [390, 844], still: true })
await page.evaluate(() => addEventListener('resize', () => dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })), { once: true }))
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 560, deviceScaleFactor: 1, mobile: false })
await settle()
await expect('a year picked as the window changes is framed for its new size', { url: '?view=era&year=2016', view: fresh }, { url: (await state()).url, view: await framed() })

// Zoom in and out again. Tracks, names and termini are drawings apart, moved as one; names must not
// be drawn anew on every frame, nor flash while the view opens or a level changes.
const opening = await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `{
    window.namesSeen = 0
    const look = () => {
      const names = document.querySelector('.era-names')
      if (names && getComputedStyle(names).visibility === 'visible') window.namesSeen++
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }`,
})
await open('/?view=era&year=2025', { size: [1664, 844] })
await page.waitForFunction(() => document.querySelectorAll('.era-st.is-on').length > 370)
/** Until the camera has stopped and all three drawings are made to size. The hint to keep a picture
 *  is also off in the single frames where one is drawn again on the way, so wait for stillness. */
const drawn = () => page.evaluate(() => new Promise((done, fail) => {
  const t0 = performance.now()
  let last = ''
  let since = t0
  const look = () => {
    const styles = [...document.querySelectorAll('.era-carried')].map((svg) => svg.style)
    const now = styles.map((s) => s.transform).join()
    const ready = styles.length === 3 && styles.every((s) => s.transform && !s.willChange)
    if (now !== last || !ready) since = performance.now()
    last = now
    if (performance.now() - since > 250) done()
    else if (performance.now() - t0 > 5000) fail(new Error('the 年代 map did not come to rest'))
    else requestAnimationFrame(look)
  }
  look()
}))
await drawn()
await expect('the overview opens without all names flashing', { names: 0 }, { names: await page.evaluate(() => window.namesSeen) })
await page.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: opening.identifier })

// Around the drawings, touch-action or a wheel listener has every name in them added up on each frame.
const around = []
for (const css of ['.era-map', ...[1, 2, 3, 4].map((n) => `.era-map > svg:nth-of-type(${n})`), '.era-surface']) {
  const { result } = await page.cdp('Runtime.evaluate', { expression: `document.querySelector('${css}')` })
  const { listeners } = await page.cdp('DOMDebugger.getEventListeners', { objectId: result.objectId })
  const touch = await page.evaluate((css) => getComputedStyle(document.querySelector(css)).touchAction, css)
  if (touch !== 'auto' || listeners.some((l) => /wheel|touch/.test(l.type))) around.push(css)
}
await expect('gestures are taken beside the drawings of the 年代 map', { by: '.era-surface' }, { by: around.join() })

const ring = (id) => page.evaluate((id) => {
  const r = document.querySelector(`.era-st[data-sid="${id}"] circle`).getBoundingClientRect()
  const k = document.querySelector('.era-map > svg > g').transform.baseVal.consolidate().matrix.a
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, k }
}, id)
await page.evaluate(() => {
  const drawings = [...document.querySelectorAll('.era-carried')]
  const [, names, ends] = drawings
  const ghost = document.querySelector('.era-map > svg > g')
  const view = (text) => text.match(/-?[\d.]+(?=[ ,)p])/g).map(Number)
  const seen = { moved: 0, astray: 0, drawn: 0, sizes: [] }
  window.__zoom = seen
  let last = ''
  const look = () => {
    if (window.__zoom !== seen) return
    const now = ghost.getAttribute('transform')
    const [x, y, k] = view(now)
    if (now !== last && last) {
      seen.moved++
      if (!names.style.willChange) seen.drawn++
    }
    last = now
    for (const { style } of drawings) {
      const m = new DOMMatrix(style.transform)
      if (Math.hypot(m.e - x, m.f - y) > 0.01 || Math.abs(m.a - k) > 1e-4) seen.astray++
    }
    if (k < 0.82) seen.sizes.push(k * Number(ends.style.getPropertyValue('--grow') || 1))
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
})
const anchor = await ring('sz-福田')
const pinch = async (deltaY) => {
  for (let i = 0; i < 4; i++) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: anchor.x, y: anchor.y, modifiers: 2, deltaX: 0, deltaY })
    await sleep(120)
  }
  await drawn()
}
await pinch(-45)
const after = await ring('sz-福田')
await expect('every open station has one name close up, under the same pointer', { lod: 'near', anchored: true, named: true }, {
  // The pointer is at whole pixels. What the station is off by grows with the zoom.
  anchored: ['x', 'y'].every((axis) => {
    const pointer = Math.floor(anchor[axis])
    return Math.abs(pointer + ((anchor[axis] - pointer) * after.k) / anchor.k - after[axis]) < 1
  }),
  ...(await page.evaluate(() => {
    const shown = [...document.querySelectorAll('.era-lb.is-on')].filter((n) => {
      const { visibility, opacity } = getComputedStyle(n)
      return visibility === 'visible' && opacity === '1'
    }).map((n) => n.dataset.sid)
    return { lod: document.querySelector('.era-map').dataset.lod, named: shown.length === document.querySelectorAll('.era-st.is-on').length && new Set(shown).size === shown.length }
  })),
})
await press(anchor)
await expect('a click still finds the station', { tip: '福田' }, { tip: await page.evaluate(() => document.querySelector('.era-tip.is-on .era-tip-name')?.textContent) })
await pinch(45)
await expect('zoomed as pictures, with termini at a steady size', { moved: true, astray: 0, few: true, steady: true, names: 'hidden' }, await page.evaluate(() => {
  const { moved, astray, drawn, sizes } = window.__zoom
  window.__zoom = null
  return {
    moved: moved > 40,
    astray,
    few: drawn <= 16 || `${drawn} of ${moved}`,
    steady: sizes.every((s) => Math.abs(s - 0.82) < 0.001),
    names: getComputedStyle(document.querySelector('.era-names')).visibility,
  }
}))

// Enter the archive from a different platform, then return to the same reading direction.
await open('/?line=line-1&station=sz-车公庙', { still: true })
const dates = () => page.evaluate(() => ({
  dates: [...document.querySelectorAll('.station-history [data-line] time')].map((t) => t.dateTime).join(' '),
}))
await expect('the four arrivals appear in date order', { dates: '2004-12-28 2016-06-28 2016-10-28 2016-10-28' }, await dates())
await press(await el('.station-history [data-line="line-11"]'))
await expect('reach the opening year for this specific platform', { url: '?line=line-11&view=era&year=2016' })
await key('Escape')
await expect('back to the original line and station', { url: '?line=line-1&station=sz-车公庙', page: '车公庙' })
await open('/?station=sz-福田口岸-4', { phone: true, still: true })
await expect('separate stations share their timeline at the precision of the sources', { dates: '2007-06-20 2020-08-18' }, await dates())
await expect('keep the port opening and the station name change distinct', {
  order: '2007-06-20 2007-06-28 2007-08-15 2008-08-15 2020-08-18', trial: true,
}, await page.evaluate(() => ({
  order: [...document.querySelectorAll('.station-history time')].map((t) => t.dateTime).join(' '),
  trial: document.querySelector('.station-history [data-line="line-4"]').textContent.includes('载客试运行'),
})))
await drag(await el('.sheet-grip > span'), 0, -320)
await press(await el('.station-history [data-line="line-10"]'))
await expect('the phone opens the dated Line 10 file', { line: 'line-10', gangxia: false, sources: true }, await historyState())
await key('Escape')
await expect('on a phone first close the file', { url: '?line=line-10&view=era&year=2020' })
await key('Escape')
await expect('return without inventing a line page', { url: '?station=sz-福田口岸-4', page: '福田口岸' })

// Draft and approved names link to different sources. The platform still opens the archive.
await open('/?station=sz-锦龙', { still: true })
await expect('names stay distinct from the first train', {
  order: '2021-02-25 2022-04 2022-10-28', records: '牛角龙站 锦龙站', links: 2,
}, await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.station-history a[href]')]
  return {
    order: [...document.querySelectorAll('.station-history time')].map((t) => t.dateTime).join(' '),
    records: rows.map((r) => r.querySelector('.conn-text').textContent).join(' '),
    links: new Set(rows.map((r) => r.href)).size,
  }
}))
await press(await el('.station-history [data-line="line-14"]'))
await expect('the service row goes to Line 14', { url: '?line=line-14&view=era&year=2022' })
