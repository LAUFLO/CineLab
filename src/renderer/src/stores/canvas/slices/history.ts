import { NODE_META, TITLE_HEIGHT } from '@shared/canvas-schema'
import { layoutCanvasGraph } from '@shared/canvas-layout'
import {
  externalWrite,
  isGroupNode,
  isStudioNode,
  nodeSize,
  HISTORY_LIMIT,
  cloneSnapshot,
  remapNodeReferences,
  remapEdges,
  childrenOf,
  type CanvasNode
} from '../../canvas-model'
import { isStudioFilmEdge, isStudioFilmNode } from '../../studio-film'
import { useUIStore } from '../../ui'
import i18n from '../../../i18n'

const ct = i18n.getFixedT(null, 'canvas') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface LayoutRect {
  x: number
  y: number
  width: number
  height: number
}

function intersects(a: LayoutRect, b: LayoutRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

function boundsOf(
  nodes: Array<{ id: string; width: number; height: number }>,
  positions: Map<string, { x: number; y: number }>
): LayoutRect {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const node of nodes) {
    const position = positions.get(node.id)
    if (!position) continue
    minX = Math.min(minX, position.x)
    minY = Math.min(minY, position.y)
    maxX = Math.max(maxX, position.x + node.width)
    maxY = Math.max(maxY, position.y + node.height)
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY
  }
}

function gridPositions(
  nodes: Array<{ id: string; width: number; height: number; x: number; y: number }>,
  originX: number,
  originY: number,
  gap: number
): Map<string, { x: number; y: number }> {
  const sorted = [...nodes].sort((a, b) => a.y - b.y || a.x - b.x)
  const columns = Math.max(1, Math.ceil(Math.sqrt(sorted.length)))
  const columnWidths: number[] = []
  const rowHeights: number[] = []
  sorted.forEach((node, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    columnWidths[column] = Math.max(columnWidths[column] ?? 0, node.width)
    rowHeights[row] = Math.max(rowHeights[row] ?? 0, node.height)
  })

  const positions = new Map<string, { x: number; y: number }>()
  let y = originY
  for (let row = 0; row < rowHeights.length; row += 1) {
    let x = originX
    for (let column = 0; column < columns; column += 1) {
      const node = sorted[row * columns + column]
      if (!node) break
      positions.set(node.id, {
        x,
        y: y + (rowHeights[row] - node.height) / 2
      })
      x += (columnWidths[column] ?? 0) + gap
    }
    y += (rowHeights[row] ?? 0) + gap
  }
  return positions
}

import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../../canvas'

type HistorySlice = Pick<CanvasStore, 'arrangeNodes' | 'arrangeSelection' | 'pushHistory' | 'undo' | 'redo' | 'copySelection' | 'pasteNodes' | 'duplicateSelection' | 'removeNodesByIds'>

type CanvasGetter = () => CanvasStore
type CanvasSetter = (partial: Partial<CanvasStore>) => void

const pendingRemovalTimers = new Set<number>()

