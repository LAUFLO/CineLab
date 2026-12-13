import { describe, expect, it } from 'vitest'
import type { ModelsFileProvider } from '@shared/models-file'
import {
  mergeModelPreset,
  sanitizeProviderForShare
} from '@shared/model-presets'

function provider(overrides: Partial<ModelsFileProvider> = {}): ModelsFileProvider {
  return {
    id: 'provider-a',
    name: 'Provider A',
    baseUrl: 'https://example.com/v1',
    apiKey: 'sk-local-secret',
    headers: { Authorization: 'Bearer local', 'X-Trace': 'keep' },
    models: [{ id: 'model-1', name: 'Model 1', remoteModel: 'model-1' }],
    ...overrides
  }
}

describe('model presets', () => {
  it('strips API keys and sensitive headers', () => {
    const shared = sanitizeProviderForShare(provider())
    expect(shared.apiKey).toBeUndefined()
    expect(shared.headers).toEqual({ 'X-Trace': 'keep' })
  })

  it('merges shared models while keeping local keys and headers', () => {
    const merged = mergeModelPreset(
      [provider()],
      [
        provider({
          name: 'Provider A shared',
          headers: { Authorization: 'Bearer remote' },
          models: [
            { id: 'model-1', name: 'Model 1 updated', remoteModel: 'model-1' },
            { id: 'model-2', name: 'Model 2', remoteModel: 'model-2' }
          ]
        })
      ]
    )
    expect(merged).toHaveLength(1)
    expect(merged[0].name).toBe('Provider A shared')
    expect(merged[0].apiKey).toBe('sk-local-secret')
    expect(merged[0].headers).toEqual({ Authorization: 'Bearer local', 'X-Trace': 'keep' })
    expect(merged[0].models.map((model) => model.name)).toEqual([
      'Model 1 updated',
      'Model 2'
    ])
  })

  it('appends new providers without keys', () => {
    const merged = mergeModelPreset(
      [],
      [provider({ id: 'provider-b', apiKey: 'sk-remote' })]
    )
    expect(merged).toHaveLength(1)
    expect(merged[0].id).toBe('provider-b')
    expect(merged[0].apiKey).toBeUndefined()
  })
})
