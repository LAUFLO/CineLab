import type {
  AdminBackupInfo,
  AdminProjectRow,
  AdminUserRow
} from '@shared/admin-schema'

export const ADMIN_ROUTES = [
  'overview',
  'projects',
  'members',
  'backups',
  'storage',
  'branding',
  'settings'
] as const

export type AdminRoute = (typeof ADMIN_ROUTES)[number]

export function parseAdminRoute(hash: string): AdminRoute {
  const value = hash.replace(/^#\/?/, '').trim()
  return (ADMIN_ROUTES as readonly string[]).includes(value)
    ? (value as AdminRoute)
    : 'overview'
}

export function routeHash(route: AdminRoute): string {
  return `#/${route}`
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = Number.isFinite(bytes) ? Math.max(0, bytes) : 0
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`
}

export function formatDate(value: string, locale: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
}

export function clampPage(page: number, total: number, pageSize: number): number {
  return Math.min(Math.max(1, page), pageCount(total, pageSize))
}

export function paginate<T>(
  items: T[],
  page: number,
  pageSize: number
): T[] {
  const safe = clampPage(page, items.length, pageSize)
  const start = (safe - 1) * pageSize
  return items.slice(start, start + pageSize)
}

export function filterProjects(
  projects: AdminProjectRow[],
  query: string
): AdminProjectRow[] {
  const text = query.trim().toLowerCase()
  if (!text) return projects
  return projects.filter(
    (project) =>
      project.name.toLowerCase().includes(text) ||
      project.id.toLowerCase().includes(text)
  )
}

export function filterUsers(
  users: AdminUserRow[],
  query: string
): AdminUserRow[] {
  const text = query.trim().toLowerCase()
  if (!text) return users
  return users.filter(
    (user) =>
      user.name.toLowerCase().includes(text) ||
      user.role.toLowerCase().includes(text) ||
      user.status.toLowerCase().includes(text)
  )
}

export function filterBackups(
  backups: AdminBackupInfo[],
  query: string
): AdminBackupInfo[] {
  const text = query.trim().toLowerCase()
  if (!text) return backups
  return backups.filter(
    (backup) =>
      backup.id.toLowerCase().includes(text) ||
      backup.reason.toLowerCase().includes(text) ||
      backup.createdAt.toLowerCase().includes(text)
  )
}

export function filterOffsite(
  objects: Array<{ key: string; bytes: number; lastModified: string }>,
  query: string
): Array<{ key: string; bytes: number; lastModified: string }> {
  const text = query.trim().toLowerCase()
  if (!text) return objects
  return objects.filter(
    (item) =>
      item.key.toLowerCase().includes(text) ||
      item.lastModified.toLowerCase().includes(text)
  )
}

export const GB = 1024 * 1024 * 1024

export function toQuotaGb(bytes: number): string {
  return bytes > 0 ? (bytes / GB).toFixed(2) : '0'
}

export function fromQuotaGb(value: string): number {
  const number = Number(value)
  return Number.isFinite(number) && number > 0
    ? Math.round(number * GB)
    : 0
}

export function isDirty<T>(current: T, baseline: T): boolean {
  return JSON.stringify(current) !== JSON.stringify(baseline)
}
