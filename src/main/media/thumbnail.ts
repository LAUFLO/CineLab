import { app } from 'electron'
import { promises as fs } from 'node:fs'
import { extname, join } from 'node:path'
import { probeMedia, runFfmpeg } from './ffmpeg'
import { resolveMediaPath } from './paths'
import { thumbnailCacheKey } from './thumbnail-plan'

const memory = new Map<string, string>()
const MAX_MEMORY_ENTRIES = 200
const pending = new Map<string, Promise<string | null>>()
const queue: (() => void)[] = []
const MAX_CONCURRENT = 2
const THUMB_WIDTH = 640
let running = 0

function memoryGet(key: string): string | undefined {
  const hit = memory.get(key)
  if (hit === undefined) return undefined
  memory.delete(key)
  memory.set(key, hit)
  return hit
}

function memorySet(key: string, value: string): void {
  if (memory.has(key)) memory.delete(key)
  memory.set(key, value)
  while (memory.size > MAX_MEMORY_ENTRIES) {
    const oldest = memory.keys().next().value
    if (oldest === undefined) break
    memory.delete(oldest)
  }
}

function cacheDir(): string {
  return join(app.getPath('userData'), 'thumb-cache')
}

function acquire(): Promise<void> {
  if (running < MAX_CONCURRENT) {
    running++
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    queue.push(() => {
      running++
      resolve()
    })
  })
}

function release(): void {
  running--
  const next = queue.shift()
  if (next) next()
}

async function toDataUrl(file: string): Promise<string> {
  const data = await fs.readFile(file)
  const mime =
    extname(file).toLowerCase() === '.jpg' ? 'image/jpeg' : 'image/png'
  return `data:${mime};base64,${data.toString('base64')}`
}

/**
 * 视频首帧或音频波形缩略图。
 * 磁盘缓存 + 内存缓存 + 最多 2 个 ffmpeg 并发。
 */
export async function mediaThumbnail(
  projectRoot: string,
  path: string,
  atSeconds = 0.1,
  kind: 'video' | 'audio' = 'video',
  remoteInput?: { url: string; authorization: string } | null
): Promise<string | null> {
  const key = thumbnailCacheKey(projectRoot, path, atSeconds, kind)
  const memoryHit = memoryGet(key)
  if (memoryHit) return memoryHit

  const cachedFile = join(
    cacheDir(),
    `${key}.${kind === 'audio' ? 'png' : 'jpg'}`
  )
  try {
    const url = await toDataUrl(cachedFile)
    memorySet(key, url)
    return url
  } catch {
    // 缓存未命中
  }

  const inFlight = pending.get(key)
  if (inFlight) return inFlight

  const task = (async (): Promise<string | null> => {
    await acquire()
    try {
      let input: string
      let headers: string | undefined
      try {
        input = await resolveMediaPath(projectRoot, path)
      } catch (error) {
        // 本地无文件（远程视频不预取）时改直读服务器地址抽帧
        if (!remoteInput) throw error
        input = remoteInput.url
        headers = `Authorization: Bearer ${remoteInput.authorization}\r\n`
      }
      const ext = kind === 'audio' ? 'png' : 'jpg'
      const out = join(app.getPath('temp'), `cinelab-thumb-${key}.${ext}`)
      await fs.mkdir(cacheDir(), { recursive: true })

      if (kind === 'audio') {
        await runFfmpeg([
          '-y',
          ...(headers ? ['-headers', headers] : []),
          '-i',
          input,
          '-filter_complex',
          'showwavespic=s=320x90:colors=#8b8b90',
          '-frames:v',
          '1',
          '-update',
          '1',
          out
        ])
      } else {
        let at = Math.max(0, atSeconds)
        try {
          const probe = await probeMedia(input, headers)
          if (probe.duration && probe.duration > 1) {
            // 避开开头的黑场，取片头 10%，最多 2 秒
            at = Math.min(probe.duration * 0.1, 2)
          }
        } catch {
          // 探测失败时沿用传入时间点
        }
        await runFfmpeg([
          '-y',
          ...(headers ? ['-headers', headers] : []),
          '-ss',
          at.toFixed(2),
          '-i',
          input,
          '-frames:v',
          '1',
          '-vf',
          `scale=${THUMB_WIDTH}:-2`,
          '-q:v',
          '3',
          '-update',
          '1',
          out
        ])
      }

      const url = await toDataUrl(out)
      await fs.copyFile(out, cachedFile).catch(() => undefined)
      memorySet(key, url)
      await fs.rm(out, { force: true }).catch(() => undefined)
      return url
    } catch {
      return null
    } finally {
      release()
      pending.delete(key)
    }
  })()

  pending.set(key, task)
  return task
}
