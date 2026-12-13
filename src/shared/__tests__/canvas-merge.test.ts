import { describe, expect, it } from 'vitest'
import type { CanvasData } from '@shared/project-schema'
import {
  mergeCanvasChanges,
  mergeCanvasChangesDeep
} from '../canvas-merge'

function canvas(
  nodes: Array<{ id: string; title: string }> = [],
  edges: Array<{ id: string; source: string; target: string }> = []
): CanvasData {
  return {
    schemaVersion: 1,
    id: 'canvas_1',
    name: 'Canvas',
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: nodes.map((node) => ({
      id: node.id,
      type: 'cine',
      position: { x: 0, y: 0 },
      data: { kind: 'text', title: node.title, status: 'idle' }
    })) as unknown as CanvasData['nodes'],
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target
    })) as unknown as CanvasData['edges']
  }
}

describe('mergeCanvasChanges', () => {
  it('merges non-overlapping node edits without conflicts', () => {
    const base = canvas([
      { id: 'a', title: 'A' },
      { id: 'b', title: 'B' }
    ])
    const local = canvas([
      { id: 'a', title: 'A local' },
      { id: 'b', title: 'B' }
    ])
    const remote = canvas([
      { id: 'a', title: 'A' },
      { id: 'b', title: 'B remote' }
    ])
    const result = mergeCanvasChanges(base, local, remote)
    expect(result.conflicts).toEqual([])
    expect(result.canvas.nodes.map((node) => node.data.title)).toEqual([
      'A local',
      'B remote'
    ])
  })

  it('keeps local and reports conflict when both edit the same node', () => {
    const base = canvas([{ id: 'a', title: 'A' }])
    const local = canvas([{ id: 'a', title: 'A local' }])
    const remote = canvas([{ id: 'a', title: 'A remote' }])
    const result = mergeCanvasChanges(base, local, remote)
    expect(result.conflicts).toEqual(['node:a'])
    expect(result.canvas.nodes[0].data.title).toBe('A local')
  })

  it('reports conflict when local edits a node deleted remotely', () => {
    const base = canvas([{ id: 'a', title: 'A' }])
    const local = canvas([{ id: 'a', title: 'A local' }])
    const remote = canvas([])
    const result = mergeCanvasChanges(base, local, remote)
    expect(result.conflicts).toEqual(['node:a'])
    expect(result.canvas.nodes).toHaveLength(1)
  })

  it('appends remote-only nodes and merges independent edges', () => {
    const base = canvas([{ id: 'a', title: 'A' }], [])
    const local = canvas(
      [{ id: 'a', title: 'A' }],
      [{ id: 'e1', source: 'a', target: 'b' }]
    )
    const remote = canvas(
      [
        { id: 'a', title: 'A' },
        { id: 'b', title: 'B' }
      ],
      [{ id: 'e1', source: 'a', target: 'b' }]
    )
    const result = mergeCanvasChanges(base, local, remote)
    expect(result.conflicts).toEqual([])
    expect(result.canvas.nodes.map((node) => node.id)).toEqual(['a', 'b'])
    expect(result.canvas.edges).toHaveLength(1)
  })

  it('uses remote viewport when the local viewport did not change', () => {
    const base = canvas()
    const local = canvas()
    const remote = canvas()
    remote.viewport = { x: 12, y: 34, zoom: 1.5 }
    expect(mergeCanvasChanges(base, local, remote).canvas.viewport).toEqual({
      x: 12,
      y: 34,
      zoom: 1.5
    })
  })
})

function nodeCanvas(
  nodes: Array<{
    id: string
    data: Record<string, unknown>
    position?: { x: number; y: number }
  }>
): CanvasData {
  return {
    schemaVersion: 1,
    id: 'canvas_1',
    name: 'Canvas',
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: nodes.map((node) => ({
      id: node.id,
      type: 'cine',
      position: node.position ?? { x: 0, y: 0 },
      data: node.data
    })) as unknown as CanvasData['nodes'],
    edges: []
  }
}

