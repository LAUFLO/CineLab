import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import { MODEL_PRESETS } from '@shared/provider-schema'
import type { LoadedRef } from '../media'
import { buildArkAudioBody } from '../volcengine-audio'
import { buildSeedTtsBody } from '../volcengine-tts'
import { buildVolcMusicBody, signVolcRequest } from '../volcengine-music'

function model(overrides: Partial<ModelDef> = {}): ModelDef {
  return {
    id: 'audio',
    name: 'Audio',
    capability: 'audio.scene',
    remoteModel: 'doubao-seed-audio-1-5-261128',
    params: [],
    ...overrides
  }
}

function ref(media: 'image' | 'audio', role: string): LoadedRef {
  return {
    dataUrl: `data:${media}/wav;base64,AAAA`,
    base64: 'AAAA',
    mime: media === 'audio' ? 'audio/wav' : 'image/png',
    role,
    media
  }
}

describe('Seed Audio 1.5', () => {
  it('builds a scene request with text and reference audio', () => {
    const body = buildArkAudioBody(
      model(),
      '女声说道：欢迎体验。',
      { task: 'scene', format: 'wav', sample_rate: 44100 },
      [ref('audio', 'reference')]
    )

    expect(body).toMatchObject({
      model: 'doubao-seed-audio-1-5-261128',
      output_format: 'wav',
      audio_config: {
        sample_rate: 44100,
        speech_rate: 0,
        loudness_rate: 0,
        pitch_rate: 0
      }
    })
    expect(body.content).toEqual([
      { type: 'text', text: '女声说道：欢迎体验。' },
      {
        type: 'audio_url',
        audio_url: { url: 'data:audio/wav;base64,AAAA' },
        role: 'reference_audio'
      }
    ])
    expect(body).not.toHaveProperty('dubbing_config')
    expect(body).not.toHaveProperty('duration')
  })

  it('uses reference_image only when there is no audio or video', () => {
    const body = buildArkAudioBody(model(), '描述画面', {}, [
      ref('image', 'reference')
    ])
    expect(body.content).toEqual([
      { type: 'text', text: '描述画面' },
      {
        type: 'image_url',
        image_url: { url: 'data:image/wav;base64,AAAA' },
        role: 'reference_image'
      }
    ])
  })

  it('builds a dubbing request without text', () => {
    const body = buildArkAudioBody(
      model(),
      '',
      { task: 'dubbing', target_language: 'en' },
      [],
      { dataUrl: 'data:video/mp4;base64,AAAA', mime: 'video/mp4', url: 'https://cdn/v.mp4' }
    )

    expect(body.content).toEqual([
      {
        type: 'video_url',
        video_url: { url: 'https://cdn/v.mp4' },
        role: 'dubbing_video'
      }
    ])
    expect(body.dubbing_config).toEqual({ target_language: 'en' })
    expect(body.audio_config).toEqual({ sample_rate: 44100 })
  })

  it('marks the source audio for stem separation', () => {
    const body = buildArkAudioBody(
      model(),
      '分成三轨',
      { task: 'separate' },
      [ref('audio', 'source')]
    )
    expect(body.content).toContainEqual({
      type: 'audio_url',
      audio_url: { url: 'data:audio/wav;base64,AAAA' },
      role: 'separate_audio'
    })
  })
})

describe('Seed TTS 3.0', () => {
  it('uses model_id and voice_settings, never wav', () => {
    const body = buildSeedTtsBody(
      model({ capability: 'audio.tts', remoteModel: 'doubao-seed-tts-3.0' }),
      '你好',
      { format: 'mp3', speed: 1.2, pitch: 2, language: 'zh' }
    )
    expect(body).toEqual({
      text: '你好',
      model_id: 'doubao-seed-tts-3.0',
      output_format: { format: 'mp3', sample_rate: 24000 },
      voice_settings: { speed: 1.2, pitch: 2 },
      language_code: 'zh'
    })
    expect(JSON.stringify(body)).not.toContain('wav')
  })
})

describe('豆包音乐 v5', () => {
  it('sends ModelVersion v5.0 for songs', () => {
    const body = buildVolcMusicBody('song', '关于星空的歌', {
      format: 'mp3',
      duration: 120,
      language: 'Chinese'
    })
    expect(body).toMatchObject({
      Prompt: '关于星空的歌',
      ModelVersion: 'v5.0',
      Duration: 120,
      VodFormat: 'mp3',
      Lang: 'Chinese'
    })
    expect(body).not.toHaveProperty('Version')
  })

  it('sends Lyrics when provided', () => {
    const body = buildVolcMusicBody('song', 'ignored', { lyrics: '第一句\n第二句' })
    expect(body.Lyrics).toBe('第一句\n第二句')
    expect(body).not.toHaveProperty('Prompt')
  })

  it('uses Version v5.0 for BGM', () => {
    const body = buildVolcMusicBody('bgm', '咖啡馆钢琴', { duration: 60 })
    expect(body).toEqual({
      Text: '咖啡馆钢琴',
      Duration: 60,
      Version: 'v5.0',
      EnableInputRewrite: false
    })
  })

  it('signs with the Volcengine OpenAPI scope', () => {
    const body = JSON.stringify({ TaskID: '123' })
    const headers = signVolcRequest(
      'AKID',
      'SECRET',
      body,
      { Action: 'QuerySong', Version: '2024-08-12' },
      new Date('2026-12-06T12:00:00Z')
    )
    expect(headers['X-Date']).toBe('20261206T120000Z')
    expect(headers.Authorization).toContain(
      'Credential=AKID/20261206/cn-beijing/imagination/request'
    )
    expect(headers.Authorization).toContain(
      'SignedHeaders=content-type;host;x-content-sha256;x-date'
    )
    expect(headers.Authorization).toMatch(/Signature=[0-9a-f]{64}$/)
    expect(headers['X-Content-Sha256']).toHaveLength(64)
  })
})

describe('audio presets', () => {
  it('ships the five P0 audio presets with the right adapter', () => {
    const expected: Array<[string, string, string]> = [
      ['seed-audio-1-5-scene', 'audio.scene', 'ark-audio'],
      ['seed-audio-1-5-dubbing', 'audio.scene', 'ark-audio'],
      ['seed-tts-3-0', 'audio.tts', 'volcengine-tts'],
      ['gen-song-v5', 'audio.music', 'volcengine-music'],
      ['gen-bgm-v5', 'audio.music', 'volcengine-music']
    ]
    for (const [id, capability, adapter] of expected) {
      const preset = MODEL_PRESETS.find((item) => item.id === id)
      expect(preset, id).toBeDefined()
      expect(preset?.capability, id).toBe(capability)
      expect(preset?.adapter, id).toBe(adapter)
    }
  })

  it('forces v5 song generation and 30–240s duration', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'gen-song-v5')!
    expect(
      preset.params.find((param) => param.key === 'duration' || param.legacyKey === 'duration')
    ).toMatchObject({ min: 30, max: 240 })
    expect(
      preset.params.find((param) => param.key === 'mode')?.defaultValue
    ).toBe('song')
  })
})
