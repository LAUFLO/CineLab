import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS } from '@shared/provider-schema'

function preset(id: string) {
  const model = MODEL_PRESETS.find((item) => item.id === id)
  if (!model) throw new Error(`missing preset ${id}`)
  return model
}

describe('audio stem preset', () => {
  it('maps Seed Audio 1.5 to task=separate with audio input', () => {
    const model = preset('seed-audio-1-5-stem')
    expect(model.capability).toBe('audio.scene')
    expect(model.adapter).toBe('ark-audio')
    expect(model.inputs).toEqual(['text', 'audio'])
    expect(model.params.find((param) => param.key === 'task')?.defaultValue).toBe(
      'separate'
    )
  })
})

describe('voice list params', () => {
  it('gives ElevenLabs three preset voices plus custom', () => {
    const voice = preset('elevenlabs-tts').params.find(
      (param) => param.key === 'voice_id'
    )
    expect(voice?.role).toBe('voice')
    expect(voice?.options?.map((option) => option.label)).toEqual([
      'George',
      'Sarah',
      'Daniel'
    ])
    expect(voice?.allowCustom).toBe(true)
  })

  it('gives Cartesia five preset voices plus custom', () => {
    const voice = preset('cartesia-sonic-3-6').params.find(
      (param) => param.key === 'voice' || param.legacyKey === 'voice_id'
    )
    expect(voice?.options?.map((option) => option.label)).toEqual([
      'Skylar',
      'Daniel',
      'Jacqueline',
      'Gemma',
      'Archie'
    ])
    expect(voice?.allowCustom).toBe(true)
  })

  it('gives Fish two preset voices plus custom', () => {
    const voice = preset('fish-s3-pro').params.find(
      (param) => param.key === 'reference_id'
    )
    expect(voice?.options?.map((option) => option.label)).toEqual([
      'E-Girl',
      'Energetic Male'
    ])
    expect(voice?.allowCustom).toBe(true)
  })

  it('gives Seed TTS a preset voice plus custom', () => {
    const voice = preset('seed-tts-3-0').params.find(
      (param) => param.key === 'voice'
    )
    expect(voice?.type).toBe('select')
    expect(voice?.options).toHaveLength(1)
    expect(voice?.allowCustom).toBe(true)
  })
})
