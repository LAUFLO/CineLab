import { sharedT } from './i18n'
import type { TimelineCommand } from './timeline-commands'
import type { TimeRange } from './timeline-edit'
import { docDurationMs, formatTimecode } from './timeline-layout'
import {
  clipEnd,
  mainTrackId,
  newMarkerId,
  type TimelineClip,
  type TimelineDoc
} from './timeline-schema'

const st = (
  key: string,
  params: Record<string, unknown> | undefined,
  fallback: string
): string => sharedT('studio', key, params, fallback)

export interface TimelinePlan {
  title: string
  summary: string
  commands: TimelineCommand[]
  warnings: string[]
  /** 计划删除的总时长，便于 UI 显示影响 */
  removedMs: number
  /** 实际参与处理的区间数量 */
  rangeCount: number
}

export interface RemoveSilenceOptions {  /** 静音两端保留的缓冲，避免切掉呼吸声 */
  paddingMs?: number
  /** 短于该值的区间不处理 */
  minDurationMs?: number
  /** 是否闭合空隙，默认 true */
  ripple?: boolean
  /** 限定轨道；不传时处理全部未锁定轨道 */
  trackIds?: string[]
}

function mergeTimeRanges(ranges: TimeRange[]): TimeRange[] {
  const sorted = [...ranges].sort((a, b) => a.startMs - b.startMs)
  const merged: TimeRange[] = []

  for (const range of sorted) {
    const last = merged[merged.length - 1]
    if (last && range.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, range.endMs)
    } else {
      merged.push({ ...range })
    }
  }

  return merged
}

/**
 * 把检测到的静音区间转成一条可撤销的时间线计划。
 * 输入区间使用时间线绝对毫秒；计划只生成命令，不修改文档。
 */
export function buildRemoveSilencePlan(
  doc: TimelineDoc,
  ranges: TimeRange[],
  options: RemoveSilenceOptions = {}
): TimelinePlan {
  const paddingMs = Math.max(0, Math.round(options.paddingMs ?? 120))
  const minDurationMs = Math.max(0, Math.round(options.minDurationMs ?? 400))
  const totalMs = Math.max(0, docDurationMs(doc))
  const adjusted: TimeRange[] = []

  for (const range of ranges) {
    const rawStart = Math.min(range.startMs, range.endMs)
    const rawEnd = Math.max(range.startMs, range.endMs)
    const startMs = Math.max(
      0,
      Math.min(totalMs, Math.round(rawStart) + paddingMs)
    )
    const endMs = Math.max(
      0,
      Math.min(totalMs, Math.round(rawEnd) - paddingMs)
    )
    if (endMs - startMs < minDurationMs) continue
    adjusted.push({ startMs, endMs })
  }

  const merged = mergeTimeRanges(adjusted)
  const warnings: string[] = []
  const locked = doc.tracks
    .filter((track) => track.locked)
    .map((track) => track.name)
  if (locked.length > 0) {
    warnings.push(st('timelinePlan.skippedLockedTracks', { tracks: locked.join('、') }, `已跳过锁定轨道：${locked.join('、')}`))
  }

  if (merged.length === 0) {
    return {
      title: st('timelinePlan.removeSilenceTitle', undefined, '删静音'),
      summary: st('timelinePlan.noSilence', undefined, '没有检测到可删除的静音区间'),
      commands: [],
      warnings,
      removedMs: 0,
      rangeCount: 0
    }
  }

  const removedMs = merged.reduce(
    (sum, range) => sum + (range.endMs - range.startMs),
    0
  )
  const afterMs = Math.max(0, totalMs - removedMs)
  const fps = doc.video.fps

  return {
    title: st('timelinePlan.removeSilenceTitle', undefined, '删静音'),
    summary: st(
      'timelinePlan.removeSilenceSummary',
      {
        count: merged.length,
        seconds: (removedMs / 1000).toFixed(1),
        from: formatTimecode(totalMs, fps),
        to: formatTimecode(afterMs, fps)
      },
      `将删除 ${merged.length} 段静音，共 ${(removedMs / 1000).toFixed(1)} 秒，时长 ${formatTimecode(totalMs, fps)} → ${formatTimecode(afterMs, fps)}`
    ),
    commands: [
      {
        op: 'removeRanges',
        ranges: merged,
        ripple: options.ripple ?? true,
        trackIds: options.trackIds
      }
    ],
    warnings,
    removedMs,
    rangeCount: merged.length
  }
}

