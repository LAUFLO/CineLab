import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS } from '@shared/provider-schema'
import type { LoadedRef } from '../media'
import { buildRecraftBody } from '../recraft'
import { buildFluxImageBody, buildFluxVideoBody } from '../flux'

function ref(role: string, base64 = 'AAAA'): LoadedRef {
  return {
    dataUrl: `data:image/png;base64,${base64}`,
    base64,
    mime: 'image/png',
    role,
    media: 'image'
  }
}

const recraftModel = {
  id: 'recraft',
  name: 'Recraft',
  capability: 'image.t2i' as const,
  remoteModel: 'recraftv4_1',
  params: []
}

const fluxModel = {
  id: 'flux',
  name: 'FLUX',
  capability: 'image.t2i' as const,
  remoteModel: 'flux-3.1-image',
  params: []
}

describe('Recraft V4.1', () => {
  it('sends model, ratio size and b64_json', () => {
    const body = buildRecraftBody(recraftModel, '两只赛车', {
      ratio: '16:9',
      n: 2,
      image_format: 'webp'
    })
    expect(body).toEqual({
      prompt: '两只赛车',
      model: 'recraftv4_1',
      size: '16:9',
      n: 2,
      response_format: 'b64_json',
      image_format: 'webp'
    })
  })

  it('clamps n to 1–6', () => {
    expect(buildRecraftBody(recraftModel, 'x', { n: 99 }).n).toBe(6)
    expect(buildRecraftBody(recraftModel, 'x', { n: 0 }).n).toBe(1)
  })

  it('omits image_format for vector models', () => {
    const body = buildRecraftBody(
      { ...recraftModel, remoteModel: 'recraftv4_1_vector' },
      'logo',
      { ratio: '1:1' }
    )
    expect(body).not.toHaveProperty('image_format')
    expect(body.model).toBe('recraftv4_1_vector')
  })
})

describe('FLUX 3.1', () => {
  it('does not send model in the body and uses aspect_ratio + resolution', () => {
    const body = buildFluxImageBody(
      fluxModel,
      '海岸公路',
      { ratio: '21:9', resolution: '2k', mode: 'fast' },
      []
    )
    expect(body).not.toHaveProperty('model')
    expect(body).toMatchObject({
      prompt: '海岸公路',
      aspect_ratio: '21:9',
      resolution: '2k',
      mode: 'fast',
      output_format: 'jpeg',
      safety_tolerance: 2,
      grounding: 'auto'
    })
  })

  it('sends images for editing', () => {
    const body = buildFluxImageBody(
      fluxModel,
      '改色',
      { ratio: '1:1', resolution: '1k' },
      [ref('reference', 'REF')]
    )
    expect(body.images).toEqual(['data:image/png;base64,REF'])
  })

  it('prefers exact width/height when provided', () => {
    const body = buildFluxImageBody(
      fluxModel,
      '横幅',
      { width: 2560, height: 1080, ratio: '21:9', resolution: '2k' },
      []
    )
    expect(body.width).toBe(2560)
    expect(body.height).toBe(1080)
    expect(body).not.toHaveProperty('aspect_ratio')
  })
})

