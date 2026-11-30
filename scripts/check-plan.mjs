import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const root = process.cwd()
const args = process.argv.slice(2).filter(a => !a.startsWith('--'))
const plan = args[0]
if (!plan) { console.error('用法: node scripts/check-plan.mjs <方案文件>'); process.exit(2) }
const p = join(root, plan)
if (!existsSync(p)) { console.error('[check-plan] 方案文件不存在: ' + plan); process.exit(2) }
const text = readFileSync(p, 'utf8')
const BT = String.fromCharCode(96)
const FILE_RE = /\.(ts|tsx|md|json|mjs|cjs|css|yml)$/
const paths = new Set()
for (const line of text.split('\n')) {
  for (const m of line.matchAll(new RegExp(BT + '((?:src|docs|scripts|resources)/[^' + BT + ']+)' + BT, 'g'))) {
    if (FILE_RE.test(m[1])) paths.add(m[1])
  }
}
const exemptPath = join(root, 'plan-exempt.json')
let exempt = { entries: [] }
if (existsSync(exemptPath)) exempt = JSON.parse(readFileSync(exemptPath, 'utf8'))
const range = args[1] || 'HEAD~12..HEAD'
let diff = ''
try { diff = execFileSync('git', ['diff', '--name-only', range], { cwd: root, encoding: 'utf8' }) } catch { /* ignore */ }
const changed = new Set(diff.split('\n').map(x => x.trim()).filter(Boolean))
const missing = [...paths].filter(x => !changed.has(x) && !exempt.entries.includes(x) && existsSync(join(root, x)))
if (process.argv.includes('--baseline')) {
  const entries = [...new Set([...exempt.entries, ...missing])].sort()
  writeFileSync(exemptPath, JSON.stringify({ entries }, null, 2) + '\n')
  console.log('[check-plan] 已写入基线：' + entries.length + ' 条')
} else if (missing.length) {
  console.log('[check-plan] 方案提到但最近未改动的文件 ' + missing.length + ' 个：')
  for (const f of missing.sort()) console.log('  ' + f)
  if (process.argv.includes('--strict')) process.exit(1)
} else {
  console.log('[check-plan] 通过：方案提到的文件均已改动或豁免（' + paths.size + ' 个）')
}
