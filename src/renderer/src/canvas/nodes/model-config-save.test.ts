import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import {
  applyModelConfigValue,
  type ModelConfigValue
} from './model-config-save'

const presetModel: ModelDef = {
  id: 'seedream-custom',
  name: 'Seedream Custom',
  capability: 'image.t2i',
  remoteModel: 'doubao-seedream-5-5-261028',
  preset: 'doubao-seedream-5-5',
  source: { kind: 'preset', confidence: 'high' },
  inputs: ['text'],
  modes: ['t2i'],
  features: [],
  params: [
    {
      key: 'size',
      label: '尺寸',
      type: 'select',
      options: [{ value: '1K', label: '1K' }]
    }
  ]
}

function value(overrides: Partial<ModelConfigValue> = {}): ModelConfigValue {
  return {
    params: [
      ...presetModel.params,
      { key: 'seed', label: '种子', type: 'number' }
    ],
    inputs: ['text', 'image'],
    operations: [],
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    features: ['mask'],
    ...overrides
  }
}

describe('applyModelConfigValue', () => {
  it('detaches the preset and keeps current params/capabilities', () => {
    const next = applyModelConfigValue(presetModel, {
      ...value(),
      detachPreset: true
    })

    expect(next.preset).toBeUndefined()
    expect(next.source).toEqual({ kind: 'manual' })
    expect(next.params.map((param) => param.key)).toEqual(['size', 'seed'])
    expect(next.inputs).toEqual(['text', 'image'])
    expect(next.modes).toEqual([{ id: 't2i' }, { id: 'i2i' }])
    expect(next.features).toEqual(['mask'])
  })

  it('keeps the preset reference when detach is not requested', () => {
    const next = applyModelConfigValue(presetModel, value())

    expect(next.preset).toBe('doubao-seedream-5-5')
    expect(next.source).toEqual({ kind: 'preset', confidence: 'high' })
    expect(next.params).toBeUndefined()
    expect(next.inputs).toBeUndefined()
    expect(next.modes).toBeUndefined()
    expect(next.features).toBeUndefined()
    expect(next.operations).toBeUndefined()
  })

  it('does not mutate the original model', () => {
    const next = applyModelConfigValue(presetModel, {
      ...value(),
      detachPreset: true
    })

    expect(next).not.toBe(presetModel)
    expect(presetModel.preset).toBe('doubao-seedream-5-5')
    expect(presetModel.source).toEqual({
      kind: 'preset',
      confidence: 'high'
    })
  })

  it('saves and clears reference limits', () => {
    const saved = applyModelConfigValue(
      presetModel,
      value({ maxImages: 5, maxAudios: 2, maxVideos: 1 })
    )
    expect(saved.maxImages).toBe(5)
    expect(saved.maxAudios).toBe(2)
    expect(saved.maxVideos).toBe(1)

    const cleared = applyModelConfigValue(saved, value())
    expect(cleared.maxImages).toBeUndefined()
    expect(cleared.maxAudios).toBeUndefined()
    expect(cleared.maxVideos).toBeUndefined()
  })

  it('carries profileOverrides through both branches', () => {
    const overrides = { params: { disable: ['watermark'] } }
    expect(
      applyModelConfigValue(presetModel, {
        ...value(),
        profileOverrides: overrides,
        detachPreset: true
      }).profileOverrides
    ).toEqual(overrides)
    expect(
      applyModelConfigValue(presetModel, {
        ...value(),
        profileOverrides: overrides
      }).profileOverrides
    ).toEqual(overrides)
  })
})
