import {
  addEdge,
  EdgeChangeset,
  NodeChangeset,
  type EdgeChange,
  type NodeChange
} from '@xyflow/react'
import { sharedT } from '@shared/i18n'
import {
  NODE_META,
  TITLE_HEIGHT,
  mediaFrameNodeSize,
  mediaFramePixels,
  type MediaFramePreset,
  type OutputRef
} from '@shared/canvas-schema'
import { VIDEO_OPERATIONS } from '@shared/operation-schema'
import { applyCanvasBatch } from '@shared/canvas-commands'
import { isResultOutputOp } from '@shared/node-operation-specs'
import { clearEdgeReferences } from '../../edge-references'
import { markNodeJustCreated, pulseNodeCard } from '../../../canvas/node-motion'
import {
  composeLayerGroup,
  resolveLayerGroup,
  trimLayerOutputs
} from '../../../canvas/nodes/layer-compose'
import {
  externalWrite,
  commandTurns,
  isGroupNode,
  isStudioNode,
  isStageNode,
  isFilmNode,
  isVideoOpNode,
  nodeSize,
  nextId,
  absolutePosition,
  type CineNode,
  type StudioNode,
  type StageNode,
  type FilmNode,
  type VideoOpNode,
  type CanvasNode,
  type CineEdge
} from '../../canvas-model'

import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../../canvas'
import i18n from '../../../i18n'

const ft = i18n.getFixedT(null, 'common') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 远端删除与本地聚焦编辑同节点时的宽限定时器（到期真正移除）。 */
const pendingRemoteRemovals = new Map<string, ReturnType<typeof setTimeout>>()

/** 深合并补丁：普通对象递归合并，数组整值替换，null 表示删除该键。 */
function mergeDataPatch(
  target: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...target }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete out[key]
      continue
    }
    if (isPlainRecord(value) && isPlainRecord(out[key])) {
      out[key] = mergeDataPatch(out[key] as Record<string, unknown>, value)
      continue
    }
    out[key] = value
  }
  return out
}

type GraphSlice = Pick<
  CanvasStore,
  | 'loadCanvas'
  | 'onNodesChange'
  | 'onEdgesChange'
  | 'removeEdges'
  | 'onConnect'
  | 'addNode'
  | 'addStudioNode'
  | 'addStageNode'
  | 'addVideoOpNode'
  | 'patchStudioNode'
  | 'patchStageNode'
  | 'patchVideoOpNode'
  | 'applyOutput'
  | 'mergeLayerGroup'
  | 'updateOutputLayer'
  | 'patchNodeData'
  | 'applyCommands'
  | 'applyRemoteOp'
  | 'endCommandTurn'
  | 'beginToolTurn'
  | 'endToolTurn'
  | 'resizeNode'
  | 'removeNode'
  | 'clearSelection'
>

const isNodeChangeset = (
  input: NodeChangeset<CanvasNode> | NodeChange<CanvasNode>[]
): input is NodeChangeset<CanvasNode> =>
  typeof (input as NodeChangeset<CanvasNode>).applyTo === 'function'

const isEdgeChangeset = (
  input: EdgeChangeset<CineEdge> | EdgeChange<CineEdge>[]
): input is EdgeChangeset<CineEdge> =>
  typeof (input as EdgeChangeset<CineEdge>).applyTo === 'function'

