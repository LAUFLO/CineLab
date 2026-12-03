import { describe, expect, it } from 'vitest'
import { inferGenerationMode } from './shotplan-mode'
import type { ShotPlanRow } from './shotplan-types'

function row(patch: Partial<ShotPlanRow> = {}): ShotPlanRow {
  return {
    id: 'shot-1',
    sceneId: 'scene-1',
    shotNo: 1,
    durationMs: 3000,
    angle: '平视',
    framing: '中景',
    content: '街道',
    location: '街道',
    sound: '',
    note: '',
    purpose: '',
    characterIds: [],
    ...patch
  }
}

describe('inferGenerationMode', () => {
  it('分镜表已指定时优先', () => {
    expect(
      inferGenerationMode(row({ generationMode: 'previs-to-video' })).mode
    ).toBe('previs-to-video')
  })

  it('复杂运镜走预演', () => {
    expect(
      inferGenerationMode(row({ note: '缓慢推近，随后跟拍' })).mode
    ).toBe('previs-to-video')
  })

  it('台词镜头走关键帧', () => {
    expect(
      inferGenerationMode(row({ sound: '阿遥："你听见了吗？"' })).mode
    ).toBe('keyframe-to-video')
  })

  it('近景走关键帧', () => {
    expect(inferGenerationMode(row({ framing: '特写' })).mode).toBe(
      'keyframe-to-video'
    )
  })

  it('空镜全景走文生视频', () => {
    expect(
      inferGenerationMode(row({ framing: '全景', characterIds: [] })).mode
    ).toBe('text-to-video')
  })

  it('多角色走多参考', () => {
    expect(
      inferGenerationMode(row({ characterIds: ['a', 'b'] })).mode
    ).toBe('multi-reference')
  })

  it('备注指定首尾帧', () => {
    expect(
      inferGenerationMode(row({ note: '首尾帧：从门口到窗边' })).mode
    ).toBe('first-last')
  })
})
