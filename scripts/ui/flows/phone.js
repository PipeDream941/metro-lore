// The same pages as a sheet, by touch.

await open('/', { phone: true })
await press(await track('line-1', '固戍', '西乡'))
await expect('tap a track', { url: '?line=line-1', page: '1号线' })
await expect('legend rides above the sheet', { above: true }, await page.evaluate(() => ({ above: document.querySelector('.legend').getBoundingClientRect().bottom <= document.querySelector('.drawer').getBoundingClientRect().top })))
await press(await el('.legend-btn', '13号线'))
await expect('tap another tile', { page: '13号线' })
await press(await stop('留仙洞'))
await expect('tap a stop', { url: '?line=line-13&station=sz-留仙洞', page: '留仙洞' })
await press(await el('.chip.is-active'))
await expect('its chip leads back up', { page: '13号线', here: '留仙洞' })
await press(await el('.legend-btn', '13号线'))
await expect('tap its tile: closed and unlit', { url: '', page: null, spot: null })

// ── The sheet by its grip ──
const top = () => page.evaluate(() => { const r = document.querySelector('.drawer')?.getBoundingClientRect(); return r ? { top: Math.round((r.top / innerHeight) * 100) } : { top: null } })
await press(await el('.legend-btn', '1号线'))
await expect('opens half way up', { top: 50 }, await top())
await drag(await el('.sheet-grip > span'), 0, -320)
await expect('pulled up: full', { top: 10 }, await top())
await drag(await el('.sheet-grip > span'), 0, 700)
await expect('flung down: closed', { top: null }, await top())
await expect('and everything with it', { url: '', page: null, spot: null })
