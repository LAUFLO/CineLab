import { describe, expect, it } from 'vitest'
import { buildCanvasOps } from '../team/canvas-ops'

function node(id: string, title: string): Record<string, unknown> {
  return {
    id,
    type: 'cine',
    position: { x: 0, y: 0 },
    data: { title, kind: 'text' },
    style: { width: 220, height: 160 }
  }
}

function nodes(count: number): Array<Record<string, unknown>> {
  return Array.from({ length: count }, (_, index) =>
    node(`node_${index}`, `Node ${index}`)
  )
}

describe('buildCanvasOps 1000-node baseline', () => {
  it('generates node-add ops for a 1000-node canvas under 600ms', () => {
    const start = performance.now()
    const ops = buildCanvasOps(new Map(), new Map(), nodes(1000), [])
    const elapsed = performance.now() - start
    expect(ops).toHaveLength(1000)
    expect(elapsed).toBeLessThan(600)
    console.log(`[latency] generate 1000 node-add ops: ${elapsed.toFixed(2)}ms`)
  })

  it('diffs a single edit in a 1000-node canvas under 600ms', () => {    const current = nodes(1000)
    const baseline = new Map(
      current.map((item) => [item.id as string, item as Record<string, unknown>])
    )
    const next = current.map((item, index) =>
      index === 500
        ? { ...item, data: { ...(item.data as object), title: 'Changed' } }
        : item
    )
    const start = performance.now()
    const ops = buildCanvasOps(baseline, new Map(), next, [])
    const elapsed = performance.now() - start
    expect(ops).toHaveLength(1)
    expect(ops[0].kind).toBe('node-patch')
    expect((ops[0].before as { data: { title: string } }).data.title).toBe(
      'Node 500'
    )
    expect(elapsed).toBeLessThan(600)
    console.log(`[latency] diff 1 edit in 1000 nodes: ${elapsed.toFixed(2)}ms`)
  })

  it('deep-diffs nested params and mirrors deletions in before', () => {
    const previous = new Map([
      [
        'node_1',
        {
          id: 'node_1',
          type: 'cine',
          position: { x: 0, y: 0 },
          data: {
            title: 'A',
            kind: 'image',
            params: { size: '1024x1024', steps: 20, seed: 7 }
          },
          style: { width: 220, height: 160 }
        }
      ]
    ])
    const next = [
      {
        id: 'node_1',
        type: 'cine',
        position: { x: 0, y: 0 },
        data: {
          title: 'A',
          kind: 'image',
          params: { size: '1024x1024', steps: 30 }
        },
        style: { width: 220, height: 160 }
      }
    ]
    const ops = buildCanvasOps(previous, new Map(), next, [])
    expect(ops).toHaveLength(1)
    expect(ops[0].data).toEqual({ params: { steps: 30, seed: null } })
    expect(ops[0].before).toEqual({
      data: { params: { steps: 20, seed: 7 } }
    })
  })

  it('generates node-add ops for a 5000-node canvas under 3s', () => {
    const start = performance.now()
    const ops = buildCanvasOps(new Map(), new Map(), nodes(5000), [])
    const elapsed = performance.now() - start
    expect(ops).toHaveLength(5000)
    expect(elapsed).toBeLessThan(3000)
    console.log(`[latency] generate 5000 node-add ops: ${elapsed.toFixed(2)}ms`)
  })
})
