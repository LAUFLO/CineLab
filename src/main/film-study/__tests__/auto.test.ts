import { describe, expect, it } from 'vitest'
import {
  mergeToLimit,
  mergeTranscriptionIntoShots,
  shotFrameTimes,
  splitByInterval
} from '../auto'
import type { FilmStudyShot } from '@shared/film-study-v2'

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

describe('mergeTranscriptionIntoShots', () => {
  function shot(overrides: Partial<FilmStudyShot>): FilmStudyShot {
    return {
      index: 1,
      startTime: 0,
      endTime: 2,
      duration: 2,
      firstFrame: 'frames/1_first.jpg',
      lastFrame: 'frames/1_last.jpg',
      ...overrides
    }
  }

  it('maps transcription sentences into shot windows with word timing', () => {
    const shots = [
      shot({
        index: 1,
        dialogue: [{ speaker: '女主', text: 'VLM 猜的台词' }]
      }),
      shot({
        index: 2,
        startTime: 2,
        endTime: 4,
        duration: 2,
        dialogue: [{ text: '第二镜原台词' }]
      })
    ]
    const merged = mergeTranscriptionIntoShots(shots, [
      {
        startMs: 200,
        durationMs: 1300,
        text: '转录第一句',
        words: [
          { startMs: 200, endMs: 700, text: '转录' },
          { startMs: 800, endMs: 1500, text: '第一句' }
        ]
      },
      { startMs: 2300, durationMs: 1500, text: '转录第二句' }
    ])
    expect(merged[0].dialogue).toEqual([
      {
        speaker: '女主',
        text: '转录第一句',
        startTime: 0.2,
        words: [
          { startMs: 200, endMs: 700, text: '转录' },
          { startMs: 800, endMs: 1500, text: '第一句' }
        ]
      }
    ])
    expect(merged[1].dialogue).toEqual([
      { text: '转录第二句', startTime: 2.3 }
    ])
  })

  it('keeps original dialogue when no sentence overlaps the window', () => {
    const shots = [shot({ dialogue: [{ text: '原台词' }] })]
    const merged = mergeTranscriptionIntoShots(shots, [
      { startMs: 9000, durationMs: 500, text: '窗外的句子' }
    ])
    expect(merged[0].dialogue).toEqual([{ text: '原台词' }])
  })

  it('returns shots untouched for empty segments', () => {
    const shots = [shot({})]
    expect(mergeTranscriptionIntoShots(shots, [])).toBe(shots)
  })
})
