import { execFileSync } from 'node:child_process'

// 受保护路径：这些目录曾被误提交（本地绝对路径/截图/设计稿），禁止再次进入版本库。
const PROTECTED_PREFIXES = ['.opencode/', 'docs/brand/explorations/']

const output = execFileSync('git', ['ls-files', '-z'], {
  cwd: process.cwd(),
  encoding: 'utf8'
})
const tracked = output.split('\0').filter(Boolean)
const hits = tracked.filter((file) =>
  PROTECTED_PREFIXES.some(
    (prefix) => file === prefix.slice(0, -1) || file.startsWith(prefix)
  )
)

if (hits.length > 0) {
  console.error('[sensitive-paths] 检查失败：发现受保护路径已被 Git 跟踪：')
  for (const file of hits) console.error('  - ' + file)
  console.error('')
  console.error('请用 git rm --cached 移出版本库并提交，同时确认 .gitignore 已忽略对应目录：')
  for (const prefix of PROTECTED_PREFIXES) console.error('  - ' + prefix)
  process.exit(1)
}

console.log(
  `[sensitive-paths] 通过：${tracked.length} 个受跟踪文件中未发现受保护路径`
)
