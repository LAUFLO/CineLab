import type { TeamNotification } from '@shared/team-schema'
import type { AuditEntry } from './audit'

interface AlertUser {
  id: string
  name: string
  role: 'admin' | 'member'
  status: 'active' | 'disabled'
}

export interface AlertContext {
  users: { list: () => Promise<AlertUser[]> }
  collab: {
    notify: (
      userId: string,
      input: {
        kind: 'system'
        title?: string
        body?: string
        titleKey?: string
        titleParams?: Record<string, string>
        bodyKey?: string
        bodyParams?: Record<string, string>
        projectId?: string
      }
    ) => Promise<TeamNotification>
  }
  notifications: {
    publish: (userId: string, notification: TeamNotification) => void
  }
}

/**
 * 只对真正需要管理员关注的事件告警：
 * - 登录失败、项目删除、成员变更、存储配额；
 * - 恢复、账号状态、密码重置等高风险运维操作；
 * - 备份失败（成功备份与设置变更只写审计）。
 */
const ALERT_ACTIONS = new Set([
  'auth.login_failed',
  'project.delete',
  'project.team_update',
  'storage.quota_warning',
  'admin.restore',
  'admin.offsite_restore',
  'admin.user_status',
  'admin.user_password',
  'admin.backup_failed'
])

const ALERT_TITLE_KEYS: Record<string, string> = {
  'auth.login_failed': 'notification.loginFailureTitle',
  'project.delete': 'notification.projectDeletedTitle',
  'project.team_update': 'notification.projectMembersUpdatedTitle',
  'storage.quota_warning': 'notification.storageQuotaTitle',
  'admin.restore': 'notification.restoredTitle',
  'admin.offsite_restore': 'notification.offsiteRestoreTitle',
  'admin.user_status': 'notification.userStatusTitle',
  'admin.user_password': 'notification.userPasswordTitle',
  'admin.backup_failed': 'notification.backupFailedTitle'
}

const LOGIN_ALERT_WINDOW_MS = 10 * 60_000
const BACKUP_FAILURE_WINDOW_MS = 30 * 60_000
const THROTTLE_CLEANUP_MS = 60 * 60_000
const alertCooldowns = new Map<string, number>()

function throttleWindowMs(action: string): number {
  if (action === 'auth.login_failed') return LOGIN_ALERT_WINDOW_MS
  if (action === 'admin.backup_failed') return BACKUP_FAILURE_WINDOW_MS
  return 0
}

/** 登录失败和备份失败按目标做时间窗聚合，审计仍逐条保留。 */
function shouldThrottle(entry: AuditEntry, now = Date.now()): boolean {
  const windowMs = throttleWindowMs(entry.action)
  if (!windowMs) return false
  const key = [entry.action, entry.detail ?? '', entry.projectId ?? ''].join('|')
  const last = alertCooldowns.get(key) ?? 0
  if (now - last < windowMs) return true
  alertCooldowns.set(key, now)
  for (const [item, at] of alertCooldowns) {
    if (now - at > THROTTLE_CLEANUP_MS) alertCooldowns.delete(item)
  }
  return false
}

/** 测试用：清空时间窗状态。 */
export function resetAlertThrottle(): void {
  alertCooldowns.clear()
}

export function isAuditAlertAction(action: string): boolean {
  return ALERT_ACTIONS.has(action)
}

function alertTitleKey(action: string): string {
  return ALERT_TITLE_KEYS[action] ?? 'notification.auditTitle'
}

function alertBody(
  entry: AuditEntry
): { bodyKey?: string; bodyParams?: Record<string, string>; body?: string } {
  const detail = entry.detail ?? ''
  switch (entry.action) {
    case 'auth.login_failed':
      return {
        bodyKey: 'notification.loginFailedBody',
        bodyParams: { detail: detail || 'unknown' }
      }
    case 'project.delete':
      return { bodyKey: 'notification.projectDeletedBody' }
    case 'project.team_update':
      return { bodyKey: 'notification.projectMembersUpdatedBody' }
    case 'storage.quota_warning':
      return {
        bodyKey: 'notification.storageQuotaBody',
        bodyParams: { detail }
      }
    case 'admin.backup_failed':
      return {
        bodyKey: 'notification.backupFailedBody',
        bodyParams: { detail }
      }
    case 'admin.restore':
      return { bodyKey: 'notification.restoredBody' }
    case 'admin.offsite_restore':
      return { bodyKey: 'notification.offsiteRestoredBody' }
    case 'admin.user_status':
      return {
        bodyKey: 'notification.userStatusBody',
        bodyParams: { detail }
      }
    case 'admin.user_password':
      return {
        bodyKey: 'notification.userPasswordBody',
        bodyParams: { detail }
      }
    default:
      return { body: [entry.action, detail].filter(Boolean).join(' · ') }
  }
}

/** 把敏感审计事件推送给其他管理员（可持久化 + WebSocket 实时推送）。 */
export async function alertAuditEntry(
  ctx: AlertContext,
  entry: AuditEntry
): Promise<void> {
  if (!isAuditAlertAction(entry.action)) return
  if (shouldThrottle(entry)) return
  const admins = (await ctx.users.list()).filter(
    (user) => user.role === 'admin' && user.status === 'active'
  )
  const body = alertBody(entry)
  for (const admin of admins) {
    if (admin.id === entry.userId) continue
    try {
      const notification = await ctx.collab.notify(admin.id, {
        kind: 'system',
        titleKey: alertTitleKey(entry.action),
        ...(body.bodyKey ? { bodyKey: body.bodyKey } : {}),
        ...(body.bodyParams ? { bodyParams: body.bodyParams } : {}),
        ...(body.body ? { body: body.body.slice(0, 1000) } : {}),
        ...(entry.projectId ? { projectId: entry.projectId } : {})
      })
      ctx.notifications.publish(admin.id, notification)
    } catch {
      // 单个管理员通知失败不影响其他管理员
    }
  }
}

export function storagePercent(used: number, quota: number): number {
  if (quota <= 0) return 0
  return Math.min(100, Math.max(0, (used / quota) * 100))
}
