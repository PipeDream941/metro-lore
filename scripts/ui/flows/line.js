// A line's page: from the track, the legend and a station, down to its stops and back up.

// ── A line from its track ──
await open('/')
await rest(await track('line-1', '固戍', '西乡'))
await expect('mouse rests on a track', { spot: 'line-1/hover', card: '1号线' })
await press(await track('line-1', '固戍', '西乡'))
await expect('track opens its line', { url: '?line=line-1', page: '1号线', spot: 'line-1/line', tile: '1号线' })
await press(await track('line-1', '会展中心', '岗厦'))
await expect('its own track does nothing more', { page: '1号线' })
await press(await track('line-3', '少年宫', '莲花村'))
await expect('a faded track switches line', { url: '?line=line-3', page: '3号线', spot: 'line-3/line' })

// ── Down to a station and back up ──
await press(await el('.legend-btn', '1号线'))
await press(await stop('车公庙'))
await expect('a stop of the open line', { url: '?line=line-1&station=sz-车公庙', page: '车公庙', spot: 'line-1/read' })
await key('ArrowRight')
await expect('next stop', { page: '竹子林' })
await key('Escape')
await expect('Esc: back to the line, at that stop', { page: '1号线', here: '竹子林' })
await key('Escape')
await expect('Esc: back to the map', { url: '', page: null, spot: null, tile: null })
await press(await stop('车公庙'))
await expect('a station from the map has no line beneath', { url: '?station=sz-车公庙', page: '车公庙' })
await press(await el('.chip.is-active'))
await expect('its active chip opens the line', { page: '1号线', here: null })
await press(await el('.lp-open', '罗湖'))
await expect('a stop in the list', { url: '?line=line-1&station=sz-罗湖', page: '罗湖' })
await press(await el('.drawer-close'))
await expect('× closes everything', { url: '', page: null, spot: null })

// ── Legend tiles ──
await press(await el('.legend-btn', '2号线'))
await expect('tile opens', { page: '2号线', spot: 'line-2/line' })
await key('ArrowLeft')
await expect('← sets off from the far end', { page: '莲塘', spot: 'line-2/read' })
await key('ArrowLeft')
await key('Escape')
await press(await el('.legend-btn', '2号线'))
await expect('tile again closes, mouse still on it', { page: null, spot: null })

// ── A mouse left resting on the map does not hold the spotlight ──
await open('/?line=line-1')
await rest(await track('line-3', '少年宫', '莲花村'))
await expect('resting on another line', { page: '1号线', spot: 'line-3/hover' })
await key('ArrowRight')
await expect('keyboard tour takes the spotlight', { page: '罗湖', spot: 'line-1/read', card: null })
