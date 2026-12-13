import type { ProjectAcl, ServerUser } from '@shared/team-schema'
import type { MentionMember } from './mentions'

/**
 * 团队项目可 @ 成员：
 * - `visibility=team`：所有团队成员都可查看和参与，允许 @ 全部成员；
 * - 其他可见性：仅 owner 与显式 members。
 */
export function projectMentionMembers(
  acl: ProjectAcl | null,
  users: ServerUser[]
): MentionMember[] {
  if (!acl) return []
  const allowed =
    acl.visibility === 'team'
      ? new Set(users.map((user) => user.id))
      : new Set([acl.ownerId, ...acl.members.map((member) => member.userId)])
  return users
    .filter((user) => allowed.has(user.id))
    .map((user) => ({ id: user.id, name: user.name }))
}
