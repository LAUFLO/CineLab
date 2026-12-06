import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS } from '@shared/provider-schema'
import {
  buildElevenLabsMusicBody,
  buildElevenLabsSfxBody,
  buildElevenLabsTtsBody
} from '../elevenlabs'

const ttsModel = {
  id: 'tts',
  name: 'TTS',
  capability: 'audio.tts' as const,
  remoteModel: 'eleven_v4',
  params: []
}

describe('ElevenLabs TTS', () => {
  it('sends v4 body without speed', () => {
    const body = buildElevenLabsTtsBody(ttsModel, '你好', {
      model_id: 'eleven_v4',
      stability: 0.4,
      similarity_boost: 0.8,
      speed: 1.1
    })
    expect(body).toEqual({
      text: '你好',
      model_id: 'eleven_v4',
      voice_settings: { stability: 0.4, similarity_boost: 0.8 }
    })
  })

  it('sends speed for multilingual/flash models', () => {
    const body = buildElevenLabsTtsBody(ttsModel, '你好', {
      model_id: 'eleven_multilingual_v2',
      speed: 1.1
    })
    expect(body.voice_settings).toEqual({
      stability: 0.5,
      similarity_boost: 0.75,
      speed: 1.1
    })
  })

  it('sends language_code when provided', () => {
    const body = buildElevenLabsTtsBody(ttsModel, 'hi', { language: 'en' })
    expect(body.language_code).toBe('en')
  })
})

describe('ElevenLabs Music', () => {
  it('converts seconds to music_length_ms and pins v2.5', () => {
    const body = buildElevenLabsMusicBody('lo-fi beat', {
      duration: 60,
      instrumental: true
    })
    expect(body).toEqual({
      prompt: 'lo-fi beat',
      model_id: 'music_v2_5',
      music_length_ms: 60000,
      force_instrumental: true
    })
  })

  it('clamps duration to 3–600s', () => {
    expect(buildElevenLabsMusicBody('x', { duration: 1 }).music_length_ms).toBe(
      3000
    )
    expect(
      buildElevenLabsMusicBody('x', { duration: 999 }).music_length_ms
    ).toBe(600000)
  })
})

describe('ElevenLabs SFX', () => {
  it('uses v3 and clamps duration to 0.5–30s', () => {
    const body = buildElevenLabsSfxBody('雨声', {
      duration: 99,
      prompt_influence: 0.6
    })
    expect(body).toEqual({
      text: '雨声',
      model_id: 'eleven_text_to_sound_v3',
      prompt_influence: 0.6,
      duration_seconds: 30
    })
  })

  it('omits duration when auto', () => {
    const body = buildElevenLabsSfxBody('风声', { duration: 0 })
    expect(body).not.toHaveProperty('duration_seconds')
  })
})

describe('ElevenLabs presets', () => {
  it('ships TTS, Music, SFX and Dubbing with the right capability', () => {
    const expected: Array<[string, string, string]> = [
      ['elevenlabs-tts', 'audio.tts', 'tts'],
      ['elevenlabs-music', 'audio.music', 'music'],
      ['elevenlabs-sfx', 'audio.scene', 'sfx'],
      ['elevenlabs-dubbing', 'audio.scene', 'dubbing']
    ]
    for (const [id, capability, kind] of expected) {
      const preset = MODEL_PRESETS.find((item) => item.id === id)
      expect(preset, id).toBeDefined()
      expect(preset?.capability, id).toBe(capability)
      expect(preset?.adapter, id).toBe('elevenlabs')
      expect(
        preset?.params.find((param) => param.key === 'kind')?.defaultValue,
        id
      ).toBe(kind)
    }
  })

  it('offers all five TTS models', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'elevenlabs-tts')!
    expect(
      preset.params.find((param) => param.key === 'model_id')?.options?.map(
        (option) => option.value
      )
    ).toEqual([
      'eleven_v4',
      'eleven_v4_turbo',
      'eleven_v3',
      'eleven_multilingual_v2',
      'eleven_flash_v2_5'
    ])
  })
})
