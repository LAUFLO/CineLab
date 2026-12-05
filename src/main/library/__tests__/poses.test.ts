import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POSE_CATEGORIES } from '@shared/pose-schema'

const state = vi.hoisted(() => ({ root: '' }))

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => state.root
  }
}))

vi.mock('../config', () => ({
  getLibraryRoot: async () => state.root
}))

vi.mock('../../project/manager', () => ({
  getCurrentProjectRoot: () => null
}))

import {
  deletePose,
  deletePoseCategory,
  listPoseCategories,
  listPoses,
  renamePoseCategory,
  savePose,
  savePoseCategory
} from '../poses'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

describe('pose categories', () => {
  let root: string
  let sourceImage: string

  beforeEach(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'cinelab-poses-'))
    state.root = root
    sourceImage = join(root, 'source.png')
    await fs.writeFile(sourceImage, PNG)
  })

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true })
  })

  it('starts with official categories and adds custom categories', async () => {
    const initial = await listPoseCategories()
    expect(initial.map((item) => item.name)).toEqual([...POSE_CATEGORIES])
    expect(initial.every((item) => item.source === 'official')).toBe(true)

    const next = await savePoseCategory('我的分类')
    expect(next.find((item) => item.name === '我的分类')?.source).toBe('user')
  })

  it('rejects duplicate, official rename and official delete', async () => {
    await savePoseCategory('我的分类')

    await expect(savePoseCategory('我的分类')).rejects.toMatchObject({
      code: 'library.poseCategoryDuplicate'
    })
    await expect(savePoseCategory(POSE_CATEGORIES[0])).rejects.toMatchObject({
      code: 'library.poseCategoryDuplicate'
    })
    await expect(
      renamePoseCategory(POSE_CATEGORIES[0], '改名')
    ).rejects.toMatchObject({ code: 'library.poseCategoryEditOfficial' })
    await expect(
      deletePoseCategory(POSE_CATEGORIES[0])
    ).rejects.toMatchObject({ code: 'library.poseCategoryDeleteOfficial' })
  })

  it('renames categories used by poses and blocks deleting them', async () => {
    await savePoseCategory('我的分类')
    const pose = await savePose({
      name: '测试姿势',
      nameEn: 'Test pose',
      category: '我的分类',
      views: [{ angle: '正面', imageSourcePath: sourceImage }]
    })

    const renamed = await renamePoseCategory('我的分类', '新分类')
    expect(renamed.some((item) => item.name === '新分类')).toBe(true)
    const groups = await listPoses()
    expect(groups.find((item) => item.id === pose.id)?.category).toBe('新分类')

    await expect(deletePoseCategory('新分类')).rejects.toMatchObject({
      code: 'library.poseCategoryInUse'
    })

    await deletePose(pose.id)
    const remaining = await deletePoseCategory('新分类')
    expect(remaining.some((item) => item.name === '新分类')).toBe(false)
  })
})
