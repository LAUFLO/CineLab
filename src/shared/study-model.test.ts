import { describe, expect, it } from 'vitest'
import type { ModelDef, ProviderConfig } from './provider-schema'
import {
  isStudyVisionModel,
  listStudyModels,
  validateStudyModel
} from './study-model'

function model(id: string, patch: Partial<ModelDef> = {}): ModelDef {
  return {
    id,
    name: id,
    capability: 'text.chat',
    remoteModel: id,
    params: [],
    inputs: ['image'],
    ...patch
  }
}

function provider(
  id: string,
  models: ModelDef[],
  patch: Partial<ProviderConfig> = {}
): ProviderConfig {
  return {
    id,
    name: id,
    type: 'openai-compat',
    baseUrl: 'https://example.com',
    models,
    hasKey: true,
    hasSecret: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch
  }
}

describe('isStudyVisionModel', () => {
  it('requires text chat with image input', () => {
    expect(isStudyVisionModel(model('vision'))).toBe(true)
    expect(isStudyVisionModel(model('text', { inputs: [] }))).toBe(false)
    expect(
      isStudyVisionModel(
        model('image', { capability: 'image.t2i', inputs: ['image'] })
      )
    ).toBe(false)
  })
})

describe('listStudyModels', () => {
  it('skips providers without a key and non-vision models', () => {
    const providers = [
      provider('a', [model('vision'), model('plain', { inputs: [] })]),
      provider('b', [model('hidden')], { hasKey: false }),
      provider('local:demo', [model('local-vision')], { hasKey: false })
    ]

    expect(listStudyModels(providers).map((item) => item.value)).toEqual([
      'a/vision',
      'local:demo/local-vision'
    ])
  })
})

describe('validateStudyModel', () => {
  const providers = [
    provider('a', [model('vision')]),
    provider('b', [model('other')])
  ]

  it('auto-selects the first available vision model', () => {
    expect(validateStudyModel(providers)).toEqual({
      ok: true,
      modelKey: 'a/vision'
    })
    expect(validateStudyModel(providers, 'none')).toEqual({
      ok: true,
      modelKey: 'a/vision'
    })
  })

  it('keeps an explicitly selected model', () => {
    expect(validateStudyModel(providers, 'b/other')).toEqual({
      ok: true,
      modelKey: 'b/other'
    })
  })

  it('rejects an unavailable model instead of falling back', () => {
    expect(validateStudyModel(providers, 'missing/model')).toEqual({
      ok: false,
      reason: 'unavailable'
    })
  })

  it('requires a model when none is available', () => {
    expect(validateStudyModel([])).toEqual({
      ok: false,
      reason: 'required'
    })
  })
})
