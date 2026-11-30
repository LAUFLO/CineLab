import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const root = process.cwd()
const SKIP = new Set(['node_modules','.git','out','release','dist','coverage','.opencode','.tmp','public','build'])

function findParser() {
  const pnpm = join(root, 'node_modules/.pnpm')
  if (!existsSync(pnpm)) return null
  for (const d of readdirSync(pnpm)) {
    if (!d.startsWith('@babel+parser@')) continue
    const p = join(pnpm, d, 'node_modules/@babel/parser')
    if (existsSync(p)) return p
  }
  return null
}
const pp = findParser()
if (!pp) { console.error('[check-interaction] 找不到 @babel/parser'); process.exit(2) }
const parser = require(pp)

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue
    const f = join(dir, e.name)
    if (e.isDirectory()) walk(f, out)
    else if (e.name.endsWith('.tsx')) out.push(f.replace(/\\/g, '/'))
  }
  return out
}
function each(node, cb) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { for (const x of node) each(x, cb); return }
  if (typeof node.type === 'string') cb(node)
  for (const k of Object.keys(node)) {
    if (['loc','start','end','extra'].includes(k) || k.endsWith('Comments')) continue
    each(node[k], cb)
  }
}
function isEmptyHandler(fn) {
  if (!fn || !['ArrowFunctionExpression','FunctionExpression'].includes(fn.type)) return false
  const body = fn.body
  if (body.type === 'BlockStatement' && body.body.length === 0) return true
  if (body.type === 'BlockStatement' && body.body.length === 1) {
    const st = body.body[0]
    if (st.type === 'ExpressionStatement' && st.expression.type === 'CallExpression') {
      const callee = st.expression.callee
      if (callee.type === 'MemberExpression' && callee.object.type === 'Identifier' && callee.object.name === 'console') return true
    }
    if (st.type === 'EmptyStatement') return true
  }
  return false
}

const findings = []
for (const file of walk(join(root, 'src/renderer/src'))) {
  const rel = relative(root, file).replace(/\\/g, '/')
  let ast
  try { ast = parser.parse(readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['typescript','jsx'], errorRecovery: true }) } catch { continue }
  each(ast, (n) => {
    if (n.type !== 'JSXAttribute' || !n.name || n.name.type !== 'JSXIdentifier') return
    const attr = n.name.name
    if (attr === 'disabled' && (!n.value || (n.value.type === 'JSXExpressionContainer' && n.value.expression.type === 'BooleanLiteral' && n.value.expression.value === true))) {
      findings.push({ type: 'always-disabled', file: rel, line: n.loc?.start.line || 0, name: '', detail: '按钮永久禁用' })
    }
    if (/^on[A-Z]/.test(attr) && n.value?.type === 'JSXExpressionContainer' && isEmptyHandler(n.value.expression)) {
      findings.push({ type: 'empty-handler', file: rel, line: n.loc?.start.line || 0, name: attr, detail: '事件处理器为空' })
    }
  })
}

const exemptPath = join(root, 'interaction-exempt.json')
let exempt = { entries: [] }
if (existsSync(exemptPath)) exempt = JSON.parse(readFileSync(exemptPath, 'utf8'))
const idOf = x => [x.type, x.file, x.line || '', x.name || ''].join('|')
const fresh = findings.filter(x => !exempt.entries.includes(idOf(x)))
const strict = process.argv.includes('--strict')
if (process.argv.includes('--baseline')) {
  const entries = [...new Set([...exempt.entries, ...findings.map(idOf)])].sort()
  writeFileSync(exemptPath, JSON.stringify({ entries }, null, 2) + '\n')
  console.log('[check-interaction] 已写入基线：' + entries.length + ' 条')
} else {
  mkdirSync(join(root, '.tmp'), { recursive: true })
  writeFileSync(join(root, '.tmp/interaction-report.json'), JSON.stringify(findings, null, 2))
  console.log('[check-interaction] 发现 ' + findings.length + ' 条（基线豁免 ' + (findings.length - fresh.length) + ' 条），新增 ' + fresh.length + ' 条')
  for (const x of fresh) console.log('  ' + x.type + ' ' + x.file + ':' + x.line + (x.name ? ' ' + x.name : ''))
  if (strict && fresh.length > 0) process.exit(1)
}