export const createGraphSlice: StateCreator<CanvasStore, [], [], GraphSlice> = (
  set,
  get
) => ({
  loadCanvas: (nodes, edges, viewport) => {
    const groupIds = new Set<string>()

    // ===== 旧项目迁移：独立成片节点合并回剪辑室节点 =====
    const filmToStudio = new Map<string, string>()
    for (const node of nodes) {
      if (!isFilmNode(node)) continue
      const studioId = node.data.studioNodeId
      if (!studioId) continue
      const studio = nodes.find(
        (entry) => entry.id === studioId && isStudioNode(entry)
      )
      if (!studio || !isStudioNode(studio)) continue
      filmToStudio.set(node.id, studioId)
    }

    const mergedNodes = nodes
      .map((node): CanvasNode | null => {
        if (isFilmNode(node)) {
          const studioId = filmToStudio.get(node.id)
          if (studioId) return null

          // 找不到剪辑室的孤儿成片：降级为普通视频素材，避免数据丢失
          const outputs = node.data.outputs ?? []
          return {
            id: node.id,
            type: 'cine',
            parentId: node.parentId,
            position: node.position,
            selected: node.selected,
            zIndex: node.zIndex,
            measured: node.measured,
            data: {
              kind: 'video',
              title: node.data.title,
              status: outputs.length > 0 ? 'done' : 'idle',
              outputs,
              selectedOutputId: node.data.selectedOutputId,
              templates: NODE_META.video.templates
            },
            style: node.style
          }
        }

        if (!isStudioNode(node)) return node

        const film = nodes.find(
          (entry): entry is FilmNode =>
            isFilmNode(entry) && filmToStudio.get(entry.id) === node.id
        )
        if (!film) {
          const outputs = node.data.outputs ?? []
          const filmStatus =
            node.data.filmStatus === 'rendering'
              ? outputs.length > 0
                ? 'ready'
                : 'pending'
              : (node.data.filmStatus ??
                (outputs.length > 0 ? 'ready' : 'pending'))
          return {
            ...node,
            data: {
              ...node.data,
              filmStatus
            }
          }
        }

        const outputs = film.data.outputs ?? []
        const filmStatus =
          film.data.filmStatus === 'rendering'
            ? outputs.length > 0
              ? 'ready'
              : 'pending'
            : (film.data.filmStatus ??
              (outputs.length > 0 ? 'ready' : 'pending'))

        return {
          ...node,
          data: {
            ...node.data,
            filmNodeId: undefined,
            filmStatus,
            outputs,
            selectedOutputId: film.data.selectedOutputId,
            upstreamAck: film.data.upstreamAck
          }
        }
      })
      .filter((node): node is CanvasNode => node !== null)

    const mergedEdges = edges
      .filter((edge) => {
        const studioId = filmToStudio.get(edge.target)
        return !(studioId && edge.source === studioId)
      })
      .map((edge) => {
        const studioId = filmToStudio.get(edge.source)
        return studioId ? { ...edge, source: studioId } : edge
      })
      .filter((edge) => edge.source !== edge.target)

    const migrated = mergedNodes.map((node) => {
      if (isGroupNode(node)) return node
      if (isStudioNode(node)) {
        const width = Number(node.style?.width ?? 0)
        if (width === NODE_META.studio.width) return node
        return {
          ...node,
          style: {
            ...node.style,
            width: NODE_META.studio.width,
            height: NODE_META.studio.height + TITLE_HEIGHT
          }
        }
      }
      if (node.type === 'video-op') {
        const width = Number(node.style?.width ?? 0)
        if (width !== 420) return node
        return {
          ...node,
          style: { ...node.style, width: NODE_META['video-op'].width }
        }
      }
      if (node.type !== 'cine') return node
      if (
        (node.data.stemTaskId || node.data.stemMode) &&
        (node.data.status === 'running' || node.data.status === 'queued')
      ) {
        return {
          ...node,
          data: {
            ...node.data,
            status: 'error' as const,
            error: '任务已中断，请重试',
            progress: undefined,
            stemTaskId: undefined,
            stemQueuePosition: undefined
          }
        }
      }
      if (node.data.kind === 'study') {
        const height = Number(node.style?.height ?? 0)
        if (height === 368 || height === 308) {
          return {
            ...node,
            style: {
              ...node.style,
              height: NODE_META.study.height + TITLE_HEIGHT
            }
          }
        }
        return node
      }
      if (node.data.kind === 'audio') {
        const width = Number(node.style?.width ?? 0)
        const height = Number(node.style?.height ?? 0)
        // 旧默认尺寸是 348×220（部分版本含标题为 348×248）；只迁移旧默认，
        // 用户手动调整过的尺寸保持不变。
        if (width === 348 && (height === 220 || height === 248)) {
          if (node.parentId) groupIds.add(node.parentId)
          return {
            ...node,
            style: {
              ...node.style,
              width: NODE_META.audio.width,
              height: NODE_META.audio.height + TITLE_HEIGHT
            }
          }
        }
        return node
      }

      if (node.data.kind !== 'image' && node.data.kind !== 'video') return node

      const width = Math.round(Number(node.style?.width ?? 0))
      const output =
        node.data.outputs?.find(
          (item) => item.id === node.data.selectedOutputId && item.width
        ) ?? node.data.outputs?.find((item) => item.width && item.height)
      const legacyCompactWidths = new Set([200, 220, 240, 260, 320])
      const compact =
        node.data.mediaFrame === 'compact' ||
        (!node.data.mediaFrame &&
          (Boolean(node.parentId) ||
            Boolean(node.data.studyRef) ||
            output?.model?.startsWith('逐帧拉片') === true ||
            output?.model?.startsWith('剪辑室素材') === true ||
            legacyCompactWidths.has(width)))
      const frame: MediaFramePreset = compact ? 'compact' : 'standard'
      const size = mediaFrameNodeSize(
        output?.width,
        output?.height,
        mediaFramePixels(frame)
      )

      if (node.parentId) groupIds.add(node.parentId)

      return {
        ...node,
        data: {
          ...node.data,
          mediaFrame: frame
        },
        style: {
          ...node.style,
          width: size.width,
          height: size.height
        }
      }
    })

    set({
      nodes: migrated,
      edges: mergedEdges,
      viewport,
      hydrated: true,
      past: [],
      future: [],
      clipboard: null
    })

    for (const groupId of groupIds) {
      get().syncGroupBounds(groupId)
    }
  },
  onNodesChange: (input) => {
    const changes = isNodeChangeset(input) ? input : new NodeChangeset(input)

    if (changes.getByType('remove').length > 0) {
      get().pushHistory()
    }

    const boxSelecting = get().boxSelecting
    const effective = boxSelecting
      ? new NodeChangeset(
          changes
            .toArray()
            .map((change) =>
              change.type === 'select' &&
              change.selected &&
              get().nodes.some(
                (node) => node.id === change.id && isGroupNode(node)
              )
                ? { ...change, selected: false }
                : change
            )
        )
      : changes

    const nodes = effective.applyTo(get().nodes)
    const removed = changes.getByType('remove').map((change) => change.id)

    let edges = get().edges
    if (removed.length > 0) {
      edges = edges.filter(
        (edge) =>
          !removed.includes(edge.source) && !removed.includes(edge.target)
      )
    }

    set({ nodes, edges })
  },
  onEdgesChange: (input) => {
    const changes = isEdgeChangeset(input) ? input : new EdgeChangeset(input)

    const removedIds = new Set(
      changes.getByType('remove').map((change) => change.id)
    )
    if (removedIds.size === 0) {
      set({ edges: changes.applyTo(get().edges) })
      return
    }

    const removedEdges = get().edges.filter((edge) => removedIds.has(edge.id))
    const edges = changes.applyTo(get().edges)
    set({
      edges,
      nodes: clearEdgeReferences(get().nodes, edges, removedEdges)
    })
  },
  removeEdges: (edgeIds, turnId) => {
    if (edgeIds.length === 0) return 0
    const ids = new Set(edgeIds)
    const removedEdges = get().edges.filter((edge) => ids.has(edge.id))
    if (removedEdges.length === 0) return 0

    if (!turnId || !commandTurns.has(turnId)) {
      get().pushHistory()
      if (turnId) commandTurns.add(turnId)
    }

    const edges = get().edges.filter((edge) => !ids.has(edge.id))
    set({
      edges,
      nodes: clearEdgeReferences(get().nodes, edges, removedEdges)
    })

    return removedEdges.length
  },
  onConnect: (connection) => {
    if (!connection.source || !connection.target) return
    if (connection.source === connection.target) return

    const exists = get().edges.some(
      (edge) =>
        edge.source === connection.source && edge.target === connection.target
    )
    if (exists) return

    get().pushHistory()

    set({
      edges: addEdge(
        {
          id: nextId('edge'),
          source: connection.source,
          target: connection.target,
          type: 'flow',
          data: { role: 'auto' }
        },
        get().edges
      )
    })
    pulseNodeCard(connection.target)
  },
  addNode: (kind, position) => {
    get().pushHistory()

    const meta = NODE_META[kind]
    const sameKind = get().nodes.filter(
      (node) => node.data.kind === kind
    ).length
    const id = nextId(kind)
    markNodeJustCreated(id)

    const node: CineNode = {
      id,
      type: 'cine',
      position,
      selected: true,
      data: {
        kind,
        title: sharedT(
          'canvas',
          'titles.node',
          {
            kind: sharedT('canvas-menu', meta.labelKey, undefined, meta.label),
            index: sameKind + 1
          },
          `${meta.label}节点 ${sameKind + 1}`
        ),
        status: 'idle',
        ...(kind === 'image' || kind === 'video'
          ? { mediaFrame: 'standard' as const }
          : {}),
        templates: meta.templates
      },
      style: { width: meta.width, height: meta.height + TITLE_HEIGHT }
    }

    set({
      nodes: [...get().nodes.map((n) => ({ ...n, selected: false })), node]
    })

    return id
  },
  addStudioNode: (position, title) => {
    get().pushHistory()

    const meta = NODE_META.studio
    const count = get().nodes.filter(isStudioNode).length
    const id = nextId('studio')

    const node: StudioNode = {
      id,
      type: 'studio',
      position,
      selected: true,
      data: {
        kind: 'studio',
        title:
          title ??
          sharedT(
            'canvas',
            'titles.studio',
            { index: count + 1 },
            `剪辑室 ${count + 1}`
          ),
        status: 'idle',
        timelineId: nextId('timeline'),
        filmStatus: 'pending',
        outputs: [],
        templates: []
      },
      style: { width: meta.width, height: meta.height + TITLE_HEIGHT }
    }

    set({
      nodes: [
        ...get().nodes.map((entry) => ({ ...entry, selected: false })),
        node
      ]
    })

    return id
  },
  addStageNode: (doc, position) => {
    get().pushHistory()

    const meta = NODE_META.stage
    const id = nextId('stage-node')
    const node: StageNode = {
      id,
      type: 'stage',
      position,
      selected: true,
      data: {
        kind: 'stage',
        title: doc.name,
        status: 'idle',
        stageId: doc.stageId,
        ...(doc.activeCameraId ? { activeCameraId: doc.activeCameraId } : {}),
        objectCount: doc.objects.length,
        cameraCount: doc.cameras.length,
        shotCount: doc.shots.length,
        templates: []
      },
      style: { width: meta.width, height: meta.height }
    }

    set({
      nodes: [
        ...get().nodes.map((entry) => ({ ...entry, selected: false })),
        node
      ]
    })

    return id
  },
  addVideoOpNode: (sourceNodeId, operation, position, title) => {
    const state = get()
    const existing = state.nodes.find(
      (node): node is VideoOpNode =>
        isVideoOpNode(node) &&
        node.data.sourceNodeId === sourceNodeId &&
        node.data.operation === operation
    )

    if (existing) {
      set({
        nodes: state.nodes.map((node) => ({
          ...node,
          selected: node.id === existing.id
        }))
      })
      get().patchVideoOpNode(existing.id, { expanded: true })
      return existing.id
    }

    get().pushHistory()
    const source = state.nodes.find((node) => node.id === sourceNodeId)
    const absolute = source
      ? absolutePosition(source, state.nodes)
      : { x: 0, y: 0 }
    const meta = NODE_META['video-op']
    const operationDef = VIDEO_OPERATIONS.find((item) => item.id === operation)
    const id = nextId('video-op')
    const sourceTitle = source ? source.data.title : '视频'

    const node: VideoOpNode = {
      id,
      type: 'video-op',
      position: position ?? {
        x: absolute.x + (source ? nodeSize(source).width : meta.width) + 80,
        y: absolute.y
      },
      selected: true,
      data: {
        kind: 'video-op',
        title: title ?? `${operationDef?.label ?? operation} · ${sourceTitle}`,
        status: 'idle',
        operation,
        sourceNodeId,
        expanded: true,
        templates: []
      },
      style: { width: meta.width }
    }

    set({
      nodes: [
        ...state.nodes.map((entry) => ({ ...entry, selected: false })),
        node
      ]
    })
    get().onConnect({ source: sourceNodeId, target: id })
    return id
  },
  patchStudioNode: (nodeId, patch) => {
    set({
      nodes: get().nodes.map((node) =>
        node.id === nodeId && isStudioNode(node)
          ? { ...node, data: { ...node.data, ...patch } }
          : node
      )
    })
  },
  patchStageNode: (nodeId, patch) => {
    set({
      nodes: get().nodes.map((node) =>
        node.id === nodeId && isStageNode(node)
          ? { ...node, data: { ...node.data, ...patch } }
          : node
      )
    })
  },
  patchVideoOpNode: (nodeId, patch) => {
    set({
      nodes: get().nodes.map((node) =>
        node.id === nodeId && isVideoOpNode(node)
          ? { ...node, data: { ...node.data, ...patch } }
          : node
      )
    })
  },
  applyOutput: (nodeId, asset, op) => {
    const node = get().nodes.find((entry) => entry.id === nodeId)
    if (!node || node.type !== 'cine') return

    get().pushHistory()

    const output: OutputRef = {
      id: asset.id,
      path: asset.path,
      kind: asset.kind,
      createdAt: asset.createdAt,
      model: asset.model,
      width: asset.width,
      height: asset.height,
      duration: asset.duration,
      fps: asset.fps,
      hasAudio: asset.hasAudio,
      ...(asset.thumbPath ? { thumbPath: asset.thumbPath } : {}),
      op
    }

    const outputs = [output, ...(node.data.outputs ?? [])].slice(0, 20)
    const kind = node.data.kind
    const isMedia = kind === 'image' || kind === 'video'
    const frame = node.data.mediaFrame ?? 'standard'
    const mediaSize = isMedia
      ? mediaFrameNodeSize(asset.width, asset.height, mediaFramePixels(frame))
      : null
    const baseWidth = node.measured?.width ?? NODE_META[kind].width
    const nextHeight =
      asset.width && asset.height
        ? Math.round((baseWidth * asset.height) / asset.width) + TITLE_HEIGHT
        : (node.measured?.height ?? NODE_META[kind].height + TITLE_HEIGHT)

    set({
      nodes: get().nodes.map((entry) => {
        if (entry.id !== nodeId || entry.type !== 'cine') return entry
        return {
          ...entry,
          data: {
            ...entry.data,
            status: 'done',
            progress: 100,
            error: undefined,
            localTask: undefined,
            ...(isMedia ? { mediaFrame: frame } : {}),
            assetOnly:
              entry.data.assetOnly === true || isResultOutputOp(op)
                ? true
                : undefined,
            outputs,
            selectedOutputId: output.id
          },
          style: mediaSize
            ? {
                ...entry.style,
                width: mediaSize.width,
                height: mediaSize.height
              }
            : { ...entry.style, height: nextHeight }
        }
      })
    })

    if (node.parentId) get().syncGroupBounds(node.parentId)
  },
  mergeLayerGroup: async (nodeId, groupId) => {
    const node = get().nodes.find((entry) => entry.id === nodeId)
    if (!node || node.type !== 'cine') return null

    const outputs = node.data.outputs ?? []
    const groupOutput = outputs.find(
      (output) => output.layerGroupId === groupId
    )
    const group = resolveLayerGroup(outputs, groupOutput?.id)
    if (!group) throw new Error(ft('feedback.layerGroupEmpty'))

    const blob = await composeLayerGroup(group)
    const data = await blob.arrayBuffer()
    const asset = await window.api.media.saveComposite({
      data,
      width: group.width,
      height: group.height,
      model: '图层合成'
    })

    const merged: OutputRef = {
      id: asset.id,
      path: asset.path,
      kind: asset.kind,
      createdAt: asset.createdAt,
      model: asset.model,
      width: asset.width,
      height: asset.height,
      op: 'layer-merge',
      parentOutputId: group.base.id,
      layerGroupId: group.groupId
    }

    get().pushHistory()
    set({
      nodes: get().nodes.map((entry) => {
        if (entry.id !== nodeId || entry.type !== 'cine') return entry
        return {
          ...entry,
          data: {
            ...entry.data,
            status: 'done',
            error: undefined,
            outputs: trimLayerOutputs(
              [merged],
              entry.data.outputs ?? [],
              group.groupId
            ),
            selectedOutputId: merged.id
          }
        }
      })
    })
    return merged.id
  },
  updateOutputLayer: (nodeId, outputId, patch, options) => {
    const node = get().nodes.find((entry) => entry.id === nodeId)
    if (!node || node.type !== 'cine') return
    if (options?.history !== false) get().pushHistory()
    set({
      nodes: get().nodes.map((entry) => {
        if (entry.id !== nodeId || entry.type !== 'cine') return entry
        return {
          ...entry,
          data: {
            ...entry.data,
            outputs: (entry.data.outputs ?? []).map((output) =>
              output.id === outputId ? { ...output, ...patch } : output
            )
          }
        }
      })
    })
  },
  patchNodeData: (nodeId, patch) => {
    set({
      nodes: get().nodes.map((node) => {
        if (node.id !== nodeId || node.type !== 'cine') return node
        return { ...node, data: { ...node.data, ...patch } }
      })
    })
  },
  applyCommands: (commands, turnId) => {
    const { nodes, edges } = get()
    const result = applyCanvasBatch({ nodes, edges }, commands)
    const change = result.change
    const hasChange =
      change.createdNodeIds.length > 0 ||
      change.updatedNodeIds.length > 0 ||
      change.deletedNodeIds.length > 0 ||
      change.createdEdgeIds.length > 0 ||
      change.deletedEdgeIds.length > 0

    if (hasChange) {
      if (!turnId || !commandTurns.has(turnId)) {
        get().pushHistory()
        if (turnId) commandTurns.add(turnId)
      }
      set({ nodes: result.nodes, edges: result.edges })
    }

    return change
  },
  endCommandTurn: (turnId) => {
    commandTurns.delete(turnId)
  },
  applyRemoteOp: (op) => {
    if (!op || typeof op !== 'object') return
    const kind = op.kind
    const nodes = get().nodes
    const edges = get().edges

    if (kind === 'node-add' && op.node && typeof op.node === 'object') {
      const node = op.node as CanvasNode
      if (!node.id || nodes.some((item) => item.id === node.id)) return
      set({ nodes: [...nodes, { ...node, selected: false }] })
      return
    }

    if (kind === 'node-patch' && typeof op.id === 'string') {
      const id = op.id
      const patch = op as {
        data?: Record<string, unknown>
        position?: { x: number; y: number }
        style?: { width?: number; height?: number }
      }
      // 本地正在该节点 PromptBar 输入时跳过远端 prompt 字段，避免打字/输入法组合中草稿被回写覆盖
      const patchData = patch.data ? { ...patch.data } : undefined
      if (patchData && get().focusedPromptNodeId === id) {
        delete patchData.prompt
      }
      set({
        nodes: nodes.map((node) =>
          node.id !== id
            ? node
            : {
                ...node,
                position: patch.position ?? node.position,
                style: patch.style
                  ? { ...node.style, ...patch.style }
                  : node.style,
                data: patchData
                  ? (mergeDataPatch(
                      node.data as Record<string, unknown>,
                      patchData
                    ) as typeof node.data)
                  : node.data
              }
        ) as CanvasNode[]
      })
      return
    }

    if (kind === 'node-remove' && typeof op.id === 'string') {
      const id = op.id
      // 正在本地聚焦编辑该节点时宽限 3 秒再移除，避免输入中节点突然消失
      if (get().focusedPromptNodeId === id) {
        if (!pendingRemoteRemovals.has(id)) {
          const timer = setTimeout(() => {
            pendingRemoteRemovals.delete(id)
            const current = get()
            const remaining = current.nodes.filter((node) => node.id !== id)
            if (remaining.length === current.nodes.length) return
            set({
              nodes: remaining,
              edges: current.edges.filter(
                (edge) => edge.source !== id && edge.target !== id
              )
            })
          }, 3000)
          pendingRemoteRemovals.set(id, timer)
        }
        return
      }
      const nextNodes = nodes.filter((node) => node.id !== id)
      if (nextNodes.length === nodes.length) return
      set({
        nodes: nextNodes,
        edges: edges.filter((edge) => edge.source !== id && edge.target !== id)
      })
      return
    }

    if (kind === 'edge-add' && op.edge && typeof op.edge === 'object') {
      const edge = op.edge as CineEdge
      if (!edge.id || edges.some((item) => item.id === edge.id)) return
      set({ edges: [...edges, edge] })
      return
    }

    if (kind === 'edge-remove' && typeof op.id === 'string') {
      const id = op.id
      if (!edges.some((edge) => edge.id === id)) return
      set({ edges: edges.filter((edge) => edge.id !== id) })
    }
  },
  beginToolTurn: (turnId) => {
    if (turnId && !commandTurns.has(turnId)) {
      get().pushHistory()
      commandTurns.add(turnId)
    }
    externalWrite.depth += 1
  },
  endToolTurn: () => {
    externalWrite.depth = Math.max(0, externalWrite.depth - 1)
  },
  resizeNode: (nodeId, height, width) => {
    set({
      nodes: get().nodes.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              style: {
                ...node.style,
                ...(width ? { width } : {}),
                height
              }
            }
          : node
      )
    })
  },
  removeNode: (id) => {
    get().pushHistory()
    set({
      nodes: get().nodes.filter((node) => node.id !== id),
      edges: get().edges.filter(
        (edge) => edge.source !== id && edge.target !== id
      )
    })
  },
  clearSelection: () => {
    set({ nodes: get().nodes.map((node) => ({ ...node, selected: false })) })
  }
})
