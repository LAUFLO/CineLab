import { describe, expect, it } from 'vitest'
import {
  insertMentionAt,
  mentionIdsInText,
  mentionQueryAt
} from '../mentions'

const members = [
  { id: 'u1', name: 'Alice' },
  { id: 'u2', name: 'Bob' },
  { id: 'u3', name: 'A.B' }
]

describe('mention helpers', () => {
  it('finds the current mention query', () => {
    expect(mentionQueryAt('hello @Al', 10)).toBe('Al')
    expect(mentionQueryAt('hello world', 10)).toBeNull()
    expect(mentionQueryAt('email a@b', 10)).toBeNull()
  })

  it('inserts a mention at the cursor', () => {
    expect(insertMentionAt('hi @', 4, 'Alice')).toEqual({
      text: 'hi @Alice ',
      cursor: 10
    })
    expect(insertMentionAt('hi', 2, 'Alice')).toEqual({
      text: 'hi@Alice ',
      cursor: 9
    })
  })

  it('only resolves known member names', () => {
    expect(mentionIdsInText('hello @Alice and @Bob', members)).toEqual([
      'u1',
      'u2'
    ])
    expect(mentionIdsInText('hello @A.B', members)).toEqual(['u3'])
    expect(mentionIdsInText('hello @Nobody', members)).toEqual([])
  })
})
