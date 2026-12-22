import { readFileSync, writeFileSync, readdirSync, existsSync, statSync, mkdirSync } from 'node:fs'
import { join, relative, dirname, resolve, extname } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const root = process.cwd()
const CODE_EXT = new Set(['.ts', '.tsx'])
const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'release', 'release-smoke', 'dist', 'coverage', '.opencode', '.tmp', 'public', 'build', 'artifacts'])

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

const parserPath = findParser()
if (!parserPath) {
  console.error('[check-dead-code] 找不到 @babel/parser，请检查 node_modules')
  process.exit(2)
}
const parser = require(parserPath)

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.name !== '.') continue
    const full = join(dir, e.name)
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walk(full, out)
    } else if (CODE_EXT.has(extname(e.name))) out.push(full.replace(/\\/g, '/'))
  }
  return out
}

function tryFile(base) {
  for (const c of [base, base + '.ts', base + '.tsx', join(base, 'index.ts'), join(base, 'index.tsx')]) {
    try { if (existsSync(c) && statSync(c).isFile() && !c.endsWith('.d.ts')) return c.replace(/\\/g, '/') } catch { /* ignore */ }
  }
  return null
}

function resolveSpec(from, spec) {
  if (!spec || typeof spec !== 'string') return null
  const s = spec.split('?')[0]
  if (s.startsWith('.')) return tryFile(resolve(dirname(from), s))
  if (s.startsWith('@renderer/')) return tryFile(join(root, 'src/renderer/src', s.slice(10)))
  if (s.startsWith('@shared/')) return tryFile(join(root, 'src/shared', s.slice(8)))
  return null
}

function eachNode(node, parent, key, cb) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { for (const x of node) eachNode(x, parent, key, cb); return }
  if (typeof node.type === 'string') cb(node, parent, key)
  for (const k of Object.keys(node)) {
    if (['loc','start','end','extra'].includes(k) || k.endsWith('Comments')) continue
    eachNode(node[k], node, k, cb)
  }
}

function patternNames(node, out = []) {
  if (!node) return out
  if (node.type === 'Identifier') out.push(node.name)
  else if (node.type === 'ObjectPattern') for (const p of node.properties) patternNames(p.type === 'RestElement' ? p.argument : p.value, out)
  else if (node.type === 'ArrayPattern') for (const e of node.elements) patternNames(e, out)
  else if (node.type === 'AssignmentPattern') patternNames(node.left, out)
  else if (node.type === 'RestElement') patternNames(node.argument, out)
  return out
}

function isDecl(node, parent, key) {
  if (!parent) return false
  if (parent.type === 'VariableDeclarator' && key === 'id') return true
  if (['FunctionDeclaration','FunctionExpression','ClassDeclaration','ClassExpression','ArrowFunctionExpression','ObjectMethod','ClassMethod'].includes(parent.type) && key === 'id') return true
  if (['ImportSpecifier','ImportDefaultSpecifier','ImportNamespaceSpecifier'].includes(parent.type)) return true
  if (parent.type === 'ExportSpecifier' && key === 'exported') return true
  if (['TSTypeAliasDeclaration','TSInterfaceDeclaration','TSEnumDeclaration','TSModuleDeclaration'].includes(parent.type) && key === 'id') return true
  if (parent.type === 'TSTypeParameter' && key === 'name') return true
  if (parent.type === 'ObjectProperty' && key === 'key' && !parent.computed) return true
  if (parent.type === 'MemberExpression' && key === 'property' && !parent.computed) return true
  return false
}

