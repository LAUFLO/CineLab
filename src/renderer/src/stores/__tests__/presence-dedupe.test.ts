import { describe, expect, it } from 'vitest'
import { dedupePresenceUsers } from '../team'
import type { PresenceUser } from '@shared/team-schema'

const user = (patch: Partial<PresenceUser>): PresenceUser => ({
  userId: 'u1',
  name: 'fatloong',
  ...patch
})

describe('dedupePresenceUsers', () => {
  it('keeps only the newest connection per user', () => {
    const stale = user({ connectionId: 'old', updatedAt: 100, cursor: { x: 1, y: 1 } })
    const fresh = user({ connectionId: 'new', updatedAt: 200, cursor: { x: 9, y: 9 } })
    expect(dedupePresenceUsers([fresh, stale])).toEqual([fresh])
    expect(dedupePresenceUsers([stale, fresh])).toEqual([fresh])
  })

  it('does not let a newer cursor-less connection hide a moving cursor', () => {
    const moving = user({ connectionId: 'real', updatedAt: 100, cursor: { x: 5, y: 5 } })
    const freshIdle = user({ connectionId: 'fresh', updatedAt: 999 })
    expect(dedupePresenceUsers([moving, freshIdle])).toEqual([moving])
    expect(dedupePresenceUsers([freshIdle, moving])).toEqual([moving])
  })

  it('prefers an entry with a cursor when timestamps tie', () => {
    const idle = user({ connectionId: 'a', updatedAt: 100 })
    const moving = user({ connectionId: 'b', updatedAt: 100, cursor: { x: 3, y: 4 } })
    expect(dedupePresenceUsers([idle, moving])).toEqual([moving])
  })

  it('keeps distinct users', () => {
    const a = user({ userId: 'u1', name: 'a' })
    const b = user({ userId: 'u2', name: 'b' })
    expect(dedupePresenceUsers([a, b])).toEqual([a, b])
  })
})
