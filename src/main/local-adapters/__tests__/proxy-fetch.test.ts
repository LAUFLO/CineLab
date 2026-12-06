import { describe, expect, it } from 'vitest'
import {
  proxyFetchInit,
  proxyFetchResponse,
  serializeFetchRequest,
  serializeFetchResponse
} from '../proxy-fetch'

describe('proxyFetch request roundtrip', () => {
  it('serializes a JSON request', async () => {
    const request = await serializeFetchRequest('https://api.example.com/v1', {
      method: 'POST',
      headers: { authorization: 'Bearer secret', 'content-type': 'application/json' },
      body: '{"prompt":"cat"}'
    })

    expect(request).toMatchObject({
      url: 'https://api.example.com/v1',
      method: 'POST',
      headers: {
        authorization: 'Bearer secret',
        'content-type': 'application/json'
      },
      body: { kind: 'text', value: '{"prompt":"cat"}' }
    })

    const init = proxyFetchInit(request)
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"prompt":"cat"}')
  })

  it('roundtrips FormData and URLSearchParams bodies', async () => {
    const form = new FormData()
    form.append('prompt', 'cat')
    form.append('file', new File(['abc'], 'a.png', { type: 'image/png' }))

    const request = await serializeFetchRequest('https://api.example.com/v1', {
      method: 'POST',
      body: form
    })
    const init = proxyFetchInit(request)
    const rebuilt = init.body as FormData
    expect(rebuilt.get('prompt')).toBe('cat')
    const file = rebuilt.get('file') as File
    expect(file.name).toBe('a.png')
    expect(file.type).toBe('image/png')
    expect(await file.text()).toBe('abc')

    const search = await serializeFetchRequest('https://api.example.com/v1', {
      method: 'POST',
      body: new URLSearchParams({ a: '1' })
    })
    expect(search.body).toEqual({ kind: 'search', value: 'a=1' })
    expect(proxyFetchInit(search).body).toBe('a=1')
  })
})

describe('proxyFetch response roundtrip', () => {
  it('serializes status, headers and body', async () => {
    const serialized = await serializeFetchResponse(
      new Response('{"ok":true}', {
        status: 201,
        headers: { 'content-type': 'application/json' }
      })
    )
    expect(serialized).toMatchObject({
      status: 201,
      headers: { 'content-type': 'application/json' }
    })
    const response = proxyFetchResponse(serialized)
    expect(response.status).toBe(201)
    expect(await response.text()).toBe('{"ok":true}')
  })

  it('keeps no-content responses bodyless', async () => {
    const serialized = await serializeFetchResponse(
      new Response(null, { status: 204 })
    )
    expect(serialized.body).toBeNull()
    expect(proxyFetchResponse(serialized).status).toBe(204)
  })
})
