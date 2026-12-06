import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS } from '@shared/provider-schema'
import { buildSunoBody } from '../suno'

describe('Suno experimental (TTAPI)', () => {
  it('builds the third-party music body', () => {
    const body = buildSunoBody('[Verse] 霓虹灯', {
      mv: 'chirp-v6-wild',
      title: 'Midnight Drive',
      style: 'synthwave, female vocal',
      instrumental: false,
      duration: 180,
      audio_format: 'wav',
      negative_tags: 'metal',
      vocal_gender: 'f',
      auto_lyrics: true
    })
    expect(body).toEqual({
      custom: true,
      instrumental: false,
      mv: 'chirp-v6-wild',
      title: 'Midnight Drive',
      tags: 'synthwave, female vocal',
      prompt: '[Verse] 霓虹灯',
      duration: 180,
      audio_format: 'wav',
      negative_tags: 'metal',
      vocal_gender: 'f',
      auto_lyrics: true
    })
  })

  it('clamps duration to 10–360s and defaults to mp3', () => {
    expect(buildSunoBody('x', { duration: 1 }).duration).toBe(10)
    expect(buildSunoBody('x', { duration: 999 }).duration).toBe(360)
    expect(buildSunoBody('x', {}).audio_format).toBe('mp3')
  })

  it('accepts m4a output', () => {
    expect(buildSunoBody('x', { audio_format: 'm4a' }).audio_format).toBe('m4a')
  })
})

describe('Suno preset', () => {
  it('is marked as third-party and low confidence', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'suno-experimental')
    expect(preset).toBeDefined()
    expect(preset?.name).toContain('第三方')
    expect(preset?.adapter).toBe('suno-experimental')
    expect(preset?.capability).toBe('audio.music')
    expect(preset?.source?.confidence).toBe('low')
    expect(preset?.source?.notes).toContain('TTAPI')
  })

  it('offers V6, V6 Wild and V6 Mini', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'suno-experimental')!
    expect(
      preset.params.find((param) => param.key === 'mv')?.options?.map(
        (option) => option.value
      )
    ).toEqual(['chirp-v6', 'chirp-v6-wild', 'chirp-v6-mini'])
  })
})
