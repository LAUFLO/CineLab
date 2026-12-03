import { describe, expect, it } from 'vitest'
import { buildStageFromShotPlan } from './stage-from-shotplan'
import type { ShotPlan, ShotPlanRow } from './shotplan-types'

const NOW = '2026-12-03T00:00:00.000Z'

function row(
  shotNo: number,
  sceneId: string,
  patch: Partial<ShotPlanRow> = {}
): ShotPlanRow {
  return {
    id: `shot-${shotNo}`,
    sceneId,
    shotNo,
    durationMs: 3000,
    angle: '平视',
    framing: '中景',
    content: `镜头 ${shotNo}`,
    location: '街道',
    sound: '',
    note: '',
    purpose: '',
    characterIds: [],
    ...patch
  }
}

function plan(rows: ShotPlanRow[], aspect: ShotPlan['aspect'] = '16:9'): ShotPlan {
  return {
    version: 1,
    title: '测试分镜',
    aspect,
    scenes: [
      {
        id: 'scene-1',
        heading: '场 1',
        location: '街道',
        timeOfDay: '黄昏',
        shotIds: rows.filter((item) => item.sceneId === 'scene-1').map((item) => item.id)
      },
      {
        id: 'scene-2',
        heading: '场 2',
        location: '便利店',
        timeOfDay: '夜',
        shotIds: rows.filter((item) => item.sceneId === 'scene-2').map((item) => item.id)
      }
    ],
    rows,
    totalDurationMs: rows.reduce((sum, item) => sum + item.durationMs, 0),
    markdown: '',
    updatedAt: NOW
  }
}

describe('buildStageFromShotPlan', () => {
  it('把整片分镜编译成 StageDoc', () => {
    const result = buildStageFromShotPlan(
      {
        plan: plan([row(1, 'scene-1'), row(2, 'scene-1'), row(3, 'scene-2')]),
        stageId: 'stage-test'
      },
      NOW
    )

    expect(result.doc.objects).toHaveLength(2)
    expect(result.doc.cameras).toHaveLength(3)
    expect(result.doc.shots).toHaveLength(3)
    expect(result.doc.activeCameraId).toBe('camera_1')
    expect(result.doc.shots[0].intent).toBeTruthy()
    expect(result.doc.shots[0].cameraTrack?.length).toBeGreaterThan(1)
    expect(result.doc.shots[0].intentSolvedAt).toBe(NOW)
  })

  it('只编译指定场景', () => {
    const result = buildStageFromShotPlan(
      {
        plan: plan([row(1, 'scene-1'), row(2, 'scene-1'), row(3, 'scene-2')]),
        sceneId: 'scene-1',
        stageId: 'stage-test'
      },
      NOW
    )

    expect(result.doc.objects).toHaveLength(1)
    expect(result.doc.shots.map((shot) => shot.id)).toEqual(['shot_1', 'shot_2'])
  })

  it('超过单镜上限时截断', () => {
    const result = buildStageFromShotPlan(
      {
        plan: plan([row(1, 'scene-1', { durationMs: 60_000 })]),
        stageId: 'stage-test'
      },
      NOW
    )

    expect(result.doc.shots[0].durationMs).toBe(15_000)
  })

  it('保留画幅', () => {
    const result = buildStageFromShotPlan(
      {
        plan: plan([row(1, 'scene-1')], '9:16'),
        stageId: 'stage-test'
      },
      NOW
    )

    expect(result.doc.shots[0].aspect).toBe('9:16')
  })

  it('空分镜给出警告', () => {
    const result = buildStageFromShotPlan(
      { plan: plan([]), stageId: 'stage-test' },
      NOW
    )

    expect(result.doc.shots).toHaveLength(0)
    expect(result.warnings).toContain('没有可编译的镜头')
  })
})