function emptyPlan(
  title: string,
  summary: string,
  warnings: string[] = []
): TimelinePlan {
  return {
    title,
    summary,
    commands: [],
    warnings,
    removedMs: 0,
    rangeCount: 0
  }
}

function uniqueSorted(points: number[]): number[] {
  return [...new Set(points.map((point) => Math.round(point)))]
    .filter((point) => Number.isFinite(point))
    .sort((a, b) => a - b)
}

export interface SplitByShotsOptions {
  /** 两个镜头之间的最小间隔 */
  minShotMs?: number
  /** 片段首尾不切的缓冲 */
  edgePaddingMs?: number
}

/** 把镜头切点转成对单个视频片段的切分计划 */
export function buildSplitByShotsPlan(
  doc: TimelineDoc,
  clipId: string,
  cutPointsMs: number[],
  options: SplitByShotsOptions = {}
): TimelinePlan {
  const clip = doc.clips.find((item) => item.id === clipId)
  if (!clip) return emptyPlan(st('timelinePlan.splitByShotsTitle', undefined, '按镜头切分'), st('timelinePlan.clipNotFound', undefined, '找不到要切分的片段'))

  const minShotMs = Math.max(0, Math.round(options.minShotMs ?? 500))
  const edgePaddingMs = Math.max(0, Math.round(options.edgePaddingMs ?? 100))
  const startMs = clip.startMs
  const endMs = clipEnd(clip)
  const candidates = uniqueSorted(cutPointsMs).filter(
    (point) =>
      point > startMs + edgePaddingMs && point < endMs - edgePaddingMs
  )

  const kept: number[] = []
  for (const point of candidates) {
    const last = kept[kept.length - 1]
    if (last !== undefined && point - last < minShotMs) continue
    kept.push(point)
  }
  if (kept.length > 0 && endMs - kept[kept.length - 1] < minShotMs) kept.pop()

  if (kept.length === 0) {
    return emptyPlan(st('timelinePlan.splitByShotsTitle', undefined, '按镜头切分'), st('timelinePlan.noShotCuts', undefined, '没有检测到可用的镜头切点'))
  }

  const commands: TimelineCommand[] = [...kept]
    .reverse()
    .map((atMs) => ({ op: 'splitClips', clipIds: [clip.id], atMs }))

  return {
    title: st('timelinePlan.splitByShotsTitle', undefined, '按镜头切分'),
    summary: st(
      'timelinePlan.splitByShotsSummary',
      { count: kept.length, name: clip.name || '视频', generated: kept.length + 1 },
      `将在 ${kept.length} 个镜头切点切分「${clip.name || '视频'}」，生成 ${kept.length + 1} 段`
    ),
    commands,
    warnings: [],
    removedMs: 0,
    rangeCount: kept.length
  }
}

export interface BeatMarkerOptions {
  label?: string
  color?: string
}

