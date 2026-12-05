import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  POSE_ANGLES,
  POSE_CATEGORIES,
  poseNameKey
} from '@shared/pose-schema'

interface OfficialPoseView {
  id: string
  angle: string
  image: string
  cover: string
}

interface OfficialPoseGroup {
  id: string
  name: string
  nameEn: string
  series: string
  category: string
  cover: string
  views: OfficialPoseView[]
  source: string
  version: number
}

const root = join(process.cwd(), 'docs/pose-library')
const groups = JSON.parse(
  readFileSync(join(root, 'poses.json'), 'utf8')
) as OfficialPoseGroup[]
const views = groups.flatMap((group) => group.views)

describe('official action poses', () => {
  it('contains 231 groups and 1,011 views', () => {
    expect(groups).toHaveLength(231)
    expect(views).toHaveLength(1011)
  })

  it('drops the duo series', () => {
    expect(groups.some((group) => group.series === 'duo')).toBe(false)
  })

  it('has unique group and view ids', () => {
    expect(new Set(groups.map((group) => group.id)).size).toBe(groups.length)
    expect(new Set(views.map((view) => view.id)).size).toBe(views.length)
  })

  it('has unique names', () => {
    const keys = groups.map((group) => poseNameKey(group.name))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('has no id-based fallback names', () => {
    expect(groups.some((group) => /・[PUS]\d+/.test(group.name))).toBe(false)
    for (const group of groups) {
      expect(group.name.length).toBeLessThanOrEqual(30)
    }
  })

  it('uses valid categories and angles', () => {
    for (const group of groups) {
      expect(POSE_CATEGORIES).toContain(group.category)
      expect(group.name.trim().length).toBeGreaterThan(0)
      expect(group.nameEn.trim().length).toBeGreaterThan(0)
      expect(group.views.length).toBeGreaterThan(0)
      for (const view of group.views) {
        expect(POSE_ANGLES).toContain(view.angle)
      }
    }
  })

  it('has webp images and covers', () => {
    for (const view of views) {
      expect(view.image.startsWith('images/')).toBe(true)
      expect(view.cover.startsWith('covers/')).toBe(true)
      expect(extname(view.image).toLowerCase()).toBe('.webp')
      expect(extname(view.cover).toLowerCase()).toBe('.webp')
      expect(existsSync(join(root, view.image))).toBe(true)
      expect(existsSync(join(root, view.cover))).toBe(true)
    }
  })

  it('stays under the size budget', () => {
    const total = [...views.map((view) => view.image), ...views.map((view) => view.cover)]
      .reduce((sum, path) => sum + statSync(join(root, path)).size, 0)
    expect(total).toBeLessThan(60 * 1024 * 1024)
  })
})
