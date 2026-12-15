// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { useCanvasStore } from '../../stores/canvas'
import { executeCanvasTool } from '../canvasBridge'

describe('canvas_delete_node', () => {
  beforeEach(() => {
    useCanvasStore.setState({ nodes: [], edges: [] })
  })

  it('删除成功返回 ok，重复删除返回 alreadyDeleted 而不是报错', async () => {
    const id = useCanvasStore.getState().addNode('image', { x: 10, y: 10 })
    const call = {
      callId: 'call-delete-1',
      turnId: 'turn-test',
      name: 'canvas_delete_node',
      args: { nodeId: id }
    }
    const first = await executeCanvasTool(call as never)
    expect(first.ok).toBe(true)
    expect(useCanvasStore.getState().nodes.some((node) => node.id === id)).toBe(false)

    const second = await executeCanvasTool({ ...call, callId: 'call-delete-2' } as never)
    expect(second.ok).toBe(true)
    expect((second.result as { alreadyDeleted?: boolean }).alreadyDeleted).toBe(true)
  })
})