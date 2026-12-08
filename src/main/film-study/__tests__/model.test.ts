import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'

const listProviders = vi.fn()
const resolveProvider = vi.fn()

vi.mock('../../settings/store', () => ({
  listProviders: (...args: unknown[]) => listProviders(...args),
  resolveProvider: (...args: unknown[]) => resolveProvider(...args)
}))

import { resolveStudyModel } from '../model'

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

function config(id: string, models: ModelDef[], hasKey = true) {
  return {
    id,
    name: id,
    type: 'openai-compat' as const,
    baseUrl: 'https://example.com',
    models,
    hasKey,
    hasSecret: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
}

function resolved(models: ModelDef[], patch: Record<string, unknown> = {}) {
  return {
    type: 'openai-compat' as const,
    baseUrl: 'https://example.com',
    apiKey: 'test-key',
    secretKey: '',
    models,
    ...patch
  }
}

beforeEach(() => {
  listProviders.mockReset()
  resolveProvider.mockReset()
})

describe('resolveStudyModel', () => {
  it('auto-selects the first provider with a key and vision model', async () => {
    const vision = model('vision')
    listProviders.mockResolvedValue([
      config('no-key', [vision], false),
      config('with-key', [vision])
    ])
    resolveProvider.mockResolvedValue(resolved([vision]))

    await expect(resolveStudyModel()).resolves.toMatchObject({
      modelKey: 'with-key/vision'
    })
  })

  it('accepts local adapters without an API key', async () => {
    const vision = model('vision')
    listProviders.mockResolvedValue([config('local:demo', [vision], false)])
    resolveProvider.mockResolvedValue(
      resolved([vision], { apiKey: '', authRequired: false })
    )

    await expect(resolveStudyModel()).resolves.toMatchObject({
      modelKey: 'local:demo/vision'
    })
  })

  it('rejects when no vision model exists', async () => {
    listProviders.mockResolvedValue([config('a', [model('plain', { inputs: [] })])])

    await expect(resolveStudyModel()).rejects.toMatchObject({
      code: 'filmStudy.modelRequired'
    })
  })

  it('rejects a selected model without an API key', async () => {
    const vision = model('vision')
    resolveProvider.mockResolvedValue(resolved([vision], { apiKey: '' }))

    await expect(resolveStudyModel('a/vision')).rejects.toMatchObject({
      code: 'filmStudy.modelUnavailable'
    })
  })

  it('rejects a selected model that is not a vision chat model', async () => {
    const plain = model('plain', { inputs: [] })
    resolveProvider.mockResolvedValue(resolved([plain]))

    await expect(resolveStudyModel('a/plain')).rejects.toMatchObject({
      code: 'filmStudy.modelUnavailable'
    })
  })
})
