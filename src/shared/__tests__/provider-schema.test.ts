import { describe, expect, it } from 'vitest'
import {
  modelOperations,
  modelSupportsOperation,
  type ModelDef
} from '../provider-schema'

function model(overrides: Record<string, unknown>): ModelDef {
  return {
    id: 'm',
    name: 'M',
    capability: 'video.t2v',
    params: [],
    ...overrides
  } as unknown as ModelDef
}

describe('modelOperations', () => {
  it('prefers explicit operations over modes', () => {
    const value = model({
      modes: [{ id: 't2v' }],
      operations: ['shot-retake', 'subject-remove']
    })
    expect(modelOperations(value)).toEqual(['shot-retake', 'subject-remove'])
    expect(modelSupportsOperation(value, 'subject-remove')).toBe(true)
  })

  it('derives operations from modes when explicit is missing', () => {
    const value = model({ modes: [{ id: 'video-edit' }] })
    expect(modelOperations(value)).toContain('shot-retake')
  })

  it('keeps an explicit empty list', () => {
    const value = model({ modes: [{ id: 'video-edit' }], operations: [] })
    expect(modelOperations(value)).toEqual([])
    expect(modelSupportsOperation(value, 'shot-retake')).toBe(false)
  })
})
