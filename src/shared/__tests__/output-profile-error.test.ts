import { describe, expect, it } from 'vitest'
import type { ModelDef } from '../provider-schema'
import { classifyCapabilityError } from '../output/profile-error'
import { applyProfileOverrides, mergeProfileOverride } from '../output/profile'

const imageModel: ModelDef = {
  id: 'image-model',
  name: 'Image Model',
  capability: 'image.t2i',
  remoteModel: 'image-model',
  modes: ['t2i', 'i2i'],
  inputs: ['text', 'image'],
  params: [
    {
      key: 'size',
      label: '尺寸',
      type: 'select',
      role: 'size',
      options: [{ value: '1K', label: '1K' }],
      defaultValue: '1K'
    },
    {
      key: 'ratio',
      label: '比例',
      type: 'select',
      role: 'ratio',
      options: [{ value: '1:1', label: '1:1' }],
      defaultValue: '1:1'
    },
    {
      key: 'style',
      label: '风格',
      type: 'text'
    }
  ]
}

describe('classifyCapabilityError', () => {
  it('classifies unsupported parameters and disables the param', () => {
    const result = classifyCapabilityError({
      message: 'Unsupported parameter: "style"',
      model: imageModel
    })

    expect(result).toMatchObject({
      kind: 'parameter',
      code: 'capability.parameter',
      paramKey: 'style',
      override: { params: { disable: ['style'] } }
    })
  })

  it('classifies invalid size and switches image output to ratio', () => {
    const result = classifyCapabilityError({
      message: 'invalid size: 9999x9999 is not supported',
      model: imageModel
    })

    expect(result?.kind).toBe('size')
    expect(result?.override).toMatchObject({
      output: { strategy: 'native-ratio', wire: { ratio: 'ratio' } },
      params: { disable: ['size'] }
    })
  })

  it('classifies aspect ratio errors and switches to size', () => {
    const result = classifyCapabilityError({
      message: 'aspect ratio 21:9 is not supported',
      model: imageModel
    })

    expect(result?.kind).toBe('ratio')
    expect(result?.override).toMatchObject({
      output: { strategy: 'native-size', wire: { size: 'size' } },
      params: { disable: ['ratio'] }
    })
  })

  it('classifies unsupported modes and removes the mode', () => {
    const result = classifyCapabilityError({
      message: 'mode i2i is not supported for this model',
      model: imageModel
    })

    expect(result?.kind).toBe('mode')
    expect(result?.modeId).toBe('i2i')
    expect(result?.override?.modes).toEqual(['t2i'])
  })

  it('classifies auth and quota without a profile override', () => {
    expect(
      classifyCapabilityError({ message: 'Unauthorized', status: 401 })
    ).toMatchObject({ kind: 'auth', code: 'capability.auth' })
    expect(
      classifyCapabilityError({ message: 'rate limit exceeded', status: 429 })
    ).toMatchObject({ kind: 'quota', code: 'capability.quota' })
  })

  it('returns null for unrelated errors', () => {
    expect(
      classifyCapabilityError({ message: 'internal server error', model: imageModel })
    ).toBeNull()
  })
})

describe('mergeProfileOverride', () => {  it('merges params by union and replaces arrays', () => {
    const merged = mergeProfileOverride(
      {
        inputs: ['text', 'image'],
        params: { disable: ['style'], set: { size: { defaultValue: '1K' } } }
      },
      {
        inputs: ['text'],
        params: {
          disable: ['ratio'],
          set: { size: { min: 1 }, ratio: { defaultValue: '1:1' } }
        },
        output: { fallback: 'nearest' }
      }
    )

    expect(merged.inputs).toEqual(['text'])
    expect(merged.params?.disable).toEqual(['style', 'ratio'])
    expect(merged.params?.set?.size).toEqual({ defaultValue: '1K', min: 1 })
    expect(merged.params?.set?.ratio).toEqual({ defaultValue: '1:1' })
    expect(merged.output).toEqual({ fallback: 'nearest' })
  })

  it('returns the patch when there is no base override', () => {
    const patch = { params: { disable: ['style'] } }
    expect(mergeProfileOverride(undefined, patch)).toBe(patch)
  })
})

describe('applyProfileOverrides with a newer preset', () => {
  it('keeps user-removed params out while adding new preset fields', () => {
    const nextPreset: ModelDef = {
      ...imageModel,
      params: [
        ...imageModel.params,
        { key: 'new_field', label: '新字段', type: 'text' }
      ]
    }
    const upgraded = applyProfileOverrides(nextPreset, {
      params: { remove: ['style'] }
    })

    expect(upgraded.params.map((param) => param.key)).toEqual([
      'size',
      'ratio',
      'new_field'
    ])
  })
})
