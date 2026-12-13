import { BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { AssetSyncState } from '@shared/team-schema'
import * as teamClient from './client'
import { getSession } from './store'
import {
  PENDING_UPLOADS_FILE,
  collectAssetPaths,
  localAssetAbsolute,
  localAssetExists
} from './workspace'

export interface ActiveWorkspace {
  serverId: string
  baseUrl: string
  token: string
  projectId: string
  root: string
}

interface PendingItem {
  path: string
  size: number
  attempts: number
  lastTryAt: number
}

const MAX_ATTEMPTS = 5
const MAX_CONCURRENT = 2

let active: ActiveWorkspace | null = null
let generation = 0
const queue = new Map<string, PendingItem>()
let inFlight = 0
let pumping = false
let retryTimer: ReturnType<typeof setTimeout> | null = null
let completedSinceBroadcast: string[] = []

function isFailed(item: PendingItem): boolean {
  return item.attempts >= MAX_ATTEMPTS
}

/** 每次请求前从会话存储读最新 token（服务端重启/重新登录后旧 token 失效时自动切换）。 */
async function freshToken(ws: ActiveWorkspace): Promise<string> {
  try {
    const session = await getSession(ws.serverId)
    if (session?.token) {
      ws.token = session.token
      return session.token
    }
  } catch {
    // 读取失败时沿用已缓存 token
  }
  return ws.token
}

function broadcast(): void {
  const state: AssetSyncState = {
    pending: [...queue.keys()],
    failed: [...queue.values()].filter(isFailed).map((item) => item.path),
    cached: completedSinceBroadcast
  }
  completedSinceBroadcast = []
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    win.webContents.send('team:asset-sync-state', state)
  }
}

async function persistQueue(): Promise<void> {
  if (!active) return
  const file = join(active.root, PENDING_UPLOADS_FILE)
  const items = [...queue.values()]
  const tmp = `${file}.${process.pid}.tmp`
  try {
    await fs.writeFile(tmp, `${JSON.stringify(items, null, 2)}\n`, 'utf8')
    await fs.rename(tmp, file)
  } catch {
    // 队列文件写失败不打断上传主流程；下次状态变化会重写
  }
}

async function loadQueue(): Promise<void> {
  queue.clear()
  if (!active) return
  try {
    const raw = await fs.readFile(
      join(active.root, PENDING_UPLOADS_FILE),
      'utf8'
    )
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (!entry || typeof entry !== 'object') continue
        const item = entry as Partial<PendingItem>
        if (typeof item.path !== 'string' || !item.path) continue
        queue.set(item.path, {
          path: item.path,
          size: typeof item.size === 'number' ? item.size : 0,
          attempts: typeof item.attempts === 'number' ? item.attempts : 0,
          lastTryAt: typeof item.lastTryAt === 'number' ? item.lastTryAt : 0
        })
      }
    }
  } catch {
    // 无持久化队列文件是常态
  }
}

function scheduleRetry(delayMs: number): void {
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = setTimeout(() => {
    retryTimer = null
    void pump()
  }, delayMs)
}

async function uploadItem(gen: number, item: PendingItem): Promise<void> {
  const ws = active
  if (!ws) return
  inFlight += 1
  try {
    const absolute = localAssetAbsolute(ws.root, item.path)
    const stat = await fs.stat(absolute)
    await teamClient.uploadProjectAsset(
      ws.baseUrl,
      await freshToken(ws),
      ws.projectId,
      item.path,
      absolute,
      stat.size
    )
    if (gen !== generation) return
    queue.delete(item.path)
    completedSinceBroadcast.push(item.path)
    void persistQueue()
    broadcast()
  } catch (error) {
    if (gen !== generation) return
    item.attempts += 1
    item.lastTryAt = Date.now()
    console.warn(
      `[team-asset] upload failed ${item.path} (${item.attempts}/${MAX_ATTEMPTS})`,
      error
    )
    void persistQueue()
    broadcast()
    if (!isFailed(item)) {
      scheduleRetry(Math.min(30_000, 2_000 * 2 ** (item.attempts - 1)))
    }
  } finally {
    inFlight -= 1
    if (gen === generation) void pump()
  }
}

