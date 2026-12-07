import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import { buildAgnesBody } from '../agnes'
import { applyParamWirePaths } from '@shared/param-wire-paths'

const model: ModelDef = {
  id: 'agnes-video-2.5',
  name: 'Agnes Video 2.5',
  capability: 'video.t2v',
  remoteModel: 'agnes-video-2.5',
  params: [],
  inputs: ['text', 'image', 'video', 'audio']
}

const image = {
  dataUrl: 'data:image/png;base64,AAAA',
  base64: 'AAAA',
  mime: 'image/png',
  role: 'reference',
  media: 'image' as const
}

const audio = {
  dataUrl: 'data:audio/mpeg;base64,BBBB',
  base64: 'BBBB',
  mime: 'audio/mpeg',
  role: 'reference',
  media: 'audio' as const
}

const video = {
  dataUrl: 'data:video/mp4;base64,CCCC',
  mime: 'video/mp4'
}

describe('buildAgnesBody', () => {
  it('sends Agnes wire fields and user-configured audio', () => {
    const configured = applyParamWirePaths({
      ...model,
      params: [
        {
          key: 'aspect_ratio',
          label: '比例',
          type: 'select' as const,
          role: 'ratio' as const,
          legacyKey: 'ratio'
        },
        {
          key: 'seconds',
          label: '时长',
          type: 'number' as const,
          role: 'duration' as const,
          legacyKey: 'duration'
        },
        {
          key: 'size',
          label: '分辨率',
          type: 'select' as const,
          role: 'resolution' as const,
          legacyKey: 'resolution'
        },
        {
          key: 'generate_audio',
          label: '生成音频',
          type: 'boolean' as const
        }
      ]
    })

    const body = buildAgnesBody(
      configured,
      'prompt',
      {
        ratio: '16:9',
        duration: 5,
        resolution: '720p',
        generate_audio: true
      },
      []
    )

    expect(body).toMatchObject({
      seconds: '5',
      size: '720p',
      aspect_ratio: '16:9'
    })
    expect(body.generate_audio).toBe(true)
  })

  it('sends declared custom parameters to the API', () => {
    const body = buildAgnesBody(
      {
        ...model,
        params: [
          { key: 'seed', label: '种子', type: 'number' },
          { key: 'custom_field', label: '自定义字段', type: 'text' }
        ]
      },
      'prompt',
      { seed: 7, custom_field: 'value' },
      []
    )

    expect(body.seed).toBe(7)
    expect(body.custom_field).toBe('value')
  })

  it('uses reference mode for audio only', () => {
    const body = buildAgnesBody(model, 'prompt', {}, [audio])

    expect(body.mode).toBe('reference')
    expect(body.audios).toEqual([audio.dataUrl])
    expect(body.images).toBeUndefined()
  })

  it('sends images and audios together', () => {
    const body = buildAgnesBody(model, 'prompt', {}, [image, audio])

    expect(body.mode).toBe('reference')
    expect(body.images).toEqual([image.dataUrl])
    expect(body.audios).toEqual([audio.dataUrl])
  })

  it('uses keyframe mode and does not send audios with keyframes', () => {
    const body = buildAgnesBody(model, 'prompt', {}, [
      { ...image, role: 'firstFrame' },
      audio
    ])

    expect(body.mode).toBe('keyframe')
    expect(body.first_frame).toBe('AAAA')
    expect(body.aspect_ratio).toBeUndefined()
    expect(body.audios).toBeUndefined()
  })

  it('falls back to text mode without references', () => {
    const body = buildAgnesBody(model, 'prompt', {}, [])

    expect(body.mode).toBe('text')
    expect(body.images).toBeUndefined()
    expect(body.audios).toBeUndefined()
  })

  it('sends a video reference as an object array', () => {
    const body = buildAgnesBody(model, 'prompt', {}, [], video)

    expect(body.mode).toBe('reference')
    expect(body.videos).toEqual([
      { url: video.dataUrl, start_seconds: 0, require_audio: false }
    ])
  })

  it('sends video references on Flash and lets the provider validate', () => {
    const flash = { ...model, remoteModel: 'agnes-video-2.5-flash' }

    const body = buildAgnesBody(flash, 'prompt', {}, [], video)

    expect(body.videos).toEqual([
      { url: video.dataUrl, start_seconds: 0, require_audio: false }
    ])
  })
})
