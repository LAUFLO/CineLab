import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let app: ElectronApplication
let page: Page
let userData: string

/**
 * 用户可见的中文 UI 标记。用户数据（项目名、节点标题）不在列表内，
 * 因为英文界面下它们按设计仍是持久化的原始值。
 */
const ZH_UI_MARKERS = [
  '新建项目',
  '打开已有项目',
  '管理工作流',
  '添加节点',
  '素材库',
  '剪辑室',
  '导演台',
  '发送',
  '提示词',
  '打开设置',
  '另存为工作流',
  '通用设置'
]

async function expectNoChineseUi(
  page: Page,
  scope?: Locator,
  allow: string[] = []
): Promise<void> {
  const text = await (scope ?? page.locator('body')).innerText()
  const found = ZH_UI_MARKERS.filter(
    (marker) => text.includes(marker) && !allow.includes(marker)
  )
  expect(found, `Chinese UI text leaked: ${found.join(', ')}`).toEqual([])
}

test.describe.serial('English interface', () => {
  test.beforeAll(async () => {
    userData = await mkdtemp(join(tmpdir(), 'cinelab-e2e-en-'))
    app = await electron.launch({
      args: ['out/main/index.js'],
      env: {
        ...(process.env as Record<string, string>),
        CINELAB_USER_DATA: userData,
        CINELAB_DISABLE_THROTTLE: '1',
        CINELAB_LANGUAGE: 'en-US',
        CINELAB_DEBUG_PORT: '0'
      }
    })
    page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
  })

  test.afterAll(async () => {
    await app.close()
    await rm(userData, { recursive: true, force: true })
  })

  test('1. project center is English', async () => {
    await expect(
      page.getByRole('button', { name: 'New project' }).first()
    ).toBeVisible({
      timeout: 20_000
    })
    await expect(page.getByRole('button', { name: 'Open project' })).toBeVisible()
    await expectNoChineseUi(page)
  })

  test('2. creates a project and renders the English canvas', async () => {
    const parent = join(userData, 'projects')
    await mkdir(parent, { recursive: true })

    await page.evaluate(
      ({ parent }) =>
        (
          window as unknown as {
            api: {
              project: {
                create: (name: string, parentDir: string, templateId: string) => Promise<unknown>
              }
            }
          }
        ).api.project.create('English E2E', parent, 'blank'),
      { parent }
    )

    await page.reload()
    await page.waitForLoadState('domcontentloaded')
    await page.waitForFunction(
      () =>
        Boolean(
          document.querySelector('.react-flow') ??
            document.querySelector('[data-testid="unified-project-card"]')
        ),
      undefined,
      { timeout: 20_000 }
    )

    if ((await page.locator('.react-flow').count()) === 0) {
      await page
        .getByTestId('unified-project-card')
        .filter({ hasText: 'English E2E' })
        .first()
        .locator('button')
        .first()
        .click()
    }

    await expect(page.locator('.react-flow')).toBeVisible({ timeout: 20_000 })
    await expectNoChineseUi(page)
  })

  test('3. add node menu is English', async () => {
    await page.locator('.react-flow').click({ button: 'right', position: { x: 420, y: 320 } })
    await expect(page.getByText('Add node', { exact: true }).first()).toBeVisible({
      timeout: 10_000
    })
    await expectNoChineseUi(page)
    await page.keyboard.press('Escape')
  })

  test('4. settings is English', async () => {
    const controls = page.locator('[data-slot="window-controls"]')
    await expect(controls).toBeVisible({ timeout: 10_000 })
    await controls.locator('button').nth(1).click()
    await expect(page.getByText('General', { exact: true }).first()).toBeVisible({
      timeout: 10_000
    })
    await expectNoChineseUi(page)
    await page.keyboard.press('Escape')
  })

  test('5. asset library is English', async () => {
    await page.getByRole('button', { name: 'Assets' }).first().click()
    const library = page.getByTestId('library-window')
    await expect(library).toBeVisible({ timeout: 10_000 })
    await expect(library.getByText('Asset library', { exact: true }).first()).toBeVisible()
    await expectNoChineseUi(page, library, ['提示词', '剪辑室', '导演台', '素材库'])
    await library.locator('[aria-label="Close"]').first().click()
    await expect(library).toHaveCount(0)
  })

  test('6. CineBot is English', async () => {
    await page.keyboard.press('Control+Shift+A')
    const panel = page.getByTestId('agent-panel')
    await expect(panel).toBeVisible({ timeout: 10_000 })
    await expect(panel.locator('textarea')).toBeVisible()
    await expectNoChineseUi(page, panel)
  })

  test('7. clip studio is English', async () => {
    await page.keyboard.press('Escape')
    await page.locator('.react-flow').click({ button: 'right', position: { x: 420, y: 320 } })
    await page.getByText('Clip Studio', { exact: true }).last().click()
    await expect
      .poll(async () => page.locator('body').innerText(), { timeout: 20_000 })
      .toContain('Clip Studio')
    // 节点标题「剪辑室」是持久化数据，英文界面下按设计保留。
    await expectNoChineseUi(page, undefined, ['剪辑室'])
  })

  test('8. director stage is English', async () => {
    // 重新加载回到干净画布，避免上一个覆盖层拦截右键。
    await page.reload()
    await page.waitForLoadState('domcontentloaded')
    await expect(page.locator('.react-flow')).toBeVisible({ timeout: 20_000 })
    await page.locator('.react-flow').click({ button: 'right', position: { x: 420, y: 320 } })
    await page.getByText('Director Stage', { exact: true }).last().click()
    await expect
      .poll(async () => page.locator('body').innerText(), { timeout: 20_000 })
      .toContain('Director Stage')
    await expectNoChineseUi(page, undefined, ['导演台', '剪辑室'])
  })
})
