import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PORTRAIT_TEXTURE_SETTINGS,
  buildPortraitTexturePrompt,
  normalizePortraitTextureSettings
} from './portrait-texture'

describe('portrait texture', () => {
  it('uses natural settings by default', () => {
    expect(DEFAULT_PORTRAIT_TEXTURE_SETTINGS).toEqual({
      personSceneFusion: 'natural',
      lightingFusion: 'natural',
      skin: 'natural',
      texture: 'natural',
      sharpness: 'standard'
    })
  })

  it('normalizes unknown values back to defaults', () => {
    expect(
      normalizePortraitTextureSettings({
        personSceneFusion: 'deep',
        skin: 'bogus',
        lightingFusion: 'atmosphere'
      })
    ).toEqual({
      personSceneFusion: 'deep',
      lightingFusion: 'atmosphere',
      skin: 'natural',
      texture: 'natural',
      sharpness: 'standard'
    })
  })

  it('builds a prompt with every selected group', () => {
    const prompt = buildPortraitTexturePrompt('@图片1', {
      personSceneFusion: 'deep',
      lightingFusion: 'soft',
      skin: 'real',
      texture: 'grain',
      sharpness: 'high'
    })

    expect(prompt).toContain('@图片1')
    expect(prompt).toContain('人景融合（深度融合）')
    expect(prompt).toContain('光影融合（柔和补光）')
    expect(prompt).toContain('皮肤（真实肌理）')
    expect(prompt).toContain('纹理（颗粒质感）')
    expect(prompt).toContain('锐度（高清锐化）')
    expect(prompt).toContain('必须保持原人物身份')
  })

  it('does not start with a blank line when the user prompt is empty', () => {
    const prompt = buildPortraitTexturePrompt('', {})
    expect(prompt.startsWith('\n')).toBe(false)
    expect(prompt).toContain('人景融合（自然融合）')
  })
})