/** 节点删除退场窗口结束后执行真正删除；与当前 nodes 无交集（如已切换画布）时跳过 */
function performRemoveNodesByIds(
  get: CanvasGetter,
  set: CanvasSetter,
  nodeIds: string[]
): number {
  if (nodeIds.length === 0) return 0
  const ids = new Set(nodeIds)

  for (const node of get().nodes) {
    if (!ids.has(node.id) || !isGroupNode(node)) continue
    for (const child of childrenOf(get().nodes, node.id)) ids.add(child.id)
  }
  if (!get().nodes.some((node) => ids.has(node.id))) return 0

  get().pushHistory()

  // 删除剪辑室时保留成片视频节点（清关联变成普通视频）；删除成片节点时清空剪辑室关联
  const nextNodes = get()
    .nodes.filter((node) => !ids.has(node.id))
    .map((node) => {
      if (isStudioFilmNode(node) && node.data.studioNodeId && ids.has(node.data.studioNodeId)) {
        const { studioNodeId: _drop, ...rest } = node.data
        return { ...node, data: rest } as CanvasNode
      }
      if (
        isStudioNode(node) &&
        node.data.filmNodeId &&
        ids.has(node.data.filmNodeId)
      ) {
        return {
          ...node,
          data: {
            ...node.data,
            filmNodeId: undefined,
            filmStatus:
              (node.data.clipCount ?? 0) > 0
                ? ('pending' as const)
                : ('empty' as const),
            upstreamAck: undefined
          }
        } as CanvasNode
      }
      return node
    })

  set({
    nodes: nextNodes,
    edges: get().edges.filter(
      (edge) => !ids.has(edge.source) && !ids.has(edge.target)
    )
  })

  for (const parentId of new Set(
    nextNodes
      .map((node) => node.parentId)
      .filter((id): id is string => Boolean(id))
  )) {
    get().syncGroupBounds(parentId)
  }

  return ids.size
}

/** 撤销/重做时取消正在退场等待的删除，避免误删刚恢复的操作结果 */
function cancelPendingRemovals(get: CanvasGetter, set: CanvasSetter): void {
  for (const timer of pendingRemovalTimers) window.clearTimeout(timer)
  pendingRemovalTimers.clear()
  if (get().removingIds.size > 0) set({ removingIds: new Set() })
}

export const createHistorySlice: StateCreator<
  CanvasStore,
  [],
  [],
  HistorySlice
