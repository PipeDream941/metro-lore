// Independent map layers, labels, source credit and the two ways of reaching the crossing.
const contents = () => page.evaluate(() => {
  const count = (css) => document.querySelectorAll(css).length
  const visible = (css) => [...document.querySelectorAll(css)].every((node) => {
    const r = node.getBoundingClientRect()
    return r.width > 0 && r.left > 0 && r.top > 0 && r.right <= innerWidth && r.bottom <= innerHeight
  })
  return {
    districts: count('.district-layer[data-visible="true"] .district-label'),
    roads: count('[data-kind="motorway"] .road-edge'),
    streets: count('[data-kind="arterial"] .road-edge'),
    hk: count('.crossing-stop'),
    credit: !!document.querySelector('.map-credit[href="https://www.openstreetmap.org/copyright"]'),
    menu: !!count('.layer-menu'),
    gates: visible('.crossing-gate, .crossing-stop-name, .crossing-destination'),
    areas: visible('.district-label'),
  }
})
const layersButton = () => el('.tool-layers')
const switchLayer = async (name) => press(await el('.layer-option[aria-label="' + name + '"]'))
const all = { districts: 10, roads: 18, hk: 3, credit: true }
await open('/', { still: true })
await expect('a clean network at first', { districts: 0, roads: 0, hk: 0, credit: false }, await contents())
await press(await layersButton())
for (const name of ['区域边界', '主要道路', '港铁东铁线']) await switchLayer(name)
await expect('layers can coexist', { ...all, areas: true, menu: true }, await contents())
await expect('the link carries the three layers', { url: '?districts=1&roads=1&hk=1' })
await press(await el('.layer-locate'))
await expect('locate both checkpoints', { ...all, gates: true, menu: false }, await contents())
await press(await stop('罗湖'))
await expect('the diagram cannot intercept station clicks', { page: '罗湖' })
await press(await layersButton())
await switchLayer('主要道路')
await key('Escape')
await expect('dismiss the key first', { page: '罗湖' })
await expect('only roads disappeared', { ...all, roads: 0, menu: false }, await contents())
await open('/?station=sz-车公庙&districts=1', { still: true, size: [1021, 768] })
await press(await layersButton())
await expect('the toolbar and key fit beside the article', { clear: true }, await page.evaluate(() => {
  const rect = (s) => document.querySelector(s).getBoundingClientRect()
  return { clear: rect('.masthead').right < rect('.toolbar').left && rect('.layer-menu').right < rect('.drawer').left }
}))
await open('/?districts=1&roads=1&hk=1', { still: true, phone: true })
await expect('restore at phone size', { ...all, streets: 0, areas: true }, await contents())
await load('/?station=sz-福田口岸-10')
await press(await el('.port-link'))
await expect('show the crossing from a station', { page: null, url: '?hk=1' })
await expect('both port labels fit a phone', { districts: 0, roads: 0, hk: 3, gates: true }, await contents())

// Opening a link with several overlays must still zoom the camera to reading distance.
for (const phone of [false, true]) {
  await open('/?station=sz-西乡&districts=1&roads=1', { phone, still: true })
  await expect('reading with local streets', { roads: 18, streets: 47, districts: 10 }, await contents())
  await expect('road shields, street names and station stay aligned', { near: true, signs: true, xixiang: true }, await page.evaluate(() => {
    const signs = new Set([...document.querySelectorAll('.road-shield text')].map((t) => t.textContent))
    const visible = [...document.querySelectorAll('[data-road="西乡大道"] .road-label')].some((t) => {
      const r = t.getBoundingClientRect()
      return r.left >= 0 && r.right <= innerWidth && r.top > 0 && r.bottom < innerHeight
    })
    return { near: Math.abs(window.__view().k - 1.32) < 0.02, signs: ['G4', 'G15', 'S33'].every((s) => signs.has(s)), xixiang: visible }
  }))
  await press(await layersButton())
  await switchLayer('主要道路')
  await expect('toggling the layer preserves the reader’s view', { near: true, hidden: true }, await page.evaluate(() => ({
    near: Math.abs(window.__view().k - 1.32) < 0.02, hidden: !document.querySelector('.road-layer'),
  })))
}