function analyze(file) {
  const isTsx = file.endsWith('.tsx')
  const ast = parser.parse(readFileSync(file, 'utf8'), { sourceType: 'module', plugins: isTsx ? ['typescript','jsx'] : ['typescript'], errorRecovery: true })
  const imports = [], exports = [], reexports = [], dynamic = []
  const uses = new Set(), memberUses = new Set()
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') {
      const t = resolveSpec(file, n.source.value)
      for (const sp of n.specifiers) {
        let kind = 'named', imported = sp.imported?.name ?? sp.imported?.value ?? '*'
        if (sp.type === 'ImportDefaultSpecifier') { kind = 'default'; imported = 'default' }
        if (sp.type === 'ImportNamespaceSpecifier') { kind = 'namespace'; imported = '*' }
        imports.push({ file, local: sp.local.name, imported, kind, target: t, source: n.source.value, line: sp.loc?.start.line })
      }
    } else if (n.type === 'ExportNamedDeclaration') {
      if (n.source) {
        const t = resolveSpec(file, n.source.value)
        for (const sp of n.specifiers) reexports.push({ target: t, imported: sp.local.name, exported: sp.exported.name })
      } else if (n.declaration) {
        const d = n.declaration
        if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) exports.push({ file, name: d.id.name, line: d.loc?.start.line })
        else if (d.type === 'VariableDeclaration') for (const decl of d.declarations) for (const name of patternNames(decl.id)) exports.push({ file, name, line: decl.loc?.start.line })
        else if (d.id) exports.push({ file, name: d.id.name, line: d.loc?.start.line })
      } else for (const sp of n.specifiers) exports.push({ file, name: sp.exported.name, line: sp.loc?.start.line })
    } else if (n.type === 'ExportDefaultDeclaration') {
      const d = n.declaration
      const name = d.id?.name ?? 'default'
      exports.push({ file, name: 'default', local: name, line: n.loc?.start.line })
    } else if (n.type === 'ExportAllDeclaration') reexports.push({ target: resolveSpec(file, n.source.value), kind: 'all' })
  }
  eachNode(ast.program, null, null, (n, p, k) => {
    if (n.type === 'Identifier' && !isDecl(n, p, k)) uses.add(n.name)
    if (n.type === 'JSXIdentifier' && p && ['JSXOpeningElement','JSXClosingElement'].includes(p.type)) uses.add(n.name)
    if ((n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') && !n.computed && n.object.type === 'Identifier' && n.property.type === 'Identifier') memberUses.add(n.object.name + '.' + n.property.name)
    if (n.type === 'ImportExpression' && n.source?.type === 'StringLiteral') { const t = resolveSpec(file, n.source.value); if (t) dynamic.push(t) }
    if (n.type === 'CallExpression' && n.callee?.type === 'Import' && n.arguments?.[0]?.type === 'StringLiteral') { const t = resolveSpec(file, n.arguments[0].value); if (t) dynamic.push(t) }
    if (n.type === 'NewExpression' && n.callee?.type === 'Identifier' && n.callee.name === 'URL' && n.arguments?.[0]?.type === 'StringLiteral') { const t = resolveSpec(file, n.arguments[0].value); if (t) dynamic.push(t) }
  })
  return { file, imports, exports, reexports, dynamic, uses: [...uses], memberUses: [...memberUses], text: readFileSync(file, 'utf8') }
}

const files = walk(join(root, 'src'))
const analyses = new Map()
for (const f of files) analyses.set(f, analyze(f))

// 入口 BFS
const entries = [
  join(root, 'src/main/index.ts'), join(root, 'src/preload/index.ts'), join(root, 'src/renderer/src/main.tsx'),
  join(root, 'src/main/local-adapters/host-process.ts'), join(root, 'src/main/mcp/stdio-bridge.ts'),
  join(root, 'src/preload/timeline-render.ts'), join(root, 'src/preload/stage-render.ts'),
  join(root, 'src/renderer/src/studio/timeline-render.ts'), join(root, 'src/renderer/src/stage/stage-render.ts'),
  join(root, 'src/server/index.ts'), join(root, 'src/admin/main.tsx'), join(root, 'src/mobile-web/bootstrap.ts')
].map(p => p.replace(/\\/g, '/'))
for (const h of ['src/renderer/index.html','src/renderer/timeline-render.html','src/renderer/stage-render.html']) {
  const p = join(root, h)
  if (!existsSync(p)) continue
  for (const m of readFileSync(p, 'utf8').matchAll(/<script[^>]+src=["']([^"']+)["']/g)) {
    const abs = join(root, 'src/renderer', m[1].replace(/^\.?\//, ''))
    if (existsSync(abs)) entries.push(abs.replace(/\\/g, '/'))
  }
}
const edges = new Map()
for (const [f, a] of analyses) {
  const set = new Set()
  for (const i of a.imports) if (i.target) set.add(i.target)
  for (const r of a.reexports) if (r.target) set.add(r.target)
  for (const t of a.dynamic) set.add(t)
  edges.set(f, set)
}
const reachable = new Set()
const queue = [...entries]
while (queue.length) {
  const f = queue.pop()
  if (reachable.has(f) || !analyses.has(f)) continue
  reachable.add(f)
  for (const t of edges.get(f) || []) queue.push(t)
}

// 导出解析
const byFile = new Map()
for (const [f, a] of analyses) byFile.set(f, a.exports)
const reByFile = new Map()
for (const [f, a] of analyses) reByFile.set(f, a.reexports)
function resolveExport(file, name, seen = new Set()) {
  const key = file + '#' + name
  if (seen.has(key)) return null
  seen.add(key)
  const own = (byFile.get(file) || []).find(e => e.name === name)
  if (own) return { file, name }
  for (const r of reByFile.get(file) || []) {
    if (!r.target) continue
    if (r.kind === 'all') { const x = resolveExport(r.target, name, seen); if (x) return x }
    else if (r.exported === name) { const x = resolveExport(r.target, r.imported, seen); if (x) return x }
  }
  return null
}

const refs = new Map()
for (const [f, a] of analyses) {
  const useSet = new Set(a.uses)
  for (const i of a.imports) {
    if (!i.target) continue
    if (i.kind === 'namespace') {
      for (const mu of a.memberUses) {
        const idx = mu.indexOf('.')
        if (mu.slice(0, idx) === i.local) { const t = resolveExport(i.target, mu.slice(idx + 1)); if (t) { const k = t.file + '#' + t.name; if (!refs.has(k)) refs.set(k, new Set()); refs.get(k).add(f) } }
      }
      continue
    }
    const t = resolveExport(i.target, i.kind === 'default' ? 'default' : i.imported)
    if (t && useSet.has(i.local)) { const k = t.file + '#' + t.name; if (!refs.has(k)) refs.set(k, new Set()); refs.get(k).add(f) }
  }
  for (const m of a.text.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)\.then\(\s*\(\s*(\w+)\s*\)\s*=>\s*\(\s*\{\s*default:\s*\2\.(\w+)/g)) {
    const t = resolveSpec(f, m[1]); const e = t && resolveExport(t, m[3]); if (e) { const k = e.file + '#' + e.name; if (!refs.has(k)) refs.set(k, new Set()); refs.get(k).add(f) }
  }
}

const findings = []
for (const [f, a] of analyses) {
  const rel = relative(root, f).replace(/\\/g, '/')
  const isTest = /__tests__|\.test\.|\.spec\./.test(f)
  if (!reachable.has(f) && !isTest && !f.endsWith('.d.ts')) findings.push({ type: 'unreachable-file', file: rel, detail: '文件不可达' })
  if (isTest) continue
  for (const e of a.exports) {
    const k = f + '#' + e.name
    const prodRefs = [...(refs.get(k) || [])].filter(x => !/__tests__|\.test\.|\.spec\./.test(x))
    const sameFileUses = a.uses.filter(u => u === e.name).length
    if (prodRefs.length === 0 && sameFileUses === 0) findings.push({ type: 'unused-export', file: rel, line: e.line || 0, name: e.name, detail: '导出零引用' })
  }
  for (const i of a.imports) {
    if (!i.target) continue
    if (!a.uses.includes(i.local)) findings.push({ type: 'unused-import', file: rel, line: i.line || 0, name: i.local, detail: '导入未使用' })
  }
}

if (process.argv.includes('--debug')) {
  console.log('[debug] analyses=' + analyses.size + ' exports=' + [...analyses.values()].reduce((s,a)=>s+a.exports.length,0) + ' refs=' + refs.size)
  const target = [...analyses.keys()].find(f => f.includes('provider-presets.ts'))
  if (target) {
    const a = analyses.get(target)
    console.log('[debug] file=' + target + ' exports=' + a.exports.map(e=>e.name).join(','))
    for (const e of a.exports) console.log('[debug] ' + e.name + ' refs=' + (refs.get(target+'#'+e.name)||[]).size + ' sameUses=' + a.uses.filter(u=>u===e.name).length)
  }
}
const exemptPath = join(root, 'dead-code-exempt.json')
let exempt = { entries: [] }
if (existsSync(exemptPath)) exempt = JSON.parse(readFileSync(exemptPath, 'utf8'))
const idOf = (x) => [x.type, x.file, x.line || '', x.name || ''].join('|')
const fresh = findings.filter(x => !exempt.entries.includes(idOf(x)))
const baseline = process.argv.includes('--baseline')
if (baseline) {
  const entries = [...new Set([...exempt.entries, ...findings.map(idOf)])].sort()
  writeFileSync(exemptPath, JSON.stringify({ entries }, null, 2) + '\n')
  console.log('[check-dead-code] 已写入基线：' + entries.length + ' 条')
} else {
  mkdirSync(join(root, '.tmp'), { recursive: true })
  writeFileSync(join(root, '.tmp/dead-code-report.json'), JSON.stringify(findings, null, 2))
  const strict = process.argv.includes('--strict')
  console.log('[check-dead-code] 发现 ' + findings.length + ' 条（基线豁免 ' + (findings.length - fresh.length) + ' 条），新增 ' + fresh.length + ' 条')
  for (const x of fresh.slice(0, 40)) console.log('  ' + x.type + ' ' + x.file + (x.line ? ':' + x.line : '') + (x.name ? ' ' + x.name : ''))
  if (fresh.length > 40) console.log('  ... 其余 ' + (fresh.length - 40) + ' 条见 .tmp/dead-code-report.json')
  if (strict && fresh.length > 0) process.exit(1)
}
