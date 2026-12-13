import { app } from 'electron'
import { promises as fs } from 'node:fs'
import { join, sep } from 'node:path'

export const PROJECTION_MARKER = '.team-projection.json'
export const PENDING_UPLOADS_FILE = '.pending-uploads.json'

function sanitizeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'default'
}

/** 远程项目在本地的投影工作区根（纯缓存语义，可删重建）。 */
export function workspaceRootFor(serverId: string, projectId: string): string {
  return join(
    app.getPath('userData'),
    'team-workspaces',
    sanitizeSegment(serverId),
    sanitizeSegment(projectId)
  )
}

export async function ensureWorkspace(
  serverId: string,
  projectId: string
): Promise<string> {
  const root = workspaceRootFor(serverId, projectId)
  await fs.mkdir(join(root, 'assets'), { recursive: true })
  await fs.mkdir(join(root, 'timelines'), { recursive: true })
  await fs.mkdir(join(root, 'stages'), { recursive: true })
  await fs.mkdir(join(root, 'study'), { recursive: true })
  const marker = join(root, PROJECTION_MARKER)
  try {
    await fs.access(marker)
  } catch {
    await fs.writeFile(
      marker,
      `${JSON.stringify({ serverId, projectId, createdAt: new Date().toISOString() })}\n`,
      'utf8'
    )
  }
  return root
}

export async function isProjectionRoot(root: string): Promise<boolean> {
  try {
    await fs.access(join(root, PROJECTION_MARKER))
    return true
  } catch {
    return false
  }
}

async function walkAssets(dir: string, prefix: string, out: string[]): Promise<void> {
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      await walkAssets(join(dir, entry.name), rel, out)
    } else if (entry.isFile()) {
      out.push(`assets/${rel}`)
    }
  }
}

/** 投影目录内已有资产相对路径清单（posix 风格，如 assets/vid/x.mp4）。 */
export async function listLocalAssets(root: string): Promise<string[]> {
  const out: string[] = []
  await walkAssets(join(root, 'assets'), '', out)
  return out.sort()
}

export async function localAssetExists(
  root: string,
  relPath: string
): Promise<boolean> {
  try {
    const stat = await fs.stat(join(root, ...relPath.split('/')))
    return stat.isFile()
  } catch {
    return false
  }
}

const ASSET_PATH_RE = /^assets\/[^\s"'\\]+$/
const MAX_SCAN_NODES = 200_000

/**
 * 从任意结构（画布 / 文档 JSON）中收集 project scope 的资产相对路径：
 * 字符串值以 assets/ 开头即收集；outputs 结构里的 scope 非 project 时跳过该子树。
 */
export function collectAssetPaths(value: unknown): string[] {
  const found = new Set<string>()
  const queue: unknown[] = [value]
  let scanned = 0
  while (queue.length > 0 && scanned < MAX_SCAN_NODES) {
    const current = queue.pop()
    scanned += 1
    if (typeof current === 'string') {
      if (ASSET_PATH_RE.test(current)) found.add(current)
      continue
    }
    if (!current || typeof current !== 'object') continue
    if (Array.isArray(current)) {
      for (const item of current) queue.push(item)
      continue
    }
    const record = current as Record<string, unknown>
    // OutputRef 带 scope=global/official 时其路径不是项目资产，跳过整条输出
    if (
      typeof record.path === 'string' &&
      (record.scope === 'global' || record.scope === 'official' || record.scope === 'style')
    ) {
      continue
    }
    for (const child of Object.values(record)) queue.push(child)
  }
  return [...found]
}

/** 投影内文件绝对路径（相对路径以 / 分隔）。 */
export function localAssetAbsolute(root: string, relPath: string): string {
  return join(root, ...relPath.split('/'))
}

export function toPosixPath(filePath: string): string {
  return filePath.split(sep).join('/')
}
