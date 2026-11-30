import { describe, expect, it } from 'vitest'
import {
  canvasEmotionPresets,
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
})
