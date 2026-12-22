import { describe, expect, it } from 'vitest'
import { modelModeIds, type ModelDef } from '@shared/provider-schema'
import { hydrateModelFromPreset, resolveDraftModel } from './model-draft'

describe('resolveDraftModel', () => {
  it('hydrates preset inputs, modes and params for a discovered Agnes image model', () => {
    const model: ModelDef = {
      id: 'remote_agnes-image-2.5-flash',
      preset: 'agnes-image-2.5-flash',
      name: 'Agnes 2.5 Flash 图像',
      remoteModel: 'agnes-image-2.5-flash',
      capability: 'image.t2i',
      params: []
    }

    const resolved = resolveDraftModel(
      {
        name: 'Agnes AI',
        baseUrl: 'https://api.agnes-ai.cn/v1',
        type: 'openai-compat',
        models: []
      },
      model
    )

    expect(resolved.inputs).toEqual(['text', 'image'])
    expect(modelModeIds(resolved)).toEqual(['t2i', 'i2i'])
    expect(resolved.params.some((param) => param.key === 'size')).toBe(true)
  })
})

describe('hydrateModelFromPreset', () => {
  it('fills missing preset fields for a raw draft model', () => {
    const hydrated = hydrateModelFromPreset({
      id: 'remote_agnes-image-2.5-flash',
      preset: 'agnes-image-2.5-flash',
      name: 'Agnes 2.5 Flash 图像',
      remoteModel: 'agnes-image-2.5-flash',
      capability: 'image.t2i',
      params: []
    })

    expect(hydrated.inputs).toEqual(['text', 'image'])
    expect(modelModeIds(hydrated)).toEqual(['t2i', 'i2i'])
  })

  it('keeps explicit fields and explicit empty params', () => {
    const model: ModelDef = {
      id: 'custom-agnes',
      preset: 'agnes-image-2.5-flash',
      name: 'Custom Agnes',
      remoteModel: 'agnes-image-2.5-flash',
      capability: 'image.t2i',
      inputs: ['text'],
      modes: ['t2i'],
      params: []
    }

    const hydrated = hydrateModelFromPreset(model)

    expect(hydrated.inputs).toEqual(['text'])
    expect(modelModeIds(hydrated)).toEqual(['t2i'])
    expect(hydrated.params).toEqual([])
  })
})
