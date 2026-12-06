import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS } from '@shared/provider-schema'
import type { LoadedRef } from '../media'
import { buildGrokImageBody, buildGrokVideoBody } from '../xai'

function ref(role: string, base64 = 'AAAA'): LoadedRef {
  return {
    dataUrl: `data:image/png;base64,${base64}`,
    base64,
    mime: 'image/png',
    role,
    media: 'image'
  }
}

const imageModel = {
  id: 'grok-image',
  name: 'Grok Image',
  capability: 'image.t2i' as const,
  remoteModel: 'grok-imagine-image-2.0',
  params: []
}

const videoModel = {
  id: 'grok-video',
  name: 'Grok Video',
  capability: 'video.t2v' as const,
  remoteModel: 'grok-imagine-video-1.5',
  params: []
}

describe('Grok Imagine Image 2.0', () => {
  it('uses aspect_ratio + resolution and asks for b64_json', () => {
    const body = buildGrokImageBody(imageModel, '画一张海报', {
      aspect_ratio: '16:9',
      resolution: '2k',
      quality: 'high',
      n: 3
    })
    expect(body).toEqual({
      model: 'grok-imagine-image-2.0',
      prompt: '画一张海报',
      n: 3,
      aspect_ratio: '16:9',
      resolution: '2k',
      quality: 'high',
      response_format: 'b64_json'
    })
  })

  it('clamps n to 1–10', () => {
    expect(buildGrokImageBody(imageModel, 'x', { n: 99 }).n).toBe(10)
    expect(buildGrokImageBody(imageModel, 'x', { n: 0 }).n).toBe(1)
  })
})

describe('Grok Imagine Video 1.5', () => {
  it('sends text-to-video fields', () => {
    const body = buildGrokVideoBody(
      videoModel,
      '火箭升空',
      { duration: 10, ratio: '9:16', resolution: '720p', generate_audio: true },
      []
    )
    expect(body).toEqual({
      model: 'grok-imagine-video-1.5',
      prompt: '火箭升空',
      duration: 10,
      resolution: '720p',
      generate_audio: true,
      aspect_ratio: '9:16'
    })
  })

  it('uses image and last_frame and omits aspect_ratio for image-to-video', () => {
    const body = buildGrokVideoBody(
      videoModel,
      '缓慢推进',
      { duration: 5, ratio: '16:9', resolution: '1080p' },
      [ref('firstFrame', 'FIRST'), ref('lastFrame', 'LAST')]
    )
    expect(body.aspect_ratio).toBeUndefined()
    expect(body.image).toEqual({
      url: 'data:image/png;base64,FIRST'
    })
    expect(body.last_frame).toEqual({
      url: 'data:image/png;base64,LAST'
    })
  })

  it('sends reference_images for reference-to-video', () => {
    const body = buildGrokVideoBody(
      videoModel,
      '参考',
      {},
      [ref('reference', 'REF')]
    )
    expect(body.reference_images).toEqual([
      { url: 'data:image/png;base64,REF' }
    ])
    expect(body.duration).toBe(8)
    expect(body.resolution).toBe('720p')
  })
})

describe('Grok presets', () => {
  it('ships image and video presets with the right adapter', () => {
    const image = MODEL_PRESETS.find(
      (item) => item.id === 'grok-imagine-image-2-0'
    )
    expect(image).toMatchObject({
      capability: 'image.t2i',
      remoteModel: 'grok-imagine-image-2.0',
      adapter: 'grok-image'
    })
    expect(
      image?.params.find((param) => param.key === 'n')
    ).toMatchObject({ min: 1, max: 10 })

    const video = MODEL_PRESETS.find(
      (item) => item.id === 'grok-imagine-video-1-5'
    )
    expect(video).toMatchObject({
      capability: 'video.t2v',
      remoteModel: 'grok-imagine-video-1.5',
      adapter: 'grok-video'
    })
    expect(
      video?.params.find((param) => param.key === 'duration')
    ).toMatchObject({ min: 1, max: 15 })
  })
})
