import i18n from '../../i18n'
import { useUIStore } from '../../stores/ui'

const ft = i18n.getFixedT(null, 'common') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

/**
 * 画布上的播放名额管理。
 * - 视频：素材节点与剪辑室 canvas 预览共享 4 个名额，超出时暂停最早播放的。
 * - 音频：全局最多 1 个出声源，新的出声自动暂停上一个。
 */

const MAX_VIDEO_PLAYING = 4
const MAX_AUDIO_PLAYING = 1

const activeVideo = new Map<string, () => void>()
const activeAudio = new Map<string, () => void>()

function acquire(
  pool: Map<string, () => void>,
  limit: number,
  id: string,
  pause: () => void,
  message: string
): void {
  if (pool.has(id)) return

  while (pool.size >= limit) {
    const oldest = pool.entries().next().value as
      | [string, () => void]
      | undefined
    if (!oldest) break
    const [oldestId, oldestPause] = oldest
    pool.delete(oldestId)
    try {
      oldestPause()
    } catch {
      // 组件可能已卸载，忽略
    }
    useUIStore.getState().showToast(message)
  }

  pool.set(id, pause)
}

export function acquireVideoPlayback(id: string, pause: () => void): void {
  acquire(
    activeVideo,
    MAX_VIDEO_PLAYING,
    id,
    pause,
    ft('feedback.videoPlaybackLimit', { limit: MAX_VIDEO_PLAYING })
  )
}

export function releaseVideoPlayback(id: string): void {
  activeVideo.delete(id)
}

export function acquireAudioPlayback(id: string, pause: () => void): void {
  acquire(
    activeAudio,
    MAX_AUDIO_PLAYING,
    id,
    pause,
    ft('feedback.audioPlaybackLimit')
  )
}

export function releaseAudioPlayback(id: string): void {
  activeAudio.delete(id)
}

/** 导出等重任务前暂停画布上所有视频/音频播放 */
export function pauseAllPlayback(): void {
  for (const pause of activeVideo.values()) {
    try {
      pause()
    } catch {
      // 组件可能已卸载
    }
  }
  activeVideo.clear()
  for (const pause of activeAudio.values()) {
    try {
      pause()
    } catch {
      // 组件可能已卸载
    }
  }
  activeAudio.clear()
}
