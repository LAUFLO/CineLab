import { describe, expect, it } from 'vitest'
import type { TeamNotification } from '@shared/team-schema'
import { NotificationHub } from '../notification-hub'

function notification(id: string, userId: string): TeamNotification {
  return {
    id,
    userId,
    kind: 'mention',
    title: 'mentioned',
    body: 'body',
    read: false,
    createdAt: '2026-12-09T00:00:00.000Z'
  }
}

describe('NotificationHub', () => {
  it('delivers only to the target user and supports multiple connections', () => {
    const hub = new NotificationHub()
    const first: string[] = []
    const second: string[] = []
    const other: string[] = []
    const offFirst = hub.subscribe('user_a', (item) => first.push(item.id))
    hub.subscribe('user_a', (item) => second.push(item.id))
    hub.subscribe('user_b', (item) => other.push(item.id))

    hub.publish('user_a', notification('n1', 'user_a'))
    expect(first).toEqual(['n1'])
    expect(second).toEqual(['n1'])
    expect(other).toEqual([])

    offFirst()
    hub.publish('user_a', notification('n2', 'user_a'))
    expect(first).toEqual(['n1'])
    expect(second).toEqual(['n1', 'n2'])
  })
})
