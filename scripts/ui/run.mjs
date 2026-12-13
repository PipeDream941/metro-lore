/**
 * Runs UI scripts in ego-browser with kit.js in scope, all at once, each in a window of its own:
 *
 *   npm run ui                          every flow and a random walk
 *   npm run ui -- interchange stories   only these, by their name in flows/
 *   npm run ui -- roam [seed] [steps]   a random walk, or the same one again
 *   npm run ui -- look <path>...        before and after in one picture, desktop and phone
 *   npm run ui -- /path/to/my.js        a script of your own
 *
 * Each run serves its own copy of the code as it is at that moment. Others may be editing
 * the same files, and a hot reload halfway through would pass for a bug. With UI_REF=<commit>
 * it is that commit instead, and for `look` the picture on the left (else the last commit).
 */
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 1 << 28 })
const servers = []

/** Serves a copy of the code: as it is now, or as of a commit. */
async function serve(ref) {
  const dir = mkdtempSync(join(tmpdir(), 'metro-lore-'))
  if (ref) execFileSync('tar', ['-x', '-C', dir], { input: git('archive', ref) })
  else for (const f of git('ls-files', '-co', '--exclude-standard').toString().split('\n')) if (f && existsSync(join(root, f))) cpSync(join(root, f), join(dir, f))
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'))
  // The typefaces are reached through the link above, outside the copy.
  writeFileSync(join(dir, 'vite.ui.config.ts'), `import base from './vite.config'\nexport default { ...base, server: { fs: { strict: false } } }\n`)
  const port = await new Promise((done) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => done(port))
    })
  })
  const url = `http://localhost:${port}`
  const server = spawn('node_modules/.bin/vite', ['--config', 'vite.ui.config.ts', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'ignore' })
  servers.push(() => (server.kill(), rmSync(dir, { recursive: true, force: true })))
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return url
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`no answer from ${dir}`)
}

async function run(file, vars) {
  const t0 = Date.now()
  const consts = Object.entries({ SEED: 0, STEPS: 25, PHONE: false, PATHS: [], BEFORE: null, ...vars }).map(([k, v]) => `const ${k} = ${JSON.stringify(v)}`)
  const script = [...consts, readFileSync(join(here, 'kit.js'), 'utf8'), 'let thrown; try {', readFileSync(file, 'utf8'), '} catch (e) { thrown = e }', 'await report(thrown)'].join('\n')
  const child = spawn('ego-browser', ['nodejs'])
  let out = ''
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (s) => (out += s))
  child.stdin.end(script)
  const status = await new Promise((done) => child.on('close', done))
  // The stack of the error report() throws says nothing the message has not.
  const said = out.split('\n').filter((l) => l.trim() && !/^ {4}at |process exited with code/.test(l)).join('\n')
  const name = `${basename(file, '.js')}${vars.PHONE ? ' (phone)' : ''}`
  console.log(`${status ? '✗' : '✓'} ${name.padEnd(12)} ${((Date.now() - t0) / 1000).toFixed(0)}s  ${said}`)
  return status === 0
}

const [first, ...rest] = process.argv.slice(2)
const flows = readdirSync(join(here, 'flows')).map((f) => f.replace('.js', ''))
const own = first && existsSync(resolve(first)) && resolve(first)
const asked = first ? [first, ...rest] : flows
const unknown = own || ['roam', 'look'].includes(first) ? [] : asked.filter((f) => !flows.includes(f))
if (unknown.length) {
  console.error(`没有 ${unknown.join('、')}，可选：${flows.join(' ')} roam look`)
  process.exit(1)
}

let ok = true
try {
  const ref = process.env.UI_REF
  const BASE = await serve(first === 'look' ? undefined : ref)
  const walk = (seed = Date.now() % 100000, steps = 25) => [false, true].map((PHONE) => run(join(here, 'roam.js'), { BASE, PHONE, SEED: Number(seed), STEPS: Number(steps) }))
  const runs = []
  if (own) runs.push(run(own, { BASE }))
  else if (first === 'roam') runs.push(...walk(...rest))
  else if (first === 'look') runs.push(run(join(here, 'look.js'), { BASE, BEFORE: await serve(ref ?? 'HEAD'), PATHS: rest.length ? rest : ['/'] }))
  else runs.push(...asked.map((f) => run(join(here, 'flows', `${f}.js`), { BASE })))
  if (!first) runs.push(...walk())
  ok = (await Promise.all(runs)).every(Boolean)
} finally {
  for (const stop of servers) stop()
}
process.exit(ok ? 0 : 1)