/** 把节拍点转成时间线标记 */
export function buildBeatMarkerPlan(
  doc: TimelineDoc,
  beatPointsMs: number[],
  options: BeatMarkerOptions = {}
): TimelinePlan {
  const totalMs = Math.max(0, docDurationMs(doc))
  const points = uniqueSorted(beatPointsMs).filter(
    (point) => point >= 0 && point <= totalMs
  )
  if (points.length === 0) {
    return emptyPlan(st('timelinePlan.beatMarkersTitle', undefined, '节拍标记'), st('timelinePlan.noBeats', undefined, '没有检测到节拍'))
  }

  const room = Math.max(0, 500 - doc.markers.length)
  if (room === 0) {
    return emptyPlan(st('timelinePlan.beatMarkersTitle', undefined, '节拍标记'), st('timelinePlan.markerLimit', undefined, '标记已达上限 500 个'))
  }

  const limited = points.slice(0, room)
  const warnings =
    limited.length < points.length
      ? [st('timelinePlan.markerLimitKept', { count: limited.length }, `标记上限 500 个，已保留前 ${limited.length} 个节拍`)]
      : []
  const commands: TimelineCommand[] = limited.map((atMs) => ({
    op: 'addMarker',
    marker: {
      id: newMarkerId(),
      atMs,
      label: options.label ?? '节拍',
      color: options.color ?? '#7bd88f'
    }
  }))

  return {
    title: st('timelinePlan.beatMarkersTitle', undefined, '节拍标记'),
    summary: st('timelinePlan.beatMarkersSummary', { count: limited.length }, `将写入 ${limited.length} 个节拍标记`),
    commands,
    warnings,
    removedMs: 0,
    rangeCount: limited.length
  }
}

export interface BeatSplitOptions {
  trackId?: string
  minGapMs?: number
}

/** 把节拍点转成主轨切分计划 */
export function buildBeatSplitPlan(
  doc: TimelineDoc,
  beatPointsMs: number[],
  options: BeatSplitOptions = {}
): TimelinePlan {
  const trackId = options.trackId ?? mainTrackId(doc)
  if (!trackId) return emptyPlan(st('timelinePlan.beatSplitTitle', undefined, '节拍切分'), st('timelinePlan.noMainTrack', undefined, '找不到主轨'))
  const track = doc.tracks.find((item) => item.id === trackId)
  if (!track) return emptyPlan(st('timelinePlan.beatSplitTitle', undefined, '节拍切分'), st('timelinePlan.trackNotFound', undefined, '找不到目标轨道'))
  if (track.locked) return emptyPlan(st('timelinePlan.beatSplitTitle', undefined, '节拍切分'), st('timelinePlan.trackLocked', undefined, '目标轨道已锁定'))

  const minGapMs = Math.max(0, Math.round(options.minGapMs ?? 250))
  const clips = doc.clips.filter((clip) => clip.trackId === trackId)
  const candidates = uniqueSorted(beatPointsMs).filter((point) =>
    clips.some((clip) => point > clip.startMs && point < clipEnd(clip))
  )

  const kept: number[] = []
  for (const point of candidates) {
    const last = kept[kept.length - 1]
    if (last !== undefined && point - last < minGapMs) continue
    kept.push(point)
  }

  if (kept.length === 0) {
    return emptyPlan(st('timelinePlan.beatSplitTitle', undefined, '节拍切分'), st('timelinePlan.noBeatCuts', undefined, '没有检测到可用的节拍切点'))
  }

  const commands: TimelineCommand[] = [...kept]
    .reverse()
    .map((atMs) => ({ op: 'splitAt', trackId, atMs }))

  return {
    title: st('timelinePlan.beatSplitTitle', undefined, '节拍切分'),
    summary: st('timelinePlan.beatSplitSummary', { count: kept.length, name: track.name }, `将在 ${kept.length} 个节拍点切分「${track.name}」`),
    commands,
    warnings: [],
    removedMs: 0,
    rangeCount: kept.length
  }
}

export interface MusicBeatSyncOptions {
  /** 时间线绝对毫秒 */
  beatPointsMs: number[]
  /** 目标视频轨；默认主轨 */
  trackIds?: string[]
  /** 每 N 拍切一刀，默认 1 */
  beatsPerCut?: number
  minShotMs?: number
  /** 切出的后半片段转场；不传不转场 */
  transitionIn?: NonNullable<TimelineClip['transitionIn']>
  /** 是否同时写节拍标记，默认 true */
  addMarkers?: boolean
  markerLabel?: string
}

/**
 * 音乐卡点：按音乐节拍在目标视频轨上切镜，可同时加转场与节拍标记。
 * 所有命令合并为一次批量命令，一次撤销回到操作前。
 */