> = (set, get) => ({
  arrangeNodes: () => {
    const all = get().nodes
    const edges = get().edges
    if (all.length === 0) return

    const styleSize = (value: string | number | undefined): number | undefined => {
      if (value === undefined || value === '') return undefined
      const parsed = Number(value)
      return Number.isFinite(parsed) ? parsed : undefined
    }

    const layoutSize = (node: CanvasNode): { width: number; height: number } => {
      const measuredWidth = node.measured?.width
      const measuredHeight = node.measured?.height
      const styleWidth = styleSize(node.style?.width)
      const styleHeight = styleSize(node.style?.height)

      if (isGroupNode(node)) {
        return {
          width: measuredWidth ?? styleWidth ?? 320,
          height: measuredHeight ?? styleHeight ?? 200
        }
      }

      const meta = NODE_META[node.data.kind]
      return {
        width: measuredWidth ?? styleWidth ?? meta.width,
        height: measuredHeight ?? styleHeight ?? meta.height + TITLE_HEIGHT
      }
    }

    const topNodes = all.filter((node) => !node.parentId)
    if (topNodes.length === 0) return

    const blockOf = new Map<string, string>()
    for (const node of all) blockOf.set(node.id, node.parentId ?? node.id)

    const layoutNodes = topNodes.map((node) => {
      const size = layoutSize(node)
      return {
        id: node.id,
        width: size.width,
        height: size.height,
        x: node.position.x,
        y: node.position.y,
        kind: isGroupNode(node) ? 'group' : node.data.kind
      }
    })

    const layoutEdges: Array<{ source: string; target: string }> = []
    const seenEdges = new Set<string>()
    for (const edge of edges) {
      const source = blockOf.get(edge.source)
      const target = blockOf.get(edge.target)
      if (!source || !target || source === target) continue
      const key = source + '\u0000' + target
      if (seenEdges.has(key)) continue
      seenEdges.add(key)
      layoutEdges.push({ source, target })
    }

    const originX = Math.min(...topNodes.map((node) => node.position.x))
    const originY = Math.min(...topNodes.map((node) => node.position.y))

    let result
    try {
      result = layoutCanvasGraph(layoutNodes, layoutEdges, {
        originX,
        originY
      })
    } catch {
      useUIStore.getState().showToast(ct('node.arrangeFailed'), 'error')
      return
    }

    get().pushHistory()

    const nodes = all.map((node) => {
      if (node.parentId) return node
      const position = result.positions.get(node.id)
      if (!position) return node
      return { ...node, position }
    })

    set({ nodes })

    if (result.degraded) {
      useUIStore.getState().showToast(ct('node.arrangeDegraded'), 'error')
    }
  },
  arrangeSelection: () => {
    const all = get().nodes
    const selected = all.filter((node) => node.selected && !node.parentId)
    if (selected.length < 2) {
      const groups = new Set(
        all
          .filter((node) => node.selected && node.parentId)
          .map((node) => node.parentId as string)
      )
      for (const groupId of groups) get().arrangeGroupLayout(groupId)
      return []
    }

    const ids = new Set(selected.map((node) => node.id))
    const layoutSize = (node: CanvasNode): { width: number; height: number } => {
      const measuredWidth = node.measured?.width
      const measuredHeight = node.measured?.height
      const styleWidth = Number(node.style?.width)
      const styleHeight = Number(node.style?.height)
      if (isGroupNode(node)) {
        return {
          width: measuredWidth ?? (Number.isFinite(styleWidth) ? styleWidth : 320),
          height: measuredHeight ?? (Number.isFinite(styleHeight) ? styleHeight : 200)
        }
      }
      const meta = NODE_META[node.data.kind]
      return {
        width: measuredWidth ?? (Number.isFinite(styleWidth) ? styleWidth : meta.width),
        height:
          measuredHeight ??
          (Number.isFinite(styleHeight) ? styleHeight : meta.height + TITLE_HEIGHT)
      }
    }

    const layoutNodes = selected.map((node) => {
      const size = layoutSize(node)
      return {
        id: node.id,
        width: size.width,
        height: size.height,
        x: node.position.x,
        y: node.position.y,
        kind: isGroupNode(node) ? 'group' : node.data.kind
      }
    })

    const layoutEdges = get()
      .edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target))
      .map((edge) => ({ source: edge.source, target: edge.target }))

    const originX = Math.min(...selected.map((node) => node.position.x))
    const originY = Math.min(...selected.map((node) => node.position.y))

    let positions
    try {
      positions =
        layoutEdges.length === 0
          ? gridPositions(layoutNodes, originX, originY, 60)
          : layoutCanvasGraph(layoutNodes, layoutEdges, { originX, originY })
              .positions
    } catch {
      useUIStore.getState().showToast(ct('node.arrangeFailed'), 'error')
      return []
    }

    const bounds = boundsOf(layoutNodes, positions)
    const obstacles = all
      .filter((node) => !node.selected && !node.parentId)
      .map((node) => {
        const size = layoutSize(node)
        return {
          x: node.position.x,
          y: node.position.y,
          width: size.width,
          height: size.height
        }
      })

    let offsetX = 0
    let offsetY = 0
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const moved = {
        x: bounds.x + offsetX,
        y: bounds.y + offsetY,
        width: bounds.width,
        height: bounds.height
      }
      if (!obstacles.some((obstacle) => intersects(moved, obstacle))) break
      const step = Math.floor(attempt / 2) + 1
      if (attempt % 2 === 0) {
        offsetX = step * (bounds.width + 80)
        offsetY = 0
      } else {
        offsetX = 0
        offsetY = step * (bounds.height + 80)
      }
    }

    const nodes = all.map((node) => {
      const position = positions.get(node.id)
      if (!position) return node
      return {
        ...node,
        position: { x: position.x + offsetX, y: position.y + offsetY }
      }
    })

    get().pushHistory()
    set({ nodes })
    return selected.map((node) => node.id)
  },
pushHistory: () => {
    if (externalWrite.depth > 0) return
    const { nodes, edges, past } = get()
    const next = [...past, cloneSnapshot(nodes, edges)]
    // 大画布的全量快照更占内存，降低保留步数，避免撤销栈拖慢主线程。
    const limit = nodes.length > 200 ? 20 : HISTORY_LIMIT
    if (next.length > limit) next.splice(0, next.length - limit)
    set({ past: next, future: [] })
  },
