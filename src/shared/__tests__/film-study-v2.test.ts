import { describe, expect, it } from 'vitest'
import {
  sortScenes,
  type FilmStudyScene,
  type FilmStudyShot,
  type FilmStudyV2
} from '../film-study-v2'

function shot(index: number, start: number, end: number): FilmStudyShot {
  return {
    index,
    startTime: start,
    endTime: end,
    duration: end - start,
    firstFrame: `frames/${index}_first.jpg`,
    lastFrame: `frames/${index}_last.jpg`
  }
}

function study(overrides: Partial<FilmStudyV2> = {}): FilmStudyV2 {
  return {
    schemaVersion: 2,
    id: 'study-1',
    sourceNodeId: 'node-1',
    sourcePath: 'assets/ref.mp4',
    sourceName: '参考片',
    duration: 10,
    fps: 30,
    frameInterval: 0.5,
    frames: [],
    shots: [shot(1, 0, 5), shot(2, 5, 10)],
    scenes: [
      { id: 'S1', name: '室内', shots: [1, 2] }
    ],
    cast: [],
    createdAt: '2026-11-18T00:00:00.000Z',
    updatedAt: '2026-11-18T00:00:00.000Z',
    ...overrides
  }
}

describe('sortScenes', () => {
  const scene = (id: string, start: number, end: number): FilmStudyScene => ({
    id,
    name: id,
    shots: [start, end]
  })

  it('sorts scenes by their first shot', () => {
    const out = sortScenes([scene('b', 6, 10), scene('a', 1, 5)], 10)
    expect(out.map((item) => item.shots)).toEqual([
      [1, 5],
      [6, 10]
    ])
    expect(out.map((item) => item.id)).toEqual(['S1', 'S2'])
  })

  it('extends the previous scene over a gap', () => {
    const out = sortScenes([scene('a', 1, 3), scene('b', 6, 8)], 10)
    expect(out.map((item) => item.shots)).toEqual([
      [1, 5],
      [6, 10]
    ])
  })

  it('starts at shot 1 when the first scene begins later', () => {
    const out = sortScenes([scene('a', 4, 10)], 10)
    expect(out[0].shots).toEqual([1, 10])
  })

  it('extends the last scene to the end', () => {
    const out = sortScenes([scene('a', 1, 4)], 10)
    expect(out[0].shots).toEqual([1, 10])
  })

  it('falls back to one scene covering the film', () => {
    const out = sortScenes([], 10)
    expect(out).toEqual([{ id: 'S1', name: '全片', shots: [1, 10] }])
  })

  it('trims overlapping ranges', () => {
    const out = sortScenes([scene('a', 1, 6), scene('b', 4, 10)], 10)
    expect(out.map((item) => item.shots)).toEqual([
      [1, 6],
      [7, 10]
    ])
  })

  it('drops out-of-range scenes', () => {
    const out = sortScenes([scene('a', 0, 4), scene('b', 5, 20)], 10)
    expect(out.map((item) => item.shots)).toEqual([
      [1, 10]
    ])
  })
})
