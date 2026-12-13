import type { RecentProject } from '@shared/project-schema'
import type {
  ProjectRole,
  ReadOnlyReason,
  ServerConfig,
  ServerProject
} from '@shared/team-schema'

export type ProjectSource = 'local' | 'team'

export interface ProjectListItem {
  key: string
  source: ProjectSource
  name: string
  updatedAt: string
  canvasCount: number

  path?: string
  cover?: string

  serverId?: string
  serverName?: string
  projectId?: string
  role?: ProjectRole
  current?: boolean
  offline?: boolean
  coverVersion?: string
  readOnlyReason?: ReadOnlyReason
}

export interface ProjectListFilter {
  source?: 'all' | ProjectSource
  serverId?: string | null
  query?: string
}

export function localProjectItem(
  project: RecentProject,
  currentPath?: string | null
): ProjectListItem {
  return {
    key: `local:${project.path}`,
    source: 'local',
    name: project.name,
    updatedAt: project.lastOpenedAt,
    canvasCount: project.canvasCount ?? 0,
    path: project.path,
    ...(project.cover ? { cover: project.cover } : {}),
    current: currentPath === project.path
  }
}

export function teamProjectItem(
  server: ServerConfig,
  project: ServerProject,
  current?: { serverId: string; projectId: string } | null,
  offline = false
): ProjectListItem {
  return {
    key: `team:${server.id}:${project.id}`,
    source: 'team',
    name: project.name,
    updatedAt: project.updatedAt,
    canvasCount: project.canvasCount,
    serverId: server.id,
    serverName: server.name,
    projectId: project.id,
    role: project.role,
    ...(project.cover ? { coverVersion: project.cover } : {}),
    current:
      current?.serverId === server.id && current.projectId === project.id,
    offline,
    ...(project.role === 'viewer' ? { readOnlyReason: 'viewer' as const } : {})
  }
}

export function sortProjectItems(items: ProjectListItem[]): ProjectListItem[] {
  return [...items].sort((left, right) => {
    if (left.current !== right.current) return left.current ? -1 : 1
    return right.updatedAt.localeCompare(left.updatedAt)
  })
}

export function filterProjectItems(
  items: ProjectListItem[],
  filter: ProjectListFilter
): ProjectListItem[] {
  const source = filter.source ?? 'all'
  const query = filter.query?.trim().toLowerCase() ?? ''
  return items.filter((item) => {
    if (source !== 'all' && item.source !== source) return false
    if (filter.serverId && item.serverId !== filter.serverId) return false
    if (!query) return true
    return (
      item.name.toLowerCase().includes(query) ||
      item.serverName?.toLowerCase().includes(query) ||
      item.path?.toLowerCase().includes(query)
    )
  })
}
