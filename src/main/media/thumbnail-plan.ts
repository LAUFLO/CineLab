import { createHash } from 'node:crypto'

const CACHE_VERSION = 'v2'

/**
 * 视频缩略图始终自动取片头 10%/最多 2s 的一帧，缓存键不再带原始 atSeconds，
 * 避免不同调用时间生成多份同图缓存；音频波形固定一张。
 */
export function thumbnailCacheKey(
  projectRoot: string,
  path: string,
  atSeconds: number,
  kind: 'video' | 'audio'
): string {
  const effective = kind === 'video' ? 'auto' : 'wave'
  return createHash('sha256')
    .update(
      `${CACHE_VERSION}|${projectRoot}|${path}|${effective}|${kind}|${
        kind === 'audio' ? atSeconds : ''
      }`
    )
    .digest('hex')
    .slice(0, 32)
}
