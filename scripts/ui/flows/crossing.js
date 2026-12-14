// Read both ends of the border crossing without creating a Shenzhen passenger connection.
const point = (id, selector = '.crossing-stop') => onMap(id, ([id, selector]) => {
  const rect = document.querySelector(`[data-crossing="${id}"] ${selector}`)?.getBoundingClientRect()
  return rect && { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}, [id, selector])
const article = () => page.evaluate(() => ({
  selected: document.querySelector('[data-crossing][data-active=true]')?.dataset.crossing,
  sources: document.querySelectorAll('.drawer .refs a').length >= 2,
  hk: document.querySelector('.border-kicker')?.textContent,
  wide: document.querySelector('.drawer-scroll').scrollWidth > document.querySelector('.drawer-scroll').clientWidth,
  onMap: [...document.querySelectorAll('.crossing-stop')].every((node) => {
    const { x, y } = node.getBoundingClientRect()
    return !!document.elementFromPoint(x, y)?.closest('.map')
  }),
}))
await open('/?hk=1', { still: true })
await press(await el('.tool-layers'))
await press(await el('.layer-locate'))
await press(await point('hk-lok-ma-chau'))
await expect('open the border stop', { page: '落马洲', spot: 'hk-east-rail/read' })
await expect('show the history of the terminus', { selected: 'hk-lok-ma-chau', sources: true, wide: false, onMap: true }, await article())
await key('ArrowRight')
await expect('next story at the junction', { page: '上水' })
await press(await point('hk-lo-wu', '.crossing-stop-name'))
await expect('Hong Kong Lo Wu is not the Shenzhen platform', { url: '?hk=1&station=hk-lo-wu', page: '罗湖', tile: null })
await press(await el('.port-link'))
await expect('cross the border on foot', { spot: 'line-1/read', page: '罗湖' })
await open('/?station=hk-sheung-shui', { still: true, phone: true })
await expect('reopen on a phone', { page: '上水', url: '?station=hk-sheung-shui&hk=1' })
await expect('see both branches above the sheet', { selected: 'hk-sheung-shui', hk: '香港 · 港铁东铁线', sources: true, wide: false, onMap: true }, await article())
await drag(await el('.sheet-grip > span'), 0, -320)
await press(await el('.crossing-nav button', '罗湖'))
await expect('choose article by name', { selected: 'hk-lo-wu' }, await article())
await drag(await el('.sheet-grip > span'), 0, 300)
await press(await el('.tool-layers'))
await press(await el('.layer-option[aria-label="港铁东铁线"]'))
await expect('return to Shenzhen when the layer closes', { page: null, spot: null, url: '' })
await open('/', { still: true })
await key('/')
await page.cdp('Input.insertText', { text: '落馬洲' })
await settle()
await key('Enter')
await expect('search traditional name with layer off', { page: '落马洲', spot: 'hk-east-rail/read' })
await load('/?station=sz-深圳湾口岸')
await expect('a road crossing has no direct MTR transfer', { bus: true, planned: true, noTrain: true }, await page.evaluate(() => ({
  bus: document.querySelector('.port-access')?.textContent.includes('B2'),
  planned: document.querySelector('.port-access')?.textContent.includes('规划'),
  noTrain: !document.querySelector('.port-link'),
})))
