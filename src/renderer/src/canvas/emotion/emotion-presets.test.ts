import { describe, expect, it } from 'vitest'
import {
  canvasEmotionPresets,
  findEmotionPreset,
  neutralEmotionPreset
} from './emotion-presets'

describe('emotion presets', () => {
  it('has a 5x5 grid of distinct emotions', () => {
    expect(canvasEmotionPresets).toHaveLength(25)
    expect(new Set(canvasEmotionPresets.map((item) => item.label)).size).toBe(25)
    expect(canvasEmotionPresets.every((item) => item.prompt.length > 0)).toBe(
      true
    )
  })

  it('uses 淡然自若 as the neutral center', () => {
    expect(neutralEmotionPreset.label).toBe('淡然自若')
    expect(neutralEmotionPreset.intimacy).toBe(0)
    expect(neutralEmotionPreset.arousal).toBe(0)
    expect(findEmotionPreset(0, 0).id).toBe(neutralEmotionPreset.id)
  })

  it('maps the four corners to the expected labels', () => {
    expect(findEmotionPreset(2, 2).label).toBe('欣然愉悦')
    expect(findEmotionPreset(-2, 2).label).toBe('暴怒沉怒')
    expect(findEmotionPreset(2, -2).label).toBe('积郁憋闷')
    expect(findEmotionPreset(-2, -2).label).toBe('疏离冷淡')
  })

  it('clamps axes outside the grid', () => {
    expect(findEmotionPreset(99, 99).label).toBe('欣然愉悦')
    expect(findEmotionPreset(-99, -99).label).toBe('疏离冷淡')
  })
})
