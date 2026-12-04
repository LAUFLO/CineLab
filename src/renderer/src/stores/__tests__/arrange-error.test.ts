// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const layoutMock = vi.hoisted(() => ({ fn: vi.fn() }))

vi.mock('@shared/canvas-layout', () => ({
  layoutCanvasGraph: layoutMock.fn
}))

import { useCanvasStore } from '../canvas'
import { useUIStore } from '../ui'

const reset = (): void => {
  useCanvasStore.setState({
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    hydrated: false,
    past: [],
    future: [],
    clipboard: null,
    boxSelecting: false
  })
  useUIStore.setState({ toast: null })
}

const positions = (): Array<{ id: string; x: number; y: number }> =>
  useCanvasStore.getState().nodes.map((node) => ({
    id: node.id,
    x: node.position.x,
    y: node.position.y
  }))

describe('arrange error handling', () => {
  beforeEach(() => {
    reset()
    layoutMock.fn.mockReset()
  })

  it('keeps positions and shows a toast when full arrange fails', () => {
    const store = useCanvasStore.getState()
    const source = store.addNode('image', { x: 0, y: 0 })
    const target = store.addNode('image', { x: 400, y: 0 })
    useCanvasStore.getState().onConnect({ source, target })

    const before = positions()
    const pastBefore = useCanvasStore.getState().past.length

    layoutMock.fn.mockImplementation(() => {
      throw new Error('boom')
    })

    useCanvasStore.getState().arrangeNodes()

    expect(positions()).toEqual(before)
    expect(useCanvasStore.getState().past.length).toBe(pastBefore)
    expect(useUIStore.getState().toast?.tone).toBe('error')
  })

  it('keeps selection positions when selection arrange fails', () => {
    const store = useCanvasStore.getState()
    const source = store.addNode('image', { x: 0, y: 0 })
    const target = store.addNode('image', { x: 400, y: 0 })
    useCanvasStore.getState().onConnect({ source, target })
    useCanvasStore.getState().onNodesChange([
      { id: source, type: 'select', selected: true },
      { id: target, type: 'select', selected: true }
    ])

    const before = positions()
    const pastBefore = useCanvasStore.getState().past.length

    layoutMock.fn.mockImplementation(() => {
      throw new Error('boom')
    })

    const ids = useCanvasStore.getState().arrangeSelection()

    expect(ids).toEqual([])
    expect(positions()).toEqual(before)
    expect(useCanvasStore.getState().past.length).toBe(pastBefore)
    expect(useUIStore.getState().toast?.tone).toBe('error')
  })

  it('keeps group children in place when group arrange fails', () => {
    const store = useCanvasStore.getState()
    const first = store.addNode('image', { x: 0, y: 0 })
    const second = store.addNode('image', { x: 400, y: 0 })
    useCanvasStore.getState().onNodesChange([
      { id: first, type: 'select', selected: true },
      { id: second, type: 'select', selected: true }
    ])

    const groupId = useCanvasStore.getState().groupSelection()
    expect(groupId).toBeTruthy()
    useCanvasStore.getState().onConnect({ source: first, target: second })

    const groupChildren = (): Array<{ id: string; x: number; y: number }> =>
      useCanvasStore
        .getState()
        .nodes.filter((node) => node.parentId === groupId)
        .map((node) => ({
          id: node.id,
          x: node.position.x,
          y: node.position.y
        }))

    const before = groupChildren()
    const pastBefore = useCanvasStore.getState().past.length

    layoutMock.fn.mockImplementation(() => {
      throw new Error('boom')
    })

    useCanvasStore.getState().arrangeGroupLayout(groupId as string)

    expect(groupChildren()).toEqual(before)
    expect(useCanvasStore.getState().past.length).toBe(pastBefore)
    expect(useUIStore.getState().toast?.tone).toBe('error')
  })
})
