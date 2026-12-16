import { afterEach, describe, expect, it, vi } from 'vitest'
import { consumeNodeJustCreated, markNodeJustCreated } from './node-motion'

describe('node-motion just-created registry', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('consumes a freshly marked node exactly once', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    markNodeJustCreated('node-1')
    expect(consumeNodeJustCreated('node-1')).toBe(true)
    expect(consumeNodeJustCreated('node-1')).toBe(false)
  })

  it('expires stale marks', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    markNodeJustCreated('node-1')
    vi.setSystemTime(1000 + 2001)
    expect(consumeNodeJustCreated('node-1')).toBe(false)
  })

  it('returns false for unknown nodes', () => {
    expect(consumeNodeJustCreated('missing')).toBe(false)
  })
})
