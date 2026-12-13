// The same pages before and after the change, side by side in one picture: for what is judged
// by eye.
const { readFile } = await import('node:fs/promises')
const rows = []
for (const onPhone of [false, true]) {
  for (const path of PATHS) {
    const pair = []
    for (const base of [BEFORE, BASE]) {
      await open(new URL(path, base).href, { phone: onPhone, still: true })
      pair.push(await readFile(await shot(`${rows.length}-${pair.length}`), 'base64'))
    }
    rows.push({ name: `${onPhone ? '手机' : '桌面'}  ${path}`, pair, width: onPhone ? 390 : 900 })
  }
}

await page.cdp('Emulation.setTouchEmulationEnabled', { enabled: false })
const sized = (height) => page.cdp('Emulation.setDeviceMetricsOverride', { width: 1860, height, deviceScaleFactor: 1, mobile: false })
await sized(900)
await page.goto('about:blank')
// How much of each page changed, in pixels; what differs is hard to spot when it is little.
const changed = await page.evaluate(async (rows) => {
  document.body.innerHTML = `<style>body{margin:20px;font:15px system-ui;background:#8a8a8a}h2{font-size:17px;margin:18px 0 8px}div{display:flex;gap:20px}</style><b>左：改之前　右：现在</b>${rows.map(({ name, pair, width }) => `<h2>${name}</h2><div>${pair.map((png) => `<img width="${width}" src="data:image/png;base64,${png}">`).join('')}</div>`).join('')}`
  await Promise.all([...document.images].map((i) => i.decode()))
  return [...document.querySelectorAll('div')].map((row) => {
    const [a, b] = [...row.children].map((img) => {
      const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight).getContext('2d')
      c.drawImage(img, 0, 0)
      return c.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data
    })
    let n = 0
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++
    const share = n ? `变了 ${((400 * n) / a.length).toFixed(2)}%` : '没有变化'
    row.previousSibling.append(`　${share}`)
    return share
  })
}, rows)
await sized(await page.evaluate(() => document.documentElement.scrollHeight))
console.log(rows.map((r, i) => `${r.name}　${changed[i]}`).join('\n    '))
console.log(`    ${await shot('look')}`)
