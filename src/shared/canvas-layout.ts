/**
 * 画布自动布局：分层（Sugiyama 简化版）+ 重心排序 + 坐标分配。
 *
 * 纯函数，不依赖 DOM。输入顶层布局块和块间连线，输出位置映射。
 * 分组由调用方先折叠成单块；孤立节点和多个连通分量在此统一处理。
 */

export interface LayoutNodeInput {
  id: string
  width: number
  height: number
  x: number
  y: number
  /** 仅用于孤立节点分组展示 */
  kind?: string
}

export interface LayoutEdgeInput {
  source: string
  target: string
}

export interface LayoutOptions {
  layerGap: number
  nodeGap: number
  isolatedGap: number
  componentGap: number
  maxLayers: number
  maxRankIterations: number
  isolatedRowWidth: number
  componentRowWidth: number
  originX: number
  originY: number
  degradeThreshold: number
}

export interface LayoutResult {
  positions: Map<string, { x: number; y: number }>
  bounds: { width: number; height: number }
  degraded: boolean
}

const DEFAULTS: LayoutOptions = {
  layerGap: 80,
  nodeGap: 60,
  isolatedGap: 40,
  componentGap: 120,
  maxLayers: 60,
  maxRankIterations: 8,
  isolatedRowWidth: 1600,
  componentRowWidth: 2400,
  originX: 0,
  originY: 0,
  degradeThreshold: 1500
}

interface Item {
  id: string
  real: boolean
  width: number
  height: number
  x: number
  y: number
  kind?: string
}

interface Arc {
  from: string
  to: string
}

interface ComponentLayout {
  positions: Map<string, { x: number; y: number }>
  width: number
  height: number
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

function centerOf(item: Item, y: number): number {
  return y + item.height / 2
}

/** DFS 去环：把回边反向，返回无环边集。 */
function breakCycles(ids: Set<string>, edges: Arc[]): Arc[] {
  const out = new Map<string, string[]>()
  for (const id of ids) out.set(id, [])
  for (const edge of edges) push(out, edge.from, edge.to)

  const state = new Map<string, 0 | 1 | 2>()
  const seen = new Set<string>()
  const result: Arc[] = []

  const visit = (start: string): void => {
    const stack: Array<{ id: string; index: number }> = [
      { id: start, index: 0 }
    ]
    state.set(start, 1)

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]
      const targets = out.get(frame.id) ?? []

      if (frame.index >= targets.length) {
        state.set(frame.id, 2)
        stack.pop()
        continue
      }

      const to = targets[frame.index]
      frame.index += 1
      const key = `${frame.id}\u0000${to}`
      if (seen.has(key)) continue
      seen.add(key)

      const targetState = state.get(to) ?? 0
      if (targetState === 1) {
        result.push({ from: to, to: frame.id })
        continue
      }

      result.push({ from: frame.id, to })
      if (targetState === 0) {
        state.set(to, 1)
        stack.push({ id: to, index: 0 })
      }
    }
  }

  for (const id of ids) {
    if ((state.get(id) ?? 0) === 0) visit(id)
  }

  const unique = new Map<string, Arc>()
  for (const edge of result) {
    unique.set(`${edge.from}\u0000${edge.to}`, edge)
  }
  return [...unique.values()]
}

/** 最长路径分层；环已断开，Kahn 处理不了时剩余节点落在 0 层。 */
function assignLevels(ids: Set<string>, edges: Arc[]): Map<string, number> {
  const inDegree = new Map<string, number>()
  const out = new Map<string, string[]>()
  for (const id of ids) {
    inDegree.set(id, 0)
    out.set(id, [])
  }
  for (const edge of edges) {
    if (!ids.has(edge.from) || !ids.has(edge.to)) continue
    out.get(edge.from)?.push(edge.to)
    inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1)
  }

  const levels = new Map<string, number>()
  const queue: string[] = []
  for (const id of ids) {
    if ((inDegree.get(id) ?? 0) === 0) {
      levels.set(id, 0)
      queue.push(id)
    }
  }

  let head = 0
  while (head < queue.length) {
    const id = queue[head]
    head += 1
    for (const next of out.get(id) ?? []) {
      levels.set(next, Math.max(levels.get(next) ?? 0, (levels.get(id) ?? 0) + 1))
      inDegree.set(next, (inDegree.get(next) ?? 1) - 1)
      if ((inDegree.get(next) ?? 0) === 0) queue.push(next)
    }
  }

  for (const id of ids) {
    if (!levels.has(id)) levels.set(id, 0)
  }
  return levels
}

