import { describe, expect, it } from 'vitest'
import { canvasDataSchema } from '../project-schema'

const style = {
  id: 'film',
  name: '电影感',
  category: '电影感',
  cover: 'film.webp',
  prompt: '胶片颗粒，低饱和',
  version: 1,
  source: 'official' as const
}

function canvas(styleCard?: typeof style) {
  return {
    schemaVersion: 1 as const,
    id: 'canvas',
    name: '画布',
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'node-1',
        type: 'cine' as const,
        position: { x: 0, y: 0 },
        data: {
          kind: 'image' as const,
          title: '图像',
          status: 'idle' as const,
          templates: [],
          ...(styleCard ? { style: styleCard } : {})
        }
      }
    ],
    edges: []
  }
}

describe('canvasDataSchema', () => {
  it('保留节点 data.style', () => {
    const parsed = canvasDataSchema.parse(canvas(style))
    expect(parsed.nodes[0]).toMatchObject({ data: { style } })
  })

  it('旧画布没有 data.style 也能加载', () => {
    const parsed = canvasDataSchema.parse(canvas())
    expect(parsed.nodes[0]).not.toHaveProperty('data.style')
  })

  it('保留本地任务占位信息', () => {
    const input = canvas()
    ;(input.nodes[0].data as Record<string, unknown>).localTask = {
      kind: 'vision',
      op: 'matting',
      sourceNodeId: 'node-0'
    }

    const parsed = canvasDataSchema.parse(input)
    expect(parsed.nodes[0]).toMatchObject({
      data: {
        localTask: { kind: 'vision', op: 'matting', sourceNodeId: 'node-0' }
      }
    })
  })

  it('保留流水线元数据和文档结构', () => {
    const input = canvas()
    input.nodes[0].data = {
      ...input.nodes[0].data,
      doc: {
        kind: 'shotplan',
        version: 1,
        structured: { scenes: [], rows: [] }
      },
      pipelinePlan: {
        planId: 'plan-1',
        changeId: 'video:G1',
        stage: 'generation'
      },
      pipelineEdgeChanges: ['plan-1:edge:image-video:G1'],
      generationUnitId: 'G1',
      generationMode: 'keyframe-to-video',
      shotIds: ['shot-1'],
      sceneId: 'scene-1',
      durationMs: 6000,
      pipelineWaiting: true,
      pipelineStale: true,
      continuity: {
        fromNodeId: 'node-0',
        mode: 'tail-to-head',
        at: 'video-end'
      }
    } as unknown as (typeof input.nodes)[number]['data']

    const parsed = canvasDataSchema.parse(input)
    expect(parsed.nodes[0]).toMatchObject({
      data: {
        doc: { kind: 'shotplan', version: 1 },
        pipelinePlan: { planId: 'plan-1', changeId: 'video:G1' },
        pipelineEdgeChanges: ['plan-1:edge:image-video:G1'],
        generationUnitId: 'G1',
        generationMode: 'keyframe-to-video',
        shotIds: ['shot-1'],
        sceneId: 'scene-1',
        durationMs: 6000,
        pipelineWaiting: true,
        pipelineStale: true
      }
    })
  })

  it('保留剪辑室节点的新旧引用格式（字符串/数组）', () => {
    const input = {
      ...canvas(),
      nodes: [
        {
          id: 'studio-1',
          type: 'studio' as const,
          position: { x: 0, y: 0 },
          data: {
            kind: 'studio' as const,
            title: '剪辑室',
            status: 'idle' as const,
            timelineId: 'timeline-1',
            templates: [],
            references: {
              oldNode: 'output-1',
              multiNode: ['output-2', 'output-3']
            }
          }
        }
      ]
    }

    const parsed = canvasDataSchema.parse(input)
    expect(parsed.nodes[0]).toMatchObject({
      data: {
        references: {
          oldNode: 'output-1',
          multiNode: ['output-2', 'output-3']
        }
      }
    })
  })

  it('保留场组和导演台的流水线元数据', () => {
    const input = {
      ...canvas(),
      nodes: [
        {
          id: 'group-1',
          type: 'group' as const,
          position: { x: 0, y: 0 },
          data: {
            title: '场 1',
            color: 'blue' as const,
            sceneId: 'scene-1',
            pipelinePlan: {
              planId: 'plan-1',
              changeId: 'group:scene-1',
              stage: 'previs'
            }
          },
          style: { width: 728, height: 512 }
        },
        {
          id: 'stage-1',
          type: 'stage' as const,
          position: { x: 24, y: 44 },
          data: {
            kind: 'stage' as const,
            title: '导演台',
            status: 'idle' as const,
            stageId: 'stage-1',
            templates: [],
            sceneId: 'scene-1',
            pipelinePlan: {
              planId: 'plan-1',
              changeId: 'stage:scene-1',
              stage: 'previs'
            }
          }
        }
      ]
    }

    const parsed = canvasDataSchema.parse(input)
    expect(parsed.nodes[0]).toMatchObject({
      data: { sceneId: 'scene-1', pipelinePlan: { changeId: 'group:scene-1' } }
    })
    expect(parsed.nodes[1]).toMatchObject({
      data: { sceneId: 'scene-1', pipelinePlan: { changeId: 'stage:scene-1' } }
    })
  })
})