describe('FLUX 3 Video', () => {
  it('builds t2v with duration, aspect ratio and resolution', () => {
    const body = buildFluxVideoBody(
      '狐狸穿过晨雾',
      {
        duration: 10,
        ratio: '16:9',
        resolution: 'fhd',
        generate_audio: false,
        safety_tolerance: 3
      },
      []
    )
    expect(body).toEqual({
      mode: 't2v',
      prompt: '狐狸穿过晨雾',
      duration: 10,
      aspect_ratio: '16:9',
      resolution: 'fhd',
      generate_audio: false,
      safety_tolerance: 3
    })
  })

  it('uses one keyframe for image-to-video', () => {
    const body = buildFluxVideoBody(
      '镜头推进',
      { duration: 8 },
      [ref('firstFrame', 'FIRST')]
    )
    expect(body.mode).toBe('i2v')
    expect(body.keyframes).toEqual(['data:image/png;base64,FIRST'])
  })

  it('pins first and last frames with timestamps', () => {
    const body = buildFluxVideoBody(
      '过渡',
      { duration: 8 },
      [ref('firstFrame', 'FIRST'), ref('lastFrame', 'LAST')]
    )
    expect(body.mode).toBe('i2v')
    expect(body.keyframes).toEqual([
      [0, 'data:image/png;base64,FIRST'],
      [8, 'data:image/png;base64,LAST']
    ])
  })

  it('clamps duration to 5–20s', () => {
    expect(buildFluxVideoBody('x', { duration: 1 }, []).duration).toBe(5)
    expect(buildFluxVideoBody('x', { duration: 99 }, []).duration).toBe(20)
  })
})

describe('Recraft / FLUX presets', () => {
  it('ships Recraft V4.1 raster and vector variants', () => {
    const ids = [
      'recraft-v4-1',
      'recraft-v4-1-pro',
      'recraft-v4-1-vector',
      'recraft-v4-1-pro-vector'
    ]
    for (const id of ids) {
      const preset = MODEL_PRESETS.find((item) => item.id === id)
      expect(preset, id).toBeDefined()
      expect(preset?.adapter, id).toBe('recraft-image')
      expect(preset?.remoteModel, id).toMatch(/^recraftv4_1/)
    }
  })

  it('ships FLUX 3.1 with ratio and resolution', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'flux-3-1-image')
    expect(preset).toMatchObject({
      adapter: 'flux-image',
      remoteModel: 'flux-3.1-image'
    })
    expect(
      preset?.params.find((param) => param.key === 'resolution')?.options?.map(
        (option) => option.value
      )
    ).toEqual(['1k', '2k', '4k', '1MP', '2MP', '4MP', '8MP'])
  })

  it('builds FLUX.2 Pro with width, height and seed', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'flux-2-pro')
    expect(preset).toMatchObject({
      adapter: 'flux-image',
      remoteModel: 'flux-2-pro'
    })
    const body = buildFluxImageBody(
      { ...fluxModel, remoteModel: 'flux-2-pro' },
      '两只赛车',
      { width: 1920, height: 1088, seed: 42, output_format: 'png' },
      [ref('reference')]
    )
    expect(body).toEqual({
      prompt: '两只赛车',
      images: ['data:image/png;base64,AAAA'],
      width: 1920,
      height: 1088,
      seed: 42,
      output_format: 'png',
      safety_tolerance: 2
    })
  })

  it('builds FLUX 3 Image with ratio, resolution and boolean grounding', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'flux-3-image')
    expect(preset).toMatchObject({
      adapter: 'flux-image',
      remoteModel: 'flux-3-image'
    })
    const body = buildFluxImageBody(
      { ...fluxModel, remoteModel: 'flux-3-image' },
      '两只赛车',
      {
        aspect_ratio: '21:9',
        resolution: '2k',
        grounding: false,
        output_format: 'jpeg'
      },
      []
    )
    expect(body).toEqual({
      prompt: '两只赛车',
      aspect_ratio: '21:9',
      resolution: '2k',
      output_format: 'jpeg',
      safety_tolerance: 2,
      grounding: false
    })
  })

  it('ships FLUX 3 Video with 5–20s and hd–uhd', () => {
    const preset = MODEL_PRESETS.find((item) => item.id === 'flux-3-video')
    expect(preset).toMatchObject({
      adapter: 'flux-video',
      remoteModel: 'flux-3-video'
    })
    expect(
      preset?.params.find((param) => param.key === 'duration')
    ).toMatchObject({ min: 5, max: 20 })
    expect(
      preset?.params.find((param) => param.key === 'resolution')?.options?.map(
        (option) => option.value
      )
    ).toEqual(['hd', 'fhd', 'qhd', 'uhd'])
  })
})
