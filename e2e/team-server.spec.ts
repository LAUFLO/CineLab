import { expect, request, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'

let child: ChildProcess
let dataDir = ''
let baseUrl = ''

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
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('team server did not become healthy')
}

test.describe('team server e2e', () => {
  test.beforeAll(async () => {
    execFileSync(process.execPath, ['scripts/build-server.mjs'], {
      stdio: 'inherit'
    })
    const port = await freePort()
    dataDir = mkdtempSync(join(tmpdir(), 'cinelab-team-e2e-'))
    baseUrl = `http://127.0.0.1:${port}`
    child = spawn(process.execPath, ['out/server/index.cjs'], {
      env: {
        ...process.env,
        CINELAB_DATA_DIR: dataDir,
        CINELAB_SERVER_PORT: String(port),
        CINELAB_ADMIN_NAME: 'admin',
        CINELAB_ADMIN_PASSWORD: 'test12345'
      },
      stdio: 'ignore'
    })
    await waitHealth(baseUrl)
  })

  test.afterAll(async () => {
    child?.kill()
    await new Promise((resolve) => setTimeout(resolve, 500))
    if (dataDir) rmSync(dataDir, { recursive: true, force: true })
  })

  test('login, create project, upload asset and share template', async () => {
    const api = await request.newContext({
      baseURL: baseUrl,
      extraHTTPHeaders: {
        'X-CineLab-Api-Version': '1',
        'X-CineLab-Client-Version': '0.6.3'
      }
    })
    try {
      const health = await api.get('/healthz')
      expect(health.ok()).toBe(true)
      expect((await health.json()).apiVersion).toBe(1)

      const login = await api.post('/api/auth/login', {
        data: { name: 'admin', password: 'test12345' }
      })
      expect(login.ok()).toBe(true)
      const token = (await login.json()).token as string
      const auth = { Authorization: `Bearer ${token}` }

      const created = await api.post('/api/projects', {
        headers: auth,
        data: { name: 'E2E Team' }
      })
      expect(created.ok()).toBe(true)
      const project = await created.json()
      expect(project.name).toBe('E2E Team')

      const asset = await api.post('/api/library/assets', {
        headers: auth,
        data: {
          name: 'e2e.txt',
          kind: 'text',
          data: Buffer.from('e2e asset').toString('base64')
        }
      })
      expect(asset.ok()).toBe(true)

      const template = await api.post(
        `/api/projects/${project.id}/template`,
        { headers: auth }
      )
      expect(template.status()).toBe(201)
      expect((await template.json()).category).toBe('project')

      const library = await api.get('/api/library/assets?category=project', {
        headers: auth
      })
      expect(library.ok()).toBe(true)
      expect((await library.json()).length).toBeGreaterThan(0)
    } finally {
      await api.dispose()
    }
  })
})
