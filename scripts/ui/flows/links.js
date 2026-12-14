// Links open what they name, and drop what does not fit.

await open('/?station=sz-车公庙')
await stop('车公庙')
await expect('station link', { page: '车公庙', spot: 'line-1/read' })
await open('/?line=line-7&station=sz-固戍')
await expect('a line that does not stop there is dropped', { url: '?station=sz-固戍', page: '固戍' })
await open('/?line=nope')
await expect('unknown line', { url: '', page: null })

// Picking a line inside the archive puts it after the year. Reopening must leave that link intact.
await watchFirstLayout()
await open('/?view=era&year=2004&line=line-1', { still: true })
await page.waitForSelector('.era-map')
await expect('an archive link never flashes the present-day map', { view: 'era' }, await page.evaluate(() => window.__firstLayout))
await expect('reopen a line picked inside the archive', { url: '?view=era&year=2004&line=line-1', page: null })
await key('ArrowRight')
await expect('only the year changes', { url: '?view=era&year=2005&line=line-1' })
await key('Escape')
await expect('leaving the archive keeps the line', { url: '?line=line-1', page: '1号线' })
