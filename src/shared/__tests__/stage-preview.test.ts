import { describe, expect, it } from 'vitest'
import { stageAspectRatio, type DirectorStageDoc } from '../stage-schema'
import {
  resolveStageCaptureAspect,
  stageCaptureSize,
  stagePreviewFrameCount,
  stagePreviewSize
} from '../stage-preview'

describe('stagePreviewSize', () => {
  it('returns 720p sizes for all six aspects', () => {
    expect(stagePreviewSize('16:9', '720p')).toEqual({
      width: 1280,
      height: 720
    })
    expect(stagePreviewSize('9:16', '720p')).toEqual({
      width: 720,
      height: 1280
    })
    expect(stagePreviewSize('4:3', '720p')).toEqual({
      width: 960,
      height: 720
    })
    expect(stagePreviewSize('3:4', '720p')).toEqual({
      width: 720,
      height: 960
    })
    expect(stagePreviewSize('21:9', '720p')).toEqual({
      width: 1680,
      height: 720
    })
    expect(stagePreviewSize('1:1', '720p')).toEqual({
      width: 720,
      height: 720
    })
  })

  it('returns 1080p sizes for all six aspects', () => {
    expect(stagePreviewSize('16:9', '1080p')).toEqual({
      width: 1920,
      height: 1080
    })
    expect(stagePreviewSize('9:16', '1080p')).toEqual({
      width: 1080,
      height: 1920
    })
    expect(stagePreviewSize('4:3', '1080p')).toEqual({
      width: 1440,
      height: 1080
    })
    expect(stagePreviewSize('3:4', '1080p')).toEqual({
      width: 1080,
      height: 1440
    })
    expect(stagePreviewSize('21:9', '1080p')).toEqual({
      width: 2520,
      height: 1080
    })
    expect(stagePreviewSize('1:1', '1080p')).toEqual({
      width: 1080,
      height: 1080
    })
  })

  it('computes aspect ratio values with 16:9 fallback', () => {
    expect(stageAspectRatio('16:9')).toBeCloseTo(16 / 9)
    expect(stageAspectRatio('9:16')).toBeCloseTo(9 / 16)
    expect(stageAspectRatio('4:3')).toBeCloseTo(4 / 3)
    expect(stageAspectRatio('3:4')).toBeCloseTo(3 / 4)
    expect(stageAspectRatio('21:9')).toBeCloseTo(21 / 9)
    expect(stageAspectRatio('1:1')).toBe(1)
    expect(stageAspectRatio(undefined)).toBeCloseTo(16 / 9)
  })
})

describe('stagePreviewFrameCount', () => {
  it('computes frames from duration and fps', () => {
    expect(stagePreviewFrameCount(5000, 24)).toBe(120)
    expect(stagePreviewFrameCount(5000, 30)).toBe(150)
    expect(stagePreviewFrameCount(100, 24)).toBe(3)
  })

  it('returns at least one frame', () => {
    expect(stagePreviewFrameCount(0, 24)).toBe(1)
    expect(stagePreviewFrameCount(5000, 0)).toBe(1)
  })
})

describe('stage capture aspect and size', () => {
  function doc(overrides: Partial<DirectorStageDoc> = {}): DirectorStageDoc {
    return {
      version: 1,
      stageId: 'stage_capture',
      name: 'Capture Test',
      background: { kind: 'color', value: '#000000' },
      objects: [],
      cameras: [],
      shots: [],
      updatedAt: '2026-12-26T00:00:00.000Z',
      ...overrides
    }
  }
  const camera = (id: string, aspect?: DirectorStageDoc['cameras'][number]['aspect']) =>
    ({
      id,
      name: id,
      position: [0, 1, 5] as [number, number, number],
      target: [0, 1, 0] as [number, number, number],
      fov: 50,
      ...(aspect ? { aspect } : {})
    }) as DirectorStageDoc['cameras'][number]
  const shot = (
    id: string,
    cameraId: string,
    aspect?: DirectorStageDoc['shots'][number]['aspect']
  ) =>
    ({
      id,
      name: id,
      cameraId,
      durationMs: 5000,
      ...(aspect ? { aspect } : {})
    }) as DirectorStageDoc['shots'][number]

  it('uses the selected camera aspect, falling back to active/first camera', () => {
    const value = doc({
      activeCameraId: 'cam_a',
      cameras: [camera('cam_a', '16:9'), camera('cam_b', '21:9')],
      shots: []
    })
    expect(resolveStageCaptureAspect(value, 'cam_b', null)).toBe('21:9')
    expect(resolveStageCaptureAspect(value, null, null)).toBe('16:9')
    expect(resolveStageCaptureAspect(value, 'missing', null)).toBe('16:9')
    const noActive = doc({ cameras: [camera('cam_c', '9:16')], shots: [] })
    expect(resolveStageCaptureAspect(noActive, null, null)).toBe('9:16')
  })

  it('falls back to selected shot aspect then 16:9 and null without cameras', () => {
    const value = doc({
      activeCameraId: 'cam_a',
      cameras: [camera('cam_a'), camera('cam_b', '4:3')],
      shots: [shot('shot_1', 'cam_a', '3:4'), shot('shot_2', 'cam_b', '1:1')]
    })
    expect(resolveStageCaptureAspect(value, 'cam_a', 'shot_1')).toBe('3:4')
    expect(resolveStageCaptureAspect(value, 'cam_b', 'shot_1')).toBe('4:3')
    expect(resolveStageCaptureAspect(value, 'cam_a', null)).toBe('16:9')
    expect(resolveStageCaptureAspect(doc(), null, null)).toBeNull()
    expect(resolveStageCaptureAspect(null, null, null)).toBeNull()
  })

  it('captures at 720p short-side sizes for every aspect', () => {
    expect(stageCaptureSize('16:9')).toEqual({ width: 1280, height: 720 })
    expect(stageCaptureSize('9:16')).toEqual({ width: 720, height: 1280 })
    expect(stageCaptureSize('4:3')).toEqual({ width: 960, height: 720 })
    expect(stageCaptureSize('3:4')).toEqual({ width: 720, height: 960 })
    expect(stageCaptureSize('21:9')).toEqual({ width: 1680, height: 720 })
    expect(stageCaptureSize('1:1')).toEqual({ width: 720, height: 720 })
  })
})