describe('mergeCanvasChangesDeep', () => {
  it('merges different leaves of the same node without conflict', () => {
    const base = nodeCanvas([
      {
        id: 'a',
        data: {
          kind: 'image',
          params: { size: '1024x1024', steps: 20, seed: 7 }
        }
      }
    ])
    const local = nodeCanvas([
      {
        id: 'a',
        data: { kind: 'image', params: { size: '2048x2048', steps: 20, seed: 7 } }
      }
    ])
    const remote = nodeCanvas([
      {
        id: 'a',
        data: { kind: 'image', params: { size: '1024x1024', steps: 30, seed: 7 } }
      }
    ])
    const result = mergeCanvasChangesDeep(base, local, remote)
    expect(result.conflicts).toEqual([])
    const data = result.canvas.nodes[0].data as unknown as {
      params: Record<string, unknown>
    }
    expect(data.params).toEqual({ size: '2048x2048', steps: 30, seed: 7 })
  })

  it('keeps local leaf deletion and takes remote leaf edits', () => {
    const base = nodeCanvas([
      {
        id: 'a',
        data: { kind: 'image', params: { steps: 20, seed: 7 } }
      }
    ])
    const local = nodeCanvas([
      { id: 'a', data: { kind: 'image', params: { steps: 20 } } }
    ])
    const remote = nodeCanvas([
      {
        id: 'a',
        data: { kind: 'image', params: { steps: 30, seed: 7 } }
      }
    ])
    const result = mergeCanvasChangesDeep(base, local, remote)
    expect(result.conflicts).toEqual([])
    const data = result.canvas.nodes[0].data as unknown as {
      params: Record<string, unknown>
    }
    expect(data.params).toEqual({ steps: 30 })
  })

  it('reports conflict and keeps local when both edit the same leaf', () => {
    const base = nodeCanvas([
      { id: 'a', data: { kind: 'text', prompt: 'base' } }
    ])
    const local = nodeCanvas([
      { id: 'a', data: { kind: 'text', prompt: 'local' } }
    ])
    const remote = nodeCanvas([
      { id: 'a', data: { kind: 'text', prompt: 'remote' } }
    ])
    const result = mergeCanvasChangesDeep(base, local, remote)
    expect(result.conflicts).toEqual(['node:a'])
    expect(
      (result.canvas.nodes[0].data as unknown as { prompt: string }).prompt
    ).toBe('local')
  })

  it('keeps structural delete-vs-edit as conflict', () => {
    const base = nodeCanvas([{ id: 'a', data: { kind: 'text', title: 'A' } }])
    const local = nodeCanvas([
      { id: 'a', data: { kind: 'text', title: 'A local' } }
    ])
    const remote = nodeCanvas([])
    const result = mergeCanvasChangesDeep(base, local, remote)
    expect(result.conflicts).toEqual(['node:a'])
    expect(result.canvas.nodes).toHaveLength(1)
  })

  it('merges position from one side with data from the other', () => {
    const base = nodeCanvas(
      [{ id: 'a', data: { kind: 'text', title: 'A' }, position: { x: 0, y: 0 } }]
    )
    const local = nodeCanvas(
      [{ id: 'a', data: { kind: 'text', title: 'A' }, position: { x: 50, y: 0 } }]
    )
    const remote = nodeCanvas(
      [{ id: 'a', data: { kind: 'text', title: 'A remote' }, position: { x: 0, y: 0 } }]
    )
    const result = mergeCanvasChangesDeep(base, local, remote)
    expect(result.conflicts).toEqual([])
    expect(result.canvas.nodes[0].position).toEqual({ x: 50, y: 0 })
    expect(
      (result.canvas.nodes[0].data as unknown as { title: string }).title
    ).toBe('A remote')
  })
})
