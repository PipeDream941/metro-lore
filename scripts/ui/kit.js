/**
 * What every UI script has in scope: drives the running app in ego-browser. See run.mjs.
 *
 * The opening animation is skipped, and every step waits for the page to come to rest
 * instead of for a fixed time. Points are read off the map and must be on screen and
 * uncovered, so a click can't quietly miss.
 */
// A window and a folder of its own for every run. Several may be going at once, and windows
// opened under the same name are one window.
const id = Math.random().toString(36).slice(2, 10)
const task = await taskSpace(`metro-lore ui ${id}`)
const page = task.page('p1')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let phone = false
let checks = 0
const failed = []
const shots = `${(await import('node:os')).tmpdir()}/metro-lore-ui/${id}`

await page.cdp('Page.enable')
await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `{
    try { sessionStorage.setItem('metro-lore:data-reload', '1') } catch {}
    window.__errors = []
    // Map units to screen px, worked out from where two far-apart stations really are, so that
    // nothing here depends on how the map moves itself.
    window.__view = () => {
      const all = [...document.querySelectorAll('.map .st')].map((e) => {
        const ring = e.querySelector('.st-ring')
        return { x: ring.cx.baseVal.value, y: ring.cy.baseVal.value, e }
      })
      const [a, b] = [all.reduce((p, q) => (q.x < p.x ? q : p)), all.reduce((p, q) => (q.x > p.x ? q : p))]
      const at = (s) => {
        const r = s.e.querySelector('.st-ring').getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }
      const [p, q] = [at(a), at(b)]
      const k = (q.x - p.x) / (b.x - a.x)
      return { k, x: p.x - a.x * k, y: p.y - a.y * k }
    }
    const log = console.error
    console.error = (...a) => { window.__errors.push(a.map(String).join(' ').slice(0, 300)); log(...a) }
    addEventListener('error', (e) => window.__errors.push(e.message))
    addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason)))
  }`,
})

/** Resolves once the camera, the drawer and the legend have held still for `quiet` ms. */
const settle = (quiet = 200, max = 5000) =>
  page.evaluate(
    ([quiet, max]) =>
      new Promise((done) => {
        const t0 = performance.now()
        let last = ''
        let since = t0
        const look = () => {
          const box = (s) => {
            const e = document.querySelector(s)
            const r = e?.getBoundingClientRect()
            // With motion turned off, a page leaves by fading alone.
            return r ? `${r.x.toFixed(1)},${r.y.toFixed(1)},${getComputedStyle(e).opacity}` : '-'
          }
          const now = [Object.values(window.__view()).map((n) => n.toFixed(2)), box('.drawer'), box('.legend'), box('.drawer-article:last-child'), document.querySelectorAll('.drawer, .drawer-article').length].join('|')
          // A page on its way out is not at rest however still it looks, and while the theme
          // changes over, nothing can be pressed.
          const busy = document.querySelectorAll('.drawer-article').length > 1 || document.getAnimations().some((a) => a.effect?.pseudoElement?.startsWith('::view-transition'))
          if (now !== last || busy) since = performance.now()
          last = now
          if (performance.now() - since >= quiet || performance.now() - t0 > max) done()
          else requestAnimationFrame(look)
        }
        look()
      }),
    [quiet, max],
  )

const errors = async () => {
  for (const e of await page.evaluate(() => (window.__errors ?? []).splice(0)).catch(() => [])) failed.push(`console: ${e}`)
}

/** Record the first layout, before a separately loaded archive can move the controls or replace the view. */
const watchFirstLayout = () => page.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `{
    const first = new MutationObserver(() => {
      const app = document.querySelector('.app')
      if (!app) return
      window.__firstLayout = {
        view: app.dataset.view ?? 'map',
        searchLeft: app.querySelector('.tool-search')?.getBoundingClientRect().left,
      }
      first.disconnect()
    })
    first.observe(document, { childList: true, subtree: true })
  }`,
})

/** Goes to a path and waits until it has come to rest. */
const load = async (path) => {
  await page.goto(new URL(path, BASE).href)
  // Present is enough: the 年代 view hides the map without removing it.
  await page.waitForFunction(() => !!document.querySelector('.map .st'), undefined, { timeout: 10000 })
  await settle()
}

/** Loads a path at desktop size, at `size: [w, h]`, or on a touch phone; `still` turns motion off. */
const open = async (path = '/', { phone: onPhone = false, size, still = false } = {}) => {
  await errors()
  phone = onPhone
  const [width, height] = size ?? (phone ? [390, 844] : [1440, 900])
  await page.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone })
  await page.cdp('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 2 : 1 })
  await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: still ? 'reduce' : 'no-preference' }] })
  await load(path)
  if (!phone) await move({ x: 2, y: 2 })
}

// ── Where things are ──

const sid = (name) => (name.includes('-') ? name : `sz-${name}`)

const onMap = async (what, find, args) => {
  const p = await page.evaluate(find, args)
  if (!p) throw new Error(`${what}: not on the map`)
  const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.map, .drawer, .legend, .toolbar, .masthead, .zoom')?.className ?? 'nothing', p)
  if (!under.startsWith('map')) throw new Error(`${what}: at ${Math.round(p.x)},${Math.round(p.y)} there is ${under}, not the map`)
  return p
}

/** A station's marker, by name or id. */
const stop = (name) =>
  onMap(name, (id) => {
    const r = document.querySelector(`.st[data-sid="${id}"] .st-ring`)?.getBoundingClientRect()
    return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  }, sid(name))

