import { describe, expect, it } from 'vitest'
import type { ModelDef } from '../provider-schema'
import {
  applyDeclaredParams,
  findParamByRole,
  isForbiddenParamPath,
  normalizeParamKeys,
  parseParamPath,
  setParamPath
} from '../param-path'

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

describe('parseParamPath', () => {
  it('parses flat, dotted and array paths', () => {
    expect(parseParamPath('generate_audio')).toEqual(['generate_audio'])
    expect(parseParamPath('settings.audio')).toEqual(['settings', 'audio'])
    expect(parseParamPath('response_format[0].duration')).toEqual([
      'response_format',
      0,
      'duration'
    ])
    expect(parseParamPath('a[0][1].b')).toEqual(['a', 0, 1, 'b'])
  })

  it('rejects empty, malformed and prototype paths', () => {
    expect(parseParamPath('')).toBeNull()
    expect(parseParamPath('a.')).toBeNull()
    expect(parseParamPath('a[]')).toBeNull()
    expect(parseParamPath('a[-1]')).toBeNull()
    expect(parseParamPath('__proto__.x')).toBeNull()
    expect(parseParamPath('constructor.x')).toBeNull()
    expect(isForbiddenParamPath('__proto__.x')).toBe(true)
  })
})

describe('setParamPath', () => {
  it('writes nested objects and arrays', () => {
    const body: Record<string, unknown> = {}
    setParamPath(body, 'settings.audio', false)
    setParamPath(body, 'response_format[0].duration', '5s')

    expect(body).toEqual({
      settings: { audio: false },
      response_format: [{ duration: '5s' }]
    })
  })

  it('merges into existing structures', () => {
    const body: Record<string, unknown> = {
      response_format: [{ type: 'video' }]
    }
    setParamPath(body, 'response_format[0].duration', '5s')

    expect(body).toEqual({
      response_format: [{ type: 'video', duration: '5s' }]
    })
  })

  it('throws on conflicting structures', () => {
    const body: Record<string, unknown> = { settings: 'text' }
    expect(() => setParamPath(body, 'settings.audio', true)).toThrow(
      '参数字段冲突'
    )

    const arrayBody: Record<string, unknown> = { items: {} }
    expect(() => setParamPath(arrayBody, 'items[0]', true)).toThrow(
      '参数字段冲突'
    )
  })
})

describe('applyDeclaredParams', () => {
  it('sends declared params by wirePath and keeps false/empty string', () => {
    const body: Record<string, unknown> = {}
    const target = model({
      params: [
        {
          key: 'duration',
          label: '时长',
          type: 'number',
          wirePath: 'seconds'
        },
        {
          key: 'generate_audio',
          label: '生成音频',
          type: 'boolean',
          wirePath: 'settings.audio'
        },
        {
          key: 'negative_prompt',
          label: '负面词',
          type: 'text'
        }
      ]
    })

    applyDeclaredParams(body, target, {
      duration: 5,
      generate_audio: false,
      negative_prompt: ''
    })

    expect(body).toEqual({
      seconds: 5,
      settings: { audio: false },
      negative_prompt: ''
    })
  })

  it('skips consumed, non-body, undefined and null params', () => {
    const body: Record<string, unknown> = {}
    const target = model({
      params: [
        { key: 'duration', label: '时长', type: 'number', wirePath: 'seconds' },
        { key: 'voice', label: '音色', type: 'text', transport: 'url' },
        { key: 'seed', label: '种子', type: 'number' },
        { key: 'note', label: '备注', type: 'text' }
      ]
    })

    applyDeclaredParams(
      body,
      target,
      { duration: 5, voice: 'alloy', seed: null },
      { consumed: ['duration'] }
    )

    expect(body).toEqual({})
  })

  it('does not overwrite protected fields', () => {
    const body: Record<string, unknown> = { model: 'safe' }
    const target = model({
      params: [{ key: 'model', label: '模型', type: 'text' }]
    })

    applyDeclaredParams(body, target, { model: 'evil' }, { protect: ['model'] })

    expect(body.model).toBe('safe')
  })
})

describe('normalizeParamKeys', () => {
  const migrated = model({
    params: [
      {
        key: 'seconds',
        label: '时长',
        type: 'number',
        role: 'duration',
        legacyKey: 'duration'
      },
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'text',
        role: 'ratio',
        legacyKey: 'ratio'
      }
    ]
  })

  it('maps old node params to the new key', () => {
    expect(normalizeParamKeys(migrated, { duration: 5 })).toEqual({
      seconds: 5
    })
  })

  it('keeps the new key when both exist and removes the old one', () => {
    expect(normalizeParamKeys(migrated, { seconds: 8, duration: 5 })).toEqual({
      seconds: 8
    })
  })

})

describe('findParamByRole', () => {
  it('finds the first param by role in declaration order', () => {
    const target = model({
      params: [
        {
          key: 'duration',
          label: '时长',
          type: 'number',
          role: 'duration'
        },
        {
          key: 'seconds',
          label: '秒数',
          type: 'number',
          role: 'duration'
        }
      ]
    })

    expect(findParamByRole(target, { seconds: 8 }, 'duration')).toEqual({
      def: expect.objectContaining({ key: 'seconds' }),
      key: 'seconds',
      value: 8
    })
  })

  it('returns undefined when no value is present', () => {
    const target = model({
      params: [{ key: 'duration', label: '时长', type: 'number', role: 'duration' }]
    })
    expect(findParamByRole(target, {}, 'duration')).toBeUndefined()
  })
})
