import { chmodSync, copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const source = join(root, '.githooks', 'pre-push')
const hooksDir = join(root, '.git', 'hooks')
const target = join(hooksDir, 'pre-push')

// 该脚本挂在 prepare 上，pnpm install 时自动执行。
// 源码包、容器构建等场景可能没有 .git 或 .githooks，此时跳过而不是让安装失败。
if (!existsSync(join(root, '.git'))) {
  console.log('[hooks] 当前目录不是 git 仓库，跳过 pre-push 安装')
  process.exit(0)
}

if (!existsSync(source)) {
  console.log('[hooks] 未找到 .githooks/pre-push，跳过 pre-push 安装')
  process.exit(0)
}

mkdirSync(hooksDir, { recursive: true })
copyFileSync(source, target)

try {
  chmodSync(target, 0o755)
} catch {
  // Windows 不依赖执行位
}

console.log('[hooks] 已安装 pre-push（运行 verify:ci）')
