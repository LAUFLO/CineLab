import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { probeMedia, runFfmpeg } from './ffmpeg'
import { resolveMediaPath } from './paths'

const pending = new Map<string, Promise<string | null>>()
const queue: (() => void)[] = []
const MAX_CONCURRENT = 2
let running = 0

function acquire(): Promise<void> {
  if (running < MAX_CONCURRENT) {
    running += 1
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    queue.push(() => {
      running += 1
      resolve()
    })
  })
}

function release(): void {
  running -= 1
  const next = queue.shift()
  if (next) next()
}

/**
 * 540p 预览代理，按源文件大小和修改时间做缓存键。
 * 返回项目内相对路径，可直接走 cinelab-asset://。
 * 同素材 pending 去重，最多 2 个 ffmpeg 并发；低清素材直接返回 null 用原文件。
 */
export async function ensureProxy(
  projectRoot: string,
  path: string
): Promise<string | null> {
  const key = `${projectRoot}|${path}`
  const existing = pending.get(key)
  if (existing) return existing

  const task = (async (): Promise<string | null> => {
    await acquire()
    try {
      const absolute = await resolveMediaPath(projectRoot, path)
      const stat = await fs.stat(absolute)
      const hash = createHash('sha256')
        .update(`${absolute}|${stat.size}|${stat.mtimeMs}`)
        .digest('hex')
        .slice(0, 24)

      const dir = join(projectRoot, '.cache', 'proxy')
      const target = join(dir, `${hash}.mp4`)
      const relative = `.cache/proxy/${hash}.mp4`

      try {
        await fs.access(target)
        return relative
      } catch {
        // 需要生成
      }

      const probe = await probeMedia(absolute).catch(() => null)
      if (probe?.height && probe.height <= 540) return null

      await fs.mkdir(dir, { recursive: true })
      await runFfmpeg([
        '-y',
        '-i',
        absolute,
        '-vf',
        'scale=-2:540',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '28',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-movflags',
        '+faststart',
        target
      ])
      return relative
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
