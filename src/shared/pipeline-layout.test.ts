import { describe, expect, it } from 'vitest'
import { buildPipelineLayout } from './pipeline-layout'
import type { ShotPlan, ShotPlanRow } from './shotplan-types'

function row(shotNo: number, sceneId: string): ShotPlanRow {
  return {
    id: `shot-${shotNo}`,
    sceneId,
    shotNo,
    durationMs: 3000,
    angle: '平视',
    framing: '中景',
    content: '',
    location: '',
    sound: '',
    note: '',
    purpose: '',
    characterIds: []
  }
}

function plan(): ShotPlan {
  const rows = [
    row(1, 'scene-1'),
    row(2, 'scene-1'),
    row(3, 'scene-2'),
    row(4, 'scene-2'),
    row(5, 'scene-2'),
    row(6, 'scene-2'),
    row(7, 'scene-2'),
    row(8, 'scene-2'),
    row(9, 'scene-2')
  ]
  return {
    version: 1,
    title: '测试',
    aspect: '16:9',
    scenes: [
      {
        id: 'scene-1',
        heading: '场 1',
        location: '街道',
        timeOfDay: '黄昏',
        shotIds: ['shot-1', 'shot-2']
      },
      {
        id: 'scene-2',
        heading: '场 2',
        location: '便利店',
        timeOfDay: '夜',
        shotIds: ['shot-3', 'shot-4', 'shot-5', 'shot-6', 'shot-7', 'shot-8', 'shot-9']
      }
    ],
    rows,
    totalDurationMs: 27_000,
    markdown: '',
    updatedAt: ''
  }
}

describe('buildPipelineLayout', () => {
  it('按场生成纵向堆叠的场组', () => {
    const layout = buildPipelineLayout(plan())

    expect(layout.scenes).toHaveLength(2)
    expect(layout.scenes[0].group.y).toBe(0)
    expect(layout.scenes[0].group.height).toBe(512)
    expect(layout.scenes[1].group.y).toBe(512 + 48)
    expect(layout.scenes[1].group.height).toBe(44 + 3 * 420 + 2 * 24 + 48)
  })

  it('镜单元每行 3 个', () => {
    const layout = buildPipelineLayout(plan())
    const second = layout.scenes[1]

    expect(second.shots).toHaveLength(7)
    expect(second.shots[0].x).toBe(492)
    expect(second.shots[1].x).toBe(492 + 260 + 24)
    expect(second.shots[2].x).toBe(492 + 2 * (260 + 24))
    expect(second.shots[3].x).toBe(492)
    expect(second.shots[3].y).toBe(44 + 420 + 24)
    expect(second.shots[6].x).toBe(492)
    expect(second.shots[6].y).toBe(44 + 2 * (420 + 24))
  })

  it('剪辑室在最宽场组右侧', () => {
    const layout = buildPipelineLayout(plan())
    const maxWidth = Math.max(
      ...layout.scenes.map((scene) => scene.group.width)
    )
    expect(layout.film.x).toBe(936 + maxWidth + 96)
  })

  it('全片层位置固定', () => {
    const layout = buildPipelineLayout(plan())
    expect(layout.script).toEqual({ x: 0, y: 0 })
    expect(layout.shotplan).toEqual({ x: 468, y: 0 })
    expect(layout.assets).toEqual({ x: 0, y: 428 })
  })

  it('按生成单元布局时一个单元一个槽位', () => {
    const layout = buildPipelineLayout(plan(), {}, [
      {
        id: 'G1',
        sceneId: 'scene-1',
        shotIds: ['shot-1', 'shot-2']
      },
      {
        id: 'G2',
        sceneId: 'scene-2',
        shotIds: ['shot-3', 'shot-4', 'shot-5']
      }
    ])

    expect(layout.scenes[0].shots).toHaveLength(1)
    expect(layout.scenes[0].shots[0].unitId).toBe('G1')
    expect(layout.scenes[0].shots[0].shotIds).toEqual(['shot-1', 'shot-2'])
    expect(layout.scenes[1].shots).toHaveLength(1)
    expect(layout.scenes[1].shots[0].unitId).toBe('G2')
  })

  it('场组之间、导演台与镜单元之间都不重叠', () => {
    const rows: ShotPlanRow[] = []
    const scenes = []
    for (let sceneIndex = 1; sceneIndex <= 3; sceneIndex += 1) {
      const shotIds: string[] = []
      for (let shotIndex = 1; shotIndex <= 4; shotIndex += 1) {
        const shotNo = (sceneIndex - 1) * 4 + shotIndex
        const shotId = `shot-${shotNo}`
        rows.push(row(shotNo, `scene-${sceneIndex}`))
        shotIds.push(shotId)
      }
      scenes.push({
        id: `scene-${sceneIndex}`,
        heading: `场 ${sceneIndex}`,
        location: '街道',
        timeOfDay: '夜',
        shotIds
      })
    }
    const layout = buildPipelineLayout({
      version: 1,
      title: '三场',
      aspect: '16:9',
      scenes,
      rows,
      totalDurationMs: 36_000,
      markdown: '',
      updatedAt: ''
    })

    const overlaps = (
      a: { x: number; y: number; width: number; height: number },
      b: { x: number; y: number; width: number; height: number }
    ): boolean =>
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y

    for (let index = 1; index < layout.scenes.length; index += 1) {
      const previous = layout.scenes[index - 1].group
      const current = layout.scenes[index].group
      expect(current.y).toBeGreaterThanOrEqual(previous.y + previous.height)
    }

    for (const scene of layout.scenes) {
      const stage = {
        x: scene.group.x + scene.stage.x,
        y: scene.group.y + scene.stage.y,
        width: 420,
        height: 280 + 28
      }
      for (const slot of scene.shots) {
        const unit = {
          x: scene.group.x + slot.x,
          y: scene.group.y + slot.y,
          width: slot.width,
          height: slot.height
        }
        expect(overlaps(stage, unit)).toBe(false)
      }
      for (let a = 0; a < scene.shots.length; a += 1) {
        for (let b = a + 1; b < scene.shots.length; b += 1) {
          const first = {
            x: scene.group.x + scene.shots[a].x,
            y: scene.group.y + scene.shots[a].y,
            width: scene.shots[a].width,
            height: scene.shots[a].height
          }
          const second = {
            x: scene.group.x + scene.shots[b].x,
            y: scene.group.y + scene.shots[b].y,
            width: scene.shots[b].width,
            height: scene.shots[b].height
          }
          expect(overlaps(first, second)).toBe(false)
        }
      }
      for (const slot of scene.shots) {
        expect(slot.y + slot.height).toBeLessThanOrEqual(
          scene.group.height - 48
        )
      }
    }
  })
})
