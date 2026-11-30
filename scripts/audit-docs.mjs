import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

// 1) 机器预检：版本头、路径、链接、索引、自动区
try {
  execFileSync(process.execPath, ['scripts/check-docs.mjs'], { cwd: root, stdio: 'inherit' })
} catch {
  console.error('\n[audit:docs] 机器预检未通过，请先修复上面的问题。')
  process.exit(1)
}

// 2) 输出语义审计提示词
const guide = readFileSync(join(root, 'scripts/audit-docs-prompt.md'), 'utf8')
console.log('\n[audit:docs] 机器预检通过。语义审计请在 OpenCode 中让 agent 按以下指令执行：\n')
console.log(guide)
console.log('[audit:docs] 报告写入 scripts/tmp/doc-audit-<YYYY-MM-DD>.md（不入库）。')
