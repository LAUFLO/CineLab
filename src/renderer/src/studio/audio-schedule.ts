import type { TimelineClip, TimelineDoc } from '@shared/timeline-schema'

export const AUDIO_LOOKAHEAD_MS = 5000

export interface AudioScheduleItem {
  clip: TimelineClip
  /** 在时间线中的片段区间 */
  startMs: number
  endMs: number
}

/** 计算某时刻片段是否在窗口内、是否可发声（muted 只作用于音频） */
export function buildAudioSchedule(
  doc: TimelineDoc,
  fromMs: number,
  toMs: number = fromMs + AUDIO_LOOKAHEAD_MS
): AudioScheduleItem[] {
  const trackById = new Map(doc.tracks.map((track) => [track.id, track]))
  const result: AudioScheduleItem[] = []
  const start = Math.max(0, fromMs)
  const end = Math.max(start, toMs)
  for (const clip of doc.clips) {
    if (clip.kind !== 'audio' && clip.kind !== 'video') continue
    if (!clip.media || clip.muted) continue
    const track = trackById.get(clip.trackId)
    if (!track || track.muted) continue
    if (track.kind !== 'audio' && track.kind !== 'video') continue
    const clipStart = clip.startMs
    const clipEnd = clip.startMs + clip.durationMs
    if (clipEnd <= start || clipStart >= end) continue
    result.push({ clip, startMs: clipStart, endMs: clipEnd })
  }
  return result
}

/** 片段在 timelineMs 的增益：音量关键帧 × 淡入淡出包络（0–4） */
export function timelineGainAt(
  clip: TimelineClip,
  timelineMs: number,
  evaluatedVolume: number
): number {
  if (timelineMs < clip.startMs || timelineMs >= clip.startMs + clip.durationMs) return 0
  const local = timelineMs - clip.startMs
  const duration = Math.max(1, clip.durationMs)
  let envelope = 1
  const fadeIn = Math.min(Math.max(0, clip.fadeInMs), duration)
  const fadeOut = Math.min(Math.max(0, clip.fadeOutMs), duration)
  if (fadeIn > 0 && local < fadeIn) envelope = Math.min(envelope, local / fadeIn)
  const remaining = duration - local
  if (fadeOut > 0 && remaining < fadeOut) envelope = Math.min(envelope, remaining / fadeOut)
  return Math.min(4, Math.max(0, evaluatedVolume * envelope))
}

/** 片段内源时间（秒），按变速换算 */
export function sourceSecondsAt(clip: TimelineClip, timelineMs: number): number {
  const rate = Math.max(0.25, Math.min(4, clip.speed || 1))
  return Math.max(
    0,
    clip.sourceStartMs / 1000 + ((timelineMs - clip.startMs) / 1000) * rate
  )
}