undo: () => {
    cancelPendingRemovals(get, set)
    const { past, future, nodes, edges } = get()
    const previous = past[past.length - 1]
    if (!previous) return

    set({
      nodes: previous.nodes,
      edges: previous.edges,
      past: past.slice(0, -1),
      future: [...future, cloneSnapshot(nodes, edges)]
    })
  },
redo: () => {
    cancelPendingRemovals(get, set)
    const { past, future, nodes, edges } = get()
    const next = future[future.length - 1]
    if (!next) return

    set({
      nodes: next.nodes,
      edges: next.edges,
      future: future.slice(0, -1),
      past: [...past, cloneSnapshot(nodes, edges)]
    })
  },
copySelection: () => {
    const baseSelected = get().nodes.filter(
      (node) => node.selected && node.type !== 'film'
    )
    if (baseSelected.length === 0) return 0

    const selected = [...baseSelected]
    const ids = new Set(baseSelected.map((node) => node.id))
    for (const group of baseSelected.filter(isGroupNode)) {
      for (const child of childrenOf(get().nodes, group.id)) {
        if (child.type === 'film' || ids.has(child.id)) continue
        ids.add(child.id)
        selected.push(child)
      }
    }
    // 成片节点不随所属剪辑室一起复制
    const selectedStudioIds = new Set(
      selected.filter(isStudioNode).map((node) => node.id)
    )
    if (selectedStudioIds.size > 0) {
      for (let index = selected.length - 1; index >= 0; index -= 1) {
        const node = selected[index]
        if (
          isStudioFilmNode(node) &&
          node.data.studioNodeId &&
          selectedStudioIds.has(node.data.studioNodeId)
        ) {
          selected.splice(index, 1)
          ids.delete(node.id)
        }
      }
    }

    const edges = get().edges.filter(
      (edge) => !isStudioFilmEdge(edge) && ids.has(edge.source) && ids.has(edge.target)
    )
    const boundaryEdges = get().edges.filter((edge) => {
      if (isStudioFilmEdge(edge)) return false
      const sourceInside = ids.has(edge.source)
      const targetInside = ids.has(edge.target)
      return sourceInside !== targetInside
    })

    set({
      clipboard: structuredClone({ nodes: selected, edges, boundaryEdges })
    })
    return selected.length
  },
