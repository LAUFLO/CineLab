import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const dirs = vi.hoisted(() => ({ userData: '', work: '' }))

vi.mock('electron', () => ({
  app: { getPath: () => dirs.userData },
  nativeImage: { createFromBuffer: () => ({}) }
}))

vi.mock('../../settings/preferences', () => ({
  getPreferences: async () => ({ project: { defaultDir: '' } })
}))

import { createProject, renameProject, getCurrentProjectRoot, setCurrentProjectRoot } from '../manager'

describe('renameProject 文件夹迁移', () => {
  beforeEach(() => {
    dirs.userData = mkdtempSync(join(tmpdir(), 'cinelab-rename-user-'))
    dirs.work = mkdtempSync(join(tmpdir(), 'cinelab-rename-work-'))
  })

  afterEach(() => {
    rmSync(dirs.userData, { recursive: true, force: true })
    rmSync(dirs.work, { recursive: true, force: true })
    setCurrentProjectRoot(null)
  })

  it('改名迁移文件夹并同步 currentRoot 与返回值路径', async () => {
    const created = await createProject('Alpha', dirs.work)
    expect(created.path).toBe(join(dirs.work, 'Alpha.cinelab'))
    setCurrentProjectRoot(created.path)

    const meta = await renameProject(created.path, 'Beta')

    expect(meta.name).toBe('Beta')
    expect(meta.path).toBe(join(dirs.work, 'Beta.cinelab'))
    expect(existsSync(join(dirs.work, 'Beta.cinelab', 'project.json'))).toBe(true)
    expect(existsSync(created.path)).toBe(false)
    expect(getCurrentProjectRoot()).toBe(join(dirs.work, 'Beta.cinelab'))
  })

  it('目标文件夹已存在时报错不覆盖', async () => {
    const first = await createProject('Alpha', dirs.work)
    await createProject('Beta', dirs.work)
    await expect(renameProject(first.path, 'Beta')).rejects.toThrow()
    expect(existsSync(first.path)).toBe(true)
  })

  it('改成同名时只更新元数据不迁移', async () => {
    const created = await createProject('Alpha', dirs.work)
    const meta = await renameProject(created.path, 'Alpha')
    expect(meta.path).toBe(created.path)
    expect(existsSync(created.path)).toBe(true)
  })
})