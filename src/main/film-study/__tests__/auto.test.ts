import { describe, expect, it } from 'vitest'
import {
  mergeToLimit,
  shotFrameTimes,
  splitByInterval
} from '../auto'

describe('shotFrameTimes', () => {
  it('insets the first and last frame of a normal shot', () => {
    const times = shotFrameTimes({ start: 2, end: 4 })
    expect(times.first).toBeCloseTo(2.05)
    expect(times.mid).toBeCloseTo(3)
    expect(times.last).toBeCloseTo(3.92)
  })

  it('keeps the last frame inside a very short shot', () => {
    const times = shotFrameTimes({ start: 1, end: 1.1 })
    expect(times.first).toBeGreaterThanOrEqual(1)
    expect(times.last).toBeLessThanOrEqual(1.1)
    expect(times.last).toBeGreaterThanOrEqual(times.first)
  })

  it('handles a zero-length shot', () => {
    const times = shotFrameTimes({ start: 5, end: 5 })
    expect(times).toEqual({ first: 5, mid: 5, last: 5 })
  })
})

describe('auto film study shot splitting', () => {
  it('split by fixed interval', () => {
    const shots = splitByInterval(10, 2)
    expect(shots).toHaveLength(5)
    expect(shots[4]).toEqual({ start: 8, end: 10 })
  })

  it('merge adjacent shots until the limit is reached', () => {
    const shots = splitByInterval(10, 1)
    const merged = mergeToLimit(shots, 4)
    expect(merged).toHaveLength(4)
    expect(merged[0].start).toBe(0)
    expect(merged[3].end).toBe(10)
    for (let index = 1; index < merged.length; index += 1) {
      expect(merged[index].start).toBeCloseTo(merged[index - 1].end)
    }
  })
})
