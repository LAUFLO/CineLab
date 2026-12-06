import { describe, expect, it } from 'vitest'
import type { GenerationRequestLog } from '@shared/generation'
import {
  captureResponse,
  currentRequestCapture,
  describeFetchRequest,
  recordRequestLog,
  redactHeaders,
  serializeRequestBody,
  withRequestCapture
} from '../request-capture'

function record(): GenerationRequestLog {
  return {
    method: 'POST',
    url: 'https://api.example.com/v1/images/generations',
    headers: {},
    durationMs: 0
  }
}

describe('request capture context', () => {
  it('runs a task with an isolated sink', async () => {
    const sink = { requests: [] }
    await withRequestCapture(sink, async () => {
      expect(currentRequestCapture()).toBe(sink)
      await Promise.resolve()
      expect(currentRequestCapture()).toBe(sink)
    })
    expect(currentRequestCapture()).toBeUndefined()
  })
})

describe('redactHeaders / serializeRequestBody', () => {
  it('masks auth headers and secret-like values', () => {
    expect(
      redactHeaders({
        Authorization: 'Bearer sk-1234567890',
        'x-api-key': 'secret',
        'x-trace': 'Bearer sk-1234567890'
      })
    ).toEqual({
      Authorization: '***',
      'x-api-key': '***',
      'x-trace': 'Bearer sk-***'
    })
  })

  it('summarizes request bodies without exposing secrets or files', () => {
    expect(serializeRequestBody('{"api_key":"sk-1234567890"}')).toContain(
      'sk-***'
    )
    expect(serializeRequestBody(new URLSearchParams({ a: '1' }))).toBe('a=1')

    const form = new FormData()
    form.append('prompt', 'cat')
    form.append('file', new File(['abc'], 'a.png', { type: 'image/png' }))
    expect(serializeRequestBody(form)).toEqual({
      prompt: 'cat',
      file: '<file a.png image/png 3B>'
    })
    expect(serializeRequestBody(new ArrayBuffer(4))).toBe('<binary 4B>')
  })
})

describe('describeFetchRequest / recordRequestLog', () => {
  it('describes a fetch request and redacts headers', () => {
    const entry = describeFetchRequest('https://api.example.com/v1', {
      method: 'POST',
      headers: { Authorization: 'Bearer sk-1234567890' },
      body: '{"prompt":"cat"}'
    })

    expect(entry).toMatchObject({
      method: 'POST',
      url: 'https://api.example.com/v1',
      headers: { authorization: '***' },
      body: '{"prompt":"cat"}',
      durationMs: 0
    })
  })

  it('updates an existing request log by requestId', () => {
    const sink = { requests: [] as GenerationRequestLog[] }
    const start = {
      ...record(),
      requestId: 'req-1',
      durationMs: 0
    }
    recordRequestLog(sink, start, false)
    recordRequestLog(
      sink,
      { ...start, status: 200, responseBody: '{"ok":true}', durationMs: 12 },
      true
    )

    expect(sink.requests).toHaveLength(1)
    expect(sink.requests[0]).toMatchObject({
      requestId: 'req-1',
      status: 200,
      responseBody: '{"ok":true}',
      durationMs: 12
    })
  })
})

describe('captureResponse', () => {
  it('records status, headers and JSON body', async () => {
    const entry = record()
    await captureResponse(
      entry,
      new Response('{"id":"task-1"}', {
        status: 202,
        headers: { 'content-type': 'application/json' }
      })
    )

    expect(entry.status).toBe(202)
    expect(entry.responseHeaders?.['content-type']).toBe('application/json')
    expect(entry.responseBody).toBe('{"id":"task-1"}')
  })

  it('does not read binary bodies and truncates long text', async () => {
    const binary = record()
    await captureResponse(
      binary,
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { 'content-type': 'image/png' }
      })
    )
    expect(binary.responseBody).toBe('<image/png>')

    const long = record()
    await captureResponse(
      long,
      new Response('x'.repeat(20_100), {
        headers: { 'content-type': 'text/plain' }
      })
    )
    expect(long.responseBody).toContain('已截断')
  })
})
