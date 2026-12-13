import { describe, expect, it } from 'vitest'
import { featureEnabled, featureFlags } from '../features'

describe('server feature flags', () => {
  it('defaults every flag to enabled', () => {
    expect(featureFlags({})).toEqual({
      teamMatting: true,
      offsiteBackup: true,
      auditAlerts: true
    })
  })

  it('parses +/- and key=value syntax', () => {
    const flags = featureFlags({
      CINELAB_FEATURES: '-teamMatting,offsiteBackup=0,+auditAlerts'
    })
    expect(flags).toEqual({
      teamMatting: false,
      offsiteBackup: false,
      auditAlerts: true
    })
    expect(featureEnabled('teamMatting', { CINELAB_FEATURES: '-teamMatting' })).toBe(
      false
    )
  })

  it('ignores unknown flags and malformed tokens', () => {
    expect(featureFlags({ CINELAB_FEATURES: 'unknown=0,broken,=1' })).toEqual({
      teamMatting: true,
      offsiteBackup: true,
      auditAlerts: true
    })
  })
})
