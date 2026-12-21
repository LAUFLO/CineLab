import type { TimelineClip, TimelineDoc, TimelineTrack } from './timeline-schema'

export interface TimelineIndex {
  tracks: TimelineTrack[]
  visibleTracks: TimelineTrack[]
  clipsByTrack: Map<string, TimelineClip[]>
  previousByClipId: Map<string, TimelineClip>
  durationMs: number
}

/**
 * 一次构建时间线渲染/交互索引：每轨按 startMs 排序、预计算转场前驱与总时长。
 * 同一份 doc 引用可反复复用，避免渲染/导出每帧全量 filter + sort。
 */
export function buildTimelineIndex(doc: TimelineDoc): TimelineIndex {
  const clipsByTrack = new Map<string, TimelineClip[]>()
  for (const track of doc.tracks) clipsByTrack.set(track.id, [])
  let durationMs = 0
  for (const clip of doc.clips) {
    const list = clipsByTrack.get(clip.trackId)
    if (list) list.push(clip)
    durationMs = Math.max(durationMs, clip.startMs + clip.durationMs)
  }
  for (const list of clipsByTrack.values()) {
    list.sort((a, b) => a.startMs - b.startMs)
  }

  const previousByClipId = new Map<string, TimelineClip>()
  for (const clip of doc.clips) {
    if (!clip.transitionIn) continue
    const list = clipsByTrack.get(clip.trackId)
    if (!list) continue
    let best: TimelineClip | null = null
    let bestEnd = Number.NEGATIVE_INFINITY
    for (const candidate of list) {
      if (candidate.id === clip.id) continue
      if (candidate.startMs >= clip.startMs) break
      const end = candidate.startMs + candidate.durationMs
      if (Math.abs(end - clip.startMs) <= 2 && end > bestEnd) {
        best = candidate
        bestEnd = end
      }
    }
    if (best) previousByClipId.set(clip.id, best)
  }

  return {
    tracks: doc.tracks,
    visibleTracks: doc.tracks.filter((track) => track.visible && track.kind !== 'audio').reverse(),
    clipsByTrack,
    previousByClipId,
    durationMs
  }
}

/** 返回某一时刻活跃片段；片段按 startMs 升序 */
export function findActiveClips(
  sortedClips: readonly TimelineClip[],
  timeMs: number
): TimelineClip[] {
  if (sortedClips.length === 0) return []
  let low = 0
  let high = sortedClips.length - 1
  let lastStartable = -1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (sortedClips[mid].startMs <= timeMs) {
      lastStartable = mid
      low = mid + 1
    } else {
      high = mid - 1
    }
  }
  if (lastStartable < 0) return []
  const result: TimelineClip[] = []
  for (let index = lastStartable; index >= 0; index -= 1) {
    const clip = sortedClips[index]
    if (clip.startMs <= timeMs && clip.startMs + clip.durationMs > timeMs) {
      result.push(clip)
    }
  }
  result.reverse()
  return result
}