pasteNodes: (position, studioTimelines, stageDocs) => {
    const clipboard = get().clipboard
    if (!clipboard || clipboard.nodes.length === 0) return 0

    const nodesToPaste = clipboard.nodes.filter(
      (node) =>
        node.type !== 'film' &&
        (node.type !== 'studio' || studioTimelines?.has(node.id)) &&
        (node.type !== 'stage' || stageDocs?.has(node.id))
    )
    if (nodesToPaste.length === 0) return 0

    get().pushHistory()

    const stamp = Date.now().toString(36)
    const idMap = new Map<string, string>()
    const bounds = nodesToPaste.map((node) => {
      const size = nodeSize(node)
      return {
        x: node.position.x,
        y: node.position.y,
        width: size.width,
        height: size.height
      }
    })
    const minX = Math.min(...bounds.map((item) => item.x))
    const minY = Math.min(...bounds.map((item) => item.y))
    const maxX = Math.max(...bounds.map((item) => item.x + item.width))
    const maxY = Math.max(...bounds.map((item) => item.y + item.height))
    const offset = position
      ? {
          x: position.x - (minX + maxX) / 2,
          y: position.y - (minY + maxY) / 2
        }
      : { x: 24, y: 24 }

    nodesToPaste.forEach((node, index) => {
      const prefix = isGroupNode(node) ? 'group' : node.data.kind
      idMap.set(node.id, `${prefix}_${stamp}_${index + 1}`)
    })

    const pastedNodes: CanvasNode[] = nodesToPaste.map((node) => {
      const id = idMap.get(node.id) as string
      const copiedParent = node.parentId ? idMap.has(node.parentId) : false
      const clone = structuredClone(node)
      remapNodeReferences(clone, idMap)

      if (clone.type === 'studio') {
        clone.data.timelineId = studioTimelines?.get(node.id) as string
        clone.data.filmNodeId = undefined
        delete clone.data.outputs
        delete clone.data.selectedOutputId
        clone.data.filmStatus =
          (clone.data.clipCount ?? 0) > 0 ? 'pending' : 'empty'
        clone.data.title = `${clone.data.title} 副本`
      }
      if (isStudioFilmNode(clone)) {
        const { studioNodeId: _drop, ...rest } = clone.data
        clone.data = {
          ...rest,
          assetOnly: undefined,
          title: `${clone.data.title} 副本`
        } as typeof clone.data
      }

      if (clone.type === 'stage') {
        const stageId = stageDocs?.get(node.id)
        if (stageId) clone.data.stageId = stageId
        clone.data.title = `${clone.data.title} 副本`
      }

      return {
        ...clone,
        id,
        parentId: node.parentId ? idMap.get(node.parentId) : undefined,
        position: copiedParent
          ? { ...node.position }
          : {
              x: node.position.x + offset.x,
              y: node.position.y + offset.y
            },
        selected: true,
        dragging: false
      }
    })

    const liveIds = new Set([
      ...get().nodes.map((node) => node.id),
      ...pastedNodes.map((node) => node.id)
    ])
    const pastedEdges = remapEdges(
      [...clipboard.edges, ...(clipboard.boundaryEdges ?? [])].filter(
        (edge) => !isStudioFilmEdge(edge)
      ),
      idMap,
      liveIds,
      stamp
    )

    set({
      nodes: [
        ...get().nodes.map((node) => ({ ...node, selected: false })),
        ...pastedNodes
      ],
      edges: [...get().edges, ...pastedEdges]
    })

    return pastedNodes.length
  },
