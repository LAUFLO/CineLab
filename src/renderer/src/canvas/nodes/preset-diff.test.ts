import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import { diffPresetUpgrade } from './preset-diff'

function model(overrides: Partial<ModelDef> = {}): ModelDef {
  return {
    id: 'model',
    name: 'Model',
    capability: 'image.t2i',
    remoteModel: 'model',
    modes: ['t2i', 'i2i'],
    inputs: ['text', 'image'],
    features: [],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        options: [{ value: '2K', label: '2K' }],
        defaultValue: '2K'
      },
      {
        key: 'style',
        label: '风格',
        type: 'text'
      }
    ],
    ...overrides
  }
}

describe('diffPresetUpgrade', () => {
  it('reports no changes for an identical preset', () => {
    const diff = diffPresetUpgrade(model(), model(), undefined)
    expect(diff.hasChanges).toBe(false)
    expect(diff.params).toEqual({ added: [], removed: [], changed: [] })
  })

  it('reports added, removed and changed params', () => {
    const current = model()
    const next = model({
      params: [
        {
          key: 'size',
          label: '尺寸',
          type: 'select',
          options: [{ value: '1K', label: '1K' }],
          defaultValue: '1K'
        },
        {
          key: 'seed',
          label: '种子',
          type: 'number'
        }
      ]
    })
    const diff = diffPresetUpgrade(current, next, undefined)

    expect(diff.hasChanges).toBe(true)
    expect(diff.params.added).toEqual(['seed'])
    expect(diff.params.removed).toEqual(['style'])
    expect(diff.params.changed).toEqual(['size'])
  })

  it('applies overrides before diffing', () => {
    const next = model({
      params: [
        ...model().params,
        { key: 'seed', label: '种子', type: 'number' }
      ]
    })
    const diff = diffPresetUpgrade(model(), next, {
      params: { disable: ['seed'] }
    })

    expect(diff.params.added).toEqual([])
    expect(diff.hasChanges).toBe(false)
  })

  it('reports input, mode and feature changes', () => {
    const current = model({
      modes: ['t2i'],
      inputs: ['text'],
      features: [],
      operations: []
    })
    const next = model({
      modes: ['t2i', 'i2i'],
      inputs: ['text', 'image'],
      features: ['mask'],
      operations: ['shot-retake']
    })
    const diff = diffPresetUpgrade(current, next, undefined)

    expect(diff.inputs.added).toEqual(['image'])
    expect(diff.modes.added).toEqual(['i2i'])
    expect(diff.features.added).toEqual(['mask'])
    expect(diff.operations.added).toEqual(['shot-retake'])
    expect(diff.hasChanges).toBe(true)
  })
})