/** The middle of a line's own track between two of its stops, bends included. */
const track = (line, a, b) =>
  onMap(`${line} ${a}–${b}`, ([line, a, b]) => {
    const at = (id) => ['cx', 'cy'].map((c) => document.querySelector(`.st[data-sid="${id}"] .st-ring`)[c].baseVal.value)
    const along = (path, [x, y]) => {
      let best = { d: Infinity, s: 0 }
      for (let s = 0, n = path.getTotalLength(); s <= n; s += 2) {
        const p = path.getPointAtLength(s)
        const d = Math.hypot(p.x - x, p.y - y)
        if (d < best.d) best = { d, s }
      }
      return best
    }
    for (const path of document.querySelectorAll(`.ln-g[data-line="${line}"] :is(.ln-stroke, .ln-planned)`)) {
      const [p, q] = [along(path, at(a)), along(path, at(b))]
      if (p.d > 8 || q.d > 8) continue
      const mid = path.getPointAtLength((p.s + q.s) / 2)
      const { k, x, y } = window.__view()
      return { x: mid.x * k + x, y: mid.y * k + y }
    }
  }, [line, sid(a), sid(b)])

/** A control, by selector and the text (or title) it starts with; scrolled into view first. */
const el = async (selector, text = '') => {
  const p = await page.evaluate(([selector, text]) => {
    const e = [...document.querySelectorAll(selector)].find((n) => [n.innerText, n.title].some((t) => t?.trim().startsWith(text)))
    if (!e) return null
    e.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    const r = e.getBoundingClientRect()
    const x = r.x + r.width / 2
    const y = r.y + r.height / 2
    const top = document.elementFromPoint(x, y)
    return { x, y, hit: !!top && (e.contains(top) || top.contains(e)), why: top ? `covered by .${top.className}` : 'off screen' }
  }, [selector, text])
  if (!p) throw new Error(`no ${selector} "${text}"`)
  if (!p.hit) throw new Error(`${selector} "${text}" is ${p.why}`)
  return p
}

// ── What a reader does ──

const move = ({ x, y }) => page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })

/** Rests the mouse somewhere, long enough for what follows from resting. */
const rest = async (p) => {
  await move({ x: p.x + 1, y: p.y })
  await move(p)
  await sleep(220)
  await settle()
}

/** A click, or a tap on the phone. */
const press = async (p) => {
  if (phone) {
    await page.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] })
    await sleep(40)
    await page.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await move(p)
    for (const type of ['mousePressed', 'mouseReleased']) await page.cdp('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 })
  }
  await settle()
}

/** Drags by hand or finger: a short flick, or `slow` to let go at rest. */
const drag = async (from, dx, dy, { slow = false } = {}) => {
  const touch = (type, x, y) => page.cdp('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const mouse = (type, x, y) => page.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1 })
  const [send, names] = phone ? [touch, ['touchStart', 'touchMove', 'touchEnd']] : [mouse, ['mousePressed', 'mouseMoved', 'mouseReleased']]
  if (!phone) await move(from)
  await send(names[0], from.x, from.y)
  for (let i = 1; i <= 10; i++) {
    await send(names[1], from.x + (dx * i) / 10, from.y + (dy * i) / 10)
    await sleep(16)
  }
  if (slow) await sleep(150)
  await send(names[2], from.x + dx, from.y + dy)
  await settle()
}

const key = async (k) => {
  await page.keyboard.press(k)
  await settle()
}

// ── What it led to ──

const state = () =>
  page.evaluate(() => {
    const text = (s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null
    const { spot, spotMode } = document.querySelector('.map').dataset
    return {
      url: decodeURIComponent(location.search),
      page: document.querySelector('.drawer')?.getAttribute('aria-label').split(' · ')[0] ?? null,
      kind: document.querySelector('.drawer') && (document.querySelector('.drawer .lp-route') ? 'line' : 'station'),
      spot: spot ? `${spot}/${spotMode}` : null,
      tile: document.querySelector('.legend-btn.is-active')?.title ?? null,
      here: text('.is-here .lp-name'),
      card: [...(document.querySelector('.hover-card.is-on .hc-name')?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.data).join('') || null,
    }
  })

/** Saves a screenshot and returns where. */
const shot = async (name) => {
  await (await import('node:fs/promises')).mkdir(shots, { recursive: true })
  const path = `${shots}/${name.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`
  await page.screenshot({ path })
  return path
}

/** Checks the parts of `state()` (or of `got`) named in `want`. A miss is reported with a screenshot. */
const expect = async (name, want, got) => {
  got ??= await state()
  const missed = Object.entries(want).filter(([k, v]) => got[k] !== v)
  checks += Object.keys(want).length
  if (missed.length) failed.push(`${name}: ${missed.map(([k, v]) => `${k} is ${JSON.stringify(got[k])}, not ${JSON.stringify(v)}`).join('; ')}\n    ${await shot(name)}`)
}

/** run.mjs ends every script with this, whether it got to its end or threw. */
const report = async (thrown) => {
  if (thrown) failed.push(`stopped: ${thrown.message}\n    ${await shot('stopped').catch(() => '')}`)
  await errors()
  await task.finish({ keep: [] }).catch((e) => failed.push(`window left open: ${e.message}`))
  if (failed.length) throw new Error(`${failed.length} failed\n  ${failed.join('\n  ')}`)
  if (checks) console.log(`ok, ${checks} checks`)
}
