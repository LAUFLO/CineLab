import { describe, expect, it } from 'vitest'
import { formatTimecode, rulerSteps } from '../timeline-layout'

describe('ruler', () => {
  it('moves to frame-level steps when zoomed in far enough', () => {
    const steps = rulerSteps(3, 30)
    expect(steps.frameLevel).toBe(true)
    expect(steps.majorMs).toBeCloseTo(1000 / 30, 5)
  })

  it('uses whole seconds and minutes when zoomed out', () => {
    expect(rulerSteps(0.1, 30).majorMs).toBe(1000)
    expect(rulerSteps(0.001, 30).majorMs).toBeGreaterThanOrEqual(60_000)
  })

  it('formats timecode with and without frames', () => {
    expect(formatTimecode(5000)).toBe('00:05')
    expect(formatTimecode(90_000)).toBe('01:30')
    expect(formatTimecode(3_723_000)).toBe('01:02:03')
    expect(formatTimecode(5000, 30, true)).toBe('00:00:05:00')
  })
})
