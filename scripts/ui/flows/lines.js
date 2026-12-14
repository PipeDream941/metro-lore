// Every line has a page, and is all in view beside it.

await open('/', { still: true })
for (const name of await page.evaluate(() => [...document.querySelectorAll('.legend-btn')].map((b) => b.title))) {
  await press(await el('.legend-btn', name))
  await expect(name, { page: name, listed: true, inView: true, overflow: false }, await page.evaluate(() => {
    const line = new URLSearchParams(location.search).get('line')
    const right = document.querySelector('.drawer').getBoundingClientRect().left
    const bottom = document.querySelector('.legend').getBoundingClientRect().top
    const scroll = document.querySelector('.drawer-scroll')
    const rings = [...document.querySelectorAll('.st')].filter((s) => s.dataset.lines.split(' ').includes(line)).map((s) => s.querySelector('.st-ring').getBoundingClientRect())
    return {
      page: document.querySelector('.drawer').getAttribute('aria-label').split(' · ')[0],
      listed: rings.every((_, i) => !!document.querySelectorAll('.lp-stop')[i]),
      inView: rings.every((r) => r.left >= 0 && r.right <= right && r.top >= 60 && r.bottom <= bottom),
      overflow: scroll.scrollWidth > scroll.clientWidth,
    }
  }))
}
