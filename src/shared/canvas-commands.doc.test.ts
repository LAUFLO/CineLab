import { describe, expect, it } from 'vitest'
import { applyCanvasCommand, type CanvasCommandNode } from './canvas-commands'
import type { CanvasDocKind } from './canvas-schema'

function textNode(kind: CanvasDocKind): CanvasCommandNode {
  const title =
    kind === 'script'
      ? '剧本'
      : kind === 'shotplan'
        ? '分镜表'
        : kind === 'anchor'
          ? '锚定'
          : '文本'
  return {
    id: 'text-1',
    type: 'cine',
    position: { x: 0, y: 0 },
    data: {
      kind: 'text',
      title,
      status: 'done',
      text: '',
      templates: [],
      doc: { kind, version: 0 }
    }
  } as CanvasCommandNode
}

describe('applyCanvasCommand updateText doc parsing', () => {
  it('解析剧本并写入 structured', () => {
    const result = applyCanvasCommand(
      { nodes: [textNode('script')], edges: [] },
      {
        type: 'updateText',
        nodeId: 'text-1',
        text: '【场景1：街道 / 黄昏】\n\n阿遥：走。\n'
      }
    )

    const node = result.nodes[0]
    expect(node.type).toBe('cine')
    if (node.type !== 'cine') return
    expect(node.data.doc?.version).toBe(1)
    expect(node.data.doc?.parseError).toBeUndefined()
    const structured = node.data.doc?.structured as {
      scenes: Array<{ dialogue: Array<{ text: string }> }>
    }
    expect(structured.scenes).toHaveLength(1)
    expect(structured.scenes[0].dialogue[0].text).toBe('走。')
  })

  it('分镜解析失败时写入 parseError', () => {
    const result = applyCanvasCommand(
      { nodes: [textNode('shotplan')], edges: [] },
      {
        type: 'updateText',
        nodeId: 'text-1',
        text: '### 场景 1：街道 / 黄昏\n\n| 镜号 | 时长 |\n|---|---|\n| 1 | 三秒 |\n'
      }
    )

    const node = result.nodes[0]
    expect(node.type).toBe('cine')
    if (node.type !== 'cine') return
    expect(node.data.doc?.parseError?.code).toBe('missingColumn')
    expect(node.data.doc?.parseIssues?.length).toBeGreaterThan(0)
  })

  it('内容变更清空确认状态', () => {
    const node = textNode('script')
    if (node.type !== 'cine') return
    node.data.doc = {
      kind: 'script',
      version: 3,
      confirmedAt: '2026-12-03T00:00:00.000Z'
    }

    const result = applyCanvasCommand(
      { nodes: [node], edges: [] },
      { type: 'updateText', nodeId: 'text-1', text: '【场景1：街道 / 黄昏】\n' }
    )

    const next = result.nodes[0]
    expect(next.type).toBe('cine')
    if (next.type !== 'cine') return
    expect(next.data.doc?.confirmedAt).toBeUndefined()
    expect(next.data.doc?.version).toBe(4)
  })

  it('切换为剧本类型时立即解析', () => {
    const result = applyCanvasCommand(
      { nodes: [textNode('note')], edges: [] },
      {
        type: 'updateDocKind',
        nodeId: 'text-1',
        docKind: 'script',
        text: '【场景1：街道 / 黄昏】\n\n阿遥：走。\n'
      }
    )

    const next = result.nodes[0]
    expect(next.type).toBe('cine')
    if (next.type !== 'cine') return
    expect(next.data.doc?.kind).toBe('script')
    expect(next.data.doc?.parseError).toBeUndefined()
    expect(
      (next.data.doc?.structured as { scenes: unknown[] }).scenes
    ).toHaveLength(1)
  })

  it('切换为备注类型时清空结构化缓存', () => {
    const node = textNode('script')
    if (node.type !== 'cine') return
    node.data.text = '【场景1：街道 / 黄昏】\n'
    node.data.doc = {
      kind: 'script',
      version: 2,
      structured: { scenes: [] },
      parseIssues: [{ line: 1, code: 'x', severity: 'warning', message: 'x' }]
    }

    const result = applyCanvasCommand(
      { nodes: [node], edges: [] },
      { type: 'updateDocKind', nodeId: 'text-1', docKind: 'note' }
    )

    const next = result.nodes[0]
    expect(next.type).toBe('cine')
    if (next.type !== 'cine') return
    expect(next.data.doc).toEqual({ kind: 'note', version: 3 })
  })

  it('updateNodeData 合并节点元数据', () => {
    const result = applyCanvasCommand(
      { nodes: [textNode('note')], edges: [] },
      {
        type: 'updateNodeData',
        nodeId: 'text-1',
        data: { pipelineStale: true }
      }
    )

    const next = result.nodes[0]
    expect(next.type).toBe('cine')
    if (next.type !== 'cine') return
    expect(next.data.pipelineStale).toBe(true)
    expect(next.data.title).toBe('文本')
  })

  it('updateNodeData 支持 group 和 stage 节点', () => {
    const group = {
      id: 'group-1',
      type: 'group',
      position: { x: 0, y: 0 },
      data: { kind: 'group', title: '场 1', color: 'blue' }
    } as CanvasCommandNode
    const stage = {
      id: 'stage-1',
      type: 'stage',
      position: { x: 0, y: 0 },
      data: {
        kind: 'stage',
        title: '导演台',
        status: 'idle',
        stageId: 'stage-1',
        templates: []
      }
    } as CanvasCommandNode

    const groupResult = applyCanvasCommand(
      { nodes: [group], edges: [] },
      {
        type: 'updateNodeData',
        nodeId: 'group-1',
        data: {
          pipelinePlan: {
            planId: 'plan-1',
            changeId: 'group:scene-1',
            stage: 'previs'
          }
        }
      }
    )
    const nextGroup = groupResult.nodes[0]
    expect(nextGroup.type).toBe('group')
    if (nextGroup.type !== 'group') return
    expect(
      (nextGroup.data as { pipelinePlan?: { changeId?: string } })
        .pipelinePlan?.changeId
    ).toBe('group:scene-1')

    const stageResult = applyCanvasCommand(
      { nodes: [stage], edges: [] },
      {
        type: 'updateNodeData',
        nodeId: 'stage-1',
        data: {
          pipelinePlan: {
            planId: 'plan-1',
            changeId: 'stage:scene-1',
            stage: 'previs'
          }
        }
      }
    )
    const nextStage = stageResult.nodes[0]
    expect(nextStage.type).toBe('stage')
    if (nextStage.type !== 'stage') return
    expect(
      (nextStage.data as { pipelinePlan?: { changeId?: string } })
        .pipelinePlan?.changeId
    ).toBe('stage:scene-1')
  })

  it('updateDocKind 保留原文备份和生成方式覆盖', () => {
    const node = textNode('script')
    if (node.type !== 'cine') return
    node.data.text = '阿遥：走。'
    node.data.doc = {
      kind: 'script',
      version: 1,
      originalMarkdown: '旧文',
      generationModeOverrides: { 'shot-1': 'previs-to-video' }
    }

    const result = applyCanvasCommand(
      { nodes: [node], edges: [] },
      {
        type: 'updateDocKind',
        nodeId: 'text-1',
        docKind: 'script',
        text: '【场景1：街道 / 黄昏】\n'
      }
    )

    const next = result.nodes[0]
    expect(next.type).toBe('cine')
    if (next.type !== 'cine') return
    expect(next.data.doc?.originalMarkdown).toBe('旧文')
    expect(next.data.doc?.generationModeOverrides).toEqual({
      'shot-1': 'previs-to-video'
    })
    expect(next.data.doc?.version).toBe(2)
  })
})
