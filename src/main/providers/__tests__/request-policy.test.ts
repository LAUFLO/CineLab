import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }))

vi.mock('electron', () => ({ net: { fetch: mocks.fetch } }))
vi.mock('../../settings/preferences', () => ({
  getPreferences: async () => ({
    network: { proxyMode: 'system', proxyUrl: '', requestTimeout: 5000 }
  })
}))

import { httpFetch } from '../http'
import { currentRequestPolicy, runWithRequestPolicy } from '../request-policy'

describe('request policy context', () => {
  it('propagates policy through async calls and restores afterwards', async () => {
    expect(currentRequestPolicy()).toBeUndefined()
    await runWithRequestPolicy({ timeoutMs: 1234, retryDelaysMs: [10] }, async () => {
      expect(currentRequestPolicy()).toMatchObject({ timeoutMs: 1234 })
      await Promise.resolve()
      expect(currentRequestPolicy()?.retryDelaysMs).toEqual([10])
    })
    expect(currentRequestPolicy()).toBeUndefined()
  })

  it('aborts when header timeout expires before net.fetch resolves', async () => {
    mocks.fetch.mockImplementationOnce(
      (_url: string, init: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })
    )
    await expect(
      runWithRequestPolicy({ timeoutMs: 5000, headerTimeoutMs: 20 }, () =>
        httpFetch('https://api.example.com/models')
      )
    ).rejects.toBeTruthy()
  })

  it('uses the timeout override signal', async () => {
    mocks.fetch.mockImplementationOnce(
      async (_url: string, init: { signal?: AbortSignal }) => {
        expect(init.signal).toBeInstanceOf(AbortSignal)
        return new Response('{}')
      }
    )
    await runWithRequestPolicy({ timeoutMs: 1000 }, async () => {
      const response = await httpFetch('https://api.example.com/models')
      expect(response.ok).toBe(true)
    })
  })
})
