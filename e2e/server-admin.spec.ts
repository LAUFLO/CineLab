import { expect, request, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'

test.use({ channel: 'msedge' })

let child: ChildProcess | null = null
let dataDir = ''
let baseUrl = ''
let projectId = ''
let adminToken = ''

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
    server.on('error', reject)
  })
}

async function waitHealth(url: string): Promise<void> {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${url}/healthz`)
      if (response.ok) return
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('admin server did not become healthy')
}

test.describe.serial('server admin SPA', () => {
  test.beforeAll(async () => {
    execFileSync(process.execPath, ['scripts/build-server.mjs'], {
      stdio: 'inherit'
    })
    const port = await freePort()
    dataDir = mkdtempSync(join(tmpdir(), 'cinelab-admin-e2e-'))
    baseUrl = `http://127.0.0.1:${port}`
    child = spawn(process.execPath, ['out/server/index.cjs'], {
      env: {
        ...process.env,
        CINELAB_DATA_DIR: dataDir,
        CINELAB_ADMIN_DIR: join(process.cwd(), 'out', 'admin'),
        CINELAB_SERVER_PORT: String(port),
        CINELAB_ADMIN_NAME: 'admin',
        CINELAB_ADMIN_PASSWORD: 'test12345'
      },
      stdio: 'ignore'
    })
    await waitHealth(baseUrl)

    const api = await request.newContext({
      baseURL: baseUrl,
      extraHTTPHeaders: {
        'X-CineLab-Api-Version': '1',
        'X-CineLab-Client-Version': '0.6.3'
      }
    })
    try {
      const login = await api.post('/api/auth/login', {
        data: { name: 'admin', password: 'test12345' }
      })
      expect(login.ok()).toBe(true)
      adminToken = ((await login.json()) as { token: string }).token
      const headers = { Authorization: `Bearer ${adminToken}` }

      const project = await api.post('/api/projects', {
        headers,
        data: { name: 'Admin E2E Project' }
      })
      expect(project.ok()).toBe(true)
      projectId = ((await project.json()) as { id: string }).id

      const invite = await api.get('/api/admin/invite', { headers })
      expect(invite.ok()).toBe(true)
      const inviteCode = ((await invite.json()) as { inviteCode: string })
        .inviteCode
      const register = await api.post('/api/auth/register', {
        data: {
          name: 'admin-e2e-member',
          password: 'password123',
          inviteCode
        }
      })
      expect(register.ok()).toBe(true)
    } finally {
      await api.dispose()
    }
  })

  test.afterAll(async () => {
    child?.kill()
    await new Promise((resolve) => setTimeout(resolve, 400))
    if (dataDir) rmSync(dataDir, { recursive: true, force: true })
  })

  test('login, tabs, settings, backups, members, delete and 401 recovery', async ({
    page
  }) => {
    await page.goto(`${baseUrl}/admin#/overview`)
    await expect(page.getByTestId('admin-login')).toBeVisible()
    await page.getByTestId('admin-login-name').fill('admin')
    await page.getByTestId('admin-login-password').fill('test12345')
    await page.getByTestId('admin-login-submit').click()
    await expect(page.getByTestId('admin-shell')).toBeVisible({
      timeout: 10_000
    })
    await expect(page.getByTestId('admin-view-overview')).toBeVisible()
    await expect(page.getByText('Admin E2E Project').first()).toBeVisible()

    const themeBefore = await page.evaluate(
      () => document.documentElement.dataset.theme
    )
    await page.getByTestId('admin-theme').click()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
      .not.toBe(themeBefore)

    await page.evaluate(() =>
      localStorage.setItem('cinelab-admin-locale', 'en-US')
    )
    await page.reload()
    await expect(page.getByTestId('admin-shell')).toBeVisible({
      timeout: 10_000
    })
    await expect(page.locator('[data-route="projects"]')).toContainText(
      'Projects'
    )
    await page.evaluate(() =>
      localStorage.setItem('cinelab-admin-locale', 'zh-CN')
    )
    await page.reload()
    await expect(page.getByTestId('admin-shell')).toBeVisible({
      timeout: 10_000
    })
    await expect(page.locator('[data-route="projects"]')).toContainText('项目')

    await page.locator('[data-route="projects"]').click()
    await expect(page.getByTestId('admin-view-projects')).toBeVisible()
    expect(new URL(page.url()).hash).toBe('#/projects')
    await page.reload()
    await expect(page.getByTestId('admin-shell')).toBeVisible({
      timeout: 10_000
    })
    await expect(page.getByTestId('admin-view-projects')).toBeVisible()

    await page.locator('[data-route="members"]').click()
    const memberRow = page
      .getByTestId('admin-member-row')
      .filter({ hasText: 'admin-e2e-member' })
    await expect(memberRow).toBeVisible()
    await page.getByPlaceholder('按用户名或状态搜索').fill('admin-e2e')
    await expect(memberRow).toBeVisible()
    await memberRow.getByTestId('admin-member-status').click()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: '禁用', exact: true })
      .click()
    await expect(memberRow.getByText('已禁用')).toBeVisible({
      timeout: 5000
    })

    await memberRow.getByTestId('admin-member-status').click()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: '启用', exact: true })
      .click()
    await expect(memberRow.getByText('正常')).toBeVisible({ timeout: 5000 })

    await memberRow.getByTestId('admin-member-reset').click()
    await page
      .getByRole('dialog')
      .last()
      .locator('input[type="password"]')
      .fill('newpassword123')
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: '保存', exact: true })
      .click()
    await expect(page.getByText('密码已重置。').last()).toBeVisible({
      timeout: 5000
    })

    const inviteBefore = await page.getByTestId('admin-invite-code').innerText()
    await page.getByTestId('admin-rotate-invite').click()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: '轮换邀请码', exact: true })
      .click()
    await expect
      .poll(async () => page.getByTestId('admin-invite-code').innerText())
      .not.toBe(inviteBefore)

    await page.locator('[data-route="storage"]').click()
    await expect(page.getByTestId('admin-view-storage')).toBeVisible()
    await expect(page.getByTestId('admin-storage-save')).toBeDisabled()
    await page.getByTestId('admin-quota').fill('2')
    await expect(page.getByTestId('admin-storage-save')).toBeEnabled()
    await page.locator('[data-route="projects"]').click()
    await expect(
      page.getByRole('dialog').last().getByText('有未保存的修改')
    ).toBeVisible()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: '取消', exact: true })
      .click()
    await expect(page.getByTestId('admin-view-storage')).toBeVisible()
    await page.getByTestId('admin-storage-save').click()
    await expect(page.getByText('设置已保存。').last()).toBeVisible({
      timeout: 5000
    })
    await page.reload()
    await expect(page.getByTestId('admin-view-storage')).toBeVisible({
      timeout: 10_000
    })
    await expect(page.getByTestId('admin-quota')).toHaveValue('2.00')

    await page.locator('[data-route="branding"]').click()
    await expect(page.getByTestId('admin-page-branding')).toBeVisible()
    const brandingSave = page.getByRole('button', {
      name: '保存品牌设置',
      exact: true
    })
    await expect(brandingSave).toBeDisabled()
    await page.getByPlaceholder('CineLab Team').fill('Admin E2E')
    await expect(brandingSave).toBeEnabled()
    await brandingSave.click()
    await expect(page.getByText('品牌设置已保存。').last()).toBeVisible({
      timeout: 5000
    })

    await page.route('**/api/admin/backups', (route) => route.abort())
    await page.locator('[data-route="backups"]').click()
    await expect(
      page.getByText('无法连接服务器，请检查网络或服务端状态。')
    ).toBeVisible({ timeout: 5000 })
    await page.unroute('**/api/admin/backups')
    await page.getByTestId('admin-refresh').click()
    await expect(page.getByTestId('admin-view-backups')).toBeVisible()
    await page.getByTestId('admin-create-backup').click()
    const backupRow = page.getByTestId('admin-backup-row').first()
    await expect(backupRow).toBeVisible({ timeout: 10_000 })
    await backupRow.getByTestId('admin-backup-restore').click()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: '恢复', exact: true })
      .click()
    await expect(
      page.getByText('备份已恢复，建议重启服务端。').last()
    ).toBeVisible({ timeout: 10_000 })

    await page.locator('[data-route="projects"]').click()
    await page.getByPlaceholder('按项目名称或 ID 搜索').fill('Admin E2E')
    const projectRow = page
      .getByTestId('admin-project-row')
      .filter({ hasText: 'Admin E2E Project' })
    await expect(projectRow).toBeVisible()
    await projectRow.getByRole('button', { name: '详情', exact: true }).click()
    await expect(
      page.getByRole('dialog').last().getByText(projectId).first()
    ).toBeVisible()
    await page.getByRole('dialog').last().getByLabel('关闭').click()
    await projectRow.getByTestId('admin-project-delete').click()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button', { name: '删除', exact: true })
      .click()
    await expect(page.getByText('项目已删除。').last()).toBeVisible({
      timeout: 5000
    })
    await expect(projectRow).toHaveCount(0)

    await page.evaluate(() =>
      localStorage.setItem('cinelab-server-token', 'invalid-token')
    )
    await page.reload()
    await expect(page.getByTestId('admin-login')).toBeVisible({
      timeout: 10_000
    })
    expect(new URL(page.url()).hash).toBe('#/projects')

    await page.getByTestId('admin-login-name').fill('admin')
    await page.getByTestId('admin-login-password').fill('test12345')
    await page.getByTestId('admin-login-submit').click()
    await expect(page.getByTestId('admin-view-projects')).toBeVisible({
      timeout: 10_000
    })
    await page.locator('[data-route="settings"]').click()
    await expect(page.getByTestId('admin-page-settings')).toBeVisible()
    await expect(
      page.getByRole('heading', { name: '功能开关', exact: true })
    ).toBeVisible()
  })
})
