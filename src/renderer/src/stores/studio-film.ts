import {
  NODE_META,
  mediaFrameNodeSize,
  mediaFramePixels,
  type CineNodeData,
  type OutputRef
} from '@shared/canvas-schema'
import { sharedT } from '@shared/i18n'
import {
  isFilmNode,
  isStudioNode,
  nextId,
  nodeSize,
  overlaps,
  type CanvasNode,
  type CineEdge,
  type CineNode,
  type FilmNode,
  type StudioNode
} from './canvas-model'
import { clearEdgeReferences } from './edge-references'

export interface StudioFilmOutputOptions {
  upstreamAck?: string
  title?: string
  /** 仅测试/迁移使用：指定新创建成片节点的 id */
  filmNodeId?: string
}

export const STUDIO_FILM_EDGE_RELATION = 'studio-film' as const

/** 判断连线是否表示“剪辑室 → 成片视频节点”的产出关系 */
export function isStudioFilmEdge(edge: CineEdge): boolean {
  return edge.data?.relation === STUDIO_FILM_EDGE_RELATION
}

/** 判断节点是否是剪辑室的关联成片视频节点 */
export function isStudioFilmNode(node: CanvasNode): node is CineNode {
  return (
    node.type === 'cine' &&
    node.data.kind === 'video' &&
    typeof node.data.studioNodeId === 'string' &&
    node.data.studioNodeId.length > 0
  )
}

/** 按剪辑室的 filmNodeId 找有效成片视频节点（双向校验） */
export function getStudioFilmNode(
  nodes: CanvasNode[],
  studio: StudioNode
): CineNode | null {
  const id = studio.data.filmNodeId
  if (!id) return null
  const node = nodes.find((entry) => entry.id === id)
  if (!node || !isStudioFilmNode(node)) return null
  return node.data.studioNodeId === studio.id ? node : null
}

export function studioFilmOutputs(
  nodes: CanvasNode[],
  studio: StudioNode
): OutputRef[] {
  return getStudioFilmNode(nodes, studio)?.data.outputs ?? []
}

export function studioFilmHasOutput(
  nodes: CanvasNode[],
  studio: StudioNode
): boolean {
  return studioFilmOutputs(nodes, studio).length > 0
}

/** 查找剪辑室与成片节点之间的可见关系连线 */
export function getStudioFilmEdge(
  edges: CineEdge[],
  studio: StudioNode,
  filmNodeId?: string
): CineEdge | null {
  const targetId = filmNodeId ?? studio.data.filmNodeId
  if (targetId) {
    return (
      edges.find(
        (edge) =>
          isStudioFilmEdge(edge) &&
          edge.source === studio.id &&
          edge.target === targetId
      ) ?? null
    )
  }
  return (
    edges.find(
      (edge) => isStudioFilmEdge(edge) && edge.source === studio.id
    ) ?? null
  )
}

/**
 * 保证剪辑室与成片节点之间有且仅有一条关系连线。
 * 若两端已存在普通连线则复用该边 id 并补上 relation 标记；重复边会被清理。
 */
export function ensureStudioFilmEdge(
  edges: CineEdge[],
  studio: Pick<StudioNode, 'id'>,
  film: Pick<CineNode, 'id'>,
  options: { edgeId?: string } = {}
): CineEdge[] {
  const pairEdges = edges.filter(
    (edge) => edge.source === studio.id && edge.target === film.id
  )
  const kept = pairEdges.find(isStudioFilmEdge) ?? pairEdges[0] ?? null
  const keptId = kept?.id

  const result: CineEdge[] = []
  for (const edge of edges) {
    if (keptId && edge.id === keptId) {
      result.push({
        ...edge,
        source: studio.id,
        target: film.id,
        type: edge.type ?? 'flow',
        data: {
          ...(edge.data ?? {}),
          relation: STUDIO_FILM_EDGE_RELATION
        }
      })
      continue
    }
    if (edge.source === studio.id && edge.target === film.id) continue
    if (
      isStudioFilmEdge(edge) &&
      (edge.source === studio.id || edge.target === film.id)
    ) {
      continue
    }
    result.push(edge)
  }

  if (!kept) {
    result.push({
      id: options.edgeId ?? nextId('edge'),
      source: studio.id,
      target: film.id,
      type: 'flow',
      data: { relation: STUDIO_FILM_EDGE_RELATION }
    } as CineEdge)
  }

  return result
}

