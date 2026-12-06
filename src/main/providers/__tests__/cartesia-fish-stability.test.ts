import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS } from '@shared/provider-schema'
import { buildCartesiaBody } from '../cartesia'
import { buildFishBody } from '../fish-audio'
import { buildStableAudioForm } from '../stability-audio'

const cartesiaModel = {
  id: 'cartesia',
  name: 'Cartesia',
  capability: 'audio.tts' as const,
  remoteModel: 'sonic-3.6',
  params: []
}

describe('Cartesia Sonic 3.6', () => {
  it('builds the bytes request with mp3 output', () => {
    const body = buildCartesiaBody(cartesiaModel, '你好', {
      voice_id: 'voice-1',
      container: 'mp3',
      sample_rate: 44100,
      speed: 1.2,
      volume: 0.8,
      language: 'zh'
    })
    expect(body).toMatchObject({
      model_id: 'sonic-3.6',
      transcript: '你好',
      voice: 'voice-1',
      output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 },
      language: 'zh',
      generation_config: { volume: 0.8, speed: 1.2 }
    })
  })

  it('uses WAV encoding when requested', () => {
    const body = buildCartesiaBody(cartesiaModel, 'x', { container: 'wav' })
    expect(body.output_format).toEqual({
      container: 'wav',
      encoding: 'pcm_s16le',
      sample_rate: 44100
    })
  })
})

describe('Fish Audio S3 Pro', () => {
  it('builds body with reference and prosody', () => {
    const body = buildFishBody('你好', {
      reference_id: 'voice-1',
      format: 'mp3',
      sample_rate: 44100,
      speed: 1.1,
      volume: 2
    })
    expect(body).toEqual({
      text: '你好',
      format: 'mp3',
      sample_rate: 44100,
      mp3_bitrate: 128,
      latency: 'normal',
      prosody: { speed: 1.1, volume: 2 },
      reference_id: 'voice-1'
    })
  })

  it('omits reference_id when empty', () => {
    const body = buildFishBody('x', {})
    expect(body).not.toHaveProperty('reference_id')
    expect(body.format).toBe('mp3')
  })
})

describe('Stable Audio 3', () => {
  it('builds multipart form with clamped duration and output format', () => {
    const form = buildStableAudioForm('电影配乐', {
      duration: 999,
      steps: 12,
      cfg_scale: 0,
      output_format: 'wav',
      seed: 42
    })
    expect(form.get('prompt')).toBe('电影配乐')
    expect(form.get('model')).toBe('stable-audio-3')
    expect(form.get('duration')).toBe('380')
    expect(form.get('steps')).toBe('8')
    expect(form.get('cfg_scale')).toBe('1')
    expect(form.get('output_format')).toBe('wav')
    expect(form.get('seed')).toBe('42')
  })

  it('omits seed when zero/random', () => {
    const form = buildStableAudioForm('x', { seed: 0 })
    expect(form.get('seed')).toBeNull()
  })
})

describe('Cartesia / Fish / Stability presets', () => {
  it('ships the four P1 presets', () => {
    const expected: Array<[string, string, string]> = [
      ['cartesia-sonic-3-6', 'audio.tts', 'cartesia'],
      ['fish-s3-pro', 'audio.tts', 'fish-audio'],
      ['stable-audio-3', 'audio.music', 'stability-audio'],
      ['stable-audio-3-sfx', 'audio.scene', 'stability-audio']
    ]
    for (const [id, capability, adapter] of expected) {
      const preset = MODEL_PRESETS.find((item) => item.id === id)
      expect(preset, id).toBeDefined()
      expect(preset?.capability, id).toBe(capability)
      expect(preset?.adapter, id).toBe(adapter)
    }
  })

  it('keeps Stable Audio duration within 1–380s', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'stable-audio-3')!
    expect(
      preset.params.find((param) => param.key === 'duration')
    ).toMatchObject({ min: 1, max: 380 })
  })
})