export function buildMusicBeatSyncPlan(
  doc: TimelineDoc,
  options: MusicBeatSyncOptions
): TimelinePlan {
  const minGapMs = Math.max(0, Math.round(options.minShotMs ?? 250))
  const beatsPerCut = Math.max(1, Math.round(options.beatsPerCut ?? 1))
  const points = uniqueSorted(options.beatPointsMs)
  if (points.length === 0) {
    return emptyPlan(st('timelinePlan.musicSyncTitle', undefined, '音乐卡点'), st('timelinePlan.noBeatPoints', undefined, '没有检测到可用节拍点'))
  }
  const selectedPoints = points.filter((_, index) => index % beatsPerCut === 0)
  const totalMs = Math.max(0, docDurationMs(doc))
  const inRange = selectedPoints.filter((point) => point > 0 && point < totalMs)
  if (inRange.length === 0) {
    return emptyPlan(st('timelinePlan.musicSyncTitle', undefined, '音乐卡点'), st('timelinePlan.beatsOutOfRange', undefined, '节拍点不在时间线范围内'))
  }

  const requestedTracks = options.trackIds && options.trackIds.length > 0
    ? options.trackIds
    : (mainTrackId(doc) ? [mainTrackId(doc) as string] : [])
  const targets = doc.tracks.filter(
    (track) => requestedTracks.includes(track.id) && track.kind === 'video'
  )
  const warnings: string[] = []
  const locked = doc.tracks
    .filter((track) => requestedTracks.includes(track.id) && track.locked)
    .map((track) => track.name)
  if (locked.length > 0) {
    warnings.push(st('timelinePlan.skippedLockedTracks', { tracks: locked.join('、') }, `已跳过锁定轨道：${locked.join('、')}`))
  }
  const usable = targets.filter((track) => !track.locked)
  if (usable.length === 0) {
    return emptyPlan(st('timelinePlan.musicSyncTitle', undefined, '音乐卡点'), st('timelinePlan.noVideoTrack', undefined, '没有可切分的视频轨'), warnings)
  }

  const commands: TimelineCommand[] = []
  for (const track of usable) {
    const hasClips = doc.clips.some((clip) => clip.trackId === track.id)
    if (!hasClips) continue
    commands.push({
      op: 'syncToBeats',
      trackId: track.id,
      pointsMs: inRange,
      minGapMs,
      ...(options.transitionIn ? { transitionIn: options.transitionIn } : {})
    })
  }
  if (commands.length === 0) {
    return emptyPlan(st('timelinePlan.musicSyncTitle', undefined, '音乐卡点'), st('timelinePlan.noClipsOnTrack', undefined, '目标轨道上没有片段'), warnings)
  }

  let markerCount = 0
  if (options.addMarkers !== false) {
    const room = Math.max(0, 500 - doc.markers.length)
    const limited = inRange.slice(0, room)
    if (limited.length < inRange.length) {
      warnings.push(st('timelinePlan.markerLimitKept', { count: limited.length }, `标记上限 500 个，已保留前 ${limited.length} 个节拍`))
    }
    for (const atMs of limited) {
      commands.push({
        op: 'addMarker',
        marker: {
          id: newMarkerId(),
          atMs: Math.round(atMs),
          label: options.markerLabel ?? '节拍',
          color: '#7bd88f'
        }
      })
    }
    markerCount = limited.length
  }

  return {
    title: st('timelinePlan.musicSyncTitle', undefined, '音乐卡点'),
    summary: st(
      'timelinePlan.musicSyncSummary',
      {
        count: inRange.length,
        tracks: usable.filter((track) => doc.clips.some((clip) => clip.trackId === track.id)).length,
        markers: markerCount > 0 ? st('timelinePlan.musicSyncMarkers', { count: markerCount }, `，并写入 ${markerCount} 个标记`) : ''
      },
      `将在 ${inRange.length} 个节拍点切分 ${usable.filter((track) => doc.clips.some((clip) => clip.trackId === track.id)).length} 条视频轨${markerCount > 0 ? `，并写入 ${markerCount} 个标记` : ''}`
    ),
    commands: [
      {
        op: 'batch',
        label: '音乐卡点',
        commands
      }
    ],
    warnings,
    removedMs: 0,
    rangeCount: inRange.length
  }
}
