import { promises as fs } from 'node:fs'
import { join, dirname } from 'node:path'
import type { ProjectRole } from '@shared/team-schema'

export type TeamRole = ProjectRole
export type Visibility = 'private' | 'members' | 'team'
export type EditPolicy = 'owner' | 'members' | 'team'

export interface ProjectTeam {
  ownerId: string
  visibility: Visibility
  editPolicy: EditPolicy
  concurrentEdit: boolean
  members: Array<{ userId: string; role: TeamRole }>
  createdAt: string
  updatedAt: string
}

export function defaultTeam(
  ownerId: string,
  visibility: Visibility = 'team'
): ProjectTeam {
  const now = new Date().toISOString()
  return {
    ownerId,
    visibility,
    editPolicy: 'members',
    concurrentEdit: false,
    members: [],
    createdAt: now,
    updatedAt: now
  }
}

export async function readTeam(
  projectPath: string
): Promise<ProjectTeam | null> {
  try {
    const raw = JSON.parse(
      await fs.readFile(join(projectPath, 'team.json'), 'utf8')
    ) as Partial<ProjectTeam>
    if (!raw || typeof raw.ownerId !== 'string') return null
    return {
      ownerId: raw.ownerId,
      visibility: raw.visibility ?? 'private',
      editPolicy: raw.editPolicy ?? 'members',
      concurrentEdit: raw.concurrentEdit === true,
      members: Array.isArray(raw.members)
        ? raw.members.filter(
            (member): member is { userId: string; role: TeamRole } =>
              !!member &&
              typeof member.userId === 'string' &&
              (member.role === 'owner' ||
                member.role === 'manager' ||
                member.role === 'editor' ||
                member.role === 'viewer')
          )
        : [],
      createdAt: raw.createdAt ?? new Date().toISOString(),
      updatedAt: raw.updatedAt ?? new Date().toISOString()
    }
  } catch {
    return null
  }
}

export async function writeTeam(
  projectPath: string,
  team: ProjectTeam
): Promise<void> {
  const file = join(projectPath, 'team.json')
  await fs.mkdir(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  await fs.writeFile(
    temp,
    `${JSON.stringify({ ...team, updatedAt: new Date().toISOString() }, null, 2)}\n`,
    'utf8'
  )
  await fs.rename(temp, file)
}

export function canView(
  team: ProjectTeam | null,
  userId: string,
  isAdmin: boolean
): boolean {
  if (isAdmin || !team) return true
  if (team.visibility === 'team') return true
  if (team.ownerId === userId) return true
  return team.members.some((member) => member.userId === userId)
}

export function roleFor(
  team: ProjectTeam | null,
  userId: string,
  isAdmin: boolean
): ProjectRole {
  if (isAdmin) return 'owner'
  if (!team) return 'viewer'
  if (team.ownerId === userId) return 'owner'

  const member = team.members.find((item) => item.userId === userId)
  if (member) return member.role

  return 'viewer'
}

export function canEdit(role: ProjectRole): boolean {
  return role === 'owner' || role === 'manager' || role === 'editor'
}

export function canManageTeam(role: ProjectRole): boolean {
  return role === 'owner' || role === 'manager'
}

export function canAssignManager(role: ProjectRole): boolean {
  return role === 'owner'
}
