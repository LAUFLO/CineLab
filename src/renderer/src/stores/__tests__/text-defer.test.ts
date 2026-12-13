// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCanvasStore } from '../canvas'
import { applyRemoteCanvasOps, useTeamStore } from '../team'

function seedNode(): void {
  useCanvasStore.setState({
    nodes: [
      {
        id: 'node_1',
        type: 'cine',
        position: { x: 0, y: 0 },
        data: { title: 'Node 1', kind: 'image', prompt: 'local draft' }
      }
    ] as never,
    focusedPromptNodeId: null
  })
  useTeamStore.setState({
    user: { id: 'me', name: 'me', role: 'member' },
    presenceUsers: []
  })
}

describe('deferred remote text patches', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    seedNode()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('holds prompt patches while the node is locally focused, applies after blur', () => {
    useCanvasStore.setState({ focusedPromptNodeId: 'node_1' })
    applyRemoteCanvasOps([
      {
        kind: 'node-patch',
        id: 'node_1',
        data: { prompt: 'remote text', title: 'Renamed' }
      }
    ])
    let node = useCanvasStore.getState().nodes[0] as never as {
      data: { prompt?: string; title?: string }
    }
    expect(node.data.prompt).toBe('local draft')
    expect(node.data.title).toBe('Renamed')

    useCanvasStore.setState({ focusedPromptNodeId: null })
    vi.advanceTimersByTime(900)
    node = useCanvasStore.getState().nodes[0] as never as {
      data: { prompt?: string }
    }
    expect(node.data.prompt).toBe('remote text')
  })

  it('holds prompt patches while a remote user is editing the node', () => {
    useTeamStore.setState({
      presenceUsers: [
        {
          userId: 'other',
          name: 'other',
          canvasId: 'canvas_1',
          editingNodeId: 'node_1'
        }
      ]
    })
    applyRemoteCanvasOps([
      { kind: 'node-patch', id: 'node_1', data: { prompt: 'from other' } }
    ])
    let node = useCanvasStore.getState().nodes[0] as never as {
      data: { prompt?: string }
    }
    expect(node.data.prompt).toBe('local draft')

    // 对方停手（presence 不再标记编辑）后，延迟的补丁在定时复核时应用
    useTeamStore.setState({ presenceUsers: [] })
    vi.advanceTimersByTime(900)
    node = useCanvasStore.getState().nodes[0] as never as {
      data: { prompt?: string }
    }
    expect(node.data.prompt).toBe('from other')
  })
})
