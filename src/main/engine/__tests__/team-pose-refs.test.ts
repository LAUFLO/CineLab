import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  libraryRoot: '',
  landedBytes: Buffer.from('team-pose-landed-bytes')
}))

vi.mock('../../library/config', () => ({
  getLibraryRoot: async () => state.libraryRoot
}))

vi.mock('../../team/asset-landing', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../team/asset-landing')
  >()
  return {
    ...actual,
    landTeamAsset: vi.fn(async (_serverId: string, assetId: string) => {
      const dir = join(state.libraryRoot, '.team-cache')
      await fs.mkdir(dir, { recursive: true })
      await fs.writeFile(join(dir, `${assetId}.png`), state.landedBytes)
      return `.team-cache/${assetId}.png`
    })
  }
})

import { loadRefs } from '../start-generation'
import { landTeamAsset } from '../../team/asset-landing'

const created: string[] = []

beforeEach(async () => {
  state.libraryRoot = await fs.mkdtemp(join(tmpdir(), 'cinelab-team-refs-'))
  created.push(state.libraryRoot)
  vi.mocked(landTeamAsset).mockClear()
})

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((dir) =>
      fs.rm(dir, { recursive: true, force: true })
    )
  )
})

describe('loadRefs 团队引用分支', () => {
  it('落地字节进入模型请求 refs（dataUrl 与原图一致）', async () => {
    const loaded = await loadRefs(state.libraryRoot, [
      {
        path: 'team:server-1:asset-9',
        scope: 'team',
        role: 'reference',
        media: 'image'
      }
    ])
    expect(landTeamAsset).toHaveBeenCalledWith('server-1', 'asset-9')
    expect(loaded).toHaveLength(1)
    expect(loaded[0].dataUrl).toBe(
      `data:image/png;base64,${state.landedBytes.toString('base64')}`
    )
    expect(loaded[0].mime).toBe('image/png')
    expect(loaded[0].role).toBe('reference')
    expect(loaded[0].media).toBe('image')
  })

  it('无 serverId 的 team 引用被跳过且不触下载', async () => {
    const loaded = await loadRefs(state.libraryRoot, [
      {
        path: 'team:asset-9',
        scope: 'team',
        role: 'reference',
        media: 'image'
      }
    ])
    expect(loaded).toHaveLength(0)
    expect(landTeamAsset).not.toHaveBeenCalled()
  })

  it('global 引用仍走本地库路径（回归）', async () => {
    await fs.mkdir(join(state.libraryRoot, 'characters'), {
      recursive: true
    })
    await fs.writeFile(
      join(state.libraryRoot, 'characters', 'hero.png'),
      state.landedBytes
    )
    const loaded = await loadRefs(state.libraryRoot, [
      {
        path: 'characters/hero.png',
        scope: 'global',
        role: 'reference',
        media: 'image'
      }
    ])
    expect(loaded).toHaveLength(1)
    expect(loaded[0].dataUrl).toContain(
      state.landedBytes.toString('base64')
    )
    expect(landTeamAsset).not.toHaveBeenCalled()
  })
})