/** 删除关系连线后同步解除剪辑室与成片节点的关联字段 */
export function unlinkStudioFilmByEdges(
  nodes: CanvasNode[],
  removedEdges: CineEdge[]
): CanvasNode[] {
  const removed = removedEdges.filter(isStudioFilmEdge)
  if (removed.length === 0) return nodes
  const pairsByStudio = new Map<string, Set<string>>()
  const pairsByFilm = new Map<string, Set<string>>()
  for (const edge of removed) {
    const byStudio = pairsByStudio.get(edge.source) ?? new Set<string>()
    byStudio.add(edge.target)
    pairsByStudio.set(edge.source, byStudio)
    const byFilm = pairsByFilm.get(edge.target) ?? new Set<string>()
    byFilm.add(edge.source)
    pairsByFilm.set(edge.target, byFilm)
  }
  return nodes.map((node) => {
    if (isStudioNode(node)) {
      const targets = pairsByStudio.get(node.id)
      if (!targets || !node.data.filmNodeId || !targets.has(node.data.filmNodeId)) {
        return node
      }
      const { filmNodeId: _drop, ...rest } = node.data
      return {
        ...node,
        data: {
          ...rest,
          filmStatus:
            (node.data.clipCount ?? 0) > 0
              ? ('pending' as const)
              : ('empty' as const),
          upstreamAck: undefined
        }
      } as CanvasNode
    }
    if (isStudioFilmNode(node)) {
      const studios = pairsByFilm.get(node.id)
      if (!studios || !node.data.studioNodeId || !studios.has(node.data.studioNodeId)) {
        return node
      }
      const { studioNodeId: _drop, ...rest } = node.data
      return { ...node, data: rest } as CanvasNode
    }
    return node
  })
}

export interface BindStudioFilmResult {
  ok: boolean
  reason?: 'invalidTarget' | 'ownedByOtherStudio'
  nodes: CanvasNode[]
  edges: CineEdge[]
}

/**
 * 用户从剪辑室右侧 + 手动画线到视频节点：绑定该视频节点为成片节点。
 * 目标只能是普通视频节点；已属于其他剪辑室的节点拒绝绑定。
 */
export function bindStudioFilmTarget(
  nodes: CanvasNode[],
  edges: CineEdge[],
  studioNodeId: string,
  targetNodeId: string,
  options: { edgeId?: string } = {}
): BindStudioFilmResult | null {
  const studio = nodes.find(
    (node): node is StudioNode =>
      node.id === studioNodeId && isStudioNode(node)
  )
  if (!studio) return null
  const target = nodes.find((node) => node.id === targetNodeId)
  if (
    !target ||
    target.type !== 'cine' ||
    target.data.kind !== 'video' ||
    target.id === studio.id
  ) {
    return { ok: false, reason: 'invalidTarget', nodes, edges }
  }
  if (
    isStudioFilmNode(target) &&
    target.data.studioNodeId &&
    target.data.studioNodeId !== studio.id
  ) {
    return { ok: false, reason: 'ownedByOtherStudio', nodes, edges }
  }

  const targetCine = target as CineNode
  const hasTargetOutputs = (targetCine.data.outputs ?? []).length > 0
  const oldFilmId = studio.data.filmNodeId
  const nextNodes = nodes.map((node): CanvasNode => {
    if (node.id === target.id) {
      return {
        ...node,
        data: {
          ...node.data,
          studioNodeId: studio.id,
          assetOnly: true,
          mediaFrame: (node as CineNode).data.mediaFrame ?? 'standard',
          status: hasTargetOutputs
            ? ('done' as const)
            : (node as CineNode).data.status
        }
      } as CanvasNode
    }
    if (
      oldFilmId &&
      oldFilmId !== target.id &&
      node.id === oldFilmId &&
      isStudioFilmNode(node)
    ) {
      const { studioNodeId: _drop, ...rest } = node.data
      return { ...node, data: rest } as CanvasNode
    }
    if (node.id === studio.id && isStudioNode(node)) {
      return {
        ...node,
        data: {
          ...node.data,
          filmNodeId: target.id,
          filmStatus: hasTargetOutputs ? ('ready' as const) : ('pending' as const),
          upstreamAck: undefined
        }
      } as CanvasNode
    }
    return node
  })
  const nextTarget = nextNodes.find(
    (node): node is CineNode => node.id === target.id && node.type === 'cine'
  )!
  const nextEdges = ensureStudioFilmEdge(edges, studio, nextTarget, options)
  return { ok: true, nodes: nextNodes, edges: nextEdges }
}

