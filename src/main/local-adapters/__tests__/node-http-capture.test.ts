import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import type { GenerationRequestLog } from '@shared/generation'
import {
  installNodeHttpCapture,
  normalizeHttpRequest
} from '../node-http-capture'

const http = createRequire(import.meta.url)('node:http') as typeof import('node:http')

describe('normalizeHttpRequest', () => {
  it('normalizes URL, host and options forms', () => {
    expect(normalizeHttpRequest('http:', 'https://api.example.com/v1')).toEqual({
      method: 'GET',
      url: 'https://api.example.com/v1',
      headers: {}
    })
    expect(
      normalizeHttpRequest('https:', 'api.example.com', {
        method: 'POST',
        path: '/v1/images',
        port: 8443,
        headers: { authorization: 'Bearer x' }
      })
    ).toEqual({
      method: 'POST',
      url: 'https://api.example.com:8443/v1/images',
      headers: { authorization: 'Bearer x' }
    })
    expect(
      normalizeHttpRequest('http:', {
        hostname: '127.0.0.1',
        port: 9000,
        path: '/health',
        method: 'GET',
        headers: { 'x-trace': 'a' }
      })
    ).toMatchObject({
      method: 'GET',
      url: 'http://127.0.0.1:9000/health'
    })
  })
})

describe('installNodeHttpCapture', () => {
  it('captures node:http request and response', async () => {
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, method: req.method }))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port

    let restore = (): void => {}
    const captured = new Promise<{ id: string; record: GenerationRequestLog }>(
      (resolve) => {
        restore = installNodeHttpCapture(
          http,
          'http:',
          () => 'test-capture',
          (id, record) => resolve({ id, record })
        )
      }
    )

    try {
      await new Promise<void>((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: '/test',
            method: 'POST',
            headers: {
              authorization: 'Bearer secret',
              'content-type': 'application/json'
            }
          },
          (res) => {
            res.resume()
            res.on('end', resolve)
          }
        )
        req.on('error', reject)
        req.end('{"prompt":"cat"}')
      })

      const { id, record } = await captured
      expect(id).toBe('test-capture')
      expect(record).toMatchObject({
        method: 'POST',
        url: `http://127.0.0.1:${port}/test`,
        body: '{"prompt":"cat"}',
        status: 200
      })
      expect(record.headers.authorization).toBe('***')
      expect(record.responseBody).toContain('"ok":true')
    } finally {
      restore()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('does not patch requests outside a capture context', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200)
      res.end('ok')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port
    let records = 0
    const restore = installNodeHttpCapture(
      http,
      'http:',
      () => undefined,
      () => {
        records += 1
      }
    )
    try {
      await new Promise<void>((resolve, reject) => {
        http
          .get(`http://127.0.0.1:${port}/`, (res) => {
            res.resume()
            res.on('end', resolve)
          })
          .on('error', reject)
      })
      expect(records).toBe(0)
    } finally {
      restore()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
