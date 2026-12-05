import { chmodSync, copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const source = join(root, '.githooks', 'pre-push')
const hooksDir = join(root, '.git', 'hooks')
const target = join(hooksDir, 'pre-push')

mkdirSync(hooksDir, { recursive: true })
copyFileSync(source, target)

try {
  chmodSync(target, 0o755)
} catch {
  // Windows 不依赖执行位
}

console.log('[hooks] 已安装 pre-push（运行 verify:ci）')
