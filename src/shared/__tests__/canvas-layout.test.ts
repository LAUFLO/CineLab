import { describe, expect, it } from 'vitest'
import {
  layoutCanvasGraph,
  type LayoutEdgeInput,
  type LayoutNodeInput
} from '../canvas-layout'

function node(
  id: string,
  width = 100,
  height = 50,
  x = 0,
  y = 0
): LayoutNodeInput {
  return { id, width, height, x, y }
}

function edge(source: string, target: string): LayoutEdgeInput {
  return { source, target }
}

describe('layoutCanvasGraph', () => {
  it('returns empty positions for an empty graph', () => {
    const result = layoutCanvasGraph([], [])
    expect(result.positions.size).toBe(0)
    expect(result.bounds).toEqual({ width: 0, height: 0 })
  })

  it('keeps a single node at the origin', () => {
    const result = layoutCanvasGraph([node('a')], [])
    expect(result.positions.get('a')).toEqual({ x: 0, y: 0 })
  })

  it('lays out a chain from left to right', () => {
    const result = layoutCanvasGraph(
      [node('a'), node('b'), node('c')],
      [edge('a', 'b'), edge('b', 'c')]
    )
    const a = result.positions.get('a') as { x: number; y: number }
    const b = result.positions.get('b') as { x: number; y: number }
    const c = result.positions.get('c') as { x: number; y: number }
    expect(b.x).toBeGreaterThan(a.x)
    expect(c.x).toBeGreaterThan(b.x)
  })

  it('places siblings on the same column without overlap', () => {
    const result = layoutCanvasGraph(
      [node('a'), node('b'), node('c')],
      [edge('a', 'b'), edge('a', 'c')]
    )
    const b = result.positions.get('b') as { x: number; y: number }
    const c = result.positions.get('c') as { x: number; y: number }
    expect(b.x).toBe(c.x)
    expect(Math.abs(b.y - c.y)).toBeGreaterThanOrEqual(50)
  })

  it('puts a shared target to the right of both parents', () => {
    const result = layoutCanvasGraph(
      [node('a'), node('b'), node('c')],
      [edge('a', 'c'), edge('b', 'c')]
    )
    const a = result.positions.get('a') as { x: number; y: number }
    const b = result.positions.get('b') as { x: number; y: number }
    const c = result.positions.get('c') as { x: number; y: number }
    expect(a.x).toBe(b.x)
    expect(c.x).toBeGreaterThan(a.x)
  })

  it('handles long edges spanning multiple layers', () => {
    const result = layoutCanvasGraph(
      [node('a'), node('b'), node('c')],
      [edge('a', 'b'), edge('b', 'c'), edge('a', 'c')]
    )
    expect(result.positions.get('c')?.x).toBeGreaterThan(
      result.positions.get('b')?.x ?? 0
    )
  })

  it('does not crash on cycles', () => {
    const result = layoutCanvasGraph(
      [node('a'), node('b')],
      [edge('a', 'b'), edge('b', 'a')]
    )
    expect(result.positions.size).toBe(2)
    expect(result.positions.get('a')).toBeTruthy()
    expect(result.positions.get('b')).toBeTruthy()
  })

  it('lays out disconnected components side by side', () => {
    const result = layoutCanvasGraph(
      [node('a'), node('b'), node('c'), node('d')],
      [edge('a', 'b'), edge('c', 'd')]
    )
    const b = result.positions.get('b') as { x: number; y: number }
    const c = result.positions.get('c') as { x: number; y: number }
    expect(c.x).toBeGreaterThan(b.x)
  })

  it('places isolated nodes below the main graph', () => {
    const result = layoutCanvasGraph(
      [node('a'), node('b'), node('isolated')],
      [edge('a', 'b')]
    )
    const a = result.positions.get('a') as { x: number; y: number }
    const isolated = result.positions.get('isolated') as {
      x: number
      y: number
    }
    expect(isolated.y).toBeGreaterThan(a.y)
  })

  it('centers different widths inside their column', () => {
    const result = layoutCanvasGraph(
      [node('a'), node('c', 100), node('d', 200)],
      [edge('a', 'c'), edge('a', 'd')]
    )
    const c = result.positions.get('c') as { x: number; y: number }
    const d = result.positions.get('d') as { x: number; y: number }
    // 层宽 200，100 宽的节点居中后偏移 50
    expect(c.x).toBe(230)
    expect(d.x).toBe(180)
  })

  it('offsets all positions by the requested origin', () => {
    const result = layoutCanvasGraph([node('a')], [], {
      originX: 120,
      originY: 340
    })
    expect(result.positions.get('a')).toEqual({ x: 120, y: 340 })
  })

  it('is deterministic for the same input', () => {
    const nodes = [node('a'), node('b'), node('c'), node('d')]
    const edges = [edge('a', 'c'), edge('b', 'c'), edge('c', 'd')]
    const first = layoutCanvasGraph(nodes, edges)
    const second = layoutCanvasGraph(nodes, edges)
    expect([...first.positions.entries()]).toEqual([
      ...second.positions.entries()
    ])
  })

  it('degrades without crashing on very large graphs', () => {
    const nodes = Array.from({ length: 20 }, (_, index) =>
      node(`n${index}`, 100, 50)
    )
    const edges = Array.from({ length: 19 }, (_, index) =>
      edge(`n${index}`, `n${index + 1}`)
    )
    const result = layoutCanvasGraph(nodes, edges, {
      degradeThreshold: 10
    })
    expect(result.degraded).toBe(true)
    expect(result.positions.size).toBe(20)
  })
})
