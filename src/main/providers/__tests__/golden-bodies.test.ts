import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import { OFFICIAL_CONTRACTS } from '@shared/model-contracts'
import { buildAgnesBody } from '../agnes'
import { buildKlingBody } from '../kling'
import type { LoadedRef } from '../media'

function ref(base64: string, role: string): LoadedRef {
  return {
    dataUrl: `data:image/png;base64,${base64}`,
    base64,
    mime: 'image/png',
    role,
    media: 'image'
  }
}

const agnesModel: ModelDef = {
  id: 'agnes-video-2.5-flash',
  name: 'Agnes Video 2.5 Flash',
  capability: 'video.t2v',
  remoteModel: 'agnes-video-2.5-flash',
  adapter: 'agnes-video',
  params: []
}

const klingModel: ModelDef = {
  id: 'kling-2.5',
  name: 'Kling 2.5',
  capability: 'video.t2v',
  remoteModel: 'kling-v2-5',
  adapter: 'kling-video',
  params: []
}

describe('golden request bodies', () => {
  it('sends Agnes keyframes as pure base64 in contract fields', () => {
    const body = buildAgnesBody(
      agnesModel,
      'prompt',
      {},
      [ref('AAAA', 'firstFrame'), ref('BBBB', 'lastFrame')]
    )

    expect(body.mode).toBe('keyframe')
    expect(body[OFFICIAL_CONTRACTS['agnes-video']!.fields.firstFrame!]).toBe('AAAA')
    expect(body[OFFICIAL_CONTRACTS['agnes-video']!.fields.lastFrame!]).toBe('BBBB')
  })

  it('keeps Agnes reference images as data URLs', () => {
    const body = buildAgnesBody(agnesModel, 'prompt', {}, [
      ref('EEEE', 'reference')
    ])

    expect(body.images).toEqual(['data:image/png;base64,EEEE'])
  })

  it('uses the declared Agnes size instead of hardcoding 720P', () => {
    const body = buildAgnesBody(agnesModel, 'prompt', { size: '2K' }, [])
    expect(body.size).toBe('2K')
  })

  it('sends Kling keyframes as pure base64 in contract fields', () => {
    const body = buildKlingBody(
      klingModel,
      'prompt',
      {},
      [ref('CCCC', 'firstFrame'), ref('DDDD', 'lastFrame')]
    )

    expect(body[OFFICIAL_CONTRACTS['kling-video']!.fields.firstFrame!]).toBe('CCCC')
    expect(body[OFFICIAL_CONTRACTS['kling-video']!.fields.lastFrame!]).toBe('DDDD')
  })

  it('uses Kling 4.0 settings and keeps ratio out of the top level', () => {
    const model: ModelDef = {
      ...klingModel,
      id: 'kling-4-0',
      remoteModel: 'kling-4.0'
    }
    const body = buildKlingBody(
      model,
      'prompt',
      { resolution: '1080p', ratio: '9:16', duration: 12, generate_audio: true },
      [ref('CCCC', 'firstFrame')]
    )

    expect(body.settings).toEqual({
      resolution: '1080p',
      aspect_ratio: '9:16',
      duration: 12,
      audio: true
    })
    expect(body.aspect_ratio).toBeUndefined()
    expect(body.duration).toBeUndefined()
    expect(body.image).toBe('CCCC')
  })
})