export function studioFilmDefaultTitle(
  studio: StudioNode,
  override?: string
): string {
  return (
    override?.trim() ||
    sharedT(
      'canvas',
      'titles.film',
      { name: studio.data.title },
      `${studio.data.title} · 成片`
    )
  )
}

function filmNodeStyleForOutput(output: OutputRef | undefined): {
  width: number
  height: number
} {
  return mediaFrameNodeSize(
    output?.width,
    output?.height,
    mediaFramePixels('standard')
  )
}

/** 成片节点默认放在剪辑室右侧 80px；同父级内避让已有兄弟节点 */
export function findStudioFilmPosition(
  nodes: CanvasNode[],
  studio: StudioNode,
  filmWidth: number,
  filmHeight: number
): { x: number; y: number } {
  const studioSize = nodeSize(studio)
  const origin = {
    x: studio.position.x + studioSize.width + 80,
    y: studio.position.y
  }
  const siblings = nodes.filter(
    (node) => node.id !== studio.id && (node.parentId ?? null) === (studio.parentId ?? null)
  )
  let y = origin.y
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = { x: origin.x, y, width: filmWidth, height: filmHeight }
    const hit = siblings.find((node) => {
      const size = nodeSize(node)
      return overlaps(
        candidate,
        {
          x: node.position.x,
          y: node.position.y,
          width: size.width,
          height: size.height
        },
        24
      )
    })
    if (!hit) return { x: origin.x, y }
    y = hit.position.y + nodeSize(hit).height + 24
  }
  return { x: origin.x, y }
}

export function buildStudioFilmNode(
  studio: StudioNode,
  nodes: CanvasNode[],
  outputs: OutputRef[],
  selectedOutputId: string | undefined,
  options: { filmNodeId?: string; title?: string } = {}
): CineNode {
  const selected =
    outputs.find((item) => item.id === selectedOutputId) ?? outputs[0]
  const size = filmNodeStyleForOutput(selected)
  const position = findStudioFilmPosition(
    nodes,
    studio,
    size.width,
    size.height
  )
  const data: CineNodeData = {
    kind: 'video',
    title: studioFilmDefaultTitle(studio, options.title),
    status: outputs.length > 0 ? 'done' : 'idle',
    mediaFrame: 'standard',
    assetOnly: true,
    studioNodeId: studio.id,
    outputs,
    ...(selected ? { selectedOutputId: selected.id } : {}),
    templates: NODE_META.video.templates
  }

  return {
    id: options.filmNodeId ?? nextId('video'),
    type: 'cine',
    ...(studio.parentId ? { parentId: studio.parentId } : {}),
    position,
    selected: false,
    data,
    style: { width: size.width, height: size.height }
  }
}

/** 向成片视频节点追加一个版本（不截断旧版本），同时按新版本校准尺寸 */
export function appendStudioFilmVersion(
  film: CineNode,
  output: OutputRef
): CineNode {
  const outputs = [output, ...(film.data.outputs ?? [])]
  const size = filmNodeStyleForOutput(output)
  return {
    ...film,
    data: {
      ...film.data,
      kind: 'video',
      status: 'done',
      mediaFrame: film.data.mediaFrame ?? 'standard',
      outputs,
      selectedOutputId: output.id
    },
    style: { ...film.style, width: size.width, height: size.height }
  }
}

export interface ApplyStudioFilmResult {
  nodes: CanvasNode[]
  edges: CineEdge[]
  filmNodeId: string
  created: boolean
}

/**
 * 导出成功后的纯数据写回：首次创建右侧成片视频节点并连关系线，之后复用并向其追加版本。
 * 剪辑室节点的旧 outputs/selectedOutputId 字段不再写入（同时清理）。
 */