/** 折叠超过上限的层，避免超长图把画布拉成一条线。 */
function clampLevels(levels: Map<string, number>, maxLayers: number): void {
  for (const [id, level] of levels) {
    if (level >= maxLayers) levels.set(id, maxLayers - 1)
  }
}

/** 跨层边拆成逐层虚拟节点，保证每条弧只跨一层。 */
function buildItems(
  ids: Set<string>,
  nodes: Map<string, LayoutNodeInput>,
  edges: Arc[],
  levels: Map<string, number>
): { items: Map<string, Item>; arcs: Arc[] } {
  const items = new Map<string, Item>()
  for (const id of ids) {
    const node = nodes.get(id)
    if (!node) continue
    items.set(id, {
      id,
      real: true,
      width: node.width,
      height: node.height,
      x: node.x,
      y: node.y,
      kind: node.kind
    })
  }

  const arcs: Arc[] = []
  for (const edge of edges) {
    const fromLevel = levels.get(edge.from)
    const toLevel = levels.get(edge.to)
    if (fromLevel === undefined || toLevel === undefined) continue
    if (fromLevel >= toLevel) continue

    let previous = edge.from
    for (let level = fromLevel + 1; level < toLevel; level += 1) {
      const virtualId = `__virtual__${edge.from}__${edge.to}__${level}`
      items.set(virtualId, {
        id: virtualId,
        real: false,
        width: 0,
        height: 0,
        x: 0,
        y: 0
      })
      arcs.push({ from: previous, to: virtualId })
      previous = virtualId
    }
    arcs.push({ from: previous, to: edge.to })
  }
  return { items, arcs }
}

function buildLayers(items: Map<string, Item>, levels: Map<string, number>): string[][] {
  const maxLevel = Math.max(0, ...levels.values())
  const layers: string[][] = Array.from({ length: maxLevel + 1 }, () => [])
  for (const item of items.values()) {
    const level = Math.min(levels.get(item.id) ?? 0, maxLevel)
    layers[level].push(item.id)
  }

  for (const layer of layers) {
    layer.sort((a, b) => {
      const itemA = items.get(a) as Item
      const itemB = items.get(b) as Item
      if (itemA.y !== itemB.y) return itemA.y - itemB.y
      if (itemA.x !== itemB.x) return itemA.x - itemB.x
      return a.localeCompare(b)
    })
  }
  return layers
}

function sortLayerByNeighbors(
  layers: string[][],
  layerIndex: number,
  reference: Map<string, number>
): void {
  const layer = layers[layerIndex]
  layer.sort((a, b) => {
    const av = reference.get(a)
    const bv = reference.get(b)
    if (av === undefined && bv === undefined) return 0
    if (av === undefined) return 1
    if (bv === undefined) return -1
    return av - bv
  })
}

function buildAdjacency(arcs: Arc[]): {
  incoming: Map<string, string[]>
  outgoing: Map<string, string[]>
} {
  const incoming = new Map<string, string[]>()
  const outgoing = new Map<string, string[]>()
  for (const arc of arcs) {
    push(incoming, arc.to, arc.from)
    push(outgoing, arc.from, arc.to)
  }
  return { incoming, outgoing }
}

function countCrossings(layers: string[][], arcs: Arc[]): number {
  const layerOf = new Map<string, number>()
  const indexOf = new Map<string, number>()
  layers.forEach((layer, layerIndex) => {
    layer.forEach((id, index) => {
      layerOf.set(id, layerIndex)
      indexOf.set(id, index)
    })
  })

  let count = 0
  for (let layerIndex = 0; layerIndex < layers.length - 1; layerIndex += 1) {
    const edges: Array<[number, number]> = []
    for (const arc of arcs) {
      if (layerOf.get(arc.from) !== layerIndex) continue
      if (layerOf.get(arc.to) !== layerIndex + 1) continue
      edges.push([indexOf.get(arc.from) as number, indexOf.get(arc.to) as number])
    }
    for (let i = 0; i < edges.length; i += 1) {
      for (let j = i + 1; j < edges.length; j += 1) {
        const [a1, b1] = edges[i]
        const [a2, b2] = edges[j]
        if ((a1 - a2) * (b1 - b2) < 0) count += 1
      }
    }
  }
  return count
}

