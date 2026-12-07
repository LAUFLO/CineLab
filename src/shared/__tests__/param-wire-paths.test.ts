import { describe, expect, it } from 'vitest'
import type { ModelDef } from '../provider-schema'
import {
  applyParamWirePaths,
  resolveParamWireField
} from '../param-wire-paths'
import { MODEL_PRESETS } from '../provider-schema'

function model(patch: Partial<ModelDef> = {}): ModelDef {
  return {
    id: 'test',
    name: 'Test',
    capability: 'video.t2v',
    remoteModel: 'test',
    params: [],
    ...patch
  }
}

describe('applyParamWirePaths', () => {
  it('maps Agnes duration/ratio/resolution to wire fields', () => {
    const result = applyParamWirePaths(
      model({
        id: 'agnes-video-2.5-flash',
        remoteModel: 'agnes-video-2.5-flash',
        params: [
          { key: 'duration', label: '时长', type: 'number', role: 'duration' },
          { key: 'ratio', label: '比例', type: 'text', role: 'ratio' },
          {
            key: 'resolution',
            label: '分辨率',
            type: 'text',
            role: 'resolution'
          }
        ]
      })
    )

    expect(result.params.map((param) => param.key)).toEqual([
      'seconds',
      'aspect_ratio',
      'size'
    ])
    expect(result.params.map((param) => param.legacyKey)).toEqual([
      'duration',
      'ratio',
      'resolution'
    ])
  })

  it('maps Seedream nested fields and marks derived fields as branch', () => {
    const result = applyParamWirePaths(
      model({
        id: 'doubao-seedream-5-5',
        remoteModel: 'doubao-seedream-5-5',
        capability: 'image.t2i',
        params: [
          { key: 'ratio', label: '比例', type: 'text' },
          { key: 'size', label: '尺寸', type: 'text' },
          { key: 'n', label: '数量', type: 'number' },
          {
            key: 'layer_max_images',
            label: '图层数量',
            type: 'number'
          },
          {
            key: 'text_recognition',
            label: '文字识别',
            type: 'boolean'
          }
        ]
      })
    )

    expect(result.params).toEqual([
      expect.objectContaining({ key: 'ratio', transport: 'control' }),
      expect.objectContaining({ key: 'size', transport: 'control' }),
      expect.objectContaining({ key: 'n', transport: 'control' }),
      expect.objectContaining({
        key: 'layer_decomposition_options.max_images',
        legacyKey: 'layer_max_images'
      }),
      expect.objectContaining({
        key: 'layer_decomposition_options.text_recognition',
        legacyKey: 'text_recognition'
      })
    ])
  })

  it('leaves no built-in params on the legacy wirePath field', () => {
    const leftovers = MODEL_PRESETS.flatMap((model) =>
      model.params
        .filter((param) => param.wirePath)
        .map((param) => `${model.id}:${param.key}:${param.wirePath}`)
    )

    expect(leftovers).toEqual([])
  })

  it('migrates built-in Agnes keys to wire names', () => {
    const agnes = MODEL_PRESETS.find(
      (model) => model.id === 'agnes-video-2.5-flash'
    )
    expect(agnes).toBeDefined()

    const keys = agnes?.params.map((param) => param.key) ?? []
    expect(keys).toContain('seconds')
    expect(keys).toContain('aspect_ratio')
    expect(keys).not.toContain('duration')
    expect(
      agnes?.params.find((param) => param.key === 'seconds')?.legacyKey
    ).toBe('duration')
  })

  it('does not apply built-in control defaults to user params', () => {
    const result = applyParamWirePaths(
      model({
        remoteModel: 'doubao-seedream-5-5',
        capability: 'image.t2i',
        params: [
          {
            key: 'n',
            label: '数量',
            type: 'number',
            origin: 'user'
          }
        ]
      })
    )

    expect(result.params[0]).toMatchObject({ key: 'n', origin: 'user' })
    expect(result.params[0].transport).toBeUndefined()
  })

  it('resolves semantic template keys through the model wire rule', () => {
    expect(
      resolveParamWireField({ remoteModel: 'agnes-video-2.5' }, 'duration')
    ).toEqual({ key: 'seconds' })
    expect(
      resolveParamWireField({ remoteModel: 'agnes-video-2.5' }, 'ratio')
    ).toEqual({ key: 'aspect_ratio' })
    expect(
      resolveParamWireField(
        { remoteModel: 'doubao-seedream-5-5' },
        'ratio'
      )
    ).toEqual({ key: 'ratio', transport: 'control' })
    expect(
      resolveParamWireField({ remoteModel: 'unknown-model' }, 'duration')
    ).toEqual({ key: 'duration' })
  })

  it('leaves other models unchanged', () => {
    const original = model({
      params: [{ key: 'duration', label: '时长', type: 'number' }]
    })
    expect(applyParamWirePaths(original)).toBe(original)
  })
})
