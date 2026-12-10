import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const root = process.cwd()
const docs = ['docs/code-map/11-feature-index.md', 'docs/code-map/08-capabilities.md', 'docs/agent-capabilities.md']
const warnings = []
function git(args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim() } catch { return '' }
}
const latestFeat = Number(git(['log', '-20', '--no-merges', '--format=%ct', '--grep=feat']).split('\n')[0] || 0)
const latestFix = Number(git(['log', '-20', '--no-merges', '--format=%ct', '--grep=fix']).split('\n')[0] || 0)
const latestCode = Math.max(latestFeat, latestFix)
if (!latestCode) {
  console.log('[check-doc-freshness] 最近 20 个提交无功能改动，跳过')
  process.exit(0)
}
for (const d of docs) {
  if (!existsSync(join(root, d))) { warnings.push(d + ' 文件不存在'); continue }
  const docTime = Number(git(['log', '-1', '--format=%ct', '--', d]) || 0)
  if (docTime < latestCode) warnings.push(d + '：代码有功能改动（' + new Date(latestCode * 1000).toISOString().slice(0, 10) + '），但文档最后更新早于该时间')
  const text = readFileSync(join(root, d), 'utf8')
  if (!/最后核对[：:]\s*\d{4}-\d{2}-\d{2}/.test(text)) warnings.push(d + '：缺少「最后核对」日期')
}
if (warnings.length) {
  console.log('[check-doc-freshness] 警告 ' + warnings.length + ' 条：')
  for (const w of warnings) console.log('  ' + w)
  if (process.argv.includes('--strict')) process.exit(1)
} else {
  console.log('[check-doc-freshness] 通过：功能改动已伴随文档更新')
}