function edgeSpan(layers: string[][], arcs: Arc[]): number {
  const index = new Map<string, number>()
  for (const layer of layers) {
    layer.forEach((id, position) => index.set(id, position))
  }
  let total = 0
  for (const arc of arcs) {
    const from = index.get(arc.from)
    const to = index.get(arc.to)
    if (from === undefined || to === undefined) continue
    total += Math.abs(from - to)
  }
  return total
}

/** 交叉数相同时，用相邻交换缩短边总长度，减少共享上游的长边。 */
function optimizeEdgeSpan(layers: string[][], arcs: Arc[], rounds: number): void {
  for (let round = 0; round < rounds; round += 1) {
    let improved = false
    for (const layer of layers) {
      for (let index = 0; index + 1 < layer.length; index += 1) {
        const before = edgeSpan(layers, arcs)
        const current = layer[index]
        layer[index] = layer[index + 1]
        layer[index + 1] = current
        const after = edgeSpan(layers, arcs)
        if (after < before) {
          improved = true
        } else {
          layer[index + 1] = layer[index]
          layer[index] = current
        }
      }
    }
    if (!improved) break
  }
}

function orderLayers(
  layers: string[][],
  arcs: Arc[],
  iterations: number,
  trackCrossings: boolean
): string[][] {
  if (iterations <= 0) return layers
  let best = layers.map((layer) => layer.slice())
  let bestCrossings = trackCrossings ? countCrossings(best, arcs) : Infinity

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    for (let layerIndex = 1; layerIndex < layers.length; layerIndex += 1) {
      const reference = new Map<string, number>()
      const previous = layers[layerIndex - 1]
      previous.forEach((id, index) => reference.set(id, index))
      sortLayerByNeighbors(layers, layerIndex, reference)
    }

    for (let layerIndex = layers.length - 2; layerIndex >= 0; layerIndex -= 1) {
      const reference = new Map<string, number>()
      const next = layers[layerIndex + 1]
      next.forEach((id, index) => reference.set(id, index))
      sortLayerByNeighbors(layers, layerIndex, reference)
    }

    if (!trackCrossings) continue
    const crossings = countCrossings(layers, arcs)
    if (crossings < bestCrossings) {
      bestCrossings = crossings
      best = layers.map((layer) => layer.slice())
    }
  }

  if (trackCrossings) optimizeEdgeSpan(best, arcs, 2)
  return best
}

function layerHeight(layer: string[], items: Map<string, Item>, gap: number): number {
  let height = 0
  layer.forEach((id, index) => {
    height += (items.get(id) as Item).height
    if (index < layer.length - 1) height += gap
  })
  return height
}

function applyOrderedY(
  layer: string[],
  items: Map<string, Item>,
  y: Map<string, number>,
  target: Map<string, number>,
  gap: number
): void {
  let previousBottom: number | null = null
  for (const id of layer) {
    const item = items.get(id) as Item
    let next = target.get(id) ?? y.get(id) ?? 0
    if (previousBottom !== null) {
      next = Math.max(next, previousBottom + gap)
    }
    y.set(id, next)
    previousBottom = next + item.height
  }
}

