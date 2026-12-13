export type CanvasSnapshot = Record<string, unknown>

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

/**
 * 深层 diff：普通对象递归到叶节点，数组/基元整值比较。
 * 键被删除时补丁值为 null（接收端据此删键）；无变化返回 undefined。
 */
function diffData(
  previous: Record<string, unknown>,
  next: Record<string, unknown>
): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {}
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)])
  for (const key of keys) {
    const inPrev = key in previous
    const inNext = key in next
    if (inNext && !inPrev) {
      out[key] = next[key]
      continue
    }
    if (!inNext && inPrev) {
      out[key] = null
      continue
    }
    const prevVal = previous[key]
    const nextVal = next[key]
    if (isPlainObject(prevVal) && isPlainObject(nextVal)) {
      const sub = diffData(prevVal, nextVal)
      if (sub) out[key] = sub
      continue
    }
    if (!sameJson(prevVal, nextVal)) out[key] = nextVal
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * 比较前后两份画布，生成最小增量 ops。
 * 与实时同步共用，单独导出以便做 1000 节点性能基准。
 */
export function buildCanvasOps(
  previousNodes: Map<string, CanvasSnapshot>,
  previousEdges: Map<string, CanvasSnapshot>,
  nodes: Array<Record<string, unknown>>,
  edges: Array<Record<string, unknown>>
): Array<Record<string, unknown>> {
  const ops: Array<Record<string, unknown>> = []

  for (const node of nodes) {
    const id = node.id as string
    const previous = previousNodes.get(id)
    if (!previous) {
      const raw = JSON.parse(JSON.stringify(node)) as Record<string, unknown>
      delete raw.selected
      delete raw.measured
      delete raw.dragging
      ops.push({ kind: 'node-add', node: raw })
      continue
    }

    const previousData = (previous.data ?? {}) as Record<string, unknown>
    const nextData = (node.data ?? {}) as Record<string, unknown>
    const data = diffData(previousData, nextData) ?? {}

    const previousPosition = previous.position as
      | { x?: number; y?: number }
      | undefined
    const position = node.position as { x: number; y: number }
    const moved =
      previousPosition?.x !== position.x ||
      previousPosition?.y !== position.y
        ? { x: position.x, y: position.y }
        : undefined

    const previousStyle = previous.style as
      | { width?: number; height?: number }
      | undefined
    const nextStyle = (node.style ?? {}) as {
      width?: number
      height?: number
    }
    const style =
      previousStyle?.width !== nextStyle.width ||
      previousStyle?.height !== nextStyle.height
        ? { width: nextStyle.width, height: nextStyle.height }
        : undefined

    if (Object.keys(data).length > 0 || moved || style) {
      const before: Record<string, unknown> = {}
      if (Object.keys(data).length > 0) {
        // 反向深 diff 作为 before：新增键在 before 中为 null（撤销时删键），与正向删除语义对称
        before.data = diffData(nextData, previousData)
      }
      if (moved) {
        before.position = {
          x: previousPosition?.x ?? 0,
          y: previousPosition?.y ?? 0
        }
      }
      if (style) {
        before.style = {
          width: previousStyle?.width,
          height: previousStyle?.height
        }
      }
      ops.push({
        kind: 'node-patch',
        id,
        ...(Object.keys(data).length > 0 ? { data } : {}),
        ...(moved ? { position: moved } : {}),
        ...(style ? { style } : {}),
        ...(Object.keys(before).length > 0 ? { before } : {})
      })
    }
  }

  const nodeIds = new Set(nodes.map((node) => node.id as string))
  for (const id of previousNodes.keys()) {
    if (nodeIds.has(id)) continue
    const previous = previousNodes.get(id)
    ops.push({
      kind: 'node-remove',
      id,
      ...(previous
        ? { node: JSON.parse(JSON.stringify(previous)) as CanvasSnapshot }
        : {})
    })
  }

  const previousEdgeIds = new Set(previousEdges.keys())
  for (const edge of edges) {
    const id = edge.id as string
    if (!previousEdgeIds.has(id)) {
      ops.push({
        kind: 'edge-add',
        edge: JSON.parse(JSON.stringify(edge)) as Record<string, unknown>
      })
    }
  }
  const nextEdgeIds = new Set(edges.map((edge) => edge.id as string))
  for (const id of previousEdges.keys()) {
    if (!nextEdgeIds.has(id)) ops.push({ kind: 'edge-remove', id })
  }

  return ops
}
