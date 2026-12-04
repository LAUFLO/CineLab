import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const base = process.env.DOC_SYNC_BASE || 'HEAD~1'

// 与 scripts/gen-code-map.mjs 的 MODULES 保持一致；新增模块时两处都要登记。
const MODULES = JSON.parse(
  readFileSync(join(root, 'scripts/code-map-modules.json'), 'utf8')
).map((module) => ({ ...module, doc: module.file }))


const exemptPath = 'scripts/doc-sync-exempt.json'
let exempt = []
if (existsSync(join(root, exemptPath))) {
  const raw = JSON.parse(readFileSync(join(root, exemptPath), 'utf8'))
  exempt = raw.map((item) => (typeof item === 'string' ? item : item.path)).filter(Boolean)
}

let changed
try {
  changed = execFileSync('git', ['diff', '--name-only', base], { cwd: root, encoding: 'utf8' })
    .trim().split('\n').map((s) => s.trim().replace(/\\/g, '/')).filter(Boolean)
} catch (error) {
  console.error('[doc-sync] 无法获取 git diff（base=' + base + '）：' + error.message)
  process.exit(1)
}

const codeFiles = changed.filter((path) =>
  path.startsWith('src/') &&
  /\.(ts|tsx)$/.test(path) &&
  !path.includes('/__tests__/') &&
  !/\.test\.(ts|tsx)$/.test(path) &&
  !exempt.some((prefix) => path === prefix || path.startsWith(prefix + '/'))
)

const required = new Map()
for (const file of codeFiles) {
  for (const module of MODULES) {
    const hit =
      module.dirs.some((dir) => file === dir || file.startsWith(dir + '/')) ||
      module.files.includes(file)
    if (!hit) continue
    if (!required.has(module.doc)) required.set(module.doc, [])
    required.get(module.doc).push(file)
  }
}

const errors = []
function gitOutput(args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim() } catch { return '' }
}
function verifiedDate(text) {
  return text.match(/最后核对[:：]\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? ''
}

for (const [doc, sources] of required) {
  if (!changed.includes(doc)) {
    errors.push(
      doc + ' 需要同步，因为以下文件被修改：\n' +
        sources.map((file) => '    - ' + file).join('\n')
    )
    continue
  }
  const beforeDate = verifiedDate(gitOutput(['show', `${base}:${doc}`]))
  const afterDate = verifiedDate(readFileSync(join(root, doc), 'utf8'))
  // 同一天多次补充文档时日期不会变化，按已核对处理
  const today = new Date().toISOString().slice(0, 10)
  if (beforeDate && afterDate === beforeDate && beforeDate !== today) {
    errors.push(
      doc + ' 仅出现在 diff 中，「最后核对」仍为 ' + afterDate + '，请实质更新文档后再提交'
    )
  }
}

if (errors.length) {
  console.error('[doc-sync] 检查失败（base=' + base + '）：')
  for (const error of errors) console.error('  - ' + error)
  console.error('')
  console.error('如确认文档无需改动，请在 ' + exemptPath + ' 登记该路径并写明理由。')
  process.exit(1)
}

console.log('[doc-sync] 通过：' + codeFiles.length + ' 个代码文件，' + required.size + ' 份模块文档均已同步（base=' + base + '）')
