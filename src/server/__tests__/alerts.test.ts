import { beforeEach, describe, expect, it } from 'vitest'
import type { TeamNotification } from '@shared/team-schema'
import type { AuditEntry } from '../audit'
import {
  alertAuditEntry,
  isAuditAlertAction,
  resetAlertThrottle
} from '../alerts'

function entry(overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id: 'audit_1',
    at: '2026-12-12T00:00:00.000Z',
    userId: 'system',
    action: 'auth.login_failed',
    ...overrides
  }
}

function context() {
  const notifications: Array<{
    userId: string
    title: string
    body: string
    titleKey?: string
    titleParams?: Record<string, string>
    bodyKey?: string
    bodyParams?: Record<string, string>
  }> = []
  return {
    notifications,
    ctx: {
      users: {
        list: async () => [
          {
            id: 'admin_1',
            name: 'admin',
            role: 'admin' as const,
            status: 'active' as const
          },
          {
            id: 'admin_2',
            name: 'owner',
            role: 'admin' as const,
            status: 'active' as const
          },
          {
            id: 'member_1',
            name: 'designer',
            role: 'member' as const,
            status: 'active' as const
          }
        ]
      },
      collab: {
        notify: async (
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
        ) => {
          notifications.push({
            userId,
            title: input.title ?? '',
            body: input.body ?? '',
            titleKey: input.titleKey,
            titleParams: input.titleParams,
            bodyKey: input.bodyKey,
            bodyParams: input.bodyParams
          })
          return {
            id: `notification_${notifications.length}`,
            userId,
            kind: 'system',
            title: input.title ?? '',
            body: input.body ?? '',
            titleKey: input.titleKey,
            titleParams: input.titleParams,
            bodyKey: input.bodyKey,
            bodyParams: input.bodyParams,
            read: false,
            createdAt: '2026-12-12T00:00:00.000Z'
          } satisfies TeamNotification
        }
      },
      notifications: { publish: () => undefined }
    }
  }
}

describe('audit alerts', () => {
  beforeEach(() => resetAlertThrottle())

  it('only alerts on actionable events', () => {
    expect(isAuditAlertAction('auth.login_failed')).toBe(true)
    expect(isAuditAlertAction('project.delete')).toBe(true)
    expect(isAuditAlertAction('project.team_update')).toBe(true)
    expect(isAuditAlertAction('admin.restore')).toBe(true)
    expect(isAuditAlertAction('admin.offsite_restore')).toBe(true)
    expect(isAuditAlertAction('admin.user_status')).toBe(true)
    expect(isAuditAlertAction('admin.user_password')).toBe(true)
    expect(isAuditAlertAction('admin.backup_failed')).toBe(true)

    expect(isAuditAlertAction('admin.backup_scheduled')).toBe(false)
    expect(isAuditAlertAction('admin.backup')).toBe(false)
    expect(isAuditAlertAction('admin.settings')).toBe(false)
    expect(isAuditAlertAction('admin.branding.intro')).toBe(false)
  })

  it('notifies other admins with a readable title and body', async () => {
    const { ctx, notifications } = context()
    await alertAuditEntry(
      ctx,
      entry({
        userId: 'admin_1',
        action: 'project.delete',
        projectId: 'project_1'
      })
    )
    expect(notifications).toHaveLength(1)
    expect(notifications[0].userId).toBe('admin_2')
    expect(notifications[0].titleKey).toBe('notification.projectDeletedTitle')
    expect(notifications[0].bodyKey).toBe('notification.projectDeletedBody')
  })

  it('throttles repeated login failures for the same account', async () => {
    const { ctx, notifications } = context()
    await alertAuditEntry(ctx, entry({ userId: 'unknown', detail: 'designer' }))
    await alertAuditEntry(ctx, entry({ userId: 'unknown', detail: 'designer' }))
    expect(notifications).toHaveLength(2)
    expect(notifications[0].titleKey).toBe('notification.loginFailureTitle')
    expect(notifications[0].bodyKey).toBe('notification.loginFailedBody')
    expect(notifications[0].bodyParams).toEqual({ detail: 'designer' })

    await alertAuditEntry(ctx, entry({ userId: 'unknown', detail: 'other' }))
    expect(notifications).toHaveLength(4)
  })

  it('skips successful backups and throttles backup failures', async () => {
    const { ctx, notifications } = context()
    await alertAuditEntry(
      ctx,
      entry({
        userId: 'system',
        action: 'admin.backup_scheduled',
        detail: 'backup-1 pruned=0'
      })
    )
    expect(notifications).toHaveLength(0)

    await alertAuditEntry(
      ctx,
      entry({
        userId: 'system',
        action: 'admin.backup_failed',
        detail: 'disk full'
      })
    )
    await alertAuditEntry(
      ctx,
      entry({
        userId: 'system',
        action: 'admin.backup_failed',
        detail: 'disk full'
      })
    )
    expect(notifications).toHaveLength(2)
    expect(notifications[0].titleKey).toBe('notification.backupFailedTitle')
    expect(notifications[0].bodyParams).toEqual({ detail: 'disk full' })
  })
})
