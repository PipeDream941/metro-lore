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
