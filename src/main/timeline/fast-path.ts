import type { TimelineClip, TimelineDoc } from '@shared/timeline-schema'

/** 是否完全没有音频处理（默认值视为无） */
function hasAudioFx(clip: TimelineClip): boolean {
  const fx = clip.audioFx
  if (!fx) return false
  return (
    fx.denoise ||
    fx.enhanceVoice ||
    fx.loudness ||
    (fx.voiceEffect && fx.voiceEffect !== 'none')
  )
}

/**
 * 快速路径判定：只看“有片段的视频轨”，空的 V2/V1 不再阻止快速导出。
 * 只有一条非空视频轨、片段首尾相接、无任何画面效果/文字/关键帧/音频处理、
 * 无背景、轨道可见且未静音时，可直接交给 ffmpeg 拼接。
 */
export function canUseSimpleConcat(doc: TimelineDoc): TimelineClip[] | null {
  if (doc.background.type !== 'none') return null
  const trackById = new Map(doc.tracks.map((track) => [track.id, track]))
  const nonEmptyVideoTracks = doc.tracks.filter(
    (track) =>
      track.kind === 'video' && doc.clips.some((clip) => clip.trackId === track.id)
  )
  if (nonEmptyVideoTracks.length !== 1) return null
  const track = nonEmptyVideoTracks[0]
  if (!track.visible || track.muted) return null

  const clips = doc.clips
    .filter((clip) => clip.trackId === track.id)
    .sort((a, b) => a.startMs - b.startMs)
  if (clips.length === 0) return null

  let cursor = 0
  for (const clip of clips) {
    if (clip.kind !== 'video' || !clip.media) return null
    if (clip.startMs !== cursor) return null
    if (clip.transform || clip.crop || clip.filter) return null
    if (clip.opacity !== 1 || clip.blend !== 'normal') return null
    if (clip.speed !== 1 || clip.transitionIn) return null
    if (clip.text || clip.keys.length > 0) return null
    if (hasAudioFx(clip)) return null
    cursor += clip.durationMs
  }

  for (const clip of doc.clips) {
    if (clip.trackId === track.id) continue
    if (clip.kind !== 'audio') return null
    const clipTrack = trackById.get(clip.trackId)
    if (clipTrack?.kind !== 'audio') return null
    const effectivelyMuted = clip.muted || clipTrack.muted
    if (!effectivelyMuted) return null
  }

  return clips
}
