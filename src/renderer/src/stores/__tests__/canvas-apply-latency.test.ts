// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCanvasStore } from '../canvas'

function reset(): void {
  useCanvasStore.setState({
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    hydrated: false,
    past: [],
    future: [],
    clipboard: null,
    boxSelecting: false,
    focusedPromptNodeId: null
  })
}

describe('remote apply 1000 nodes', () => {
  beforeEach(reset)

  it('applies 1000 node-add ops under 600ms', () => {
    const ops = Array.from({ length: 1000 }, (_, index) => ({
      kind: 'node-add',
      node: {
        id: `node_${index}`,
        type: 'cine',
        position: { x: index * 10, y: 0 },
        data: { title: `Node ${index}`, kind: 'text' },
        style: { width: 220, height: 160 }
      }
    }))
    const start = performance.now()
    for (const op of ops) {
      useCanvasStore.getState().applyRemoteOp(op)
    }
    const elapsed = performance.now() - start
    expect(useCanvasStore.getState().nodes).toHaveLength(1000)
    expect(elapsed).toBeLessThan(600)
    console.log(`[latency] apply 1000 node-add ops: ${elapsed.toFixed(2)}ms`)
  })

  it('applies 5000 node-add ops under 3s', () => {
    const ops = Array.from({ length: 5000 }, (_, index) => ({
      kind: 'node-add',
      node: {
        id: `node_${index}`,
        type: 'cine',
        position: { x: index * 10, y: 0 },
        data: { title: `Node ${index}`, kind: 'text' },
        style: { width: 220, height: 160 }
      }
    }))
    const start = performance.now()
    for (const op of ops) {
      useCanvasStore.getState().applyRemoteOp(op)
    }
    const elapsed = performance.now() - start
    expect(useCanvasStore.getState().nodes).toHaveLength(5000)
    expect(elapsed).toBeLessThan(3000)
    console.log(`[latency] apply 5000 node-add ops: ${elapsed.toFixed(2)}ms`)
  }, 10_000)
})

describe('remote node-patch while local prompt is focused', () => {
  beforeEach(reset)

  it('skips the remote prompt field for the focused node but applies other fields', () => {
    useCanvasStore.setState({
      nodes: [
        {
          id: 'node_1',
          type: 'cine',
          position: { x: 0, y: 0 },
          selected: true,
          data: { title: 'Node 1', kind: 'image', prompt: 'local draft' }
        }
      ] as never,
      focusedPromptNodeId: 'node_1'
    })
    useCanvasStore.getState().applyRemoteOp({
      kind: 'node-patch',
      id: 'node_1',
      data: { prompt: 'remote older text', title: 'Renamed remotely' }
    })
    const node = useCanvasStore.getState().nodes[0] as never as {
      data: { prompt?: string; title?: string }
    }
    expect(node.data.prompt).toBe('local draft')
    expect(node.data.title).toBe('Renamed remotely')
  })

  it('applies remote prompt normally when no node is focused', () => {
    useCanvasStore.setState({
      nodes: [
        {
          id: 'node_1',
          type: 'cine',
          position: { x: 0, y: 0 },
          selected: false,
          data: { title: 'Node 1', kind: 'image', prompt: 'before' }
        }
      ] as never,
      focusedPromptNodeId: null
    })
    useCanvasStore.getState().applyRemoteOp({
      kind: 'node-patch',
      id: 'node_1',
      data: { prompt: 'after' }
    })
    const node = useCanvasStore.getState().nodes[0] as never as {
      data: { prompt?: string }
    }
    expect(node.data.prompt).toBe('after')
  })
})

describe('deep data patch merge', () => {
  beforeEach(reset)

  it('merges nested params leaves and deletes keys patched to null', () => {
    useCanvasStore.setState({
      nodes: [
        {
          id: 'node_1',
          type: 'cine',
          position: { x: 0, y: 0 },
          data: {
            title: 'Node 1',
            kind: 'image',
            params: { size: '1024x1024', steps: 20, seed: 7 }
          }
        }
      ] as never
    })
    useCanvasStore.getState().applyRemoteOp({
      kind: 'node-patch',
      id: 'node_1',
      data: { params: { steps: 30, seed: null } }
    })
    const node = useCanvasStore.getState().nodes[0] as never as {
      data: { params: Record<string, unknown> }
    }
    expect(node.data.params).toEqual({ size: '1024x1024', steps: 30 })
  })

  it('defers remote removal of the locally focused node for 3s', () => {
    vi.useFakeTimers()
    try {
      useCanvasStore.setState({
        nodes: [
          {
            id: 'node_1',
            type: 'cine',
            position: { x: 0, y: 0 },
            data: { title: 'Node 1', kind: 'image', prompt: 'draft' }
          }
        ] as never,
        focusedPromptNodeId: 'node_1'
      })
      useCanvasStore.getState().applyRemoteOp({
        kind: 'node-remove',
        id: 'node_1'
      })
      expect(useCanvasStore.getState().nodes).toHaveLength(1)
      vi.advanceTimersByTime(3100)
      expect(useCanvasStore.getState().nodes).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
