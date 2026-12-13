import type {
  LeaseInfo,
  ProjectAccessState,
  ProjectAcl,
  ProjectRole
} from '@shared/team-schema'

export function roleFromTeam(
  team: ProjectAcl | null,
  userId: string,
  isAdmin: boolean
): ProjectRole {
  if (isAdmin) return 'owner'
  if (!team) return 'viewer'
  if (team.ownerId === userId) return 'owner'
  const member = team.members.find((item) => item.userId === userId)
  if (member) return member.role
  if (team.editPolicy === 'team') return 'editor'
  return 'viewer'
}

export function leaseAccess(
  role: ProjectRole,
  concurrentEdit: boolean,
  lease: LeaseInfo | null,
  currentUserId: string
): ProjectAccessState {
  if (role === 'viewer') {
    return { role, concurrentEdit, readOnly: true, readOnlyReason: 'viewer' }
  }
  if (concurrentEdit) {
    return { role, concurrentEdit, readOnly: false }
  }
  if (lease && lease.userId !== currentUserId) {
    return {
      role,
      concurrentEdit,
      leaseOwnerId: lease.userId,
      leaseOwnerName: lease.userName,
      readOnly: true,
      readOnlyReason: 'lease-held'
    }
  }
  return { role, concurrentEdit, readOnly: false }
}
