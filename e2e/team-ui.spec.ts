import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

interface TestServerProject {
  id: string
  name: string
}

interface TestTeam {
  ownerId: string
  visibility: string
  editPolicy: string
  concurrentEdit: boolean
  members: Array<{ userId: string; role: string }>
  createdAt?: string
  updatedAt?: string
}

let serverChild: ChildProcess | null = null
let adminApp: ElectronApplication
let viewerApp: ElectronApplication
let adminPage: Page
let viewerPage: Page
let serverRoot = ''
let adminUserData = ''
let viewerUserData = ''
let projectsDir = ''
let baseUrl = ''
let adminToken = ''
let viewerId = ''
let teamA: TestServerProject
let teamB: TestServerProject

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
  throw new Error('team server did not become healthy')
}

async function api(
  path: string,
  init: RequestInit = {},
  token = adminToken
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-CineLab-Api-Version': '1',
      'X-CineLab-Client-Version': '0.6.3',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {})
    }
  })
}

async function getTeam(projectId: string): Promise<TestTeam> {
  const response = await api(`/api/projects/${projectId}/team`)
  expect(response.ok).toBe(true)
  return (await response.json()) as TestTeam
}

async function setTeamMembers(
  project: TestServerProject,
  options: { role?: 'viewer' | 'editor'; concurrentEdit?: boolean; keep?: boolean }
): Promise<void> {
  const team = await getTeam(project.id)
  const members =
    options.keep === true
      ? team.members
      : options.role
        ? [{ userId: viewerId, role: options.role }]
        : []
  const response = await api(`/api/projects/${project.id}/team`, {
    method: 'PUT',
    body: JSON.stringify({
      ...team,
      concurrentEdit: options.concurrentEdit ?? team.concurrentEdit,
      members
    })
  })
  expect(response.ok).toBe(true)
}

async function launchClient(userData: string): Promise<[ElectronApplication, Page]> {
  const app = await electron.launch({
    args: ['out/main/index.js'],
    env: {
      ...(process.env as Record<string, string>),
      CINELAB_USER_DATA: userData,
      CINELAB_DISABLE_THROTTLE: '1',
      CINELAB_ISOLATED: '1',
      CINELAB_DEBUG_PORT: '0'
    }
  })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  return [app, page]
}

async function setupClient(
  page: Page,
  name: string,
  password: string
): Promise<void> {
  await page.evaluate(
    async ({ baseUrl, name, password }) => {
      const api = (
        window as unknown as {
          api: {
            team: {
              listServers: () => Promise<Array<{ id: string; url: string }>>
              addServer: (input: {
                name: string
                url: string
              }) => Promise<{ id: string }>
              login: (
                serverId: string,
                input: { name: string; password: string }
              ) => Promise<unknown>
            }
            settings: {
              getPreferences: () => Promise<Record<string, unknown>>
              savePreferences: (
                input: Record<string, unknown>
              ) => Promise<unknown>
            }
          }
        }
      ).api
      const servers = await api.team.listServers()
      const server =
        servers[0] ?? (await api.team.addServer({ name: 'E2E Team', url: baseUrl }))
      await api.team.login(server.id, { name, password })
      const preferences = await api.settings.getPreferences()
      const startup = {
        ...((preferences.startup as Record<string, unknown> | undefined) ?? {}),
        openRecentProject: false
      }
      await api.settings.savePreferences({ ...preferences, startup })
    },
    { baseUrl, name, password }
  )
  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await expect(page.getByTestId('project-center')).toBeVisible({
    timeout: 20_000
  })
}

async function openProjectFromCenter(
  page: Page,
  name: string
): Promise<void> {
  const card = page
    .getByTestId('unified-project-card')
    .filter({ hasText: name })
    .first()
  await card.getByRole('button', { name: '打开', exact: true }).click()
  await expect(page.locator('.react-flow')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
  if ((await page.getByTestId('project-center').count()) > 0) {
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('project-center')).toHaveCount(0)
  }
}

async function openProjectCenterOverlay(page: Page): Promise<void> {
  if ((await page.getByTestId('project-center').count()) > 0) return
  await page.locator('[data-slot="topbar"] button').first().click()
  await page.getByRole('button', { name: '项目中心', exact: true }).click()
  await expect(page.getByTestId('project-center')).toBeVisible()
}

