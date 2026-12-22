import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ httpFetch: vi.fn() }))

vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))

import { discoverModels, testProviderConnection } from '../discovery'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
})

describe('discoverModels', () => {
  it('keeps legacy /models Bearer behavior by default', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({ data: [{ id: 'model-a' }, { id: 'model-b' }] })
    )
    const result = await discoverModels({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'secret'
    })
    expect(result.ok).toBe(true)
    expect(result.models).toEqual(['model-a', 'model-b'])
    const call = mocks.httpFetch.mock.calls[0]!
    expect(call[0]).toBe('https://api.example.com/v1/models')
    expect(call[1].headers.Authorization).toBe('Bearer secret')
  })

  it('parses OpenRouter metadata tolerantly', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({
        data: [
          {
            id: 'or/model',
            name: 'OR Model',
            context_length: 128000,
            architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] },
            top_provider: { max_completion_tokens: 4096 },
            pricing: { prompt: '0.1' }
          },
          { name: 'missing id' },
          { id: 'or/model-2' }
        ]
      })
    )
    const result = await discoverModels({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'k',
      discovery: { format: 'openrouter' }
    })
    expect(result.ok).toBe(true)
    expect(result.models).toEqual(['or/model', 'or/model-2'])
    expect(result.details?.[0]).toMatchObject({
      id: 'or/model',
      name: 'OR Model',
      context: 128000,
      inputModalities: ['text', 'image'],
      maxOutput: 4096
    })
  })

  it('parses LiteLLM model_info and custom paths with header auth', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({
        data: [
          {
            model_name: 'gpt-x',
            model_info: {
              max_input_tokens: 64000,
              max_output_tokens: 8000,
              supports_vision: true
            }
          }
        ]
      })
    )
    const litellm = await discoverModels({
      baseUrl: 'http://127.0.0.1:4000',
      apiKey: 'k',
      discovery: { format: 'litellm', path: '/v1/model/info' }
    })
    expect(litellm.models).toEqual(['gpt-x'])
    expect(litellm.details?.[0]).toMatchObject({
      context: 64000,
      maxOutput: 8000,
      inputModalities: ['text', 'image']
    })

    mocks.httpFetch.mockReset()
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({ models: [{ name: 'models/gemini-x', displayName: 'Gemini X', inputTokenLimit: 1000 }] })
    )
    const custom = await discoverModels({
      baseUrl: 'https://generativelanguage.googleapis.com',
      apiKey: 'k',
      auth: { type: 'header', header: 'x-goog-api-key' },
      discovery: {
        format: 'custom',
        path: '/v1beta/models',
        resultPath: 'models',
        idPath: 'name',
        fields: { name: 'displayName', context: 'inputTokenLimit' },
        query: { pageSize: '50' }
      }
    })
    expect(custom.models).toEqual(['models/gemini-x'])
    expect(custom.details?.[0]?.context).toBe(1000)
    const call = mocks.httpFetch.mock.calls[0]!
    expect(call[0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=50'
    )
    expect(call[1].headers['x-goog-api-key']).toBe('k')
    expect(call[1].headers.Authorization).toBeUndefined()
  })

  it('reports HTTP errors without throwing', async () => {
    mocks.httpFetch.mockResolvedValueOnce(new Response('no auth', { status: 401 }))
    const result = await discoverModels({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'bad'
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('401')
  })
})

describe('testProviderConnection', () => {
  it('runs configured probes and checks successPath', async () => {
    mocks.httpFetch.mockResolvedValueOnce(jsonResponse({ status: 'ok' }))
    const ok = await testProviderConnection({
      type: 'openai-compat',
      baseUrl: 'https://api.example.com',
      apiKey: 'k',
      probe: { method: 'GET', path: '/health', successPath: 'status' }
    })
    expect(ok).toMatchObject({ ok: true })
    expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe('https://api.example.com/health')

    mocks.httpFetch.mockReset()
    mocks.httpFetch.mockResolvedValueOnce(jsonResponse({ status: false }))
    const failed = await testProviderConnection({
      type: 'openai-compat',
      baseUrl: 'https://api.example.com',
      apiKey: 'k',
      probe: { method: 'GET', path: '/health', successPath: 'status' }
    })
    expect(failed.ok).toBe(false)
  })

  it('keeps Kling probe compatibility', async () => {
    mocks.httpFetch.mockResolvedValueOnce(new Response('forbidden', { status: 403 }))
    const result = await testProviderConnection({
      type: 'kling',
      baseUrl: 'https://api-beijing.klingai.com',
      apiKey: 'ak',
      secretKey: 'sk'
    })
    expect(result.ok).toBe(false)
    const call = mocks.httpFetch.mock.calls[0]!
    expect(call[0]).toBe('https://api-beijing.klingai.com/v1/videos/text2video/0')
    expect(call[1].headers.Authorization).toMatch(/^Bearer [^.]+\.[^.]+\.[^.]+$/)
  })

  it('falls back to discovery for openai-compatible providers', async () => {
    mocks.httpFetch.mockResolvedValueOnce(jsonResponse({ data: [] }))
    const result = await testProviderConnection({
      type: 'openai-compat',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'k'
    })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('连接成功')
  })
})
