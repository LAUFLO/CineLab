import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let app: ElectronApplication
let page: Page
let userData = ''
let projectPath = ''

async function ensureCanvas(): Promise<void> {
  await page.waitForFunction(
    () =>
      Boolean(
        document.querySelector('.react-flow') ??
          document.querySelector('[data-testid="project-center"]')
      ),
    undefined,
    { timeout: 20_000 }
  )
  if ((await page.locator('.react-flow').count()) === 0) {
    await page
      .getByTestId('unified-project-card')
      .filter({ hasText: '批注 E2E' })
      .first()
      .getByRole('button', { name: '打开', exact: true })
      .click()
  }
  await expect(page.locator('.react-flow')).toBeVisible({ timeout: 20_000 })
}

async function addAnnotation(text: string): Promise<void> {
  await expect(
    page.getByPlaceholder('输入批注；用 @ 通知项目成员。')
  ).toBeVisible({ timeout: 5000 })
  await page.getByPlaceholder('输入批注；用 @ 通知项目成员。').fill(text)
  await page
    .getByRole('button', { name: '发送', exact: true })
    .dispatchEvent('click')
}

test.describe.serial('canvas annotations', () => {
  test.beforeAll(async () => {
    userData = await mkdtemp(join(tmpdir(), 'cinelab-annotation-e2e-'))
    const parent = join(userData, 'projects')
    await mkdir(parent, { recursive: true })
    app = await electron.launch({
      args: ['out/main/index.js'],
      env: {
        ...(process.env as Record<string, string>),
        CINELAB_USER_DATA: userData,
        CINELAB_DISABLE_THROTTLE: '1',
        CINELAB_DEBUG_PORT: '0'
      }
    })
    page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await expect(
      page.getByRole('button', { name: '新建项目', exact: true }).first()
    ).toBeVisible({ timeout: 20_000 })

    projectPath = await page.evaluate(
      async ({ parent }) =>
        (
          (await (
            window as unknown as {
              api: {
                project: {
                  create: (
                    name: string,
                    parentDir: string,
                    templateId: string
                  ) => Promise<{ path: string }>
                }
              }
            }
          ).api.project.create('批注 E2E', parent, 'blank')) as {
            path: string
          }
        ).path,
      { parent }
    )
    await page.reload()
    await page.waitForLoadState('domcontentloaded')
    await ensureCanvas()
  })

  test.afterAll(async () => {
    await app?.close()
    await rm(userData, { recursive: true, force: true })
  })

  test('creates node, area and multi-select annotations, persists and deletes', async () => {
    await page.getByRole('button', { name: '图片生成', exact: true }).click()
    await expect(page.locator('.react-flow__node')).toHaveCount(1)
    await page.locator('.react-flow__node').first().click()
    await expect(
      page.getByRole('button', { name: '批注', exact: true })
    ).toHaveCount(0)

    await page.locator('[data-tip="适应视图"]').click()
    await page.waitForTimeout(500)
    await page.mouse.click(20, 200)
    await page.waitForTimeout(300)
    const nodeBox = await page.locator('.react-flow__node').first().boundingBox()
    if (!nodeBox) throw new Error('node box missing')
    const startX = Math.max(56, nodeBox.x - 20)
    const startY = Math.max(56, nodeBox.y - 20)
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(
      nodeBox.x + nodeBox.width + 20,
      nodeBox.y + nodeBox.height + 20,
      { steps: 8 }
    )
    await page.mouse.up()

    await expect(
      page.getByRole('button', { name: '批注', exact: true }).last()
    ).toBeVisible({ timeout: 5000 })
    await page.getByRole('button', { name: '批注', exact: true }).last().click()
    await addAnnotation('第一条批注')
    await expect(page.getByTestId('canvas-annotation-marker')).toHaveCount(1, {
      timeout: 5000
    })
    expect(
      await page
        .getByTestId('canvas-annotation-layer')
        .evaluate((element) => getComputedStyle(element).zIndex)
    ).toBe('50')
    expect(
      await page.evaluate(() => {
        const marker = document
          .querySelector('[data-testid="canvas-annotation-marker"]')
          ?.getBoundingClientRect()
        if (!marker) return true
        return [...document.querySelectorAll('[data-node-chrome]')]
          .filter((element) => !element.closest('[data-annotation-layer]'))
          .some((element) => {
            const rect = element.getBoundingClientRect()
            return (
              marker.left < rect.right &&
              marker.right > rect.left &&
              marker.top < rect.bottom &&
              marker.bottom > rect.top
            )
          })
      })
    ).toBe(false)

    await page.mouse.move(300, 300)
    await page.keyboard.press('c')
    await addAnnotation('区域批注')
    await expect(page.getByTestId('canvas-annotation-marker')).toHaveCount(2, {
      timeout: 5000
    })

    await page
      .locator('.react-flow__pane')
      .dblclick({ position: { x: 180, y: 220 } })
    await page.getByRole('button', { name: '图片', exact: true }).click()
    await expect(page.locator('.react-flow__node')).toHaveCount(2)

    await page.keyboard.press('Control+a')
    await page.waitForTimeout(400)
    await expect(
      page.locator('[data-node-chrome]').filter({ hasText: '批注' }).last()
    ).toBeVisible({ timeout: 5000 })
    await page
      .locator('[data-node-chrome]')
      .filter({ hasText: '批注' })
      .last()
      .getByRole('button', { name: '批注', exact: true })
      .click()
    await addAnnotation('多选批注')
    await expect(page.getByTestId('canvas-annotation-marker')).toHaveCount(3, {
      timeout: 5000
    })

    const file = join(projectPath, '.cinelab', 'annotations', 'annotations.json')
    const saved = JSON.parse(await readFile(file, 'utf8')) as {
      version: number
      items: Array<{ body: string; canvasId: string; anchorType: string }>
    }
    expect(saved.version).toBe(1)
    expect(saved.items.map((item) => item.body).sort()).toEqual(
      ['第一条批注', '区域批注', '多选批注'].sort()
    )
    expect(saved.items.every((item) => Boolean(item.canvasId))).toBe(true)
    await page.waitForTimeout(1600)

    await page.reload()
    await page.waitForLoadState('domcontentloaded')
    await ensureCanvas()
    await expect(page.locator('.react-flow__node')).toHaveCount(2, {
      timeout: 10_000
    })
    await page.waitForTimeout(1000)
    await expect(page.getByTestId('canvas-annotation-marker')).toHaveCount(3, {
      timeout: 10_000
    })
    await expect(page.getByTestId('canvas-annotation-region')).toHaveCount(3)

    await page.locator('[data-slot="bottombar"] button[data-tip="批注"]').click()
    const list = page
      .getByRole('dialog')
      .filter({ hasText: '画布批注' })
      .last()
    await expect(list).toBeVisible()
    const row = list.locator('.rounded-card').filter({ hasText: '第一条批注' })
      .first()
    await row.getByRole('button', { name: '标记解决', exact: true }).click()
    await expect(
      row.getByRole('button', { name: '重新打开', exact: true })
    ).toBeVisible({ timeout: 5000 })

    await row.getByRole('button', { name: '删除', exact: true }).click()
    await page
      .getByRole('dialog')
      .filter({ hasText: '删除批注？' })
      .last()
      .getByRole('button', { name: '删除', exact: true })
      .click()
    await expect(page.getByTestId('canvas-annotation-marker')).toHaveCount(2, {
      timeout: 5000
    })
    await expect
      .poll(async () => {
        const json = JSON.parse(await readFile(file, 'utf8')) as {
          items: Array<{ body: string }>
        }
        return json.items.map((item) => item.body)
      })
      .toEqual(['区域批注', '多选批注'])
  })
})
