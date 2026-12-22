import { describe, expect, it } from 'vitest'
import { stageAspectRatio } from '../stage-schema'
import {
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