async function pump(): Promise<void> {
  if (pumping || !active) return
  pumping = true
  const gen = generation
  try {
    while (active && gen === generation && inFlight < MAX_CONCURRENT) {
      const next = [...queue.values()].find(
        (item) =>
          !isFailed(item) &&
          Date.now() - item.lastTryAt >=
            Math.min(30_000, 2_000 * 2 ** Math.max(0, item.attempts - 1))
      )
      if (!next) break
      void uploadItem(gen, next)
      // 等待在途任务推进槽位；uploadItem 完成时会再次 pump 补位
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  } finally {
    pumping = false
  }
}

/** 打开远程项目时绑定工作区并启动回传泵（先恢复持久化队列）。 */
export async function attachWorkspace(info: ActiveWorkspace): Promise<void> {
  generation += 1
  active = info
  inFlight = 0
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
  await loadQueue()
  broadcast()
  void pump()
}

/** 关闭远程项目时停泵；后续 ingest 登记将因 active 为空而直过。 */
export function detachWorkspace(): void {
  generation += 1
  active = null
  queue.clear()
  inFlight = 0
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
}

export function getActiveWorkspace(): ActiveWorkspace | null {
  return active
}

export function pendingUploadPaths(): string[] {
  return [...queue.keys()]
}

/**
 * 登记待上传资产（ingest 落盘后调用）：仅当写入目录就是当前远程投影根时生效，
 * 本地项目 / 全局资产库写入天然跳过。文件不存在时忽略。
 */
export async function maybeEnqueueUpload(
  projectRoot: string,
  relPath: string
): Promise<void> {
  if (!active || active.root !== projectRoot) return
  if (queue.has(relPath)) return
  const absolute = localAssetAbsolute(active.root, relPath)
  let size: number
  try {
    size = (await fs.stat(absolute)).size
  } catch {
    return
  }
  queue.set(relPath, { path: relPath, size, attempts: 0, lastTryAt: 0 })
  void persistQueue()
  broadcast()
  void pump()
}

/** 手动重试：失败项清零次数并重新泵送。 */
export function retryAllUploads(): void {
  for (const item of queue.values()) {
    item.attempts = 0
    item.lastTryAt = 0
  }
  broadcast()
  void pump()
}

/**
 * 打开项目时对账：画布引用的资产中本地有、服务器清单没有的进入回传队列。
 * 服务器清单拉取失败（离线）时跳过对账，仅靠持久化队列续传。
 */
export async function reconcileCanvasAssets(canvas: unknown): Promise<void> {
  if (!active) return
  const ws = active
  let manifest: Set<string> | null = null
  try {
    manifest = new Set(
      await teamClient.fetchAssetManifest(
        ws.baseUrl,
        await freshToken(ws),
        ws.projectId
      )
    )
  } catch {
    manifest = null
  }
  const referenced = collectAssetPaths(canvas)
  for (const relPath of referenced) {
    if (manifest?.has(relPath)) continue
    if (await localAssetExists(ws.root, relPath)) {
      await maybeEnqueueUpload(ws.root, relPath)
    }
  }
}

/** 远程资产的直连输入（URL + Bearer），供本地无文件时 ffmpeg 直读抽帧。 */
export async function remoteAssetInput(
  relPath: string
): Promise<{ url: string; authorization: string } | null> {
  const ws = active
  if (!ws || !relPath.startsWith('assets/')) return null
  const token = await freshToken(ws)
  return {
    url: `${ws.baseUrl.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(ws.projectId)}/${teamClient.encodedAssetPath(relPath)}`,
    authorization: token
  }
}

function isPrefetchable(relPath: string): boolean {
  return (
    relPath.startsWith('assets/img/') ||
    relPath.startsWith('assets/thumb/') ||
    relPath.startsWith('assets/aud/')
  )
}

/** 后台预取小文件（图片/缩略图/音频）到投影；视频走服务器 Range 直连播放。 */
export async function prefetchAssets(relPaths: string[]): Promise<void> {
  const ws = active
  if (!ws) return
  const targets = relPaths.filter((relPath) => isPrefetchable(relPath))
  let cursor = 0
  const worker = async (): Promise<void> => {
    while (cursor < targets.length) {
      if (!active || active !== ws) return
      const relPath = targets[cursor]
      cursor += 1
      if (await localAssetExists(ws.root, relPath)) continue
      const dest = localAssetAbsolute(ws.root, relPath)
      try {
        const ok = await teamClient.downloadProjectAssetToFile(
          ws.baseUrl,
          await freshToken(ws),
          ws.projectId,
          relPath,
          dest
        )
        if (ok) {
          completedSinceBroadcast.push(relPath)
          broadcast()
        }
      } catch {
        // 预取失败静默：渲染层走 HTTP 直连兜底
      }
    }
  }
  await Promise.all([worker(), worker()])
}

/** 本地操作（剪辑/拉片/导出）前把任意结构引用的资产补下载齐全。 */
export async function ensureAssetsLocal(source: unknown): Promise<void> {
  const ws = active
  if (!ws) return
  const relPaths = collectAssetPaths(source)
  const missing = relPaths.filter((relPath) => relPath.startsWith('assets/'))
  let cursor = 0
  const worker = async (): Promise<void> => {
    while (cursor < missing.length) {
      if (!active || active !== ws) return
      const relPath = missing[cursor]
      cursor += 1
      if (await localAssetExists(ws.root, relPath)) continue
      try {
        const ok = await teamClient.downloadProjectAssetToFile(
          ws.baseUrl,
          await freshToken(ws),
          ws.projectId,
          relPath,
          localAssetAbsolute(ws.root, relPath)
        )
        if (ok) {
          completedSinceBroadcast.push(relPath)
          broadcast()
        }
      } catch {
        // 单个文件下载失败由后续本地操作自然报错
      }
    }
  }
  await Promise.all([worker(), worker()])
}
