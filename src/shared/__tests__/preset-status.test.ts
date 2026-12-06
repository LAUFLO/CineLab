import { describe, expect, it } from 'vitest'
import type { ConfigSource } from '../provider-schema'
import { PRESET_MAX_AGE_DAYS, presetStatus } from '../output/preset-status'

const now = new Date('2026-12-06T00:00:00Z')

function source(overrides: Partial<ConfigSource> = {}): ConfigSource {
  return { kind: 'preset', ...overrides }
}

describe('presetStatus', () => {
  it('marks missing or non-preset sources as unverified', () => {
    expect(presetStatus(undefined, now)).toEqual({ status: 'unverified' })
    expect(presetStatus(source({ kind: 'manual' }), now)).toEqual({
      status: 'unverified'
    })
  })

  it('marks a recent verifiedAt as verified', () => {
    expect(
      presetStatus(
        source({ verifiedAt: '2026-12-01', retrievedAt: '2026-01-01' }),
        now
      )
    ).toEqual({ status: 'verified', date: '2026-12-01', ageDays: 5 })
  })

  it('treats retrievedAt without verifiedAt as unverified', () => {
    expect(
      presetStatus(source({ retrievedAt: '2026-12-01' }), now)
    ).toEqual({ status: 'unverified', date: '2026-12-01', ageDays: 5 })
  })

  it('marks presets older than the max age as stale', () => {
    const old = '2026-01-01'
    expect(
      presetStatus(source({ verifiedAt: old }), now)
    ).toMatchObject({ status: 'stale', date: old })
    expect(PRESET_MAX_AGE_DAYS).toBe(180)
  })

  it('treats low confidence as unverified even when verified recently', () => {
    expect(
      presetStatus(
        source({ verifiedAt: '2026-12-01', confidence: 'low' }),
        now
      )
    ).toMatchObject({ status: 'unverified' })
  })

  it('treats invalid dates as unverified', () => {
    expect(
      presetStatus(
        source({ verifiedAt: 'not-a-date', retrievedAt: 'also-bad' }),
        now
      )
    ).toEqual({ status: 'unverified' })
  })

  it('supports a custom max age and future dates', () => {
    expect(
      presetStatus(source({ verifiedAt: '2026-10-01' }), now, 30)
    ).toMatchObject({ status: 'stale' })
    expect(
      presetStatus(source({ verifiedAt: '2027-01-01' }), now)
    ).toMatchObject({ status: 'verified', ageDays: -26 })
  })
})
