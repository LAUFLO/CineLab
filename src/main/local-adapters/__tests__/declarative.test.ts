import { describe, expect, it } from 'vitest'
import { declarativeAdapterDecision } from '../declarative'

describe('declarativeAdapterDecision', () => {
  it('accepts config/template with baseUrl and models', () => {
    expect(
      declarativeAdapterDecision({
        type: 'config',
        baseUrl: 'https://api.example.com/v1',
        modelCount: 1
      })
    ).toEqual({ ok: true })
  })

  it('rejects missing baseUrl', () => {
    expect(
      declarativeAdapterDecision({
        type: 'template',
        baseUrl: '   ',
        modelCount: 1
      })
    ).toEqual({
      ok: false,
      error: '声明式适配器需要 provider.baseUrl'
    })
  })

  it('rejects empty models', () => {
    expect(
      declarativeAdapterDecision({
        type: 'config',
        baseUrl: 'http://127.0.0.1:9000/v1',
        modelCount: 0
      })
    ).toEqual({
      ok: false,
      error: '声明式适配器至少需要一个模型'
    })
  })
})
