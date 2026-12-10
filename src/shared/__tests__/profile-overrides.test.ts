import { describe, expect, it } from 'vitest'
import type { ModelDef } from '../provider-schema'
import { applyProfileOverrides } from '../output/profile'

function baseModel(): ModelDef {
  return {
    id: 'demo',
    name: 'Demo',
    capability: 'image.t2i',
    remoteModel: 'gpt-image-2.6-sunburst',
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        origin: 'preset',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'quality',
        label: '画质',
        type: 'select',
        origin: 'preset',
        options: [{ value: 'auto', label: '自动' }],
        defaultValue: 'auto'
      }
    ]
  }
}

describe('applyProfileOverrides', () => {
  it('overrides a single field and keeps the rest of the preset', () => {
    const result = applyProfileOverrides(baseModel(), {
      params: {
        set: {
          size: { defaultValue: '1536x1024' }
        }
      }
    })
    expect(result.params.find((param) => param.key === 'size')?.defaultValue).toBe(
      '1536x1024'
    )
    expect(result.params.find((param) => param.key === 'quality')?.defaultValue).toBe(
      'auto'
    )
  })

  it('keeps preset origin when only a value changes', () => {
    const result = applyProfileOverrides(baseModel(), {
      params: {
        set: {
          size: { defaultValue: '1536x1024' }
        }
      }
    })

    const size = result.params.find((param) => param.key === 'size')
    expect(size?.defaultValue).toBe('1536x1024')
    expect(size?.origin).toBe('preset')
  })

  it('marks explicit wire config as user', () => {
    const result = applyProfileOverrides(baseModel(), {
      params: {
        set: {
          size: { wirePath: 'custom_size', transport: 'body' }
        }
      }
    })

    const size = result.params.find((param) => param.key === 'size')
    expect(size?.wirePath).toBe('custom_size')
    expect(size?.origin).toBe('user')
  })

  it('adds and removes params', () => {
    const result = applyProfileOverrides(baseModel(), {
      params: {
        add: [{ key: 'seed', label: '种子', type: 'number', role: 'seed' }],
        remove: ['quality']
      }
    })
    expect(result.params.map((param) => param.key)).toEqual(['size', 'seed'])
  })

  it('disables a param without deleting it', () => {
    const result = applyProfileOverrides(baseModel(), {
      params: { disable: ['quality'] }
    })
    expect(result.params.find((param) => param.key === 'quality')?.disabled).toBe(
      true
    )
  })

  it('keeps overrides when the preset upgrades', () => {
    const override = {
      params: { set: { quality: { defaultValue: 'high' as const } } }
    }
    const upgraded = baseModel()
    upgraded.params = upgraded.params.map((param) =>
      param.key === 'quality'
        ? {
            ...param,
            options: [
              { value: 'auto', label: '自动' },
              { value: 'high', label: '高' }
            ]
          }
        : param
    )
    const result = applyProfileOverrides(upgraded, override)
    const quality = result.params.find((param) => param.key === 'quality')
    expect(quality?.defaultValue).toBe('high')
    expect(quality?.options?.map((option) => option.value)).toEqual([
      'auto',
      'high'
    ])
  })

  it('merges output contract differences', () => {
    const result = applyProfileOverrides(baseModel(), {
      output: { allowCustomSize: false }
    })
    expect(result.output?.strategy).toBe('native-size')
    expect((result.output as { allowCustomSize?: boolean }).allowCustomSize).toBe(
      false
    )
  })
})
