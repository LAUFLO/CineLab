import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({
  userData: '',
  fetchManifest: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getPath: () => env.userData },
  BrowserWindow: { getAllWindows: () => [] },
  net: { fetch: vi.fn() }
}))

vi.mock('../manifest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../manifest')>()
  return { ...actual, fetchManifest: env.fetchManifest }
})

beforeAll(async () => {
  env.userData = await fs.mkdtemp(join(tmpdir(), 'cinelab-components-'))
  const dir = join(env.userData, 'components', 'stem-model')
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(join(dir, 'htdemucs.th'), 'stub')
  await fs.writeFile(
    join(dir, 'manifest.json'),
    JSON.stringify({ version: 1, kind: 'stem-model' })
  )
})

afterAll(async () => {
  await fs.rm(env.userData, { recursive: true, force: true })
})

beforeEach(() => {
  env.fetchManifest.mockReset()
  env.fetchManifest.mockResolvedValue({ version: 2, size: 10 })
})

describe('component update checks', () => {
  it('reuses the disk cache for 24 hours across restarts', async () => {
    vi.resetModules()
    const first = await import('../service')
    const items = await first.checkComponentUpdates()
    expect(env.fetchManifest).toHaveBeenCalledTimes(1)
    expect(
      items.find((item) => item.kind === 'stem-model')?.updateAvailable
    ).toBe(true)

    await first.checkComponentUpdates()
    expect(env.fetchManifest).toHaveBeenCalledTimes(1)

    vi.resetModules()
    const restarted = await import('../service')
    expect(await restarted.checkComponentUpdates()).toEqual(items)
    expect(env.fetchManifest).toHaveBeenCalledTimes(1)
  })

  it('bypasses the cache when forced', async () => {
    vi.resetModules()
    const service = await import('../service')
    await service.checkComponentUpdates(true)
    expect(env.fetchManifest).toHaveBeenCalledTimes(1)
  })
})

describe('whisper model migration', () => {
  it('treats a legacy base install as installed and offers the new model', async () => {
    const previous = env.userData
    env.userData = await fs.mkdtemp(join(tmpdir(), 'cinelab-components-legacy-'))
    try {
      const dir = join(env.userData, 'components', 'whisper-model-base')
      await fs.mkdir(dir, { recursive: true })
      await fs.writeFile(join(dir, 'ggml-base.bin'), 'stub')
      await fs.writeFile(
        join(dir, 'manifest.json'),
        JSON.stringify({ version: 1, kind: 'whisper-model' })
      )
      env.fetchManifest.mockResolvedValue({ version: 2, size: 10 })

      vi.resetModules()
      const service = await import('../service')
      const items = await service.checkComponentUpdates(true)
      expect(
        items.find((item) => item.kind === 'whisper-model')?.updateAvailable
      ).toBe(true)

      const status = await service.listComponentStatus()
      expect(
        status.find((item) => item.kind === 'whisper-model')?.state
      ).toBe('installed')
    } finally {
      const temp = env.userData
      env.userData = previous
      await fs.rm(temp, { recursive: true, force: true })
    }
  })

  it('removes the legacy file after installing the new model', async () => {
    const dir = join(env.userData, 'components', 'whisper-model-base')
    const download = join(env.userData, 'whisper-download.bin')
    await fs.writeFile(download, 'new')
    const { installComponentFiles } = await import('../installer')
    await installComponentFiles('whisper-model', download, dir, {
      version: 2,
      kind: 'whisper-model',
      platform: 'test',
      size: 3,
      expandedSize: 3,
      sha256: '',
      urls: [],
      files: 1
    })

    await expect(fs.stat(join(dir, 'ggml-base.bin'))).rejects.toThrow()
    await expect(
      fs.stat(join(dir, 'ggml-large-v3-turbo-q5_0.bin'))
    ).resolves.toBeDefined()
  })
})