test.describe.serial('team UI and interaction', () => {
  test.describe.configure({ timeout: 120_000 })

  test.beforeAll(async () => {
    execFileSync(process.execPath, ['scripts/build-server.mjs'], {
      stdio: 'inherit'
    })
    const port = await freePort()
    serverRoot = await mkdtemp(join(tmpdir(), 'cinelab-team-ui-server-'))
    adminUserData = await mkdtemp(join(tmpdir(), 'cinelab-team-ui-admin-'))
    viewerUserData = await mkdtemp(join(tmpdir(), 'cinelab-team-ui-viewer-'))
    projectsDir = join(adminUserData, 'projects')
    await mkdir(projectsDir, { recursive: true })
    baseUrl = `http://127.0.0.1:${port}`
    serverChild = spawn(process.execPath, ['out/server/index.cjs'], {
      env: {
        ...process.env,
        CINELAB_DATA_DIR: serverRoot,
        CINELAB_SERVER_PORT: String(port),
        CINELAB_ADMIN_NAME: 'admin',
        CINELAB_ADMIN_PASSWORD: 'test12345'
      },
      stdio: 'ignore'
    })
    await waitHealth(baseUrl)

    const loginResponse = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ name: 'admin', password: 'test12345' })
    })
    expect(loginResponse.ok).toBe(true)
    const login = (await loginResponse.json()) as {
      token: string
      user: { id: string }
    }
    adminToken = login.token
    const overview = (await (
      await api('/api/admin/overview')
    ).json()) as { inviteCode: string }
    const register = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'viewer2',
        password: 'password123',
        inviteCode: overview.inviteCode
      })
    })
    expect(register.ok).toBe(true)
    viewerId = (
      (await register.json()) as { user: { id: string } }
    ).user.id

    async function createTeamProject(name: string): Promise<TestServerProject> {
      const response = await api('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ name })
      })
      expect(response.ok).toBe(true)
      const project = (await response.json()) as TestServerProject
      const team = await getTeam(project.id)
      const update = await api(`/api/projects/${project.id}/team`, {
        method: 'PUT',
        body: JSON.stringify({
          ...team,
          visibility: 'team',
          editPolicy: 'members',
          concurrentEdit: true,
          members: [{ userId: viewerId, role: 'editor' }]
        })
      })
      expect(update.ok).toBe(true)
      return project
    }

    teamA = await createTeamProject('团队 E2E A')
    teamB = await createTeamProject('团队 E2E B')

    ;[adminApp, adminPage] = await launchClient(adminUserData)
    ;[viewerApp, viewerPage] = await launchClient(viewerUserData)

    await adminPage.evaluate(
      async ({ parent }) => {
        const api = (
          window as unknown as {
            api: { project: { create: (...args: unknown[]) => Promise<unknown> } }
          }
        ).api
        await api.project.create('本地 E2E', parent, 'blank')
      },
      { parent: projectsDir }
    )
    await setupClient(adminPage, 'admin', 'test12345')
    await setupClient(viewerPage, 'viewer2', 'password123')
  })

  test.afterAll(async () => {
    await adminApp?.close()
    await viewerApp?.close()
    serverChild?.kill()
    await new Promise((resolve) => setTimeout(resolve, 300))
    for (const dir of [adminUserData, viewerUserData, serverRoot, projectsDir]) {
      if (dir) await rm(dir, { recursive: true, force: true })
    }
  })

  test('unified center shows local/team badges, opens and switches projects', async () => {
    const localCard = adminPage
      .getByTestId('unified-project-card')
      .filter({ hasText: '本地 E2E' })
    const teamCardA = adminPage
      .getByTestId('unified-project-card')
      .filter({ hasText: '团队 E2E A' })
    await expect(localCard).toContainText('本地')
    await expect(teamCardA).toContainText('团队 · E2E Team')
    await expect(teamCardA).toContainText('Owner')
    await teamCardA.getByRole('button', { name: '更多', exact: true }).click()
    await expect(
      adminPage.getByRole('button', { name: '从本地选择封面', exact: true })
    ).toBeVisible()
    await expect(
      adminPage.getByRole('button', { name: '从画布选择封面', exact: true })
    ).toBeVisible()
    await teamCardA.getByRole('button', { name: '更多', exact: true }).click()
    await expect(
      adminPage.getByRole('heading', { name: '最近项目', exact: true })
    ).toBeVisible()

    await adminPage
      .getByRole('button', { name: '团队项目', exact: true })
      .click()
    await adminPage
      .getByRole('button', { name: '新建团队项目', exact: true })
      .click()
    const createDialog = adminPage.getByRole('dialog')
    await expect(createDialog).toBeVisible()
    await createDialog
      .getByPlaceholder('输入项目名称')
      .fill('团队 E2E Created')
    await createDialog
      .getByRole('button', { name: '创建项目', exact: true })
      .click()
    await expect(
      adminPage
        .getByTestId('unified-project-card')
        .filter({ hasText: '团队 E2E Created' })
    ).toBeVisible({ timeout: 10_000 })

    await openProjectFromCenter(adminPage, '团队 E2E A')
    await openProjectCenterOverlay(adminPage)
    const current = adminPage
      .getByTestId('unified-project-card')
      .filter({ hasText: '团队 E2E A' })
      .first()
    await expect(current).toContainText('当前')
    await expect(
      current.getByRole('button', { name: '继续编辑', exact: true })
    ).toBeVisible()

    const teamCardB = adminPage
      .getByTestId('unified-project-card')
      .filter({ hasText: '团队 E2E B' })
      .first()
    await teamCardB.getByRole('button', { name: '打开', exact: true }).click()
    await expect(
      adminPage.getByText('团队 E2E B', { exact: true }).first()
    ).toBeVisible({ timeout: 20_000 })
    await expect(adminPage.locator('.react-flow')).toBeVisible()

    await openProjectCenterOverlay(adminPage)
    const currentB = adminPage
      .getByTestId('unified-project-card')
      .filter({ hasText: '团队 E2E B' })
      .first()
    await currentB.getByRole('button', { name: '更多', exact: true }).click()
    await adminPage.getByRole('button', { name: '成员', exact: true }).click()
    const accessDialog = adminPage.getByRole('dialog')
    await expect(
      accessDialog.getByRole('button', { name: '刷新权限', exact: true })
    ).toBeVisible()
    await accessDialog
      .getByRole('button', { name: '刷新权限', exact: true })
      .click()
    await expect(
      adminPage.getByText('项目权限', { exact: false }).first()
    ).toBeVisible()
    await adminPage.getByRole('button', { name: '取消', exact: true }).click()
  })

  test('permission, concurrent edit, member removal, deletion and offline', async () => {
    await openProjectFromCenter(viewerPage, '团队 E2E A')

    const readOnlyBanner = viewerPage
      .getByRole('status')
      .filter({ hasText: '只读访问' })

    await setTeamMembers(teamA, { role: 'viewer', concurrentEdit: true })
    await expect(readOnlyBanner).toContainText('当前账号没有编辑权限', {
      timeout: 5000
    })

    await setTeamMembers(teamA, { role: 'editor', concurrentEdit: true })
    await expect(readOnlyBanner).toHaveCount(0, { timeout: 5000 })

    await setTeamMembers(teamA, { role: 'editor', concurrentEdit: false })
    await expect
      .poll(
        async () => {
          const response = await api(`/api/projects/${teamA.id}/lease`)
          const data = (await response.json()) as {
            lease: { userId: string } | null
          }
          return data.lease?.userId ?? ''
        },
        { timeout: 10_000 }
      )
      .toBe(viewerId)

    await setTeamMembers(teamA, { role: 'editor', concurrentEdit: true })
    await expect(readOnlyBanner).toHaveCount(0, { timeout: 5000 })

    await setTeamMembers(teamA, { keep: true, concurrentEdit: true })
    const team = await getTeam(teamA.id)
    const removeResponse = await api(`/api/projects/${teamA.id}/team`, {
      method: 'PUT',
      body: JSON.stringify({ ...team, members: [] })
    })
    expect(removeResponse.ok).toBe(true)
    await expect(readOnlyBanner).toContainText('你已被移出该项目', {
      timeout: 5000
    })

    await setTeamMembers(teamA, { role: 'editor', concurrentEdit: true })
    await expect(readOnlyBanner).toHaveCount(0, { timeout: 5000 })

    const deleteProject = await api('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: '团队删除 E2E' })
    })
    const deleteTarget = (await deleteProject.json()) as TestServerProject
    const deleteTeam = await getTeam(deleteTarget.id)
    await api(`/api/projects/${deleteTarget.id}/team`, {
      method: 'PUT',
      body: JSON.stringify({
        ...deleteTeam,
        visibility: 'team',
        editPolicy: 'members',
        concurrentEdit: true,
        members: [{ userId: viewerId, role: 'editor' }]
      })
    })
    await openProjectCenterOverlay(viewerPage)
    await viewerPage.getByRole('button', { name: '刷新', exact: true }).click()
    await openProjectFromCenter(viewerPage, '团队删除 E2E')
    const deleteResponse = await api(`/api/projects/${deleteTarget.id}/delete`, {
      method: 'POST'
    })
    expect(deleteResponse.ok).toBe(true)
    await expect(viewerPage.getByTestId('project-center')).toBeVisible({
      timeout: 10_000
    })
    await expect(
      viewerPage.getByText('该项目已被删除', { exact: false }).first()
    ).toBeVisible({ timeout: 5000 })

    await openProjectFromCenter(viewerPage, '团队 E2E A')

    await openProjectCenterOverlay(adminPage)
    await openProjectFromCenter(adminPage, '团队 E2E A')

    await viewerPage.locator('.react-flow').click({ position: { x: 80, y: 220 } })
    await viewerPage.keyboard.press('c')
    await expect(
      viewerPage.getByPlaceholder('输入批注；用 @ 通知项目成员。')
    ).toBeVisible({ timeout: 5000 })
    await viewerPage
      .getByPlaceholder('输入批注；用 @ 通知项目成员。')
      .fill('团队批注 @admin')
    await viewerPage.getByRole('button', { name: '发送', exact: true }).click()
    await expect(viewerPage.getByTestId('canvas-annotation-marker')).toHaveCount(
      1,
      { timeout: 5000 }
    )
    await expect(adminPage.getByTestId('canvas-annotation-marker')).toHaveCount(
      1,
      { timeout: 10_000 }
    )

    await adminPage
      .locator('[data-slot="topbar"] button[data-tip="协作"]')
      .click()
    const adminDialog = adminPage
      .getByRole('dialog')
      .filter({ hasText: '项目协作' })
      .last()
    await adminDialog
      .getByRole('button', { name: /^通知/ })
      .click()
    await expect(adminDialog.getByText('团队批注 @admin').first()).toBeVisible({
      timeout: 5000
    })
    await expect(
      adminDialog.getByText('mention', { exact: true }).first()
    ).toBeVisible({ timeout: 5000 })
    await adminDialog
      .getByRole('button')
      .filter({ hasText: '团队批注 @admin' })
      .first()
      .click()
    await expect(
      adminPage.getByRole('dialog').filter({ hasText: '批注' }).last()
    ).toContainText('团队批注 @admin', { timeout: 5000 })
    await adminPage.keyboard.press('Escape')
    for (let i = 0; i < 3; i += 1) {
      if ((await adminPage.getByRole('dialog').count()) === 0) break
      await adminPage.keyboard.press('Escape')
      await adminPage.waitForTimeout(200)
    }
    if (
      (await adminPage
        .getByRole('dialog')
        .filter({ hasText: '项目协作' })
        .count()) === 0
    ) {
      await adminPage
        .locator('[data-slot="topbar"] button[data-tip="协作"]')
        .click()
    }
    const adminCommentsDialog = adminPage
      .getByRole('dialog')
      .filter({ hasText: '项目协作' })
      .last()
    await adminCommentsDialog
      .getByRole('button', { name: '评论', exact: true })
      .click()
    const adminRow = adminCommentsDialog
      .locator('.rounded-card')
      .filter({ hasText: '团队批注 @admin' })
      .first()

    await viewerPage
      .locator('[data-slot="topbar"] button[data-tip="协作"]')
      .click()
    const viewerDialog = viewerPage
      .getByRole('dialog')
      .filter({ hasText: '项目协作' })
      .last()
    await expect(
      viewerDialog.getByText('Canvas 1 · 区域').first()
    ).toBeVisible({ timeout: 5000 })
    await viewerDialog.getByRole('button', { name: '当前画布', exact: true })
      .click()
    const annotationRow = viewerDialog
      .locator('.rounded-card')
      .filter({ hasText: '团队批注 @admin' })
      .first()
    await annotationRow
      .getByRole('button', { name: '标记已解决', exact: true })
      .click()
    await expect(annotationRow.getByText('已解决').first()).toBeVisible({
      timeout: 5000
    })
    await expect(adminRow.getByText('已解决').first()).toBeVisible({
      timeout: 5000
    })
    await adminRow.getByRole('button', { name: '回复', exact: true }).click()
    await adminRow.locator('textarea').fill('收到，已处理')
    await adminRow
      .getByRole('button', { name: '回复', exact: true })
      .last()
      .click()
    await expect(
      viewerDialog.getByText('收到，已处理').first()
    ).toBeVisible({ timeout: 5000 })
    await adminRow.getByRole('button', { name: '编辑', exact: true }).click()
    const editingRow = adminCommentsDialog.locator('.rounded-card:has(textarea)')
    await editingRow.locator('textarea').fill('团队批注已更新')
    await editingRow.getByRole('button', { name: '保存', exact: true }).click()
    await expect(
      viewerDialog.getByText('团队批注已更新').first()
    ).toBeVisible({ timeout: 5000 })
    await adminPage.keyboard.press('Escape')
    await viewerPage.keyboard.press('Escape')

    serverChild?.kill()
    serverChild = null
    await expect(readOnlyBanner).toContainText('服务器连接中断', {
      timeout: 10_000
    })
  })
})
