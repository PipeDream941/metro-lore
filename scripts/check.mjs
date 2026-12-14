/**
 * Checks what changed, by what kind of change it is: `npm run check`.
 *
 * Types and unit tests take seconds and always run; they cover the written content too. The
 * browser is opened only when something that draws or responds changed. Compares with the last
 * commit, or with another: `npm run check -- <commit>`.
 */
import { execFileSync, spawn } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const since = process.argv[2] ?? 'HEAD'
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)

// The first kind that fits a file is its kind. `ui`: the flows it needs, or every one.
const KINDS = [
  { name: '文档', fits: /\.md$/ },
  { name: '单测', fits: /\.test\.ts$/ },
  { name: '风物内容', fits: /^data\/.*\/lore\.json$/ },
  { name: '线网数据', fits: /^data\//, ui: ['lines', 'links', 'era'] },
  { name: '界面', fits: /^(src\/|index\.html|public\/|scripts\/ui\/|package|vite)/, ui: 'all' },
  { name: '其他', fits: /./ },
]

const files = [...new Set([...git('diff', '--name-only', since), ...git('ls-files', '-o', '--exclude-standard')])]
const changed = KINDS.map((k) => ({ ...k, n: files.filter((f) => KINDS.find(({ fits }) => fits.test(f)) === k).length })).filter((k) => k.n)
const flows = changed.some((k) => k.ui === 'all') ? [] : [...new Set(changed.flatMap((k) => k.ui ?? []))]
const screen = changed.some((k) => k.ui)

console.log(`改动：${changed.map((k) => `${k.name} ${k.n}`).join('，') || '没有'}`)

/** Runs a command, and shows what it said only if it failed, or when asked to. */
const run = async (name, command, args, show) => {
  const t0 = Date.now()
  const child = spawn(command, args, { cwd: root })
  let out = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (s) => (out += s))
  const code = await new Promise((done) => child.on('close', done))
  console.log(`${code ? '✗' : '✓'} ${name} ${((Date.now() - t0) / 1000).toFixed(0)}s${code || show ? `\n${out.trimEnd().replace(/^/gm, '    ')}` : ''}`)
  return !code
}

const ok = await Promise.all([
  run('类型', 'npx', ['tsc', '--noEmit']),
  run('单测和内容', 'npx', ['vitest', 'run']),
  ...(screen ? [run(flows.length ? `界面：${flows.join(' ')}` : '界面：全部流程和随机游走', 'node', ['scripts/ui/run.mjs', ...flows], true)] : []),
])
if (!screen) console.log('没有改到界面，不开浏览器')
process.exit(ok.every(Boolean) ? 0 : 1)
