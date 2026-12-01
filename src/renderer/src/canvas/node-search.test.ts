import { beforeAll, describe, expect, it } from 'vitest'
import type {
  CineNodeData,
  GroupNodeData,
  OutputRef,
  VideoOpNodeData
} from '@shared/canvas-schema'
import type { CanvasNode } from '../stores/canvas-model'
import { resources } from '@shared/i18n/resources'
import i18n from '../i18n'
import { buildNodeSearchIndex } from './node-search'

// 索引里的字段名走 canvas-menu 文案，需要先初始化 i18n
beforeAll(async () => {
  if (i18n.isInitialized) return
  await i18n.init({
    resources,
    lng: 'zh-CN',
    fallbackLng: 'zh-CN',
    ns: ['common', 'canvas-menu'],
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    returnNull: false
  })
})

function cine(
  id: string,
  title: string,
  data: Partial<CineNodeData> = {},
  parentId?: string
): CanvasNode {
  return {
    id,
    type: 'cine',
    position: { x: 0, y: 0 },
    parentId,
    data: {
      kind: 'text',
      title,
      status: 'idle',
      templates: [],
      ...data
    }
  } as CanvasNode
}

function group(id: string, title: string): CanvasNode {
  return {
    id,
    type: 'group',
    position: { x: 0, y: 0 },
    data: {
      title,
      color: 'blue',
      mode: 'normal'
    } satisfies GroupNodeData
  } as CanvasNode
}

function videoOp(id: string, title: string, prompt?: string): CanvasNode {
  return {
    id,
    type: 'video-op',
    position: { x: 0, y: 0 },
    data: {
      kind: 'video-op',
      title,
      status: 'idle',
      operation: 'shot-retake',
      sourceNodeId: 'source',
      prompt,
      templates: []
    } satisfies VideoOpNodeData
  } as CanvasNode
}

function output(path: string): OutputRef {
  return {
    id: `output-${path}`,
    path,
    kind: 'image',
    createdAt: '2026-11-29T00:00:00.000Z',
    model: 'test-model'
  }
}

describe('buildNodeSearchIndex', () => {
  it('统计分组子节点数量', () => {
    const entries = buildNodeSearchIndex([
      group('group-1', '人物组'),
      cine('node-1', '人物 01', {}, 'group-1')
    ])

    expect(entries[0].isGroup).toBe(true)
    expect(entries[0].kind).toBe('group')
    expect(entries[0].kindLabel).toBe('分组')
    expect(entries[0].childCount).toBe(1)
  })
})