function positionComponent(
  layers: string[][],
  items: Map<string, Item>,
  arcs: Arc[],
  nodeGap: number,
  layerGap: number
): ComponentLayout {
  const { incoming, outgoing } = buildAdjacency(arcs)
  const layerWidths = layers.map((layer) =>
    Math.max(0, ...layer.map((id) => (items.get(id) as Item).width))
  )
  const layerXs: number[] = []
  let cursorX = 0
  for (const width of layerWidths) {
    layerXs.push(cursorX)
    cursorX += width + layerGap
  }

  const y = new Map<string, number>()
  for (const layer of layers) {
    let cursor = 0
    for (const id of layer) {
      const item = items.get(id) as Item
      y.set(id, cursor)
      cursor += item.height + nodeGap
    }
  }

  for (let round = 0; round < 2; round += 1) {
    for (let layerIndex = 1; layerIndex < layers.length; layerIndex += 1) {
      const target = new Map<string, number>()
      for (const id of layers[layerIndex]) {
        const parents = incoming.get(id) ?? []
        if (parents.length === 0) continue
        const center =
          parents.reduce(
            (sum, parent) => sum + centerOf(items.get(parent) as Item, y.get(parent) ?? 0),
            0
          ) / parents.length
        target.set(id, center - (items.get(id) as Item).height / 2)
      }
      applyOrderedY(layers[layerIndex], items, y, target, nodeGap)
    }

    for (let layerIndex = layers.length - 2; layerIndex >= 0; layerIndex -= 1) {
      const target = new Map<string, number>()
      for (const id of layers[layerIndex]) {
        const children = outgoing.get(id) ?? []
        if (children.length === 0) continue
        const center =
          children.reduce(
            (sum, child) => sum + centerOf(items.get(child) as Item, y.get(child) ?? 0),
            0
          ) / children.length
        target.set(id, center - (items.get(id) as Item).height / 2)
      }
      applyOrderedY(layers[layerIndex], items, y, target, nodeGap)
    }
  }

  for (const layer of layers) {
    const minY = Math.min(...layer.map((id) => y.get(id) ?? 0))
    if (minY !== 0) {
      for (const id of layer) y.set(id, (y.get(id) ?? 0) - minY)
    }
  }

  const heights = layers.map((layer) => layerHeight(layer, items, nodeGap))
  const maxHeight = Math.max(0, ...heights)
  const positions = new Map<string, { x: number; y: number }>()

  let width = 0
  layers.forEach((layer, layerIndex) => {
    const layerWidth = layerWidths[layerIndex]
    const offsetY = (maxHeight - heights[layerIndex]) / 2
    width = Math.max(width, layerXs[layerIndex] + layerWidth)
    for (const id of layer) {
      const item = items.get(id) as Item
      if (!item.real) continue
      positions.set(id, {
        x: layerXs[layerIndex] + (layerWidth - item.width) / 2,
        y: (y.get(id) ?? 0) + offsetY
      })
    }
  })

  return { positions, width, height: maxHeight }
}

function layoutComponent(
  ids: Set<string>,
  nodes: Map<string, LayoutNodeInput>,
  edges: LayoutEdgeInput[],
  options: LayoutOptions,
  degraded: boolean
): ComponentLayout {
  const localEdges = edges.filter(
    (edge) => ids.has(edge.source) && ids.has(edge.target)
  )
  const acyclic = breakCycles(
    ids,
    localEdges.map((edge) => ({ from: edge.source, to: edge.target }))
  )
  const levels = assignLevels(ids, acyclic)
  clampLevels(levels, options.maxLayers)

  if (degraded) {
    const layers = buildLayers(
      new Map(
        [...ids].map((id) => {
          const node = nodes.get(id) as LayoutNodeInput
          return [
            id,
            {
              id,
              real: true,
              width: node.width,
              height: node.height,
              x: node.x,
              y: node.y,
              kind: node.kind
            }
          ]
        })
      ),
      levels
    )
    const layerWidths = layers.map((layer) =>
      Math.max(0, ...layer.map((id) => (nodes.get(id) as LayoutNodeInput).width))
    )
    const positions = new Map<string, { x: number; y: number }>()
    let x = 0
    let width = 0
    let maxHeight = 0
    layers.forEach((layer, layerIndex) => {
      let y = 0
      for (const id of layer) {
        const node = nodes.get(id) as LayoutNodeInput
        positions.set(id, { x, y })
        y += node.height + options.nodeGap
      }
      width = Math.max(width, x + layerWidths[layerIndex])
      maxHeight = Math.max(maxHeight, y - options.nodeGap)
      x += layerWidths[layerIndex] + options.layerGap
    })
    return { positions, width, height: maxHeight }
  }

  const { items, arcs } = buildItems(ids, nodes, acyclic, levels)
  const layers = buildLayers(items, levels)
  const iterations =
    ids.size <= 300
      ? Math.min(8, options.maxRankIterations)
      : ids.size <= 1000
        ? 4
        : 2
  const trackCrossings = ids.size <= 300
  const ordered = orderLayers(layers, arcs, iterations, trackCrossings)
  return positionComponent(
    ordered,
    items,
    arcs,
    options.nodeGap,
    options.layerGap
  )
}

