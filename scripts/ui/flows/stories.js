// Search on a keyboard or phone, then read the actual article and navigate from that station.
const match = () => page.evaluate(() => ({
  name: document.querySelector('.palette-item .pi-name')?.textContent,
  word: document.querySelector('.palette-item .pi-excerpt mark')?.textContent,
  overflow: document.querySelector('.palette-list').scrollWidth > document.querySelector('.palette-list').clientWidth,
}))
await open('/', { still: true })
await key('/')
await page.cdp('Input.insertText', { text: '水背' })
await settle()
await expect('old name with accent in article', { name: '水贝', word: '水背', overflow: false }, await match())
await key('Enter')
await expect('open the story from the keyboard', { page: '水贝', spot: 'line-3/read' })
await expect('read the evidence', { cited: true }, await page.evaluate(() => ({
  cited: document.querySelector('.drawer').textContent.includes('水背') && !!document.querySelector('.drawer .refs a'),
})))
await open('/', { still: true, phone: true })
await press(await el('.tool-search'))
await press(await el('.pf-keywords .pf-chip', '鱼灯舞'))
await expect('a local custom on a phone', { name: '沙头角', word: '鱼灯舞', overflow: false }, await match())
await press(await el('.palette-item'))
await expect('open on the right line', { page: '沙头角', spot: 'line-8/read' })
await expect('only extra stories get the red dot', { story: true, plain: false }, await page.evaluate(() => ({
  story: !!document.querySelector('[data-sid="sz-沙头角"] .st-lore'),
  plain: !!document.querySelector('[data-sid="sz-水贝"] .st-lore'),
})))
