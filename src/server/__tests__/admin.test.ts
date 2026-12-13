import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { AddressInfo } from 'node:net'
import { createServer, LoginLimiter } from '../http'
import type { ServerConfig } from '../config'

let root = ''
let baseUrl = ''
let server: ReturnType<typeof createServer>['server']
let ctx: ReturnType<typeof createServer>['ctx']
let adminToken = ''
let memberId = ''
let secondAdminId = ''

async function start(): Promise<void> {
  root = await fs.mkdtemp(join(tmpdir(), 'cinelab-server-admin-'))
  const config: ServerConfig = {
    host: '127.0.0.1',
    port: 0,
    dataDir: root,
    adminName: 'admin',
    adminPassword: 'test12345',
    version: '0.1.0'
  }
  const created = createServer(config)
  server = created.server
  ctx = created.ctx
  await ctx.users.ensureAdmin('admin', 'test12345')
  await ctx.projects.scan()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${address.port}`
}

async function api(
  path: string,
  init: RequestInit = {},
  token = adminToken
): Promise<{ status: number; data: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined)
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers })
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
  return { status: response.status, data }
}

async function login(name: string, password: string): Promise<string> {
  const result = await api(
    '/api/auth/login',
    { method: 'POST', body: JSON.stringify({ name, password }) },
    ''
  )
  return String(result.data.token ?? '')
}

beforeAll(async () => {
  await start()
  adminToken = await login('admin', 'test12345')
  const member = await ctx.users.create({
    name: 'viewer',
    password: 'password123',
    role: 'member'
  })
  memberId = member.id
  secondAdminId = (
    await ctx.users.create({
      name: 'admin2',
      password: 'password123',
      role: 'admin'
    })
  ).id
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await fs.rm(root, { recursive: true, force: true })
})

describe('admin API', () => {
  it('returns overview with storage, backups and member status', async () => {
    const result = await api('/api/admin/overview')
    expect(result.status).toBe(200)
    expect(result.data.version).toBe('0.1.0')
    expect(result.data.settings).toMatchObject({
      storageQuotaBytes: 0,
      backupEnabled: true,
      backupIntervalHours: 24,
      backupRetention: 7
    })
    expect(result.data.storage).toMatchObject({ quotaBytes: 0 })
    const users = result.data.userList as Array<Record<string, unknown>>
    expect(users.find((user) => user.name === 'admin')?.status).toBe('active')
    expect(users.find((user) => user.name === 'viewer')?.status).toBe('active')
  })

  it('returns modular admin data endpoints', async () => {
    const created = await api('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: 'Admin Data Project' })
    })
    expect(created.status).toBe(200)
    const projectId = String(created.data.id)

    const projects = await api('/api/admin/projects')
    expect(projects.status).toBe(200)
    const rows = projects.data.projects as Array<Record<string, unknown>>
    expect(rows.some((row) => row.id === projectId)).toBe(true)

    const detail = await api(`/api/admin/projects/${projectId}`)
    expect(detail.status).toBe(200)
    expect((detail.data.project as { id: string }).id).toBe(projectId)
    expect(detail.data.meta).toBeTruthy()
    expect(detail.data.team).toBeTruthy()

    const users = await api('/api/admin/users')
    expect(users.status).toBe(200)
    expect((users.data.users as unknown[]).length).toBeGreaterThanOrEqual(3)

    const invite = await api('/api/admin/invite')
    expect(invite.status).toBe(200)
    expect(String(invite.data.inviteCode).length).toBeGreaterThanOrEqual(6)

    const storage = await api('/api/admin/storage')
    expect(storage.status).toBe(200)
    expect(storage.data.settings).toBeTruthy()
    expect(storage.data.storage).toBeTruthy()
    expect(storage.data.offsite).toBeTruthy()

    const branding = await api('/api/admin/branding')
    expect(branding.status).toBe(200)
    expect(branding.data.branding).toBeTruthy()
    expect(branding.data.intro).toMatchObject({ exists: false, bytes: 0 })

    const security = await api('/api/admin/security')
    expect(security.status).toBe(200)
    expect(security.data).toMatchObject({
      version: '0.1.0',
      apiVersion: 1,
      https: false
    })
    expect(security.data.features).toBeTruthy()
    expect(security.data.loginLimit).toBeTruthy()

    const memberToken = await login('viewer', 'password123')
    const denied = await api('/api/admin/projects', {}, memberToken)
    expect(denied.status).toBe(403)
  })

  it('saves settings and validates ranges', async () => {
    const saved = await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        storageQuotaBytes: 2048,
        backupEnabled: false,
        backupIntervalHours: 2,
        backupRetention: 3,
        branding: {
          watermarkText: '  CineLab Team  ',
          watermarkPosition: 'top-left',
          watermarkOpacity: 2,
          introEnabled: true
        }
      })
    })
    expect(saved.status).toBe(200)
    expect(saved.data).toMatchObject({
      storageQuotaBytes: 2048,
      backupEnabled: false,
      backupIntervalHours: 2,
      backupRetention: 3,
      branding: {
        watermarkText: 'CineLab Team',
        watermarkPosition: 'top-left',
        watermarkOpacity: 1,
        introEnabled: true
      }
    })

    const invalid = await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        storageQuotaBytes: 2048,
        backupEnabled: true,
        backupIntervalHours: 0,
        backupRetention: 3
      })
    })
    expect(invalid.status).toBe(400)

    const partial = await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        branding: {
          watermarkText: 'Partial',
          watermarkPosition: 'bottom-right',
          watermarkOpacity: 0.5,
          introEnabled: false
        }
      })
    })
    expect(partial.status).toBe(200)
    expect(partial.data.storageQuotaBytes).toBe(2048)
    expect(partial.data.backupIntervalHours).toBe(2)
    expect(
      (partial.data.branding as { watermarkText: string }).watermarkText
    ).toBe('Partial')
  })

  it('alerts other admins for sensitive actions and quota thresholds', async () => {
    const beforeSettings = (
      await ctx.collab.notificationsFor(secondAdminId)
    ).length
    const settings = await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        storageQuotaBytes: 0,
        quotaAlertPercent: 50,
        backupEnabled: false,
        backupIntervalHours: 24,
        backupRetention: 7
      })
    })
    expect(settings.status).toBe(200)
    await new Promise((resolve) => setTimeout(resolve, 100))
    const afterSettings = await ctx.collab.notificationsFor(secondAdminId)
    expect(afterSettings.length).toBe(beforeSettings)

    const disabled = await api('/api/admin/users/status', {
      method: 'POST',
      body: JSON.stringify({ userId: memberId, status: 'disabled' })
    })
    expect(disabled.status).toBe(200)
    await new Promise((resolve) => setTimeout(resolve, 100))
    const auditNotes = await ctx.collab.notificationsFor(secondAdminId)
    // 通知走 titleKey 本地化存储（title 字段为空），按 titleKey 断言
    expect(
      auditNotes.some(
        (item) =>
          item.kind === 'system' &&
          item.titleKey === 'notification.userStatusTitle'
      )
    ).toBe(true)
    await api('/api/admin/users/status', {
      method: 'POST',
      body: JSON.stringify({ userId: memberId, status: 'active' })
    })

    const used = await ctx.library.usageBytes()
    const payload = Buffer.from(`quota-${Date.now()}-${Math.random()}`)
    const quota = Math.max(2, Math.ceil((used + payload.length) * 1.5))
    await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        storageQuotaBytes: quota,
        quotaAlertPercent: 50,
        backupEnabled: false,
        backupIntervalHours: 24,
        backupRetention: 7
      })
    })
    const upload = await api('/api/library/assets', {
      method: 'POST',
      body: JSON.stringify({
        name: 'quota-warning.txt',
        kind: 'text',
        data: payload.toString('base64')
      })
    })
    expect(upload.status).toBe(200)
    await new Promise((resolve) => setTimeout(resolve, 100))
    const audit = await ctx.audit.list({ limit: 50 })
    expect(
      audit.some((entry) => entry.action === 'storage.quota_warning')
    ).toBe(true)
  }, 10_000)

  it('uploads and removes a team intro video', async () => {
    const bytes = Buffer.alloc(64)
    bytes.write('ftyp', 4, 'ascii')
    const uploaded = await api('/api/admin/branding/intro', {
      method: 'POST',
      body: JSON.stringify({ data: bytes.toString('base64') })
    })
    expect(uploaded.status).toBe(200)
    expect(uploaded.data).toMatchObject({ exists: true, bytes: 64 })

    const overview = await api('/api/admin/overview')
    expect(overview.data.brandingIntro).toMatchObject({ exists: true, bytes: 64 })

    const removed = await api('/api/admin/branding/intro', { method: 'DELETE' })
    expect(removed.status).toBe(200)
    const after = await api('/api/admin/overview')
    expect(after.data.brandingIntro).toMatchObject({ exists: false, bytes: 0 })
  })

  it('creates, lists and restores backups', async () => {    await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        storageQuotaBytes: 0,
        backupEnabled: false,
        backupIntervalHours: 24,
        backupRetention: 7
      })
    })
    const created = await api('/api/admin/backups', {
      method: 'POST',
      body: JSON.stringify({ reason: 'test' })
    })
    expect(created.status).toBe(200)
    const id = String(created.data.id)
    expect(id).toMatch(/^backup-/)

    const list = await api('/api/admin/backups')
    expect(list.status).toBe(200)
    const backups = list.data.backups as Array<Record<string, unknown>>
    expect(backups.some((item) => item.id === id)).toBe(true)

    const rejected = await api('/api/admin/backups/restore', {
      method: 'POST',
      body: JSON.stringify({ id })
    })
    expect(rejected.status).toBe(400)

    const restored = await api('/api/admin/backups/restore', {
      method: 'POST',
      body: JSON.stringify({ id, confirm: true })
    })
    expect(restored.status).toBe(200)
    expect(restored.data.restored).toBe(id)
    expect(String(restored.data.preRestore)).toMatch(/^backup-/)
  })

  it('enforces the storage quota on uploads', async () => {
    await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        storageQuotaBytes: 5,
        backupEnabled: false,
        backupIntervalHours: 24,
        backupRetention: 7
      })
    })
    const upload = await api('/api/library/assets', {
      method: 'POST',
      body: JSON.stringify({
        name: 'quota.txt',
        kind: 'text',
        data: Buffer.from('more than five bytes').toString('base64')
      })
    })
    expect(upload.status).toBe(413)
    expect(upload.data.error).toBe('quota_exceeded')

    await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        storageQuotaBytes: 0,
        backupEnabled: true,
        backupIntervalHours: 24,
        backupRetention: 7
      })
    })
  })

  it('stores and filters shared config categories', async () => {
    const upload = await api('/api/library/assets', {
      method: 'POST',
      body: JSON.stringify({
        name: 'demo.workflow.json',
        kind: 'text',
        category: 'workflow',
        data: Buffer.from('{"version":1}').toString('base64')
      })
    })
    expect(upload.status).toBe(200)
    expect(upload.data.category).toBe('workflow')

    const list = await api('/api/library/assets?category=workflow')
    expect(list.status).toBe(200)
    expect(
      (list.data as unknown as Array<Record<string, unknown>>).some(
        (asset) => asset.name === 'demo.workflow.json'
      )
    ).toBe(true)

    const invalid = await api('/api/library/assets', {
      method: 'POST',
      body: JSON.stringify({
        name: 'bad.json',
        kind: 'text',
        category: 'nope',
        data: Buffer.from('{}').toString('base64')
      })
    })
    expect(invalid.status).toBe(400)
  })

  it('disables, enables and resets member passwords', async () => {
    const disable = await api('/api/admin/users/status', {
      method: 'POST',
      body: JSON.stringify({ userId: memberId, status: 'disabled' })
    })
    expect(disable.status).toBe(200)
    expect(await login('viewer', 'password123')).toBe('')

    const enable = await api('/api/admin/users/status', {
      method: 'POST',
      body: JSON.stringify({ userId: memberId, status: 'active' })
    })
    expect(enable.status).toBe(200)
    expect(await login('viewer', 'password123')).not.toBe('')

    const reset = await api('/api/admin/users/password', {
      method: 'POST',
      body: JSON.stringify({ userId: memberId, password: 'newpassword123' })
    })
    expect(reset.status).toBe(200)
    expect(await login('viewer', 'password123')).toBe('')
    expect(await login('viewer', 'newpassword123')).not.toBe('')
  })

  it('rejects admin APIs for non-admin tokens', async () => {
    const memberToken = await login('viewer', 'newpassword123')
    const result = await api('/api/admin/overview', {}, memberToken)
    expect(result.status).toBe(403)
  })
})

describe('LoginLimiter', () => {
  it('blocks after 20 failures and resets after success', () => {
    const limiter = new LoginLimiter()
    const now = Date.now()
    for (let index = 0; index < 20; index += 1) limiter.fail('ip', now)
    expect(limiter.blocked('ip', now)).toBe(true)
    expect(limiter.blocked('ip', now + 11 * 60 * 1000)).toBe(false)

    const other = new LoginLimiter()
    for (let index = 0; index < 19; index += 1) other.fail('ip', now)
    other.reset('ip')
    expect(other.blocked('ip', now)).toBe(false)
  })
})
