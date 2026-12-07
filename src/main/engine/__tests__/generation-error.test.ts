import { describe, expect, it } from 'vitest'
import { toGenerationAppError } from '../generation-error'

describe('toGenerationAppError', () => {
  it('maps 400 and 422 to an invalid request code', () => {
    expect(
      toGenerationAppError(
        new Error('HTTP 400: {"message":"duration 不是允许的请求字段"}')
      ).code
    ).toBe('generation.invalidRequest')
    expect(toGenerationAppError(new Error('HTTP 422: invalid')).code).toBe(
      'generation.invalidRequest'
    )
  })

  it('maps 401 to an invalid key code', () => {
    expect(toGenerationAppError(new Error('HTTP 401: unauthorized')).code).toBe(
      'generation.invalidApiKey'
    )
  })

  it('maps 402 to a quota code', () => {
    expect(
      toGenerationAppError(new Error('HTTP 402: payment required')).code
    ).toBe('generation.quotaExceeded')
  })

  it('maps 403 quota errors before the generic permission code', () => {
    expect(
      toGenerationAppError(
        new Error('HTTP 403: {"code":"insufficient_user_quota"}')
      ).code
    ).toBe('generation.quotaExceeded')
  })

  it('maps generic 403 to a forbidden code', () => {
    expect(toGenerationAppError(new Error('HTTP 403: forbidden')).code).toBe(
      'generation.forbidden'
    )
  })

  it('maps 429 to a rate limit code', () => {
    expect(
      toGenerationAppError(new Error('HTTP 429: too many requests')).code
    ).toBe('generation.rateLimited')
  })

  it('maps 5xx to a service code', () => {
    expect(toGenerationAppError(new Error('HTTP 502: bad gateway')).code).toBe(
      'generation.serviceUnavailable'
    )
  })

  it('maps network failures', () => {
    expect(toGenerationAppError(new Error('fetch failed')).code).toBe(
      'generation.networkFailed'
    )
  })

  it('keeps unknown errors and truncates long messages', () => {
    const short = toGenerationAppError(new Error('参考素材缺失'))
    expect(short.code).toBe('common.unknown')
    expect(short.message).toBe('参考素材缺失')

    const long = toGenerationAppError(new Error('x'.repeat(300)))
    expect(long.code).toBe('common.unknown')
    expect(long.message.endsWith('…')).toBe(true)
    expect(long.message.length).toBe(161)
  })
})
