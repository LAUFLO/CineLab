import { describe, expect, it } from 'vitest'
import {
  createClip,
  createTimeline,
  mainTrackId
} from '@shared/timeline-schema'
import {
  RATIO_OPTIONS,
  TRACK_GAP,
  TRACK_LANE_HEIGHT,
  TRACK_LANE_PADDING,
  TRACK_LETTER,
  buildMobileAssetAdd,
  computeMarqueeSelection,
  resolveAssetTrack,
  subtitleTextStyle,
  trackEndMs,
  trackKindOfAssetCompatible
} from '../mobile-studio-utils'
import type { PoolAsset } from '../../assets'

describe('mobile studio utils', () => {
  it('maps track kinds to letters and asset compatibility', () => {
    expect(TRACK_LETTER).toEqual({ video: 'V', audio: 'A', subtitle: 'S' })
    expect(trackKindOfAssetCompatible('video', 'video')).toBe(true)
    expect(trackKindOfAssetCompatible('video', 'image')).toBe(true)
    expect(trackKindOfAssetCompatible('video', 'audio')).toBe(false)
    expect(trackKindOfAssetCompatible('audio', 'audio')).toBe(true)
    expect(trackKindOfAssetCompatible('audio', 'video')).toBe(false)
    expect(trackKindOfAssetCompatible('subtitle', 'image')).toBe(false)
  })

  it('resolves explicit target track and falls back for incompatible kinds', () => {
    const doc = createTimeline({ id: 'tl1', name: 'mobile' })
    const mainId = mainTrackId(doc)
    const videoTrack = doc.tracks.find(
      (track) => track.kind === 'video' && track.id !== mainId
    )!
    const audioTrack = doc.tracks.find((track) => track.kind === 'audio')!

    expect(resolveAssetTrack(doc, 'video', videoTrack.id)?.id).toBe(videoTrack.id)
    expect(resolveAssetTrack(doc, 'audio', audioTrack.id)?.id).toBe(audioTrack.id)
    // 目标轨道与素材类型不兼容时回退
    expect(resolveAssetTrack(doc, 'audio', videoTrack.id)?.id).toBe(audioTrack.id)
    expect(resolveAssetTrack(doc, 'image', audioTrack.id)?.id).toBe(mainId)
    // 未指定目标：视频/图片走主轨，音频走音频轨
    expect(resolveAssetTrack(doc, 'video', null)?.id).toBe(mainId)
    expect(resolveAssetTrack(doc, 'image', null)?.id).toBe(mainId)
    expect(resolveAssetTrack(doc, 'audio', null)?.id).toBe(audioTrack.id)
  })

  it('appends new clips after the last clip on a track', () => {
    const doc = createTimeline({ id: 'tl1', name: 'mobile' })
    const mainId = mainTrackId(doc)!
    const first = createClip({
      trackId: mainId,
      kind: 'video',
      startMs: 0,
      durationMs: 4000
    })
    const second = createClip({
      trackId: mainId,
      kind: 'video',
      startMs: 5000,
      durationMs: 2500
    })
    const withClips = { ...doc, clips: [first, second] }
    expect(trackEndMs(withClips, mainId)).toBe(7500)
    expect(trackEndMs(withClips, 'missing')).toBe(0)

    const fallback = resolveAssetTrack(doc, 'video', null)
    expect(fallback?.id).toBe(mainId)
    const end = trackEndMs(withClips, fallback!.id)
    expect(end).toBe(7500)
  })

  it('builds the white subtitle default style for new text clips', () => {
    const style = subtitleTextStyle('我们终于到了')
    expect(style.content).toBe('我们终于到了')
    expect(style.color).toBe('white')
    expect(style.stroke?.color).toBe('black')
    expect(style.align).toBe('center')
    expect(style.fontSize).toBe(64)
  })

  it('offers the six desktop aspect ratios', () => {
    expect(RATIO_OPTIONS.map((item) => item.label)).toEqual([
      '9:16',
      '16:9',
      '21:9',
      '3:4',
      '4:3',
      '1:1'
    ])
    expect(RATIO_OPTIONS.find((item) => item.label === '16:9')).toMatchObject({
      width: 1920,
      height: 1080
    })
  })

  it('computes marquee selection by track lane and time range', () => {
    const doc = createTimeline({ id: 'tl1', name: 'mobile' })
    const mainId = mainTrackId(doc)!
    const first = createClip({
      trackId: mainId,
      kind: 'video',
      startMs: 0,
      durationMs: 4000
    })
    const second = createClip({
      trackId: mainId,
      kind: 'video',
      startMs: 5000,
      durationMs: 2500
    })
    const withClips = { ...doc, clips: [first, second] }
    const pxPerMs = 0.01
    const mainIndex = doc.tracks.findIndex((track) => track.id === mainId)
    const mainTop = TRACK_LANE_PADDING + mainIndex * (TRACK_LANE_HEIGHT + TRACK_GAP)
    expect(
      computeMarqueeSelection(
        withClips,
        { left: 0, top: mainTop, right: 45, bottom: mainTop + 40 },
        pxPerMs
      )
    ).toEqual([first.id])
    expect(
      computeMarqueeSelection(
        withClips,
        { left: 48, top: mainTop, right: 80, bottom: mainTop + 40 },
        pxPerMs
      )
    ).toEqual([second.id])
    // 首条字幕轨没有片段，框到该轨道返回空
    expect(
      computeMarqueeSelection(
        withClips,
        { left: 0, top: TRACK_LANE_PADDING, right: 100, bottom: TRACK_LANE_PADDING + 30 },
        pxPerMs
      )
    ).toEqual([])
  })

  it('builds asset add commands for append and playhead insert', () => {
    const doc = createTimeline({ id: 'tl1', name: 'mobile' })
    const mainId = mainTrackId(doc)!
    const existing = createClip({
      trackId: mainId,
      kind: 'video',
      startMs: 0,
      durationMs: 4000
    })
    const withClips = { ...doc, clips: [existing] }
    const asset: PoolAsset = {
      id: 'asset-1',
      name: 'clip.mp4',
      kind: 'video',
      durationMs: 2500,
      path: 'assets/clip.mp4',
      scope: 'project'
    }
    const append = buildMobileAssetAdd(withClips, asset, mainId, 'append', 1500)
    expect(append.op).toBe('addClip')
    if (append.op === 'addClip') {
      expect(append.clip.trackId).toBe(mainId)
      expect(append.clip.startMs).toBe(4000)
    }
    const insert = buildMobileAssetAdd(withClips, asset, mainId, 'playhead', 1500)
    expect(insert.op).toBe('addClipsInSequence')
    if (insert.op === 'addClipsInSequence') {
      expect(insert.trackId).toBe(mainId)
      expect(insert.atMs).toBe(1500)
      expect(insert.mode).toBe('insert')
      expect(insert.clips[0]?.kind).toBe('video')
    }
  })
})
