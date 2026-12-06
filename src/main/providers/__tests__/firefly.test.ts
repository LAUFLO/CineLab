import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'

const mocks = vi.hoisted(() => ({
  httpFetch: vi.fn()
}))

vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))

import { generateImageFirefly } from '../firefly'

const model: ModelDef = {
  id: 'firefly-image-5',
  name: 'Firefly Image 5',
  capability: 'image.t2i',
  remoteModel: 'firefly_image',
  adapter: 'firefly-image',
  params: []
}

const provider = {
  baseUrl: 'https://firefly-api.adobe.io',
  apiKey: 'client-id',
  secretKey: 'client-secret'
}

const context = {
  signal: new AbortController().signal,
  onProgress: vi.fn()
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
})

describe('generateImageFirefly', () => {
  it('exchanges IMS token, generates and downloads images', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ access_token: 'token-1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          outputs: [
            { image: { url: 'https://cdn.example.com/1.jpg' } },
            { image: { url: 'https://cdn.example.com/2.jpg' } }
          ]
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg' }
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([3, 4]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg' }
        })
      )

    const outputs = await generateImageFirefly(
      model,
      provider,
      'prompt',
      { width: 1024, height: 1024, n: 2 },
      context
    )

    expect(outputs).toHaveLength(2)
    expect(outputs[0]?.mime).toBe('image/jpeg')
    expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe(
      'https://ims-na1.adobelogin.com/ims/token/v3'
    )
    expect(mocks.httpFetch.mock.calls[1]?.[0]).toBe(
      'https://firefly-api.adobe.io/v3/images/generate'
    )
    expect(JSON.parse(mocks.httpFetch.mock.calls[1][1].body)).toEqual({
      prompt: 'prompt',
      size: { width: 1024, height: 1024 },
      numVariations: 2
    })
  })

  it('requires a client secret', async () => {
    await expect(
      generateImageFirefly(
        model,
        { ...provider, secretKey: '' },
        'prompt',
        {},
        context
      )
    ).rejects.toThrow('Client Secret')
    expect(mocks.httpFetch).not.toHaveBeenCalled()
  })
})
