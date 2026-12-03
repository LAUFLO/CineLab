import { describe, expect, it } from 'vitest'
import {
  allPipelineChangeIds,
  changesForRetry,
  existingPipelineChangeIds
} from './pipeline-retry'
import type { PipelinePlan } from './pipeline-schema'

function plan(): PipelinePlan {
  return {
    version: 1,
    id: 'plan-retry1',
    stage: 'previs',
    title: '重试测试',
    summary: '',
    inputs: {},
    changes: [
      {
        id: 'group:scene-1',
        stage: 'previs',
        action: 'create',
        kind: 'group',
        label: '场组',
        payload: {},
        risk: 'write'
      },
      {
        id: 'stage:scene-1',
        stage: 'previs',
        action: 'create',
        kind: 'stage.node',
        label: '导演台',
        payload: {},
        risk: 'write'
      },
      {
        id: 'video:G1',
        stage: 'generation',
        action: 'create',
        kind: 'video.node',
        label: '视频',
        payload: {},
        risk: 'write'
      },
      {
        id: 'edge:scene-1',
        stage: 'previs',
        action: 'create',
        kind: 'edge',
        label: '连线',
        payload: {},
        risk: 'write'
      }
    ],
    warnings: [],
    confirm: 'light',
    status: 'draft',
    createdAt: '2026-12-03T00:00:00.000Z'
  }
}

describe('pipeline retry helpers', () => {
  it('收集 group/stage/video 已落地的 changeId', () => {
    const ids = existingPipelineChangeIds(
      [
        {
          data: {
            pipelinePlan: {
              planId: 'plan-retry1',
              changeId: 'group:scene-1'
            }
          }
        },
        {
          data: {
            pipelinePlan: {
              planId: 'plan-retry1',
              changeId: 'stage:scene-1'
            }
          }
        },
        {
          data: {
            pipelinePlan: {
              planId: 'other-plan',
              changeId: 'video:G1'
            }
          }
        },
        {
          data: {
            pipelineEdgeChanges: ['plan-retry1:edge:scene-1']
          }
        }
      ],
      'plan-retry1'
    )

    expect([...ids].sort()).toEqual([
      'edge:scene-1',
      'group:scene-1',
      'stage:scene-1'
    ])
  })

  it('重试时跳过已存在的 group/stage/video', () => {
    const changes = changesForRetry(
      plan(),
      new Set(['group:scene-1', 'stage:scene-1', 'video:G1'])
    )

    expect(changes.map((change) => change.id)).toEqual(['edge:scene-1'])
  })

  it('从指定 change 开始重跑', () => {
    const changes = changesForRetry(plan(), new Set(), 'stage:scene-1')

    expect(changes.map((change) => change.id)).toEqual([
      'stage:scene-1',
      'video:G1',
      'edge:scene-1'
    ])
  })

  it('跨计划收集 changeId 时忽略 planId，供重跑布局跳过已有节点', () => {
    const ids = allPipelineChangeIds([
      {
        data: {
          pipelinePlan: {
            planId: 'plan-old',
            changeId: 'group:scene-1'
          }
        }
      },
      {
        data: {
          pipelinePlan: {
            planId: 'plan-new',
            changeId: 'video:G1'
          }
        }
      },
      {
        data: {
          pipelineEdgeChanges: [
            'plan-old:edge:image-video:G1',
            'plan-new:edge:scene-1'
          ]
        }
      }
    ])

    expect([...ids].sort()).toEqual([
      'edge:image-video:G1',
      'edge:scene-1',
      'group:scene-1',
      'video:G1'
    ])
  })
})
