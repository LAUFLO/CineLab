import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import { deriveProfileOverride } from './model-profile-form'

const model: ModelDef = {
  id: 'seedream',
  name: 'Seedream',
  capability: 'image.t2i',
  remoteModel: 'doubao-seedream-5-5-261028',
  inputs: ['text', 'image'],
  features: ['ocr'],
  source: { kind: 'preset', confidence: 'low' },
  params: [
    {
      key: 'size',
      label: '尺寸',
      type: 'select',
      role: 'size',
      options: [
        { value: '1K', label: '1K' },
        { value: '2K', label: '2K' }
      ],
      defaultValue: '1K'
    },
    {
      key: 'ratio',
      label: '比例',
      type: 'select',
      role: 'ratio',
      options: [
        { value: '1:1', label: '1:1' },
        { value: '16:9', label: '16:9' }
      ],
      defaultValue: '1:1'
    }
  ]
}

describe('deriveProfileOverride', () => {
  it('returns undefined when the form matches the preset', () => {
    expect(deriveProfileOverride(model, structuredClone(model))).toBeUndefined()
  })

  it('stores only wire changes and ignores translated labels', () => {
    const current = structuredClone(model)
    current.params[0] = {
      ...current.params[0],
      label: '尺寸（已翻译）',
      defaultValue: '2K'
    }

    expect(deriveProfileOverride(model, current)).toEqual({
      params: {
        set: {
          size: { defaultValue: '2K' }
        }
      }
    })
  })

  it('captures inputs, features and added params', () => {
    const current = structuredClone(model)
    current.inputs = ['text']
    current.features = []
    current.params = [
      ...current.params,
      {
        key: 'seed',
        label: '种子',
        type: 'number',
        role: 'seed'
      }
    ]

    expect(deriveProfileOverride(model, current)).toMatchObject({
      inputs: ['text'],
      features: [],
      params: {
        add: [expect.objectContaining({ key: 'seed' })]
      }
    })
  })
})
