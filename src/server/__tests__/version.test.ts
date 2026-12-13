import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  MIN_CLIENT_API_VERSION,
  TEAM_API_VERSION,
  compareVersions,
  isClientVersionCompatible
} from '@shared/team-version'
import { logJson } from '../log'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('team client version compatibility', () => {
  it('accepts current clients and rejects old API versions', () => {
    expect(TEAM_API_VERSION).toBeGreaterThanOrEqual(MIN_CLIENT_API_VERSION)
    expect(isClientVersionCompatible(TEAM_API_VERSION, '0.6.3')).toBe(true)
    expect(isClientVersionCompatible(TEAM_API_VERSION, '1.0.0')).toBe(true)
    expect(isClientVersionCompatible(0, '0.6.3')).toBe(false)
    expect(isClientVersionCompatible(undefined, '0.6.3')).toBe(false)
    expect(isClientVersionCompatible(TEAM_API_VERSION, '0.5.9')).toBe(false)
  })

  it('compares semantic versions', () => {
    expect(compareVersions('0.6.3', '0.6.0')).toBe(1)
    expect(compareVersions('v0.6.0', '0.6.0')).toBe(0)
    expect(compareVersions('0.5.9', '0.6.0')).toBe(-1)
  })
})

describe('structured logs', () => {
  it('writes one JSON line with request id and fields', () => {
    const spy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true)
    logJson('info', 'request', {
      requestId: 'trace-1',
      method: 'GET',
      path: '/healthz',
      status: 200,
      durationMs: 3
    })
    const line = String(spy.mock.calls[0]?.[0] ?? '')
    expect(JSON.parse(line)).toMatchObject({
      level: 'info',
      msg: 'request',
      requestId: 'trace-1',
      method: 'GET',
      path: '/healthz',
      status: 200,
      durationMs: 3
    })
  })
})
