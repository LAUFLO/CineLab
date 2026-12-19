import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'

const DOWNLOAD_TTL_MS = 10 * 60_000

interface StoredDownload {
  filePath: string
  fileName: string
  expiresAt: number
}

const downloads = new Map<string, StoredDownload>()

function pruneDownloads(now: number): void {
  for (const [token, item] of downloads) {
    if (item.expiresAt <= now) downloads.delete(token)
  }
}

/**
 * 远端（移动 Web）触发的导出/下载：不弹桌面保存框，先落到 userData/mobile/downloads，
 * 返回一次性 token URL，由移动服务带鉴权流式下发。
 */
export function prepareRemoteDownload(
  fileName: string,
  bytes: Buffer | string
): { ok: true; path: string; fileName: string; downloadUrl: string } {
  const safeName =
    fileName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 160) ||
    'download.bin'
  const now = Date.now()
  pruneDownloads(now)
  const dir = join(app.getPath('userData'), 'mobile', 'downloads')
  mkdirSync(dir, { recursive: true })
  const token = randomBytes(18).toString('base64url')
  const filePath = join(dir, `${token}-${safeName}`)
  writeFileSync(filePath, bytes)
  downloads.set(token, { filePath, fileName: safeName, expiresAt: now + DOWNLOAD_TTL_MS })
  return {
    ok: true,
    path: safeName,
    fileName: safeName,
    downloadUrl: `/api/download/${token}`
  }
}

export function resolveRemoteDownload(
  token: string
): { filePath: string; fileName: string } | null {
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(token)) return null
  const item = downloads.get(token)
  if (!item) return null
  if (item.expiresAt <= Date.now()) {
    downloads.delete(token)
    return null
  }
  return { filePath: item.filePath, fileName: item.fileName }
}