export function applyStudioFilmOutputToNodes(
  inputNodes: CanvasNode[],
  inputEdges: CineEdge[],
  studioNodeId: string,
  output: OutputRef,
  options: StudioFilmOutputOptions = {}
): ApplyStudioFilmResult | null {
  const nodes = inputNodes
  const edges = inputEdges
  const studio = nodes.find(
    (node): node is StudioNode =>
      node.id === studioNodeId && isStudioNode(node)
  )
  if (!studio) return null

  let film = getStudioFilmNode(nodes, studio)
  if (!film) {
    // 兼容字段缺失但有关系边的情况：优先复用关系边指向的视频节点
    const relationEdge = getStudioFilmEdge(edges, studio)
    if (relationEdge) {
      const target = nodes.find((node) => node.id === relationEdge.target)
      if (target && target.type === 'cine' && target.data.kind === 'video') {
        film = target
      }
    }
  }
  if (!film) {
    // 修复缺失的 filmNodeId：若存在 studioNodeId 指向当前剪辑室的成片节点则复用
    film =
      (nodes.find(
        (node): node is CineNode =>
          isStudioFilmNode(node) && node.data.studioNodeId === studio.id
      ) as CineNode | undefined) ?? null
  }

  let created = false
  let nextFilm: CineNode
  let nextNodes: CanvasNode[]

  if (film) {
    nextFilm = appendStudioFilmVersion(film, output)
    nextFilm = {
      ...nextFilm,
      data: { ...nextFilm.data, studioNodeId: studio.id, assetOnly: true }
    }
    nextNodes = nodes.map((node) => (node.id === film!.id ? nextFilm : node))
  } else {
    created = true
    nextFilm = buildStudioFilmNode(studio, nodes, [output], output.id, {
      filmNodeId: options.filmNodeId,
      title: options.title
    })
    nextFilm = {
      ...nextFilm,
      data: {
        ...nextFilm.data,
        status: 'done',
        selectedOutputId: output.id
      }
    }
    nextNodes = [...nodes, nextFilm]
  }

  const {
    outputs: _legacyOutputs,
    selectedOutputId: _legacySelected,
    ...studioRest
  } = studio.data
  const nextStudio: StudioNode = {
    ...studio,
    data: {
      ...studioRest,
      filmNodeId: nextFilm.id,
      filmStatus: 'ready',
      status: 'done',
      ...(options.upstreamAck ? { upstreamAck: options.upstreamAck } : {})
    }
  }

  nextNodes = nextNodes.map((node) =>
    node.id === studio.id ? nextStudio : node
  )
  const nextEdges = ensureStudioFilmEdge(edges, studio, nextFilm)

  return {
    nodes: nextNodes,
    edges: nextEdges,
    filmNodeId: nextFilm.id,
    created
  }
}

export function normalizeStudioFilmStatus(
  status: StudioNode['data']['filmStatus'],
  hasOutput: boolean
): StudioNode['data']['filmStatus'] {
  if (status === 'rendering') return hasOutput ? 'ready' : 'pending'
  if (status) return status
  return hasOutput ? 'ready' : 'pending'
}

export interface StudioFilmMigrationResult {
  nodes: CanvasNode[]
  edges: CineEdge[]
  groupIds: string[]
}

/**
 * 加载迁移：把旧剪辑室节点里的 outputs 搬到右侧成片视频节点，
 * 把旧 film 节点原地转换为关联成片视频节点，并重定向下游连线。
 * 幂等：已是新结构的画布再次调用不会重复创建节点或改边。
 */
