import { clipEnd } from '@shared/timeline-schema'
import { createClip } from '@shared/timeline-schema'
import { useTimelineStore } from '../stores/timeline'
import { useUIStore } from '../stores/ui'
import i18n from '../i18n'

const at = i18n.getFixedT(null, 'studio') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

let freezing = false

/**
 * 在播放头位置插入 2 秒定格帧（桌面快捷键与移动端工具共用）。
 * 视频片段通过主进程抽帧为图片素材，图片片段直接复制引用。
 */
export async function freezeFrameAtPlayhead(): Promise<void> {
  if (freezing) return
  const state = useTimelineStore.getState()
  const doc = state.doc
  if (!doc) return
  const showToast = useUIStore.getState().showToast
  const playhead = state.playheadMs
  const trackById = new Map(doc.tracks.map((track) => [track.id, track]))
  const candidates = doc.clips.filter(
    (clip) =>
      clip.startMs < playhead &&
      clipEnd(clip) > playhead &&
      trackById.get(clip.trackId)?.locked !== true &&
      (clip.kind === 'video' || clip.kind === 'image') &&
      clip.media
  )
  const source =
    candidates.find((clip) => state.selectedIds.includes(clip.id)) ??
    candidates[0]
  if (!source?.media) {
    showToast(at('timeline.freezeMovePlayhead'), 'error')
    return
  }
  if (source.media.scope === 'global') {
    showToast(at('timeline.freezeProjectOnly'), 'error')
    return
  }

  const atMs = Math.min(
    clipEnd(source) - 1,
    Math.max(source.startMs + 1, playhead)
  )

  freezing = true
  try {
    let media = source.media
    if (source.kind === 'video') {
      const seconds =
        (source.sourceStartMs + (atMs - source.startMs) * source.speed) / 1000
      const result = await window.api.media.extractFrame({
        path: source.media.path,
        mode: 'current',
        time: seconds
      })
      media = {
        path: result.asset.path,
        kind: 'image',
        scope: 'project'
      }
    }

    const clip = createClip({
      trackId: source.trackId,
      kind: 'image',
      name: at('titles.freezeFrame'),
      startMs: atMs,
      durationMs: 2000,
      media
    })
    const latest = useTimelineStore.getState()
    latest.dispatch({
      op: 'addClipsInSequence',
      clips: [clip],
      trackId: source.trackId,
      atMs,
      mode: 'insert'
    })
    latest.select([clip.id])
    showToast(at('timeline.freezeInserted'))
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), 'error')
  } finally {
    freezing = false
  }
}
