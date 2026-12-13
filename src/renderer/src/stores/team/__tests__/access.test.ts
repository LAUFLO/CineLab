import { describe, expect, it } from 'vitest'
import type { ProjectAcl } from '@shared/team-schema'
import { leaseAccess, roleFromTeam } from '../access'

const team: ProjectAcl = {
  ownerId: 'owner_1',
  visibility: 'team',
  editPolicy: 'owner',
  concurrentEdit: false,
  members: [{ userId: 'editor_1', role: 'editor' }],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z'
}

const lease = {
  userId: 'editor_2',
  userName: 'B',
  expiresAt: Date.now() + 30_000,
  updatedAt: Date.now()
}

describe('project access state', () => {
  it('derives roles from owner, member and edit policy', () => {
    expect(roleFromTeam(team, 'owner_1', false)).toBe('owner')
    expect(roleFromTeam(team, 'editor_1', false)).toBe('editor')
    expect(roleFromTeam(team, 'stranger', false)).toBe('viewer')
    expect(roleFromTeam(team, 'stranger', true)).toBe('owner')
    expect(
      roleFromTeam({ ...team, editPolicy: 'team' }, 'stranger', false)
    ).toBe('editor')
  })

  it('marks viewers read-only regardless of lease', () => {
    expect(leaseAccess('viewer', false, lease, 'viewer_1')).toMatchObject({
      readOnly: true,
      readOnlyReason: 'viewer'
    })
  })

  it('allows concurrent editing without a lease', () => {
    expect(leaseAccess('editor', true, lease, 'editor_1')).toMatchObject({
      readOnly: false
    })
  })

  it('reports another member holding the lease', () => {
    expect(leaseAccess('editor', false, lease, 'editor_1')).toMatchObject({
      readOnly: true,
      readOnlyReason: 'lease-held',
      leaseOwnerId: 'editor_2',
      leaseOwnerName: 'B'
    })
  })

  it('allows the lease owner to edit', () => {
    expect(leaseAccess('editor', false, lease, 'editor_2')).toMatchObject({
      readOnly: false
    })
  })
})
