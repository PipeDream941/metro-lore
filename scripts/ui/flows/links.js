// Links open what they name, and drop what does not fit.

await open('/?station=sz-车公庙')
await stop('车公庙')
await expect('station link', { page: '车公庙', spot: 'line-1/read' })
await open('/?line=line-7&station=sz-固戍')
await expect('a line that does not stop there is dropped', { url: '?station=sz-固戍', page: '固戍' })
await open('/?line=nope')
await expect('unknown line', { url: '', page: null })
