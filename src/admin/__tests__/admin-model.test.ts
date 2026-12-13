import { describe, expect, it } from 'vitest'
import type {
  AdminBackupInfo,
  AdminProjectRow,
  AdminUserRow
} from '@shared/admin-schema'
import {
  clampPage,
  filterBackups,
  filterProjects,
  filterUsers,
  formatBytes,
  fromQuotaGb,
  pageCount,
  paginate,
  parseAdminRoute,
  routeHash,
  toQuotaGb
} from '../model'

describe('admin model', () => {
  it('parses hash routes and falls back to overview', () => {
    expect(parseAdminRoute('#/projects')).toBe('projects')
    expect(parseAdminRoute('#/storage')).toBe('storage')
    expect(parseAdminRoute('#/unknown')).toBe('overview')
    expect(parseAdminRoute('')).toBe('overview')
    expect(routeHash('backups')).toBe('#/backups')
  })

  it('formats bytes and converts quota units', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(toQuotaGb(2 * 1024 * 1024 * 1024)).toBe('2.00')
    expect(toQuotaGb(0)).toBe('0')
    expect(fromQuotaGb('1.5')).toBe(Math.round(1.5 * 1024 * 1024 * 1024))
    expect(fromQuotaGb('bad')).toBe(0)
  })

  it('paginates and clamps pages', () => {
    const items = Array.from({ length: 23 }, (_, index) => index)
    expect(pageCount(23, 10)).toBe(3)
    expect(clampPage(9, 23, 10)).toBe(3)
    expect(paginate(items, 2, 10)).toEqual(items.slice(10, 20))
    expect(paginate(items, 3, 10)).toEqual([20, 21, 22])
  })

  it('filters projects, users and backups', () => {
    const projects = [
      { id: 'project_a', name: 'Alpha' },
      { id: 'project_b', name: 'Beta' }
    ] as AdminProjectRow[]
    expect(filterProjects(projects, 'alp')).toHaveLength(1)
    expect(filterProjects(projects, 'project_b')).toHaveLength(1)
    expect(filterProjects(projects, '')).toHaveLength(2)

    const users = [
      { id: 'u1', name: 'Alice', role: 'admin', status: 'active' },
      { id: 'u2', name: 'Bob', role: 'member', status: 'disabled' }
    ] as AdminUserRow[]
    expect(filterUsers(users, 'alice')).toHaveLength(1)
    expect(filterUsers(users, 'disabled')).toHaveLength(1)
    expect(filterUsers(users, 'member')).toHaveLength(1)

    const backups = [
      {
        id: 'backup-1',
        createdAt: '2026-12-11T00:00:00.000Z',
        reason: 'manual',
        bytes: 10
      }
    ] as AdminBackupInfo[]
    expect(filterBackups(backups, 'manual')).toHaveLength(1)
    expect(filterBackups(backups, 'auto')).toHaveLength(0)
  })
})
