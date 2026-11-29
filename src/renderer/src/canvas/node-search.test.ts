import { describe, expect, it } from 'vitest'
import type {
  CineNodeData,
  GroupNodeData,
  OutputRef,
  VideoOpNodeData
} from '@shared/canvas-schema'
import type { CanvasNode } from '../stores/canvas-model'
import { buildNodeSearchIndex, searchCanvasNodes } from './node-search'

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
    expect(entries[0].kindLabel).toBe('分组')
    expect(entries[0].childCount).toBe(1)
  })
})

describe('searchCanvasNodes', () => {
  const nodes = [
    cine('text-1', '场景描述', {
      kind: 'text',
      text: '雨夜的城市街道',
      prompt: '赛博朋克风格'
    }),
    cine('image-1', '素材 A', {
      kind: 'image',
      outputs: [output('C:\\assets\\neutral\\city.png')]
    }),
    videoOp('op-1', '片段 01', '人物向右走'),
    group('group-1', '人物组'),
    cine('text-2', '人物 01', {}, 'group-1')
  ]

  it('搜索标题、正文、提示词、类型、输出文件和视频操作', () => {
    expect(searchCanvasNodes(nodes, { query: '场景' })[0]?.label).toBe('标题')
    expect(searchCanvasNodes(nodes, { query: '雨夜' })[0]?.label).toBe('正文')
    expect(searchCanvasNodes(nodes, { query: '赛博' })[0]?.label).toBe('提示词')
    expect(searchCanvasNodes(nodes, { query: '图片' })[0]?.label).toBe('类型')
    expect(searchCanvasNodes(nodes, { query: 'city.png' })[0]?.label).toBe(
      '输出文件'
    )
    expect(searchCanvasNodes(nodes, { query: '片段重拍' })[0]?.label).toBe(
      '视频操作'
    )
    expect(searchCanvasNodes(nodes, { query: '人物组' })[0]?.label).toBe('标题')
  })

  it('标题匹配优先于内容匹配', () => {
    const results = searchCanvasNodes(
      [
        cine('a', '城市', { prompt: '城市夜景' }),
        cine('b', '素材', { prompt: '城市夜景' })
      ],
      { query: '城市' }
    )

    expect(results.map((item) => item.entry.node.id)).toEqual(['a', 'b'])
  })

  it('支持类型筛选和分组开关', () => {
    expect(
      searchCanvasNodes(nodes, { query: '人物', kinds: ['group'] })
    ).toHaveLength(1)
    expect(
      searchCanvasNodes(nodes, {
        query: '人物',
        kinds: ['group'],
        includeGroups: false
      })
    ).toHaveLength(0)
  })

  it('限制结果数量', () => {
    const results = searchCanvasNodes(
      [cine('a', '节点 1'), cine('b', '节点 2'), cine('c', '节点 3')],
      { query: '节点', limit: 2 }
    )

    expect(results).toHaveLength(2)
  })

  it('大小写不敏感并返回高亮范围', () => {
    const results = searchCanvasNodes(
      [cine('a', 'Neon City', { text: '这是一个neon夜景' })],
      { query: 'NEON' }
    )

    expect(results).toHaveLength(1)
    expect(results[0].ranges.length).toBeGreaterThan(0)
    expect(results[0].snippet.toLowerCase()).toContain('neon')
  })

  it('忽略空白并支持字符跳过的模糊匹配', () => {
    const fuzzyNodes = [cine('a', '镜 02 首'), cine('b', '镜 03 首')]
    const compact = searchCanvasNodes(fuzzyNodes, { query: '镜02' })
    const skipped = searchCanvasNodes(fuzzyNodes, { query: '镜2' })

    expect(compact[0]?.entry.node.id).toBe('a')
    expect(compact[0]?.titleRanges).toEqual([{ start: 0, end: 4 }])
    expect(skipped[0]?.entry.node.id).toBe('a')
    expect(skipped[0]?.score).toBeLessThan(compact[0]?.score ?? 0)

    expect(
      searchCanvasNodes([cine('body', '素材', { text: '镜头 2' })], {
        query: '镜2'
      })
    ).toHaveLength(0)
  })

  it('空查询返回空结果', () => {
    expect(searchCanvasNodes(nodes, { query: '   ' })).toEqual([])
  })
})
