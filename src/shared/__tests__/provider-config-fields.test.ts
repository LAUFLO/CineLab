import { describe, expect, it } from 'vitest'
import { parseProviderAuth } from '../auth-strategy'
import {
  parseProviderDiscovery,
  parseProviderProbe
} from '../discovery'
import { mergeRuntimePolicy, parseRuntimePolicy } from '../runtime-policy'

describe('provider auth strategy validation', () => {
  it('parses valid strategies and rejects invalid ones', () => {
    const errors: string[] = []
    expect(parseProviderAuth({ type: 'bearer' }, 'p.auth', errors)).toEqual({
      type: 'bearer'
    })
    expect(
      parseProviderAuth(
        { type: 'header', header: 'x-goog-api-key' },
        'p.auth',
        errors
      )
    ).toEqual({ type: 'header', header: 'x-goog-api-key' })
    expect(
      parseProviderAuth({ type: 'query', param: 'key', prefix: '' }, 'p.auth', errors)
    ).toEqual({ type: 'query', param: 'key', prefix: '' })
    expect(errors).toEqual([])

    expect(parseProviderAuth({ type: 'bogus' }, 'p.auth', errors)).toBeUndefined()
    expect(parseProviderAuth({ type: 'header' }, 'p.auth', errors)).toBeUndefined()
    expect(
      parseProviderAuth(
        { type: 'oauth2-client-credentials', tokenUrl: '' },
        'p.auth',
        errors
      )
    ).toBeUndefined()
    expect(errors.length).toBeGreaterThanOrEqual(3)
  })
})

describe('provider discovery / probe validation', () => {
  it('parses discovery formats and paths', () => {
    const errors: string[] = []
    expect(
      parseProviderDiscovery(
        {
          format: 'openrouter',
          path: '/v1/models',
          query: { limit: '10' }
        },
        'p.discovery',
        errors
      )
    ).toEqual({
      format: 'openrouter',
      path: '/v1/models',
      query: { limit: '10' }
    })
    expect(
      parseProviderDiscovery({ format: 'nope' }, 'p.discovery', errors)
    ).toBeUndefined()
    expect(errors.length).toBe(1)

    expect(
      parseProviderProbe(
        { method: 'POST', path: '/ping', body: { a: 1 }, acceptStatus: [200, 204] },
        'p.probe',
        []
      )
    ).toMatchObject({ method: 'POST', path: '/ping', acceptStatus: [200, 204] })
    expect(parseProviderProbe({ method: 'GET' }, 'p.probe', errors)).toBeUndefined()
  })
})

describe('runtime policy validation', () => {
  it('parses valid fields, drops invalid fields with errors and merges', () => {
    const errors: string[] = []
    const parsed = parseRuntimePolicy(
      {
        timeoutMs: 60000,
        headerTimeoutMs: 5000,
        pollIntervalMs: 2000,
        pollMaxAttempts: 60,
        retryDelaysMs: [1000, 2000],
        maxRetries: 2
      },
      'p.runtime',
      errors
    )
    expect(errors).toEqual([])
    expect(parsed).toEqual({
      timeoutMs: 60000,
      headerTimeoutMs: 5000,
      pollIntervalMs: 2000,
      pollMaxAttempts: 60,
      retryDelaysMs: [1000, 2000],
      maxRetries: 2
    })
    expect(
      parseRuntimePolicy({ timeoutMs: 10, pollMaxAttempts: 0 }, 'r', errors)
    ).toBeUndefined()
    expect(errors.length).toBe(2)
    expect(mergeRuntimePolicy({ timeoutMs: 1000 }, { timeoutMs: 2000, maxRetries: 1 })).toEqual({
      timeoutMs: 2000,
      maxRetries: 1
    })
  })
})
