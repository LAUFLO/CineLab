import type { CanvasData } from './project-schema'

export interface CanvasMergeResult {
  canvas: CanvasData
  /** 冲突的节点/连线 ID，格式为 `node:<id>` / `edge:<id>`。 */
  conflicts: string[]
}

type Node = CanvasData['nodes'][number]
type Edge = CanvasData['edges'][number]

const VOLATILE_NODE_KEYS = new Set([
  'selected',
  'dragging',
  'measured',
  'width',
  'height',
  'resizing'
])

const VOLATILE_EDGE_KEYS = new Set(['selected'])

function stable(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stable(item)).join(',')}]`
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(record[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

function comparable<T extends Node | Edge>(item: T, volatile: Set<string>): string {
  const record = { ...(item as unknown as Record<string, unknown>) }
  for (const key of volatile) delete record[key]
  return stable(record)
}

function sameNode(a: Node | undefined, b: Node | undefined): boolean {
  if (!a || !b) return a === b
  return comparable(a, VOLATILE_NODE_KEYS) === comparable(b, VOLATILE_NODE_KEYS)
}

function sameEdge(a: Edge | undefined, b: Edge | undefined): boolean {
  if (!a || !b) return a === b
  return comparable(a, VOLATILE_EDGE_KEYS) === comparable(b, VOLATILE_EDGE_KEYS)
}

function byId<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]))
}

/**
 * 三方合并画布：base=上次加载/保存，local=当前编辑，remote=磁盘/服务器最新。
 *
 * - 只有一方修改：采用修改方。
 * - 双方修改相同：采用本地。
 * - 双方修改不同或删除/编辑交叉：保留本地并记录冲突，交给用户确认。
 */
type Side = { present: boolean; value: unknown }

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function pick(record: Record<string, unknown>, key: string): Side {
  return key in record
    ? { present: true, value: record[key] }
    : { present: false, value: undefined }
}

function sideEqual(a: Side, b: Side): boolean {
  if (!a.present || !b.present) return a.present === b.present
  return stable(a.value) === stable(b.value)
}

/**
 * 叶级三方合并：一方未改取另一方，双方改到同一叶且值不同则保留本地并标记冲突。
 * 普通对象递归，数组/基元整值；键缺失表示被删。
 */
function mergeSide(
  base: Side,
  local: Side,
  remote: Side
): { side: Side; conflict: boolean } {
  if (sideEqual(local, base)) return { side: remote, conflict: false }
  if (sideEqual(remote, base) || sideEqual(local, remote)) {
    return { side: local, conflict: false }
  }
  if (
    local.present &&
    remote.present &&
    isPlain(local.value) &&
    isPlain(remote.value)
  ) {
    const baseObj =
      base.present && isPlain(base.value) ? base.value : {}
    const out: Record<string, unknown> = {}
    let conflict = false
    const keys = new Set([
      ...Object.keys(local.value),
      ...Object.keys(remote.value)
    ])
    for (const key of keys) {
      const child = mergeSide(
        pick(baseObj, key),
        pick(local.value, key),
        pick(remote.value, key)
      )
      if (child.conflict) conflict = true
      if (child.side.present) out[key] = child.side.value
    }
    return { side: { present: true, value: out }, conflict }
  }
  return { side: local, conflict: true }
}

function mergeNodeDeep(
  base: Node,
  local: Node,
  remote: Node
): { node: Node; conflict: boolean } {
  const out: Record<string, unknown> = {
    ...(local as unknown as Record<string, unknown>)
  }
  let conflict = false
  for (const key of ['position', 'style', 'data'] as const) {
    const merged = mergeSide(
      pick(base as unknown as Record<string, unknown>, key),
      pick(local as unknown as Record<string, unknown>, key),
      pick(remote as unknown as Record<string, unknown>, key)
    )
    if (merged.conflict) conflict = true
    if (merged.side.present) out[key] = merged.side.value
    else delete out[key]
  }
  return { node: out as Node, conflict }
}

/**
 * 字段级三方合并（远程实时通道的保存兜底，与 ops 深合并同粒度）：
 * 节点结构变化（新增/删除/删改交叉）处理同 mergeCanvasChanges；
 * 双方都改过的同一节点改走叶级合并，不同叶互不覆盖，只有同叶不同值才冲突。
 */
export function mergeCanvasChangesDeep(
  base: CanvasData,
  local: CanvasData,
  remote: CanvasData
): CanvasMergeResult {
  const baseNodes = byId(base.nodes)
  const localNodes = byId(local.nodes)
  const remoteNodes = byId(remote.nodes)
  const conflicts: string[] = []

  const mergedNodes: Node[] = []
  const used = new Set<string>()

  for (const localNode of local.nodes) {
    const id = localNode.id
    used.add(id)
    const b = baseNodes.get(id)
    const l = localNode
    const r = remoteNodes.get(id)
    if (!b) {
      mergedNodes.push(l)
      if (r && !sameNode(l, r)) conflicts.push(`node:${id}`)
      continue
    }
    if (!r) {
      if (sameNode(l, b)) continue
      mergedNodes.push(l)
      conflicts.push(`node:${id}`)
      continue
    }
    if (sameNode(l, b)) mergedNodes.push(r)
    else if (sameNode(r, b) || sameNode(l, r)) mergedNodes.push(l)
    else {
      const merged = mergeNodeDeep(b, l, r)
      mergedNodes.push(merged.node)
      if (merged.conflict) conflicts.push(`node:${id}`)
    }
  }

  for (const remoteNode of remote.nodes) {
    if (used.has(remoteNode.id)) continue
    const b = baseNodes.get(remoteNode.id)
    if (!b) {
      mergedNodes.push(remoteNode)
      continue
    }
    if (!localNodes.has(remoteNode.id) && !sameNode(remoteNode, b)) {
      mergedNodes.push(remoteNode)
      conflicts.push(`node:${remoteNode.id}`)
    }
  }

  const baseEdges = byId(base.edges)
  const localEdges = byId(local.edges)
  const remoteEdges = byId(remote.edges)
  const mergedEdges: Edge[] = []
  const usedEdges = new Set<string>()

  for (const localEdge of local.edges) {
    const id = localEdge.id
    usedEdges.add(id)
    const b = baseEdges.get(id)
    const l = localEdge
    const r = remoteEdges.get(id)
    if (!b) {
      mergedEdges.push(l)
      if (r && !sameEdge(l, r)) conflicts.push(`edge:${id}`)
      continue
    }
    if (!r) {
      if (sameEdge(l, b)) continue
      mergedEdges.push(l)
      conflicts.push(`edge:${id}`)
      continue
    }
    if (sameEdge(l, b)) mergedEdges.push(r)
    else if (sameEdge(r, b) || sameEdge(l, r)) mergedEdges.push(l)
    else {
      mergedEdges.push(l)
      conflicts.push(`edge:${id}`)
    }
  }
  for (const remoteEdge of remote.edges) {
    if (usedEdges.has(remoteEdge.id)) continue
    const b = baseEdges.get(remoteEdge.id)
    if (!b) {
      mergedEdges.push(remoteEdge)
      continue
    }
    if (!localEdges.has(remoteEdge.id) && !sameEdge(remoteEdge, b)) {
      mergedEdges.push(remoteEdge)
      conflicts.push(`edge:${remoteEdge.id}`)
    }
  }

  const viewport =
    stable(local.viewport) === stable(base.viewport)
      ? remote.viewport
      : local.viewport

  return {
    canvas: {
      ...local,
      viewport,
      nodes: mergedNodes,
      edges: mergedEdges
    },
    conflicts
  }
}

export function mergeCanvasChanges(
  base: CanvasData,
  local: CanvasData,
  remote: CanvasData
): CanvasMergeResult {
  const baseNodes = byId(base.nodes)
  const localNodes = byId(local.nodes)
  const remoteNodes = byId(remote.nodes)
  const conflicts: string[] = []

  const mergedNodes: Node[] = []
  const used = new Set<string>()

  for (const localNode of local.nodes) {
    const id = localNode.id
    used.add(id)
    const b = baseNodes.get(id)
    const l = localNode
    const r = remoteNodes.get(id)
    if (!b) {
      if (!r || sameNode(l, r)) mergedNodes.push(l)
      else {
        mergedNodes.push(l)
        conflicts.push(`node:${id}`)
      }
      continue
    }
    if (!l) {
      if (!r) continue
      // 本地删除、远端修改：保留远端并提示结构冲突
      mergedNodes.push(r)
      if (!sameNode(r, b)) conflicts.push(`node:${id}`)
      continue
    }
    if (!r) {
      // 远端删除；本地未改则接受删除，本地修改则保留本地并提示
      if (sameNode(l, b)) continue
      mergedNodes.push(l)
      conflicts.push(`node:${id}`)
      continue
    }
    if (sameNode(l, b)) mergedNodes.push(r)
    else if (sameNode(r, b) || sameNode(l, r)) mergedNodes.push(l)
    else {
      mergedNodes.push(l)
      conflicts.push(`node:${id}`)
    }
  }

  // 远端新增或本地删除后远端又修改的节点
  for (const remoteNode of remote.nodes) {
    if (used.has(remoteNode.id)) continue
    const b = baseNodes.get(remoteNode.id)
    if (!b) {
      mergedNodes.push(remoteNode)
      continue
    }
    if (!localNodes.has(remoteNode.id) && !sameNode(remoteNode, b)) {
      mergedNodes.push(remoteNode)
      conflicts.push(`node:${remoteNode.id}`)
    }
  }

  const baseEdges = byId(base.edges)
  const localEdges = byId(local.edges)
  const remoteEdges = byId(remote.edges)
  const mergedEdges: Edge[] = []
  const usedEdges = new Set<string>()

  for (const localEdge of local.edges) {
    const id = localEdge.id
    usedEdges.add(id)
    const b = baseEdges.get(id)
    const l = localEdge
    const r = remoteEdges.get(id)
    if (!b) {
      if (!r || sameEdge(l, r)) mergedEdges.push(l)
      else {
        mergedEdges.push(l)
        conflicts.push(`edge:${id}`)
      }
      continue
    }
    if (!r) {
      if (sameEdge(l, b)) continue
      mergedEdges.push(l)
      conflicts.push(`edge:${id}`)
      continue
    }
    if (sameEdge(l, b)) mergedEdges.push(r)
    else if (sameEdge(r, b) || sameEdge(l, r)) mergedEdges.push(l)
    else {
      mergedEdges.push(l)
      conflicts.push(`edge:${id}`)
    }
  }
  for (const remoteEdge of remote.edges) {
    if (usedEdges.has(remoteEdge.id)) continue
    const b = baseEdges.get(remoteEdge.id)
    if (!b) {
      mergedEdges.push(remoteEdge)
      continue
    }
    if (!localEdges.has(remoteEdge.id) && !sameEdge(remoteEdge, b)) {
      mergedEdges.push(remoteEdge)
      conflicts.push(`edge:${remoteEdge.id}`)
    }
  }

  const viewport =
    stable(local.viewport) === stable(base.viewport)
      ? remote.viewport
      : local.viewport

  return {
    canvas: {
      ...local,
      viewport,
      nodes: mergedNodes,
      edges: mergedEdges
    },
    conflicts
  }
}
