import { describe, expect, it } from 'vitest'
import { decideSecondInstanceAction } from '../tray/second-instance-action'

describe('decideSecondInstanceAction', () => {
  it('restores the existing window by default', () => {
    expect(
      decideSecondInstanceAction({
        allowMultipleInstances: false,
        windowCount: 1
      })
    ).toBe('restore')
  })

  it('creates a new window when multiple instances are allowed', () => {
    expect(
      decideSecondInstanceAction({
        allowMultipleInstances: true,
        windowCount: 1
      })
    ).toBe('create')
  })

  it('ignores relaunch while the primary instance is still starting', () => {
    expect(
      decideSecondInstanceAction({
        allowMultipleInstances: false,
        windowCount: 0
      })
    ).toBe('ignore')
    expect(
      decideSecondInstanceAction({
        allowMultipleInstances: true,
        windowCount: 0
      })
    ).toBe('ignore')
  })
})
