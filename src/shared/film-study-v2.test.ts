import { describe, expect, it } from 'vitest'
import {
  studyCompleteness,
  type FilmStudyShot
} from './film-study-v2'

function shot(overrides: Partial<FilmStudyShot> = {}): FilmStudyShot {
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

describe('studyCompleteness', () => {
  it('flags missing prompts, word timing and low confidence', () => {
    const result = studyCompleteness([
      shot({
        index: 1,
        imagePrompt: 'img',
        videoPrompt: 'vid',
        dialogue: [
          {
            text: '你好',
            words: [{ startMs: 100, endMs: 600, text: '你好' }]
          }
        ],
        production: { label: 'live', confidence: 0.9, evidence: [] }
      }),
      shot({
        index: 2,
        dialogue: [{ text: '没有词级时间的台词' }],
        production: { label: 'ai', confidence: 0.4, evidence: [] }
      }),
      shot({ index: 3, videoPrompt: 'vid' })
    ])
    expect(result.shotCount).toBe(3)
    expect(result.missingImagePrompt).toEqual([2, 3])
    expect(result.missingVideoPrompt).toEqual([2])
    expect(result.missingWordDialogue).toEqual([2, 3])
    expect(result.lowConfidence).toEqual([2])
  })

  it('treats absent shots as empty', () => {
    expect(studyCompleteness(undefined)).toEqual({
      shotCount: 0,
      missingImagePrompt: [],
      missingVideoPrompt: [],
      missingWordDialogue: [],
      lowConfidence: []
    })
  })
})
