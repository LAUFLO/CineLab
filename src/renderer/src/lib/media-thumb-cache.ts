const MAX_ENTRIES = 200
const memory = new Map<string, string | null>()
const inflight = new Map<string, Promise<string | null>>()

export interface ThumbnailRequest {
  kind: 'video' | 'audio' | 'image'
  path: string
  scope: 'project' | 'global'
  /** seconds，默认 0.1（主进程对长视频自动取 10%/2s 处） */
  atSeconds?: number
}

function cacheKey(request: ThumbnailRequest): string {
  return `${request.scope}:${request.path}:${request.kind}:${request.atSeconds ?? 0.1}`
}

function remember(key: string, value: string | null): void {
  if (memory.has(key)) memory.delete(key)
  memory.set(key, value)
  while (memory.size > MAX_ENTRIES) {
    const oldest = memory.keys().next().value
    if (oldest === undefined) break
    memory.delete(oldest)
  }
}

/** 视频/音频缩略图共享缓存与并发去重，避免片段与素材池重复抽帧 */
export function getMediaThumbnail(request: ThumbnailRequest): Promise<string | null> {
  if (request.kind === 'image') return Promise.resolve(null)
  const key = cacheKey(request)
  if (memory.has(key)) return Promise.resolve(memory.get(key) ?? null)
  const pending = inflight.get(key)
  if (pending) return pending
  const task = window.api.media
    .thumbnail(request.path, request.atSeconds ?? 0.1, request.kind)
    .then((url) => {
      remember(key, url ?? null)
      return url ?? null
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(key)
    })
  inflight.set(key, task)
  return task
}

