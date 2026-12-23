import type { TimelineClip, TimelineDoc, TimelineTrack, TimelineTrackKind } from '@shared/timeline-schema'
import { mainTrackId } from '@shared/timeline-schema'
import type { TimelineCommand } from '@shared/timeline-commands'
import { assetToClip, type PoolAsset } from '../assets'

/** 移动端时间线轨道行高与行间距（与 MobileStudioTimeline 的布局常量一致） */
export const TRACK_LANE_HEIGHT = 44
export const TRACK_GAP = 4
export const TRACK_LANE_PADDING = 4
export type MobileAssetPlacement = 'append' | 'playhead'

/** 画幅比选项（与桌面 StudioTopBar 保持一致） */
export const RATIO_OPTIONS = [
  { width: 1080, height: 1920, label: '9:16' },
  { width: 1920, height: 1080, label: '16:9' },
  { width: 2560, height: 1080, label: '21:9' },
  { width: 1080, height: 1440, label: '3:4' },
  { width: 1440, height: 1080, label: '4:3' },
  { width: 1080, height: 1080, label: '1:1' }
] as const

export const TRACK_LETTER: Record<TimelineTrackKind, string> = {
  video: 'V',
  audio: 'A',
  subtitle: 'S'
}

export interface TrackTone {
  letterClass: string
  addButtonClass: string
}

export const TRACK_TONE: Record<TimelineTrackKind, TrackTone> = {
  video: {
    letterClass: 'text-group-cyan',
    addButtonClass:
      '!border-[color-mix(in_srgb,var(--group-cyan)_32%,transparent)] !bg-[color-mix(in_srgb,var(--group-cyan)_10%,var(--surface))] !text-group-cyan'
  },
  audio: {
    letterClass: 'text-group-lime',
    addButtonClass:
      '!border-[color-mix(in_srgb,var(--group-lime)_32%,transparent)] !bg-[color-mix(in_srgb,var(--group-lime)_10%,var(--surface))] !text-group-lime'
  },
  subtitle: {
    letterClass: 'text-group-amber',
    addButtonClass:
      '!border-[color-mix(in_srgb,var(--group-amber)_40%,transparent)] !bg-[color-mix(in_srgb,var(--group-amber)_12%,var(--surface))] !text-group-amber'
  }
}

export const ADD_BUTTON_ACTIVE_CLASS =
  '!border-accent !bg-[var(--ctl-selected-bg)] !text-accent'

export function clipToneClass(clip: TimelineClip): string {
  if (clip.kind === 'audio') return 'bg-group-lime/10'
  if (clip.kind === 'text') return 'bg-group-amber/14'
  if (clip.kind === 'video' || clip.kind === 'image') return 'bg-group-cyan/10'
  return 'bg-surface-raised'
}

export function trackKindOfAssetCompatible(
  trackKind: TimelineTrackKind,
  assetKind: PoolAsset['kind']
): boolean {
  if (trackKind === 'video') return assetKind === 'video' || assetKind === 'image'
  if (trackKind === 'audio') return assetKind === 'audio'
  return false
}

/**
 * 解析素材要添加到的轨道：
 * - 指定了目标轨道且兼容：直接使用
 * - 否则音频素材 → 第一条音频轨；视频/图片 → 主轨（或第一条视频轨）
 */
export function resolveAssetTrack(
  doc: TimelineDoc,
  assetKind: PoolAsset['kind'],
  targetTrackId: string | null
): TimelineTrack | null {
  if (targetTrackId) {
    const target = doc.tracks.find((track) => track.id === targetTrackId)
    if (target && trackKindOfAssetCompatible(target.kind, assetKind)) return target
  }
  if (assetKind === 'audio') {
    return doc.tracks.find((track) => track.kind === 'audio') ?? null
  }
  const mainId = mainTrackId(doc)
  return (
    doc.tracks.find((track) => track.id === mainId) ??
    doc.tracks.find((track) => track.kind === 'video') ??
    null
  )
}

export function trackEndMs(doc: TimelineDoc, trackId: string): number {
  return doc.clips
    .filter((clip) => clip.trackId === trackId)
    .reduce((max, clip) => Math.max(max, clip.startMs + clip.durationMs), 0)
}

export interface MarqueeRect {
  left: number
  top: number
  right: number
  bottom: number
}

/** 框选命中：返回矩形与片段区域相交的片段 id（与桌面端框选语义一致） */
export function computeMarqueeSelection(
  doc: TimelineDoc,
  rect: MarqueeRect,
  pxPerMs: number,
  layout: { laneHeight?: number; laneGap?: number; lanePadding?: number } = {}
): string[] {
  if (pxPerMs <= 0) return []
  const laneHeight = layout.laneHeight ?? TRACK_LANE_HEIGHT
  const laneGap = layout.laneGap ?? TRACK_GAP
  const lanePadding = layout.lanePadding ?? TRACK_LANE_PADDING
  const left = Math.min(rect.left, rect.right)
  const right = Math.max(rect.left, rect.right)
  const top = Math.min(rect.top, rect.bottom)
  const bottom = Math.max(rect.top, rect.bottom)
  const hits: string[] = []
  doc.tracks.forEach((track, index) => {
    const trackTop = lanePadding + index * (laneHeight + laneGap)
    const trackBottom = trackTop + laneHeight
    if (trackBottom < top || trackTop > bottom) return
    for (const clip of doc.clips) {
      if (clip.trackId !== track.id) continue
      const clipLeft = clip.startMs * pxPerMs
      const clipRight = (clip.startMs + clip.durationMs) * pxPerMs
      if (clipRight >= left && clipLeft <= right) hits.push(clip.id)
    }
  })
  return hits
}

/** 构建素材添加命令：追加到轨道末尾，或按播放头插入（与桌面端拖放插入一致） */
export function buildMobileAssetAdd(
  doc: TimelineDoc,
  asset: PoolAsset,
  trackId: string,
  placement: MobileAssetPlacement,
  playheadMs: number
): TimelineCommand {
  if (placement === 'playhead') {
    return {
      op: 'addClipsInSequence',
      clips: [assetToClip(asset, trackId, 0)],
      trackId,
      atMs: Math.max(0, playheadMs),
      mode: 'insert'
    }
  }
  return {
    op: 'addClip',
    clip: assetToClip(asset, trackId, trackEndMs(doc, trackId))
  }
}

/** 新建字幕片段的默认样式（与桌面新建字幕一致，不依赖主题 token，导出到成片为白字黑边） */
export function subtitleTextStyle(
  content: string
): NonNullable<TimelineClip['text']> {
  return {
    content,
    fontFamily: 'Arial',
    fontSize: 64,
    color: 'white',
    bold: false,
    italic: false,
    align: 'center',
    stroke: { color: 'black', width: 2 },
    shadow: { color: 'black', blur: 8, offsetX: 0, offsetY: 2 }
  }
}
