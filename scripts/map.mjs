/**
 * The code from far away, then closer, so that only what matters is ever read in full:
 *
 *   npm run map                every file, one line each: how long it is, what it is for
 *   npm run map -- <path>      the outline of a file, or of each file in a folder
 *   npm run map -- <word>      every file, section or function whose name or comment has the word
 *
 * All of it comes from the code: a file's opening comment, section rules, and the comment
 * above each function. Line ranges are there to be read, e.g. `sed -n 88,146p file`.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'scripts'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((f) => /\.(tsx?|m?js|css|sh)$/.test(f) && existsSync(resolve(root, f)))
  .sort((a, b) => dirname(a).localeCompare(dirname(b)) || a.localeCompare(b))

/** A component this long is outlined inside as well. */
const LONG = 60
const DECL = /^(?:export )?(?:default )?(?:async )?(?:function|const|let|class|interface|type|enum) (\w+)/
/** What a long component is made of: its functions and the effects that carry a comment. */
const INNER = /^ {2}(?:(?:async )?function (\w+)|const (\w+) = (?:async )?(?:useCallback\(|(?:\([^)]*\)|\w+)(?:: [^=]+)? =>)|(use(?:Layout)?Effect)\()/
const RULE = /^(\s*)(?:\/\/|\/\*) ─+ (.+?) ─+(?: \*\/)?$/

const text = (lines) =>
  lines
    .map((l) => l.replace(/^\s*(?:\/\*\*?|\*\/|\*|\/\/|#)?\s?/, '').replace(/\s*\*\/\s*$/, ''))
    .join('\n')
    .trim()
const firstSentence = (s) => s.split('\n\n')[0].replace(/\s+/g, ' ').match(/^.*?[.。](?=\s|$)|^.*/)[0].replace(/[.:]$/, '')
const indent = (line) => line.match(/^ */)[0].length

/** The last line of what starts at `i`: through its closing bracket, or as far as it is indented. */
function endOf(lines, i) {
  let last = i
  for (let j = i + 1; j < lines.length; j++) {
    if (!lines[j].trim()) continue
    if (indent(lines[j]) < indent(lines[i])) break
    if (indent(lines[j]) === indent(lines[i])) {
      if (!/^\s*[}\])]/.test(lines[j])) break
      if (!/[{([]$/.test(lines[j])) return j
    }
    last = j
  }
  return last
}

/** The comment that ends on the line before `i`, and where it starts. */
function commentAbove(lines, i) {
  let j = i - 1
  if (/^\s*\/\//.test(lines[j] ?? '') && !RULE.test(lines[j])) {
    while (/^\s*\/\//.test(lines[j - 1] ?? '') && !RULE.test(lines[j - 1])) j--
  } else if (/\*\/\s*$/.test(lines[j] ?? '') && !RULE.test(lines[j])) {
    while (j > 0 && !/^\s*\/\*/.test(lines[j])) j--
  } else return { start: i, doc: '' }
  return { start: j, doc: text(lines.slice(j, i)) }
}

function outline(file) {
  const lines = readFileSync(resolve(root, file), 'utf8').replace(/\n$/, '').split('\n')
  const css = file.endsWith('.css')
  const open = lines[0].startsWith('#!') ? 1 : 0
  let head = ''
  if (/^(\/\*|\/\/|#)/.test(lines[open] ?? '') && !RULE.test(lines[open])) {
    let end = open
    const mark = lines[open].match(/^(#|\/\/)/)?.[0]
    if (mark) while (lines[end + 1]?.startsWith(mark)) end++
    else while (!/\*\//.test(lines[end])) end++
    head = text(lines.slice(open, end + 1))
  }
  const items = []
  lines.forEach((line, i) => {
    const rule = line.match(RULE)
    if (rule) return items.push({ depth: rule[1] ? 1 : 0, start: i, rule: true, name: `── ${rule[2]}`, doc: '' })
    if (css) {
      // Short notes above a rule name the part it styles.
      if (i > 0 && /^\/\* [^─]+ \*\/$/.test(line) && lines[i - 1] === '') items.push({ depth: 1, start: i, rule: true, name: text([line]), doc: '' })
      return
    }
    const top = line.match(DECL)
    const inner = !top && line.match(INNER)
    if (!top && !inner) return
    const { start, doc } = commentAbove(lines, i)
    if (inner?.[3] && !doc) return
    const end = endOf(lines, i)
    // Small change: constants nobody found worth a word.
    if (top && !doc && end === i && /^(const|let) /.test(line)) return
    items.push({ depth: top ? 0 : 2, start, end, name: top ? top[1] : (inner[1] ?? inner[2] ?? inner[3]), doc: head && start <= open ? '' : firstSentence(doc) })
  })
  // A section runs to the next one, or to the end of the component it is in.
  let within = null
  for (const [n, it] of items.entries()) {
    if (!it.rule) {
      if (it.depth === 0) within = it
      continue
    }
    const next = items.slice(n + 1).find((o) => o.depth < it.depth || (o.rule && o.depth <= it.depth))
    it.end = Math.min((next?.start ?? lines.length) - 1, it.depth && !css && within ? within.end : Infinity)
    while (it.end > it.start && !lines[it.end].trim()) it.end--
  }
  let parent = null
  const kept = items.filter((it) => {
    if (it.depth === 0) return ((parent = it), true)
    return css || (parent && parent.end - parent.start >= LONG)
  })
  return { file, length: lines.length, head, items: kept }
}

const show = (it, pad = '') => `${pad}${'  '.repeat(it.depth)}${`${it.start + 1}-${it.end + 1}`.padEnd(9)} ${it.name}${it.doc ? `  — ${it.doc}` : ''}`

const arg = process.argv[2]
const path = arg && relative(root, resolve(root, arg))
if (!arg) {
  let dir = ''
  for (const f of files.filter((f) => !/\.test\.ts$/.test(f))) {
    if (dirname(f) !== dir) console.log(`\n${(dir = dirname(f))}/`)
    const { length, head: own, items } = outline(f)
    // A small file may leave it to the comment on the one thing in it.
    const head = own || (length < 40 && items.find((it) => it.doc)?.doc)
    const tested = /\.tsx?$/.test(f) && files.includes(f.replace(/\.tsx?$/, '.test.ts')) ? ' [unit tests]' : ''
    console.log(`  ${f.slice(dir.length + 1).padEnd(18)} ${String(length).padStart(4)}  ${head ? firstSentence(head) : '(needs an opening comment)'}${tested}`)
  }
} else if (existsSync(resolve(root, path))) {
  for (const f of statSync(resolve(root, path)).isDirectory() ? files.filter((f) => f.startsWith(`${path}/`)) : [path]) {
    const { length, head, items } = outline(f)
    console.log(`\n${f}  ${length} lines${head ? `\n${head.replace(/^/gm, '  ')}` : ''}\n`)
    for (const it of items) console.log(show(it, '  '))
  }
} else {
  const has = (s) => s.toLowerCase().includes(arg.toLowerCase())
  for (const f of files) {
    const { head, items } = outline(f)
    const found = items.filter((it) => has(it.name) || has(it.doc))
    if (!found.length && !has(head) && !has(f)) continue
    console.log(`${f}${head ? `  ${firstSentence(head)}` : ''}`)
    for (const it of found) console.log(show(it, '  '))
  }
}