function findComponents(
  nodes: LayoutNodeInput[],
  edges: LayoutEdgeInput[]
): string[][] {
  const adjacency = new Map<string, string[]>()
  const ids = new Set(nodes.map((node) => node.id))
  for (const id of ids) adjacency.set(id, [])
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue
    adjacency.get(edge.source)?.push(edge.target)
    adjacency.get(edge.target)?.push(edge.source)
  }

  const visited = new Set<string>()
  const components: string[][] = []
  for (const id of ids) {
    if (visited.has(id)) continue
    const component: string[] = []
    const stack = [id]
    visited.add(id)
    while (stack.length > 0) {
      const current = stack.pop() as string
      component.push(current)
      for (const next of adjacency.get(current) ?? []) {
        if (visited.has(next)) continue
        visited.add(next)
        stack.push(next)
      }
    }
    components.push(component)
  }
  return components
}

/** 孤立节点：按类型分组，逐行填充。 */
function layoutIsolated(
  nodes: LayoutNodeInput[],
  gap: number,
  rowWidth: number
): ComponentLayout {
  const sorted = [...nodes].sort((a, b) => {
    const kindA = a.kind ?? ''
    const kindB = b.kind ?? ''
    if (kindA !== kindB) return kindA.localeCompare(kindB)
    if (a.y !== b.y) return a.y - b.y
    return a.x - b.x
  })

  const positions = new Map<string, { x: number; y: number }>()
  let x = 0
  let y = 0
  let rowHeight = 0
  let width = 0

  for (const node of sorted) {
    if (x > 0 && x + node.width > rowWidth) {
      x = 0
      y += rowHeight + gap
      rowHeight = 0
    }
    positions.set(node.id, { x, y })
    width = Math.max(width, x + node.width)
    rowHeight = Math.max(rowHeight, node.height)
    x += node.width + gap
  }

  return { positions, width, height: y + rowHeight }
}

export function layoutCanvasGraph(
  nodes: LayoutNodeInput[],
  edges: LayoutEdgeInput[],
  options: Partial<LayoutOptions> = {}
): LayoutResult {
  const config = { ...DEFAULTS, ...options }
  const nodeMap = new Map(nodes.map((node) => [node.id, node]))
  const validEdges = edges.filter(
    (edge) =>
      edge.source !== edge.target &&
      nodeMap.has(edge.source) &&
      nodeMap.has(edge.target)
  )

  const degree = new Set<string>()
  for (const edge of validEdges) {
    degree.add(edge.source)
    degree.add(edge.target)
  }

  const connected = nodes.filter((node) => degree.has(node.id))
  const isolated = nodes.filter((node) => !degree.has(node.id))
  const degraded = nodes.length > config.degradeThreshold

  const components = findComponents(connected, validEdges)
  const componentLayouts = components.map((componentIds) =>
    layoutComponent(
      new Set(componentIds),
      nodeMap,
      validEdges,
      config,
      degraded
    )
  )

  const positions = new Map<string, { x: number; y: number }>()
  let cursorX = 0
  let cursorY = 0
  let rowHeight = 0
  let width = 0
  let height = 0

  for (const layout of componentLayouts) {
    if (
      cursorX > 0 &&
      cursorX + layout.width > config.componentRowWidth
    ) {
      cursorX = 0
      cursorY += rowHeight + config.componentGap
      rowHeight = 0
    }
    for (const [id, position] of layout.positions) {
      positions.set(id, {
        x: position.x + cursorX,
        y: position.y + cursorY
      })
    }
    width = Math.max(width, cursorX + layout.width)
    height = Math.max(height, cursorY + layout.height)
    rowHeight = Math.max(rowHeight, layout.height)
    cursorX += layout.width + config.componentGap
  }

  if (isolated.length > 0) {
    const isolatedLayout = layoutIsolated(
      isolated,
      config.isolatedGap,
      config.isolatedRowWidth
    )
    const isolatedY = height > 0 ? height + config.componentGap : 0
    for (const [id, position] of isolatedLayout.positions) {
      positions.set(id, { x: position.x, y: position.y + isolatedY })
    }
    width = Math.max(width, isolatedLayout.width)
    height = isolatedY + isolatedLayout.height
  }

  const finalPositions = new Map<string, { x: number; y: number }>()
  for (const [id, position] of positions) {
    finalPositions.set(id, {
      x: position.x + config.originX,
      y: position.y + config.originY
    })
  }

  return {
    positions: finalPositions,
    bounds: { width, height },
    degraded
  }
}
