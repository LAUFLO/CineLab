import { describe, expect, it } from 'vitest'
import { suggestGenerationUnits } from './shotplan-units'
import type { ShotPlan, ShotPlanRow } from './shotplan-types'

function row(
  shotNo: number,
  sceneId: string,
  patch: Partial<ShotPlanRow> = {}
): ShotPlanRow {
  return {
    id: `shot-${shotNo}`,
    sceneId,
    shotNo,
    durationMs: 2000,
    angle: '平视',
    framing: '中景',
    content: '',
    location: '',
    sound: '',
    note: '',
    purpose: '',
    characterIds: [],
    ...patch
  }
}

function plan(rows: ShotPlanRow[]): ShotPlan {
  const sceneIds = [...new Set(rows.map((row) => row.sceneId))]
  return {
    version: 1,
    title: '测试',
    aspect: '16:9',
    scenes: sceneIds.map((sceneId) => ({
      id: sceneId,
      heading: sceneId,
      location: '',
      timeOfDay: '',
      shotIds: rows
        .filter((row) => row.sceneId === sceneId)
        .map((row) => row.id)
    })),
    rows,
    totalDurationMs: rows.reduce((sum, row) => sum + row.durationMs, 0),
    markdown: '',
    updatedAt: ''
  }
}

describe('suggestGenerationUnits', () => {
  it('连续短镜合并到模型下限', () => {
    const units = suggestGenerationUnits(
      plan([
        row(1, 'scene-1'),
        row(2, 'scene-1'),
        row(3, 'scene-1'),
        row(4, 'scene-1'),
        row(5, 'scene-1')
      ])
    )

    expect(units).toHaveLength(3)
    expect(units[0].shotIds).toEqual(['shot-1', 'shot-2'])
    expect(units[0].durationMs).toBe(4000)
    expect(units[1].shotIds).toEqual(['shot-3', 'shot-4'])
    expect(units[2].shotIds).toEqual(['shot-5'])
    expect(units[2].trimToMs).toBe(2000)
  })

  it('复杂运镜单独成单元', () => {
    const units = suggestGenerationUnits(
      plan([
        row(1, 'scene-1'),
        row(2, 'scene-1', { note: '跟拍长镜头' }),
        row(3, 'scene-1')
      ])
    )

    expect(units.map((unit) => unit.shotIds)).toEqual([
      ['shot-1'],
      ['shot-2'],
      ['shot-3']
    ])
    expect(units[1].mode).toBe('previs-to-video')
  })

  it('跨场景不合并', () => {
    const units = suggestGenerationUnits(
      plan([
        row(1, 'scene-1', { durationMs: 3000 }),
        row(2, 'scene-2', { durationMs: 3000 })
      ])
    )

    expect(units).toHaveLength(2)
    expect(units[0].sceneId).toBe('scene-1')
    expect(units[1].sceneId).toBe('scene-2')
  })

  it('单元不超过上限', () => {
    const units = suggestGenerationUnits(
      plan([
        row(1, 'scene-1', { durationMs: 6000 }),
        row(2, 'scene-1', { durationMs: 6000 }),
        row(3, 'scene-1', { durationMs: 6000 })
      ]),
      { minDurationMs: 4000, maxDurationMs: 15000 }
    )

    expect(units.every((unit) => unit.durationMs <= 15000)).toBe(true)
    expect(units).toHaveLength(3)
  })

  it('生成方式变更后该镜单独成单元', () => {
    const rows = [
      row(1, 'scene-1'),
      row(2, 'scene-1'),
      row(3, 'scene-1')
    ]
    const changed = plan(
      rows.map((item) =>
        item.id === 'shot-2'
          ? { ...item, generationMode: 'previs-to-video' as const }
          : item
      )
    )
    const units = suggestGenerationUnits(changed)
    const changedUnit = units.find((unit) => unit.shotIds.includes('shot-2'))

    expect(changedUnit?.shotIds).toEqual(['shot-2'])
    expect(changedUnit?.mode).toBe('previs-to-video')
    expect(
      units.find((unit) => unit.shotIds.includes('shot-1'))?.shotIds
    ).toEqual(['shot-1'])
  })
})
