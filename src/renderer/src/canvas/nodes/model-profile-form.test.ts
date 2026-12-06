import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import {
  deriveProfileOverride,
  parseProfileOverrides,
  profileSummary,
  toggleProfileInput
} from './model-profile-form'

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

describe('profileSummary', () => {
  it('exposes capability, inputs, modes and output strategy', () => {
    const summary = profileSummary(model)
    expect(summary.capability).toBe('文生图')
    expect(summary.inputs).toContain('文本')
    expect(summary.inputs).toContain('图片')
    expect(summary.strategy).toBe('ratio-size-map')
    expect(summary.resolutions).toEqual(['1K', '2K'])
    expect(summary.ratios).toContain('16:9')
    expect(summary.confidence).toBe('low')
  })
})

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

describe('parseProfileOverrides', () => {
  it('returns undefined for empty text', () => {
    expect(parseProfileOverrides('')).toBeUndefined()
    expect(parseProfileOverrides('   ')).toBeUndefined()
  })

  it('parses valid params overrides', () => {
    const value = parseProfileOverrides(
      JSON.stringify({ params: { disable: ['watermark'], set: { size: { defaultValue: '1K' } } } })
    )
    expect(value?.params?.disable).toEqual(['watermark'])
    expect(value?.params?.set?.size.defaultValue).toBe('1K')
  })

  it('accepts operations overrides from migrated configs', () => {
    const value = parseProfileOverrides(
      JSON.stringify({ operations: ['shot-retake'] })
    )
    expect(value?.operations).toEqual(['shot-retake'])
  })

  it('rejects invalid JSON', () => {
    expect(() => parseProfileOverrides('{')).toThrow('不是合法 JSON')
  })

  it('rejects unknown keys', () => {
    expect(() => parseProfileOverrides('{"foo":1}')).toThrow('不支持字段')
  })

  it('rejects non-array params.remove', () => {
    expect(() => parseProfileOverrides('{"params":{"remove":"x"}}')).toThrow(
      'params.remove 必须是数组'
    )
  })

  it('rejects non-object output', () => {
    expect(() => parseProfileOverrides('{"output":[]}')).toThrow(
      'output 必须是对象'
    )
  })
})

describe('toggleProfileInput', () => {
  it('turns off an input and preserves other overrides', () => {
    const next = toggleProfileInput(
      JSON.stringify({ params: { disable: ['watermark'] } }),
      model,
      'image'
    )
    const value = parseProfileOverrides(next)
    expect(value?.inputs).toEqual(['text'])
    expect(value?.params?.disable).toEqual(['watermark'])
  })

  it('turns an input back on', () => {
    const next = toggleProfileInput(
      JSON.stringify({ inputs: ['text'] }),
      model,
      'image'
    )
    expect(parseProfileOverrides(next)?.inputs).toEqual(['text', 'image'])
  })

  it('rejects invalid JSON instead of overwriting it', () => {
    expect(() => toggleProfileInput('{', model, 'image')).toThrow(
      '不是合法 JSON'
    )
  })
})
