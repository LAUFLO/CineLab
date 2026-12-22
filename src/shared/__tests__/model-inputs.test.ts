import { describe, expect, it } from 'vitest'
import {
  MODEL_PRESETS,
  inferModelInputs,
  missingInputsFor,
  modelInputs,
  modelModeIds,
  supportsReferenceAudio,
  type ModelDef
} from '../provider-schema'

function model(patch: Partial<ModelDef>): ModelDef {
  return {
    id: 'm1',
    name: 'Model 1',
    capability: 'image.t2i',
    remoteModel: 'm1',
    params: [],
    ...patch
  }
}

describe('inferModelInputs', () => {
  it('keeps plain text-to-image models text-only', () => {
    expect(inferModelInputs({ capability: 'image.t2i', remoteModel: 'moss-image' })).toEqual([
      'text'
    ])
  })

  it('keeps Agnes image capability declared in the preset inputs', () => {
    const preset = MODEL_PRESETS.find(
      (item) => item.id === 'agnes-image-2.5-flash'
    )
    expect(preset?.inputs).toEqual(['text', 'image'])
    expect(
      inferModelInputs({
        capability: 'image.t2i',
        remoteModel: 'agnes-image-2.5-flash'
      })
    ).toEqual(['text'])
  })

  it('treats i2i as text plus image', () => {
    expect(inferModelInputs({ capability: 'image.i2i' })).toEqual(['text', 'image'])
  })

  it('declares Agnes Flash video inputs without video in the preset', () => {
    expect(
      MODEL_PRESETS.find((item) => item.id === 'agnes-video-2.5-flash')?.inputs
    ).toEqual(['text', 'image', 'audio'])
  })

  it('declares Agnes standard video inputs with video in the preset', () => {
    expect(
      MODEL_PRESETS.find((item) => item.id === 'agnes-video-2.5')?.inputs
    ).toEqual(['text', 'image', 'audio', 'video'])
  })

  it('detects video mode from http-template', () => {
    const inputs = inferModelInputs({
      capability: 'video.t2v',
      adapter: 'http-template',
      template: {
        mode: 'video',
        submit: { path: '/video/edit' },
        poll: { path: '/tasks/{{taskId}}', taskIdPath: 'id', resultPath: 'url' }
      }
    })

    expect(inputs).toContain('video')
  })

  it('does not add image support for text-only http-template', () => {
    const inputs = inferModelInputs({
      capability: 'video.t2v',
      adapter: 'http-template',
      template: {
        submit: { path: '/videos', bodyByMode: { text: { prompt: '{{prompt}}' } } },
        poll: { path: '/tasks/{{taskId}}', taskIdPath: 'id', resultPath: 'url' }
      }
    })

    expect(inputs).toEqual(['text'])
  })

  it('infers text, image and both modes for custom 3D http-template models', () => {
    const model: ModelDef = {
      id: 'hy-3d',
      name: 'HY 3D',
      capability: 'model3d.generate',
      remoteModel: 'hy-3d-3.6-flash',
      adapter: 'http-template',
      params: []
    }
    expect(inferModelInputs(model)).toEqual(['text', 'image'])
    expect(modelModeIds(model)).toEqual(['text-to-3d', 'image-to-3d'])
  })
})

describe('modelInputs', () => {
  it('prefers explicit inputs over inference', () => {
    expect(modelInputs(model({ inputs: ['text', 'video'] }))).toEqual([
      'text',
      'video'
    ])
  })

  it('falls back to inference when inputs are missing', () => {
    expect(modelInputs(model({ remoteModel: 'moss-image' }))).toEqual(['text'])
  })
})

describe('missingInputsFor', () => {
  it('returns inputs the model cannot receive', () => {
    const value = model({ inputs: ['text', 'image'] })
    expect(missingInputsFor(value, ['text', 'image', 'video'])).toEqual(['video'])
  })

  it('returns an empty list when all inputs are supported', () => {
    const value = model({ inputs: ['text', 'image', 'video'] })
    expect(missingInputsFor(value, ['text', 'video'])).toEqual([])
  })
})

describe('supportsReferenceAudio', () => {
  it('reads explicit inputs', () => {
    expect(
      supportsReferenceAudio(model({ inputs: ['text', 'image', 'audio'] }))
    ).toBe(true)
    expect(supportsReferenceAudio(model({ inputs: ['text', 'image'] }))).toBe(
      false
    )
  })

  it('falls back to known agnes adapters when inputs are missing', () => {
    expect(
      supportsReferenceAudio(model({ remoteModel: 'agnes-video-2.5-flash' }))
    ).toBe(true)
    expect(supportsReferenceAudio(model({ adapter: 'agnes-video' }))).toBe(true)
  })

  it('rejects other adapters without audio input', () => {
    expect(
      supportsReferenceAudio(
        model({ remoteModel: 'sora-2', adapter: 'sora-video' })
      )
    ).toBe(false)
  })
})
