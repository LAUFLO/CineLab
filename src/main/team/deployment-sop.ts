import { app } from 'electron'
import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'

function developmentCandidates(): string[] {
  // 手动运行 `electron out/main/index.js` 时，app.getAppPath() 可能是 out/main；
  // electron-vite dev 与 dev:isolated 的 cwd 通常是仓库根目录。
  return [
    join(__dirname, '..', '..', 'docs', 'server-deployment-sop.md'),
    join(process.cwd(), 'docs', 'server-deployment-sop.md'),
    join(app.getAppPath(), 'docs', 'server-deployment-sop.md')
  ]
}

/**
 * 团队服务器部署 SOP 的资源路径。
 *
 * 开发环境从仓库 docs/ 读取；打包后由 electron-builder 的
 * extraResources 复制到 resources/docs/。
 */
export function deploymentSopPath(): string {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'docs', 'server-deployment-sop.md')
  }
  const candidates = developmentCandidates()
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]
}

export async function readDeploymentSop(): Promise<string> {
  return fs.readFile(deploymentSopPath(), 'utf8')
}
