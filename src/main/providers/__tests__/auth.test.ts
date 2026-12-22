import { createHmac, generateKeyPairSync } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ httpFetch: vi.fn() }))

vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))

import {
  appendQueryParams,
  hmacSha256,
  resolveProviderAuth,
  signJwtHs256
} from '../auth'
import { clearTokenCache } from '../../auth/token-cache'

const base = {
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'key-1',
  secretKey: 'secret-1'
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
  clearTokenCache()
})

describe('resolveProviderAuth', () => {
  it('handles bearer, header and query strategies', async () => {
    expect(await resolveProviderAuth({ ...base, auth: { type: 'bearer' } })).toEqual({
      headers: { Authorization: 'Bearer key-1' },
      query: {}
    })
    expect(
      await resolveProviderAuth({
        ...base,
        auth: { type: 'header', header: 'x-goog-api-key' }
      })
    ).toEqual({ headers: { 'x-goog-api-key': 'key-1' }, query: {} })
    expect(
      await resolveProviderAuth({
        ...base,
        auth: { type: 'query', param: 'key', prefix: '' }
      })
    ).toEqual({ headers: {}, query: { key: 'key-1' } })
    expect(appendQueryParams('https://x.test/a?b=1', { key: '2' })).toBe(
      'https://x.test/a?b=1&key=2'
    )
  })

  it('signs HMAC and JWT deterministically', async () => {
    const now = new Date('2026-01-01T00:00:00Z')
    const hmac = await resolveProviderAuth(
      {
        ...base,
        auth: {
          type: 'hmac-sha256',
          header: 'X-Signature',
          timestampHeader: 'X-Timestamp',
          payload: '{{method}}\n{{path}}\n{{timestamp}}\n{{body}}',
          encoding: 'hex'
        }
      },
      { method: 'POST', url: '/v1/test', bodyText: '{}', now }
    )
    const ts = String(Math.floor(now.getTime() / 1000))
    expect(hmac.headers['X-Timestamp']).toBe(ts)
    expect(hmac.headers['X-Signature']).toBe(
      createHmac('sha256', 'secret-1')
        .update(`POST\n/v1/test\n${ts}\n{}`)
        .digest('hex')
    )
    expect(hmacSha256('secret-1', 'abc')).toBe(
      createHmac('sha256', 'secret-1').update('abc').digest('hex')
    )

    const jwt = signJwtHs256('key-1', 'secret-1', { now })
    const [header, payload, signature] = jwt.split('.')
    expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toEqual({
      alg: 'HS256',
      typ: 'JWT'
    })
    expect(JSON.parse(Buffer.from(payload!, 'base64url').toString())).toMatchObject({
      iss: 'key-1',
      exp: Math.floor(now.getTime() / 1000) + 1800
    })
    expect(signature).toBe(
      createHmac('sha256', 'secret-1')
        .update(`${header}.${payload}`)
        .digest('base64url')
    )
    const resolved = await resolveProviderAuth({
      ...base,
      auth: { type: 'jwt-hs256' }
    })
    expect(resolved.headers.Authorization).toMatch(/^Bearer [^.]+\.[^.]+\.[^.]+$/)
  })

  it('caches and single-flights token exchange', async () => {
    let resolveFetch: (value: Response) => void = () => undefined
    mocks.httpFetch.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        })
    )
    const provider = {
      ...base,
      auth: {
        type: 'token-exchange' as const,
        tokenUrl: 'https://auth.example.com/token',
        body: {
          grant_type: 'client_credentials',
          client_id: '{{provider.apiKey}}',
          client_secret: '{{provider.secretKey}}'
        }
      }
    }
    const p1 = resolveProviderAuth(provider)
    const p2 = resolveProviderAuth(provider)
    expect(mocks.httpFetch).toHaveBeenCalledTimes(1)
    resolveFetch(jsonResponse({ access_token: 'tok-1', expires_in: 3600 }))
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1.headers.Authorization).toBe('Bearer tok-1')
    expect(r2.headers.Authorization).toBe('Bearer tok-1')
    await resolveProviderAuth(provider)
    expect(mocks.httpFetch).toHaveBeenCalledTimes(1)

    const call = mocks.httpFetch.mock.calls[0]!
    expect(call[0]).toBe('https://auth.example.com/token')
    expect(call[1].body).toContain('client_id=key-1')
    expect(call[1].body).toContain('client_secret=secret-1')
  })

  it('supports OAuth2 client credentials with basic auth and Google service account', async () => {
    mocks.httpFetch.mockResolvedValueOnce(jsonResponse({ access_token: 'cc', expires_in: 3600 }))
    const cc = await resolveProviderAuth({
      ...base,
      auth: {
        type: 'oauth2-client-credentials',
        tokenUrl: 'https://auth.example.com/oauth/token',
        scope: 'read',
        clientAuth: 'basic'
      }
    })
    expect(cc.headers.Authorization).toBe('Bearer cc')
    const ccCall = mocks.httpFetch.mock.calls[0]!
    expect(ccCall[1].headers.Authorization).toBe(
      `Basic ${Buffer.from('key-1:secret-1').toString('base64')}`
    )

    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    clearTokenCache()
    mocks.httpFetch.mockResolvedValueOnce(jsonResponse({ access_token: 'sa-tok', expires_in: 3600 }))
    const sa = await resolveProviderAuth({
      ...base,
      auth: { type: 'google-service-account', scope: 'https://example.com/scope' },
      secrets: {
        serviceAccount: JSON.stringify({
          client_email: 'svc@example.com',
          private_key: pem
        })
      }
    })
    expect(sa.headers.Authorization).toBe('Bearer sa-tok')
    const saCall = mocks.httpFetch.mock.calls[1]!
    expect(saCall[1].body).toContain('grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer')
    expect(saCall[1].body).toContain('assertion=')
  })

  it('throws a readable error when token endpoint fails', async () => {
    mocks.httpFetch.mockResolvedValueOnce(new Response('denied', { status: 401 }))
    await expect(
      resolveProviderAuth({
        ...base,
        auth: {
          type: 'oauth2-client-credentials',
          tokenUrl: 'https://auth.example.com/token'
        }
      })
    ).rejects.toThrow(/authRefreshFailed|HTTP 401|鉴权刷新失败/)
  })
})