duplicateSelection: (studioTimelines, stageDocs) => {
    const allNodes = get().nodes
    const selected = allNodes.filter(
      (node) =>
        node.selected &&
        node.type !== 'film' &&
        (node.type !== 'studio' || studioTimelines?.has(node.id)) &&
        (node.type !== 'stage' || stageDocs?.has(node.id))
    )
    if (selected.length === 0) return 0

    const ids = new Set(selected.map((node) => node.id))
    for (const node of selected) {
      if (!isGroupNode(node)) continue
      for (const child of childrenOf(allNodes, node.id)) {
        if (child.type === 'film') continue
        if (child.type === 'studio' && !studioTimelines?.has(child.id)) continue
        if (child.type === 'stage' && !stageDocs?.has(child.id)) continue
        ids.add(child.id)
      }
    }

    let expanded = allNodes.filter(
      (node) =>
        ids.has(node.id) &&
        node.type !== 'film' &&
        (node.type !== 'studio' || studioTimelines?.has(node.id)) &&
        (node.type !== 'stage' || stageDocs?.has(node.id))
    )
    const selectedStudioIds = new Set(
      expanded.filter(isStudioNode).map((node) => node.id)
    )
    if (selectedStudioIds.size > 0) {
      expanded = expanded.filter(
        (node) =>
          !(
            isStudioFilmNode(node) &&
            node.data.studioNodeId &&
            selectedStudioIds.has(node.data.studioNodeId)
          )
      )
    }
    const expandedIds = new Set(expanded.map((node) => node.id))
    const internalEdges = get().edges.filter(
      (edge) =>
        !isStudioFilmEdge(edge) &&
        expandedIds.has(edge.source) &&
        expandedIds.has(edge.target)
    )
    const boundaryEdges = get().edges.filter((edge) => {
      if (isStudioFilmEdge(edge)) return false
      const sourceInside = expandedIds.has(edge.source)
      const targetInside = expandedIds.has(edge.target)
      return sourceInside !== targetInside
    })

    get().pushHistory()

    const stamp = Date.now().toString(36)
    const idMap = new Map<string, string>()

    expanded.forEach((node, index) => {
      const prefix = isGroupNode(node) ? 'group' : node.data.kind
      idMap.set(node.id, `${prefix}_${stamp}_${index + 1}`)
    })

    const clones: CanvasNode[] = expanded.map((node) => {
      const id = idMap.get(node.id) as string
      const copiedParent = node.parentId ? idMap.has(node.parentId) : false
      const parentId = node.parentId
        ? idMap.get(node.parentId) ?? node.parentId
        : undefined
      const clone = structuredClone(node)
      remapNodeReferences(clone, idMap)

      if (clone.type === 'studio') {
        clone.data.timelineId = studioTimelines?.get(node.id) as string
        clone.data.filmNodeId = undefined
        delete clone.data.outputs
        delete clone.data.selectedOutputId
        clone.data.filmStatus =
          (clone.data.clipCount ?? 0) > 0 ? 'pending' : 'empty'
        clone.data.title = `${clone.data.title} 副本`
      }
      if (isStudioFilmNode(clone)) {
        const { studioNodeId: _drop, ...rest } = clone.data
        clone.data = {
          ...rest,
          assetOnly: undefined,
          title: `${clone.data.title} 副本`
        } as typeof clone.data
      }

      if (clone.type === 'stage') {
        const stageId = stageDocs?.get(node.id)
        if (stageId) clone.data.stageId = stageId
        clone.data.title = `${clone.data.title} 副本`
      }

      return {
        ...clone,
        id,
        parentId,
        position: copiedParent
          ? { ...node.position }
          : {
              x: node.position.x + 24,
              y: node.position.y + 24
            },
        selected: node.selected ?? false,
        dragging: false
      }
    })

    const liveIds = new Set([
      ...get().nodes.map((node) => node.id),
      ...clones.map((node) => node.id)
    ])
    const clonedEdges = remapEdges(
      [...internalEdges, ...boundaryEdges],
      idMap,
      liveIds,
      stamp
    )

    set({
      nodes: [
        ...get().nodes.map((node) => ({ ...node, selected: false })),
        ...clones
      ],
      edges: [...get().edges, ...clonedEdges]
    })

    const parentIds = new Set(
      clones
        .map((node) => node.parentId)
        .filter((id): id is string => Boolean(id))
    )
    for (const parentId of parentIds) {
      get().syncGroupBounds(parentId)
    }

    return clones.length
  },
removeNodesByIds: (nodeIds) => {
    if (nodeIds.length === 0) return 0
    const ids = new Set(nodeIds)

    for (const node of get().nodes) {
      if (!ids.has(node.id) || !isGroupNode(node)) continue
      for (const child of childrenOf(get().nodes, node.id)) ids.add(child.id)
    }

    const reduceMotion =
      typeof document !== 'undefined' &&
      document.documentElement.dataset.reduceMotion === 'true'
    // 退场窗口：先标 removing 播 node-out（160ms），窗口结束再真删；
    // 期间重复删除同一节点直接执行；减少动效时立即删除
    if (!reduceMotion) {
      const current = get().removingIds
      const hasFresh = [...ids].some((id) => !current.has(id))
      if (hasFresh) {
        set({ removingIds: new Set([...current, ...ids]) })
        const timer = window.setTimeout(() => {
          pendingRemovalTimers.delete(timer)
          const pending = new Set(get().removingIds)
          for (const id of ids) pending.delete(id)
          set({ removingIds: pending })
          performRemoveNodesByIds(get, set, [...ids])
        }, 160)
        pendingRemovalTimers.add(timer)
        return ids.size
      }
    }

    return performRemoveNodesByIds(get, set, [...ids])
  },
})
