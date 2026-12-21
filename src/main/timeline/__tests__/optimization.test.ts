import { describe, expect, it } from 'vitest'
import { createClip, createTimeline, mainTrackId, type TimelineDoc } from '@shared/timeline-schema'
import { applyCommand, applyCommands } from '@shared/timeline-commands'
import { canUseSimpleConcat } from '../fast-path'
import {
  frameWorkerCount,
  hardwareEncoderArgs,
  resolveExportCrf,
  softwareEncoderArgs,
  splitFrameRanges
} from '../export-plan'

function clipOn(doc: TimelineDoc, trackId: string, startMs: number, durationMs: number, kind: 'video' | 'audio' = 'video') {
  return createClip({
    trackId,
    kind,
    name: kind,
    startMs,
    durationMs,
    media: {
      scope: 'project',
      path: kind === 'video' ? 'assets/a.mp4' : 'assets/a.wav',
      kind
    }
  })
}

function chain(doc: TimelineDoc, duration = 2000) {
  const trackId = mainTrackId(doc)!
  const clip = clipOn(doc, trackId, 0, duration)
  return applyCommand(doc, { op: 'addClip', clip })
}

describe('fast path eligibility', () => {
  it('accepts default 4-track timeline with empty V2 and contiguous V1 clips', () => {
    const base = createTimeline({ id: 't', name: 't' })
    expect(base.tracks.filter((track) => track.kind === 'video')).toHaveLength(2)
    const doc = chain(base, 2000)
    expect(canUseSimpleConcat(doc)).toHaveLength(1)
  })

  it('rejects hidden track, background, filters, keys, audioFx and unmuted audio clips', () => {
    const base = createTimeline({ id: 't', name: 't' })
    const trackId = mainTrackId(base)!
    const doc = chain(base, 2000)
    const clip = doc.clips[0]

    const hidden = applyCommand(doc, {
      op: 'setTrackFlag',
      trackId,
      flag: 'visible',
      value: false
    })
    expect(canUseSimpleConcat(hidden)).toBeNull()

    const background = applyCommand(doc, {
      op: 'setTimelineBackground',
      background: { type: 'color', color: '#000000' }
    })
    expect(canUseSimpleConcat(background)).toBeNull()

    const filtered = applyCommand(doc, {
      op: 'updateClip',
      clipId: clip.id,
      patch: { filter: { brightness: 1, contrast: 1, saturation: 1, blur: 0, grayscale: 1, sepia: 0, hueRotate: 0, invert: 0, vignette: 0 } }
    })
    expect(canUseSimpleConcat(filtered)).toBeNull()

    const keyed = applyCommand(doc, {
      op: 'updateClip',
      clipId: clip.id,
      patch: { keys: [{ property: 'scale', at: 0, value: 1, ease: 'linear' }, { property: 'scale', at: 1, value: 1.2, ease: 'linear' }] }
    })
    expect(canUseSimpleConcat(keyed)).toBeNull()

    const withFx = applyCommand(doc, {
      op: 'updateClip',
      clipId: clip.id,
      patch: { audioFx: { denoise: true, enhanceVoice: false, loudness: false, voiceEffect: 'none' } }
    })
    expect(canUseSimpleConcat(withFx)).toBeNull()

    const audioTrack = doc.tracks.find((track) => track.kind === 'audio')!
    const withAudio = applyCommand(doc, {
      op: 'addClip',
      clip: clipOn(doc, audioTrack.id, 0, 1000, 'audio')
    })
    expect(canUseSimpleConcat(withAudio)).toBeNull()
  })

  it('allows muted audio clips on audio tracks', () => {
    const base = createTimeline({ id: 't', name: 't' })
    const doc = chain(base, 2000)
    const audioTrack = doc.tracks.find((track) => track.kind === 'audio')!
    const audio = clipOn(doc, audioTrack.id, 0, 1000, 'audio')
    audio.muted = true
    const next = applyCommand(doc, { op: 'addClip', clip: audio })
    expect(canUseSimpleConcat(next)).toHaveLength(1)
  })
})

describe('export plan', () => {
  it('resolves quality CRF and explicit override', () => {
    expect(resolveExportCrf('h264', { quality: 'high' })).toBe(18)
    expect(resolveExportCrf('hevc', { quality: 'balanced' })).toBe(28)
    expect(resolveExportCrf('av1', { quality: 'compact' })).toBe(42)
    expect(resolveExportCrf('h264', { crf: 12 })).toBe(12)
    expect(resolveExportCrf('h264', { crf: 999 })).toBe(63)
  })

  it('builds software and hardware encoder arguments', () => {
    expect(softwareEncoderArgs('h264', 18)).toEqual(
      expect.arrayContaining(['-c:v', 'libx264', '-crf', '18'])
    )
    expect(softwareEncoderArgs('hevc', 22)).toEqual(
      expect.arrayContaining(['-c:v', 'libx265', '-tag:v', 'hvc1'])
    )
    const nvenc = hardwareEncoderArgs('h264', 'h264_nvenc', 20)
    expect(nvenc).toEqual(expect.arrayContaining(['-c:v', 'h264_nvenc', '-cq', '20']))
    expect(hardwareEncoderArgs('hevc', 'hevc_qsv', 26)).toEqual(
      expect.arrayContaining(['-c:v', 'hevc_qsv', '-global_quality', '26', '-tag:v', 'hvc1'])
    )
  })

  it('caps worker count and splits frames without gaps/overlap', () => {
    expect(frameWorkerCount(1000, 16, false)).toBe(4)
    expect(frameWorkerCount(1000, 16, true)).toBe(2)
    expect(frameWorkerCount(5, 16, false)).toBe(1)
    const ranges = splitFrameRanges(100, 3)
    expect(ranges).toEqual([
      { startFrame: 0, endFrame: 34 },
      { startFrame: 34, endFrame: 67 },
      { startFrame: 67, endFrame: 100 }
    ])
    expect(ranges.reduce((sum, range) => sum + range.endFrame - range.startFrame, 0)).toBe(100)
  })
})