export function migrateStudioFilmNodes(
  inputNodes: CanvasNode[],
  inputEdges: CineEdge[]
): StudioFilmMigrationResult {
  const studioById = new Map<string, StudioNode>()
  for (const node of inputNodes) {
    if (isStudioNode(node)) studioById.set(node.id, node)
  }

  // 旧 film 节点：每个剪辑室只认第一个关联 film
  const legacyFilmByStudio = new Map<string, FilmNode>()
  const legacyFilmStudio = new Map<string, string>()
  for (const node of inputNodes) {
    if (!isFilmNode(node)) continue
    const studioId = node.data.studioNodeId
    if (!studioId) continue
    const studio = studioById.get(studioId)
    if (!studio) continue
    if (legacyFilmByStudio.has(studioId)) continue
    legacyFilmByStudio.set(studioId, node)
    legacyFilmStudio.set(node.id, studioId)
  }

  const groupIds = new Set<string>()

  const outNodes: CanvasNode[] = []
  for (const node of inputNodes) {
    if (isFilmNode(node)) {
      const linkedStudioId = legacyFilmStudio.get(node.id)
      const outputs = node.data.outputs ?? []
      const selectedOutputId =
        node.data.selectedOutputId &&
        outputs.some((item) => item.id === node.data.selectedOutputId)
          ? node.data.selectedOutputId
          : outputs[0]?.id
      const selected =
        outputs.find((item) => item.id === selectedOutputId) ?? outputs[0]
      const size = filmNodeStyleForOutput(selected)
      const data: CineNodeData = {
        kind: 'video',
        title: node.data.title,
        status: outputs.length > 0 ? 'done' : 'idle',
        mediaFrame: 'standard',
        ...(linkedStudioId ? { assetOnly: true } : {}),
        outputs,
        ...(selectedOutputId ? { selectedOutputId } : {}),
        ...(linkedStudioId ? { studioNodeId: linkedStudioId } : {}),
        templates:
          node.data.templates && node.data.templates.length > 0
            ? node.data.templates
            : NODE_META.video.templates
      }
      outNodes.push({
        id: node.id,
        type: 'cine',
        ...(node.parentId ? { parentId: node.parentId } : {}),
        position: node.position,
        selected: node.selected,
        ...(node.zIndex !== undefined ? { zIndex: node.zIndex } : {}),
        ...(node.measured ? { measured: node.measured } : {}),
        ...(node.hidden !== undefined ? { hidden: node.hidden } : {}),
        data,
        style: { width: size.width, height: size.height }
      })
      if (linkedStudioId && node.parentId) groupIds.add(node.parentId)
      continue
    }

    if (!isStudioNode(node)) {
      outNodes.push(node)
      continue
    }

    const legacyFilm = legacyFilmByStudio.get(node.id)
    if (legacyFilm) {
      const filmOutputs = legacyFilm.data.outputs ?? []
      const {
        outputs: _legacyOutputs,
        selectedOutputId: _legacySelected,
        ...rest
      } = node.data
      const data: StudioNode['data'] = {
        ...rest,
        filmNodeId: legacyFilm.id,
        filmStatus: normalizeStudioFilmStatus(
          legacyFilm.data.filmStatus ?? node.data.filmStatus,
          filmOutputs.length > 0
        ),
        upstreamAck: node.data.upstreamAck ?? legacyFilm.data.upstreamAck
      }
      outNodes.push({ ...node, data })
      continue
    }

    const legacyOutputs = node.data.outputs ?? []
    if (legacyOutputs.length > 0) {
      const selectedOutputId =
        node.data.selectedOutputId &&
        legacyOutputs.some((item) => item.id === node.data.selectedOutputId)
          ? node.data.selectedOutputId
          : legacyOutputs[0]?.id
      const filmNode = buildStudioFilmNode(
        node,
        inputNodes,
        legacyOutputs,
        selectedOutputId,
        { filmNodeId: nextId('video') }
      )
      // 构造时 studio 仍在旧结构中，成片位置按当前画布节点计算
      outNodes.push(filmNode)
      if (node.parentId) groupIds.add(node.parentId)

      const {
        outputs: _legacyOutputs,
        selectedOutputId: _legacySelected,
        ...rest
      } = node.data
      const data: StudioNode['data'] = {
        ...rest,
        filmNodeId: filmNode.id,
        filmStatus: normalizeStudioFilmStatus(
          node.data.filmStatus,
          legacyOutputs.length > 0
        )
      }
      outNodes.push({ ...node, data })
      continue
    }

    // 无旧 outputs：清理旧字段，保留已有合法关联（下一步统一校验）
    const {
      outputs: _legacyOutputs,
      selectedOutputId: _legacySelected,
      ...rest
    } = node.data
    outNodes.push({
      ...node,
      data: {
        ...rest,
        filmStatus: normalizeStudioFilmStatus(node.data.filmStatus, false)
      }
    })
  }

  // 二次校验关联，修复悬空字段
  const finalNodes = outNodes.map((node): CanvasNode => {
    if (isStudioNode(node)) {
      const linked = node.data.filmNodeId
      if (linked) {
        const target = outNodes.find((entry) => entry.id === linked)
        if (
          !target ||
          !isStudioFilmNode(target) ||
          target.data.studioNodeId !== node.id
        ) {
          const { filmNodeId: _drop, ...rest } = node.data
          return { ...node, data: rest }
        }
        return node
      }
      const candidate = outNodes.find(
        (entry): entry is CineNode =>
          isStudioFilmNode(entry) && entry.data.studioNodeId === node.id
      )
      return candidate
        ? { ...node, data: { ...node.data, filmNodeId: candidate.id } }
        : node
    }
    if (node.type === 'cine' && node.data.studioNodeId) {
      const studio = outNodes.find(
        (entry): entry is StudioNode =>
          entry.id === node.data.studioNodeId && isStudioNode(entry)
      )
      if (!studio) {
        const { studioNodeId: _drop, ...rest } = node.data
        return { ...node, data: rest }
      }
    }
    return node
  })

  // 边重定向：旧的 studio → film 边保留并升级为关系边；studio 其它旧出边 → 成片节点；
  // 校验后的有效 studio↔film 关联如缺边则补一条关系边（幂等）。
  const studioIds = new Set(
    finalNodes.filter(isStudioNode).map((node) => node.id)
  )
  const filmByStudio = new Map<string, string>()
  for (const node of finalNodes) {
    if (isStudioNode(node) && node.data.filmNodeId) {
      filmByStudio.set(node.id, node.data.filmNodeId)
    }
  }
  const relationEdgeByStudio = new Map<string, string>()
  const removedEdges: CineEdge[] = []
  const keptEdges: CineEdge[] = []
  for (const edge of inputEdges) {
    if (studioIds.has(edge.source)) {
      const filmId = filmByStudio.get(edge.source)
      if (!filmId) {
        removedEdges.push(edge)
        continue
      }
      if (edge.target === filmId) {
        if (relationEdgeByStudio.has(edge.source)) {
          removedEdges.push(edge)
          continue
        }
        relationEdgeByStudio.set(edge.source, edge.id)
        keptEdges.push({
          ...edge,
          data: {
            ...(edge.data ?? {}),
            relation: STUDIO_FILM_EDGE_RELATION
          }
        })
        continue
      }
      keptEdges.push({ ...edge, source: filmId })
      continue
    }
    if (
      isStudioFilmEdge(edge) &&
      (studioIds.has(edge.source) ||
        finalNodes.some((node) => node.id === edge.target && isStudioFilmNode(node)))
    ) {
      // 无效/重复的关系边在后续 ensure 时清理
      removedEdges.push(edge)
      continue
    }
    keptEdges.push(edge)
  }
  let edges = keptEdges.filter((edge) => edge.source !== edge.target)
  for (const node of finalNodes) {
    if (!isStudioNode(node) || !node.data.filmNodeId) continue
    const film = finalNodes.find(
      (entry): entry is CineNode =>
        entry.id === node.data.filmNodeId && isStudioFilmNode(entry)
    )
    if (!film) continue
    const keepId = relationEdgeByStudio.get(node.id)
    const existing = keepId
      ? edges.find((edge) => edge.id === keepId)
      : undefined
    if (existing) {
      edges = edges.map((edge) =>
        edge.id === existing.id
          ? {
              ...edge,
              source: node.id,
              target: film.id,
              data: { ...(edge.data ?? {}), relation: STUDIO_FILM_EDGE_RELATION }
            }
          : edge
      )
      // 清理同一对端点的重复边与其它关系边
      edges = edges.filter(
        (edge) =>
          edge.id === existing.id ||
          !(
            (edge.source === node.id && edge.target === film.id) ||
            (isStudioFilmEdge(edge) &&
              (edge.source === node.id || edge.target === film.id))
          )
      )
    } else {
      edges = ensureStudioFilmEdge(edges, node, film)
    }
  }
  edges = edges.filter((edge) => edge.source !== edge.target)

  // 下游来源快照：sourceNodeId 从剪辑室改到成片节点
  const redirected = new Map<string, string>()
  for (const node of finalNodes) {
    if (isStudioNode(node) && node.data.filmNodeId) {
      redirected.set(node.id, node.data.filmNodeId)
    }
  }
  let nodesWithRefs = finalNodes.map((node) => {
    const sourceNodeId = (node.data as { sourceNodeId?: unknown }).sourceNodeId
    if (typeof sourceNodeId === 'string' && redirected.has(sourceNodeId)) {
      return {
        ...node,
        data: { ...node.data, sourceNodeId: redirected.get(sourceNodeId) }
      } as CanvasNode
    }
    return node
  })
  // 被移除边（无成片节点的 studio 下游边）清掉下游来源引用
  if (removedEdges.length > 0) {
    nodesWithRefs = clearEdgeReferences(nodesWithRefs, edges, removedEdges)
  }

  return {
    nodes: nodesWithRefs,
    edges,
    groupIds: [...groupIds]
  }
}
