import type {
  AgentProposal,
  AgentToolCallRequest,
  AgentTurnChange
} from '@shared/agent'
import { sharedT } from '@shared/i18n'
import { poseMention, type PoseRef } from '@shared/pose-schema'
import {
  emptyCanvasChange,
  type CanvasCommand,
  type CanvasCommandEdge,
  type CanvasCommandNode
} from '@shared/canvas-commands'
import { NODE_META, TITLE_HEIGHT, type OutputRef } from '@shared/canvas-schema'
import { agentToolCommands } from '@shared/agent-commands'
import type { ReferenceInput } from '@shared/generation'
import type { ModelDef } from '@shared/provider-schema'
import { modelInputs } from '@shared/provider-schema'
import {
  isOutpaintRatio,
  planOutpaint
} from '@shared/outpaint'
import {
  absolutePosition,
  isGroupNode,
  nodeSize,
  selectedNodeOutput,
  useCanvasStore,
  type CanvasNode
} from '../stores/canvas'
import {
  buildOperationPrompt,
  operationsForKind,
  type NodeOperation
} from '../canvas/nodes/node-operations'
import { resolveLayerGroup } from '../canvas/nodes/layer-compose'
import {
  listNodeOperations,
  executeNodeOperation
} from '../canvas/nodes/node-operation-runner'
import { useSettingsStore } from '../stores/settings'
import { useStageStore } from '../stage/stageStore'
import { useStudioStore } from '../stores/studio'
import { useTimelineStore } from '../stores/timeline'
import i18n from '../i18n'

const at = i18n.getFixedT(null, 'agent-tools') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

function selectedNodeSummary(): Array<{
  id: string
  title: string
  kind: string
  status?: string
  progress?: number
  availableOperations?: string[]
}> {
  const { nodes } = useCanvasStore.getState()
  return nodes
    .filter((node) => node.selected)
    .map((node) => {
      const summary = listNodeOperations(node.id)
      const data = node.data as {
        title?: unknown
        status?: unknown
        progress?: unknown
      }
      return {
        id: node.id,
        title: String(data.title ?? ''),
        kind:
          node.type === 'cine'
            ? String((node.data as { kind?: unknown }).kind ?? 'unknown')
            : node.type,
        ...(typeof data.status === 'string' ? { status: data.status } : {}),
        ...(typeof data.progress === 'number'
          ? { progress: data.progress }
          : {}),
        ...(summary
          ? {
              availableOperations: summary.operations
                .filter((op) => op.implemented)
                .map((op) => op.id)
            }
          : {})
      }
    })
}

function nodeTitleOf(node: { data?: unknown }): string {
  return String((node.data as { title?: unknown } | undefined)?.title ?? '')
}

async function findModelByKey(modelKey: string): Promise<ModelDef | null> {
  const slash = modelKey.indexOf('/')
  if (slash <= 0) return null
  const providerId = modelKey.slice(0, slash)
  const modelId = modelKey.slice(slash + 1)

  let providers = useSettingsStore.getState().providers
  if (providers.length === 0) {
    await useSettingsStore.getState().load()
    providers = useSettingsStore.getState().providers
  }

  const provider = providers.find((item) => item.id === providerId)
  return provider?.models.find((model) => model.id === modelId) ?? null
}

interface CollectedRefs {
  refs: ReferenceInput[]
  video?: ReferenceInput
  nodeIds: string[]
}

interface LibraryRefInput {
  path: string
  kind: 'image' | 'video' | 'audio'
  role?: ReferenceInput['role']
}

function upstreamNodeIds(targetNodeId: string): string[] {
  const { nodes, edges } = useCanvasStore.getState()
  const sourceIds = edges
    .filter((edge) => edge.target === targetNodeId)
    .map((edge) => edge.source)

  const expanded: string[] = []
  for (const sourceId of sourceIds) {
    const source = nodes.find((node) => node.id === sourceId)
    if (!source) continue
    if (isGroupNode(source)) {
      expanded.push(
        ...nodes
          .filter((node) => node.parentId === source.id)
          .map((node) => node.id)
      )
    } else {
      expanded.push(sourceId)
    }
  }
  return expanded
}

function buildReferences(
  nodeIds: string[],
  libraryRefs: LibraryRefInput[] = []
): CollectedRefs {
  const { nodes } = useCanvasStore.getState()
  const images: ReferenceInput[] = []
  const audios: ReferenceInput[] = []
  const videos: ReferenceInput[] = []
  const usedRoles = new Set<ReferenceInput['role']>()
  const seen = new Set<string>()

  const keyOf = (path: string, scope?: string): string =>
    `${scope ?? 'project'}:${path}`

  const pushImage = (
    path: string,
    scope: ReferenceInput['scope'],
    role?: ReferenceInput['role']
  ): void => {
    if (images.length >= 3) return
    const key = keyOf(path, scope)
    if (seen.has(key)) return
    seen.add(key)

    let nextRole: ReferenceInput['role'] =
      role ??
      (images.length === 0
        ? 'firstFrame'
        : images.length === 1
          ? 'lastFrame'
          : 'reference')
    if (nextRole !== 'reference' && usedRoles.has(nextRole)) {
      nextRole = 'reference'
    }
    if (nextRole !== 'reference') usedRoles.add(nextRole)
    images.push({ path, role: nextRole, ...(scope ? { scope } : {}) })
  }

  const pushVideo = (path: string, scope: ReferenceInput['scope']): void => {
    if (videos.length > 0) return
    const key = keyOf(path, scope)
    if (seen.has(key)) return
    seen.add(key)
    videos.push({ path, role: 'reference', ...(scope ? { scope } : {}) })
  }

  const pushAudio = (path: string, scope: ReferenceInput['scope']): void => {
    if (audios.length >= 8) return
    const key = keyOf(path, scope)
    if (seen.has(key)) return
    seen.add(key)
    audios.push({
      path,
      role: 'reference',
      media: 'audio',
      ...(scope ? { scope } : {})
    })
  }

  for (const nodeId of nodeIds) {
    const node = nodes.find((item) => item.id === nodeId)
    if (!node || isGroupNode(node)) continue
    const output = selectedNodeOutput(node)
    if (!output) continue
    if (output.kind === 'video') pushVideo(output.path, output.scope)
    else if (output.kind === 'audio') pushAudio(output.path, output.scope)
    else if (output.kind === 'image') pushImage(output.path, output.scope)
  }

  for (const ref of libraryRefs) {
    if (ref.kind === 'video') pushVideo(ref.path, 'global')
    else if (ref.kind === 'audio') pushAudio(ref.path, 'global')
    else pushImage(ref.path, 'global', ref.role)
  }

  return {
    refs: [...images, ...audios],
    ...(videos[0] ? { video: videos[0] } : {}),
    nodeIds: [...new Set(nodeIds)]
  }
}

function findNodeWithOutput(
  path: string,
  scope: ReferenceInput['scope']
): string | undefined {
  const { nodes } = useCanvasStore.getState()
  for (const node of nodes) {
    if (isGroupNode(node)) continue
    const output = selectedNodeOutput(node)
    if (!output) continue
    if (output.path !== path) continue
    if ((output.scope ?? 'project') !== (scope ?? 'project')) continue
    return node.id
  }
  return undefined
}

function libraryAssetName(path: string, fallback: string): string {
  const fileName = path.split('/').pop() ?? ''
  return fileName.replace(/\.[^.]+$/, '') || fallback
}

function libraryAssetNode(
  ref: LibraryRefInput,
  target: CanvasNode,
  nodes: CanvasNode[],
  offsetY: number
): CanvasCommandNode {
  const kind = ref.kind
  const meta = NODE_META[kind]
  const base = absolutePosition(target, nodes)
  const position = {
    x: base.x - meta.width - 80,
    y: base.y + offsetY
  }
  const output: OutputRef = {
    id: ref.path,
    path: ref.path,
    scope: 'global',
    kind,
    createdAt: new Date().toISOString(),
    model: '资产库'
  }
  return {
    id: `node-${kind}-${crypto.randomUUID().slice(0, 8)}`,
    type: 'cine',
    position,
    selected: false,
    data: {
      kind,
      title: libraryAssetName(ref.path, `${meta.label}素材`),
      status: 'done',
      assetOnly: true,
      outputs: [output],
      selectedOutputId: output.id,
      templates: meta.templates
    },
    style: { width: meta.width, height: meta.height + TITLE_HEIGHT }
  }
}

function proposalSummary(proposal: AgentProposal): Record<string, unknown> {
  return {
    proposalId: proposal.id,
    status: proposal.status,
    nodeId: proposal.request.nodeId,
    nodeTitle: proposal.nodeTitle,
    modelKey: proposal.request.modelKey,
    modelName: proposal.modelName,
    count: proposal.count,
    expiresAt: proposal.expiresAt,
    ...(proposal.request.op ? { operationId: proposal.request.op } : {})
  }
}

const SPACE_TOOLS: Record<string, string[]> = {
  canvas: [
    'canvas_get',
    'canvas_update_title',
    'canvas_update_text',
    'canvas_move_node',
    'canvas_add_node',
    'canvas_connect',
    'canvas_remove_edge',
    'canvas_delete_node',
    'canvas_group',
    'canvas_ungroup',
    'canvas_node_operations',
    'canvas_node_operation',
    'generation_catalog',
    'generation_propose',
    'library_search',
    'film_study_get',
    'film_study_get_shot',
    'film_study_update_shot',
    'film_study_split_scenes',
    'film_study_auto',
    'film_study_export',
    'skill_list',
    'skill_read'
  ],
  clip: [
    'timeline_get',
    'timeline_select_clips',
    'timeline_set_video',
    'timeline_move_clips',
    'timeline_trim_clip',
    'timeline_split_clips',
    'timeline_split_by_shots',
    'timeline_beat_markers',
    'timeline_beat_split',
    'timeline_remove_clips',
    'timeline_update_clip',
    'timeline_set_track',
    'timeline_add_marker',
    'timeline_auto_subtitles',
    'timeline_remove_silence',
    'timeline_set_transition',
    'timeline_export'
  ],
  stage: [
    'stage_get',
    'stage_capabilities',
    'stage_add_object',
    'stage_add_objects',
    'stage_update_object',
    'stage_transform_object',
    'stage_remove_object',
    'stage_add_camera',
    'stage_transform_camera',
    'stage_set_active_camera',
    'stage_add_shot',
    'stage_update_shot',
    'stage_remove_shot',
    'stage_set_camera_track',
    'stage_set_action_track',
    'stage_set_shot_intent',
    'stage_clear_shot_intent',
    'stage_auto_coverage',
    'stage_dialogue_coverage',
    'stage_set_background',
    'stage_from_scene_image',
    'stage_capture',
    'stage_previs_plan',
    'stage_export_preview',
    'stage_set_program',
    'stage_add_path',
    'stage_update_path',
    'stage_remove_path',
    'stage_set_path_visible',
    'stage_set_lighting',
    'stage_add_light',
    'stage_update_light',
    'stage_remove_light'
  ],
  film: [
    'film_study_get',
    'film_study_get_shot',
    'film_study_update_shot',
    'film_study_split_scenes',
    'film_study_auto',
    'film_study_export'
  ]
}

function currentSpace(): 'canvas' | 'clip' | 'stage' {
  if (useStudioStore.getState().open) return 'clip'
  if (useStageStore.getState().open) return 'stage'
  return 'canvas'
}

function capabilityCatalog(args: {
  space?: string
  nodeId?: string
}): Record<string, unknown> {
  const space =
    args.space === 'canvas' || args.space === 'clip' || args.space === 'stage'
      ? args.space
      : currentSpace()
  const canvas = useCanvasStore.getState()
  const selectedNodeId =
    args.nodeId ?? canvas.nodes.find((node) => node.selected)?.id
  const nodeOperations = selectedNodeId
    ? listNodeOperations(selectedNodeId)
    : null
  const timeline = useTimelineStore.getState()
  const stage = useStageStore.getState()

  return {
    space,
    availableTools: SPACE_TOOLS[space] ?? [],
    selectedNode: nodeOperations,
    ...(space === 'clip' && timeline.doc
      ? {
          timeline: {
            timelineId: timeline.doc.id,
            name: timeline.doc.name,
            clipCount: timeline.doc.clips.length,
            trackCount: timeline.doc.tracks.length,
            markerCount: timeline.doc.markers.length,
            selectedClipIds: timeline.selectedIds,
            availableTimelineActions: [
              'set_video',
              'move_clips',
              'trim_clip',
              'split_clips',
              'split_by_shots',
              'beat_markers',
              'beat_split',
              'remove_clips',
              'update_clip',
              'set_track',
              'add_marker',
              'auto_subtitles',
              'remove_silence',
              'set_transition',
              'export'
            ]
          }
        }
      : {}),
    ...(space === 'stage' && stage.doc
      ? {
          stage: {
            stageId: stage.doc.stageId,
            nodeId: stage.nodeId,
            objectCount: stage.doc.objects.length,
            cameraCount: stage.doc.cameras.length,
            shots: stage.doc.shots.slice(0, 40).map((shot) => ({
              id: shot.id,
              name: shot.name ?? null,
              durationMs: shot.durationMs,
              aspect: shot.aspect
            })),
            availableStageActions: [
              'add_object',
              'transform_object',
              'add_camera',
              'transform_camera',
              'set_active_camera',
              'remove_object',
              'export_preview'
            ]
          }
        }
      : {})
  }
}

function autoNodePosition(
  size: { width: number; height: number },
  nodes: CanvasNode[],
  viewport: { x: number; y: number; zoom: number }
): { x: number; y: number } {
  const zoom = viewport.zoom || 1
  const rect = document
    .querySelector<HTMLElement>('.react-flow')
    ?.getBoundingClientRect()
  const screenWidth = rect?.width ?? window.innerWidth
  const screenHeight = rect?.height ?? window.innerHeight
  const desired = {
    x:
      ((rect?.left ?? 0) + screenWidth / 2 - viewport.x) / zoom -
      size.width / 2,
    y:
      ((rect?.top ?? 0) + screenHeight / 2 - viewport.y) / zoom -
      size.height / 2
  }
  const gap = 40
  const overlaps = (position: { x: number; y: number }): boolean =>
    nodes.some((node) => {
      const base = absolutePosition(node, nodes)
      const box = nodeSize(node)
      return (
        position.x < base.x + box.width + gap &&
        position.x + size.width + gap > base.x &&
        position.y < base.y + box.height + gap &&
        position.y + size.height + gap > base.y
      )
    })
  const next = { ...desired }
  for (let attempt = 0; attempt < 20 && overlaps(next); attempt += 1) {
    next.x += size.width + gap
  }
  return next
}

export async function executeCanvasTool(call: AgentToolCallRequest): Promise<{
  ok: boolean
  result?: unknown
  error?: string
  change?: AgentTurnChange
}> {
  const state = useCanvasStore.getState()

  const directCommands = agentToolCommands(call.name, call.args)
  if (directCommands) {
    const nodeId = String(call.args.nodeId ?? '')
    const node = state.nodes.find((item) => item.id === nodeId)
    // 删除是幂等操作：节点已不存在视为已删除，避免重试/并发时误报失败
    if (!node || node.type !== 'cine') {
      if (call.name === 'canvas_delete_node') {
        return { ok: true, result: { nodeId, deletedEdgeIds: [], alreadyDeleted: true } }
      }
      return { ok: false, error: at('canvas.nodeNotFound') }
    }
    if (call.name === 'canvas_update_text' && node.data.kind !== 'text') {
      return { ok: false, error: at('canvas.textNodeNotFound') }
    }

    const previousTitle = nodeTitleOf(node)
    const previousText = String(node.data.text ?? '')
    const previousPosition = { ...node.position }
    const change = state.applyCommands(directCommands, call.turnId)

    if (
      call.name === 'canvas_update_text' &&
      change.updatedNodeIds.length > 0
    ) {
      state.patchNodeData(nodeId, { status: 'done' })
    }

    return {
      ok: true,
      result: {
        nodeId,
        ...(call.name === 'canvas_update_title'
          ? { title: String(call.args.title ?? '').trim(), previousTitle }
          : {}),
        ...(call.name === 'canvas_update_text'
          ? { text: String(call.args.text ?? ''), previousText }
          : {}),
        ...(call.name === 'canvas_move_node'
          ? {
              x: Number(call.args.x),
              y: Number(call.args.y),
              previousPosition
            }
          : {}),
        ...(call.name === 'canvas_delete_node'
          ? { deletedEdgeIds: change.deletedEdgeIds }
          : {})
      },
      change
    }
  }

  const canvasHandlers: Record<
    string,
    (call: AgentToolCallRequest) => Promise<{
      ok: boolean
      result?: unknown
      error?: string
      change?: AgentTurnChange
    }>
  > = {
    palette_apply: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const paletteId = String(call.args.paletteId ?? '')
      const node = useCanvasStore
        .getState()
        .nodes.find((entry) => entry.id === nodeId && entry.type === 'cine')
      if (!node) return { ok: false, error: at('canvas.nodeNotFound') }
      if (node.data.kind !== 'image' && node.data.kind !== 'video') {
        return { ok: false, error: '配色只能应用到图片或视频节点' }
      }
      const palettes = await window.api.library.listPalettes()
      const palette = palettes.find((item) => item.id === paletteId)
      if (!palette) return { ok: false, error: '找不到这个配色' }
      useCanvasStore.getState().patchNodeData(nodeId, {
        palette,
        paletteRef: undefined
      })
      return {
        ok: true,
        result: {
          nodeId,
          paletteId,
          name: palette.name,
          colors: palette.colors
        }
      }
    },

    pose_apply: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const poseId = String(call.args.poseId ?? '')
      const node = state.nodes.find(
        (entry) => entry.id === nodeId && entry.type === 'cine'
      )
      if (!node) return { ok: false, error: at('canvas.nodeNotFound') }

      const groups = await window.api.library.listPoses()
      const group = groups.find((item) =>
        item.views.some((view) => view.id === poseId)
      )
      const view = group?.views.find((item) => item.id === poseId)
      if (!group || !view) {
        return { ok: false, error: '找不到这个动作姿势' }
      }

      const ref: PoseRef = {
        poseId: view.id,
        groupId: group.id,
        mention: poseMention(group.name, view.angle),
        mentionEn: group.nameEn
          ? poseMention(group.nameEn, view.angle)
          : undefined,
        name: group.name,
        nameEn: group.nameEn || undefined,
        angle: view.angle,
        path: view.image,
        scope: group.source === 'official' ? 'official' : 'global',
        cover: view.cover,
        source: group.source,
        series: group.series,
        category: group.category
      }
      const current = Array.isArray(node.data.poseRefs)
        ? (node.data.poseRefs as PoseRef[])
        : []
      const next = [
        ...current.filter((item) => item.poseId !== ref.poseId),
        ref
      ]
      const currentPrompt = String(node.data.prompt ?? '')
      const mention = `@${ref.mention}`
      const prompt = currentPrompt.includes(mention)
        ? currentPrompt
        : `${currentPrompt}${currentPrompt.trim() ? ' ' : ''}${mention}`
      state.patchNodeData(nodeId, { poseRefs: next, prompt })
      return { ok: true, result: { nodeId, poseId, mention } }
    },

    canvas_node_operations: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const summary = listNodeOperations(nodeId)
      if (!summary) return { ok: false, error: at('canvas.nodeNotFound') }
      return { ok: true, result: summary }
    },

    canvas_node_operation: async (call) => {
      return executeNodeOperation({
        nodeId: String(call.args.nodeId ?? ''),
        operationId: String(call.args.operationId ?? ''),
        ...(typeof call.args.itemId === 'string'
          ? { itemId: call.args.itemId }
          : {}),
        ...(call.args.params &&
        typeof call.args.params === 'object' &&
        !Array.isArray(call.args.params)
          ? { params: call.args.params as Record<string, unknown> }
          : {}),
        turnId: call.turnId
      })
    },

    layer_merge: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const node = useCanvasStore
        .getState()
        .nodes.find((entry) => entry.id === nodeId)
      if (!node || node.type !== 'cine') {
        return { ok: false, error: at('canvas.nodeNotFound') }
      }
      const outputs = node.data.outputs ?? []
      const requested =
        typeof call.args.groupId === 'string' ? call.args.groupId : undefined
      const groupOutput = requested
        ? outputs.find((output) => output.layerGroupId === requested)
        : outputs.find((output) => output.layerGroupId)
      const group = resolveLayerGroup(outputs, groupOutput?.id)
      if (!group) {
        return { ok: false, error: at('canvas.noMergeableLayerGroup') }
      }
      const outputId = await useCanvasStore
        .getState()
        .mergeLayerGroup(nodeId, group.groupId)
      return outputId
        ? { ok: true, result: { outputId } }
        : { ok: false, error: at('canvas.mergeLayerFailed') }
    },

    layer_detach: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const outputId = String(call.args.outputId ?? '')
      const node = useCanvasStore
        .getState()
        .nodes.find((entry) => entry.id === nodeId)
      if (!node || node.type !== 'cine') {
        return { ok: false, error: at('canvas.nodeNotFound') }
      }
      const output = (node.data.outputs ?? []).find(
        (entry) => entry.id === outputId
      )
      if (!output?.layer || !output.layerTransform) {
        return { ok: false, error: at('canvas.outputNotDetachable') }
      }
      const group = resolveLayerGroup(node.data.outputs ?? [], output.id)
      if (!group) return { ok: false, error: at('canvas.layerGroupMissing') }

      const scale = nodeSize(node).width / group.width
      const width =
        typeof call.args.width === 'number'
          ? call.args.width
          : output.layerTransform.width * scale
      const height =
        typeof call.args.height === 'number'
          ? call.args.height
          : output.layerTransform.height * scale
      const x =
        typeof call.args.x === 'number'
          ? call.args.x
          : node.position.x + nodeSize(node).width + 48
      const y =
        typeof call.args.y === 'number' ? call.args.y : node.position.y + 48

      const detached = useCanvasStore
        .getState()
        .detachLayer(nodeId, outputId, { x, y }, { width, height }, output.layerTransform)
      return detached
        ? { ok: true, result: { nodeId: detached } }
        : { ok: false, error: at('canvas.detachLayerFailed') }
    },

    layer_attach: async (call) => {
      const sourceNodeId = String(call.args.sourceNodeId ?? '')
      const detachedNodeId = String(call.args.detachedNodeId ?? '')
      try {
        useCanvasStore.getState().attachLayer(sourceNodeId, detachedNodeId)
        return {
          ok: true,
          result: { sourceNodeId, detachedNodeId }
        }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        }
      }
    },

    capability_catalog: async (call) => {
      return {
        ok: true,
        result: capabilityCatalog({
          ...(typeof call.args.space === 'string'
            ? { space: call.args.space }
            : {}),
          ...(typeof call.args.nodeId === 'string'
            ? { nodeId: call.args.nodeId }
            : {})
        })
      }
    },

    canvas_get: async (call) => {
      const kindFilter =
        typeof call.args.kind === 'string' && call.args.kind.trim()
          ? call.args.kind.trim()
          : undefined
      const nodes = kindFilter
        ? state.nodes.filter((node) =>
            node.type === 'cine'
              ? node.data.kind === kindFilter
              : node.type === kindFilter
          )
        : state.nodes

      return {
        ok: true,
        result: {
          nodeCount: nodes.length,
          edgeCount: state.edges.length,
          selectedNodes: selectedNodeSummary(),
          nodes: nodes.slice(0, 200).map((node) => {
            const output = selectedNodeOutput(node)
            const data = node.data as {
              title?: unknown
              status?: unknown
              progress?: unknown
            }
            return {
              id: node.id,
              title: nodeTitleOf(node),
              kind: node.type === 'cine' ? node.data.kind : node.type,
              selected: node.selected === true,
              x: Math.round(node.position.x),
              y: Math.round(node.position.y),
              ...(typeof data.status === 'string'
                ? { status: data.status }
                : {}),
              ...(typeof data.progress === 'number'
                ? { progress: data.progress }
                : {}),
              ...(output ? { outputKind: output.kind } : {})
            }
          }),
          edges: state.edges.slice(0, 200).map((edge) => ({
            id: edge.id,
            source: edge.source,
            target: edge.target,
            ...(edge.data?.role ? { role: edge.data.role } : {})
          })),
          ...(nodes.length > 200 ? { nodesTruncated: true } : {}),
          ...(kindFilter ? { kind: kindFilter } : {})
        }
      }
    },

    canvas_update_title: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const title = String(call.args.title ?? '').trim()
      const node = state.nodes.find((item) => item.id === nodeId)

      if (!node || node.type !== 'cine') {
        return { ok: false, error: at('canvas.nodeNotFound') }
      }
      if (!title) {
        return { ok: false, error: at('canvas.titleRequired') }
      }

      const previousTitle = nodeTitleOf(node)
      const change = state.applyCommands(
        [{ type: 'updateTitle', nodeId, title }],
        call.turnId
      )

      return {
        ok: true,
        result: {
          nodeId,
          title,
          previousTitle
        },
        change
      }
    },

    canvas_update_text: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const text = typeof call.args.text === 'string' ? call.args.text : ''
      const node = state.nodes.find((item) => item.id === nodeId)

      if (!node || node.type !== 'cine' || node.data.kind !== 'text') {
        return { ok: false, error: at('canvas.textNodeNotFound') }
      }

      const previous = String(node.data.text ?? '')
      const change = state.applyCommands(
        [{ type: 'updateText', nodeId, text }],
        call.turnId
      )
      if (change.updatedNodeIds.length > 0) {
        state.patchNodeData(nodeId, { status: 'done' })
      }

      return {
        ok: true,
        result: {
          nodeId,
          changed: change.updatedNodeIds.length > 0,
          previousLength: previous.length,
          length: text.length
        },
        change
      }
    },

    canvas_move_node: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const x = Number(call.args.x)
      const y = Number(call.args.y)
      const node = state.nodes.find((item) => item.id === nodeId)

      if (!node || node.type !== 'cine') {
        return { ok: false, error: at('canvas.nodeNotFound') }
      }
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return { ok: false, error: at('canvas.positionMustBeFinite') }
      }

      const previousPosition = { ...node.position }
      const change = state.applyCommands(
        [{ type: 'moveNode', nodeId, position: { x, y } }],
        call.turnId
      )

      return {
        ok: true,
        result: {
          nodeId,
          x,
          y,
          previousPosition
        },
        change
      }
    },

    canvas_add_node: async (call) => {
      const kind = String(call.args.kind ?? '')
      if (!['text', 'image', 'video', 'audio'].includes(kind)) {
        return { ok: false, error: at('canvas.invalidNodeKind') }
      }
      const meta = NODE_META[kind as 'text' | 'image' | 'video' | 'audio']
      const nearNodeId =
        typeof call.args.nearNodeId === 'string'
          ? call.args.nearNodeId.trim()
          : ''
      let position: { x: number; y: number }

      if (nearNodeId) {
        const near = state.nodes.find((node) => node.id === nearNodeId)
        if (!near) {
          return {
            ok: false,
            error: at('canvas.referenceNodeNotFound', { nodeId: nearNodeId })
          }
        }
        const base = absolutePosition(near, state.nodes)
        const size = nodeSize(near)
        position = { x: base.x + size.width + 80, y: base.y }
      } else {
        const x = Number(call.args.x)
        const y = Number(call.args.y)
        if (Number.isFinite(x) && Number.isFinite(y)) {
          position = { x, y }
        } else {
          position = autoNodePosition(
            { width: meta.width, height: meta.height + TITLE_HEIGHT },
            state.nodes,
            state.viewport ?? { x: 0, y: 0, zoom: 1 }
          )
        }
      }
      const { x, y } = position

      const count = state.nodes.filter(
        (node) =>
          node.type === 'cine' && (node.data as { kind?: string }).kind === kind
      ).length
      const title =
        String(call.args.title ?? '').trim() ||
        sharedT(
          'canvas',
          'titles.node',
          {
            kind: sharedT('canvas-menu', meta.labelKey, undefined, meta.label),
            index: count + 1
          },
          `${meta.label}节点 ${count + 1}`
        )
      const nodeId = `node-${kind}-${crypto.randomUUID().slice(0, 8)}`
      const node: CanvasCommandNode = {
        id: nodeId,
        type: 'cine',
        position: { x, y },
        selected: true,
        data: {
          kind: kind as 'text' | 'image' | 'video' | 'audio',
          title,
          status: 'idle',
          templates: meta.templates,
          ...(kind === 'text' ? { text: String(call.args.text ?? '') } : {})
        },
        style: { width: meta.width, height: meta.height + TITLE_HEIGHT }
      }

      const change = state.applyCommands(
        [{ type: 'addNode', node }],
        call.turnId
      )
      return {
        ok: true,
        result: { nodeId, kind, title, x, y },
        change
      }
    },

    canvas_connect: async (call) => {
      const sourceNodeId = String(call.args.sourceNodeId ?? '')
      const targetNodeId = String(call.args.targetNodeId ?? '')
      if (!sourceNodeId || !targetNodeId) {
        return { ok: false, error: at('canvas.connectEndpointsRequired') }
      }
      if (sourceNodeId === targetNodeId) {
        return { ok: false, error: at('canvas.cannotConnectSelf') }
      }
      if (
        !state.nodes.some((node) => node.id === sourceNodeId) ||
        !state.nodes.some((node) => node.id === targetNodeId)
      ) {
        return { ok: false, error: at('canvas.connectEndpointNotFound') }
      }

      const edge: CanvasCommandEdge = {
        id: `edge-${crypto.randomUUID().slice(0, 8)}`,
        source: sourceNodeId,
        target: targetNodeId,
        type: 'flow',
        data: { role: 'auto' }
      }
      const change = state.applyCommands(
        [{ type: 'connect', edge }],
        call.turnId
      )
      return {
        ok: true,
        result: { edgeId: edge.id, sourceNodeId, targetNodeId },
        change
      }
    },

    canvas_remove_edge: async (call) => {
      const edgeId =
        typeof call.args.edgeId === 'string' ? call.args.edgeId.trim() : ''
      const sourceNodeId =
        typeof call.args.sourceNodeId === 'string'
          ? call.args.sourceNodeId.trim()
          : ''
      const targetNodeId =
        typeof call.args.targetNodeId === 'string'
          ? call.args.targetNodeId.trim()
          : ''
      const selected = new Set(call.scope.selectedNodeIds)

      let targets = state.edges.filter((edge) => {
        if (edgeId) return edge.id === edgeId
        return edge.source === sourceNodeId && edge.target === targetNodeId
      })

      if (edgeId && targets.length === 0) {
        return { ok: false, error: at('canvas.edgeNotFound') }
      }
      if (!edgeId && targets.length === 0) {
        return { ok: false, error: at('canvas.edgeMissingBetweenNodes') }
      }

      if (edgeId && !call.scope.allowAnyNode) {
        targets = targets.filter(
          (edge) => selected.has(edge.source) || selected.has(edge.target)
        )
        if (targets.length === 0) {
          return { ok: false, error: at('canvas.edgeDeleteRequiresSelected') }
        }
      }

      const edgeIds = targets.map((edge) => edge.id)
      const removed = state.removeEdges(edgeIds, call.turnId)
      if (removed === 0) {
        return { ok: false, error: at('canvas.edgeGone') }
      }

      const change = emptyCanvasChange()
      change.deletedEdgeIds.push(...edgeIds)
      return {
        ok: true,
        result: {
          removedEdgeIds: edgeIds,
          count: removed
        },
        change
      }
    },

    canvas_delete_node: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      if (!nodeId) {
        return { ok: false, error: at('canvas.nodeIdRequired') }
      }
      if (!state.nodes.some((node) => node.id === nodeId)) {
        return { ok: true, result: { nodeId, deletedEdgeIds: [], alreadyDeleted: true } }
      }
      const change = state.applyCommands(
        [{ type: 'removeNode', nodeId }],
        call.turnId
      )
      return {
        ok: true,
        result: {
          nodeId,
          deletedEdgeIds: change.deletedEdgeIds
        },
        change
      }
    },

    canvas_group: async (call) => {
      const nodeIds = Array.isArray(call.args.nodeIds)
        ? call.args.nodeIds.filter((id): id is string => typeof id === 'string')
        : []
      if (nodeIds.length < 2) {
        return { ok: false, error: at('canvas.groupNeedsTwoNodes') }
      }

      const targets = state.nodes.filter((node) => nodeIds.includes(node.id))
      if (targets.length !== nodeIds.length) {
        return { ok: false, error: at('canvas.someNodesMissing') }
      }
      if (targets.some((node) => node.type === 'group' || node.parentId)) {
        return { ok: false, error: at('canvas.groupTopLevelOnly') }
      }

      useCanvasStore.setState({
        nodes: state.nodes.map((node) => ({
          ...node,
          selected: nodeIds.includes(node.id)
        }))
      })
      const groupId = useCanvasStore.getState().groupSelection(call.turnId)
      if (!groupId) {
        return { ok: false, error: at('canvas.groupFailed') }
      }

      const change = emptyCanvasChange()
      change.createdNodeIds.push(groupId)
      change.updatedNodeIds.push(...nodeIds)
      return {
        ok: true,
        result: { groupId, nodeIds },
        change
      }
    },

    canvas_ungroup: async (call) => {
      const groupId = String(call.args.groupId ?? '')
      const group = state.nodes.find((node) => node.id === groupId)
      if (!group || !isGroupNode(group)) {
        return { ok: false, error: at('canvas.groupNotFound') }
      }

      const releasedNodeIds = state.nodes
        .filter((node) => node.parentId === groupId)
        .map((node) => node.id)
      useCanvasStore.getState().ungroup(groupId, call.turnId)

      const change = emptyCanvasChange()
      change.deletedNodeIds.push(groupId)
      change.updatedNodeIds.push(...releasedNodeIds)
      return {
        ok: true,
        result: { groupId, releasedNodeIds },
        change
      }
    },

    generation_propose: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const modelKey = String(call.args.modelKey ?? '')
      const customPrompt = String(call.args.prompt ?? '').trim()
      const mask =
        typeof call.args.mask === 'string' && call.args.mask
          ? call.args.mask
          : undefined
      const operationId =
        typeof call.args.operationId === 'string'
          ? call.args.operationId.trim()
          : ''
      const itemId =
        typeof call.args.itemId === 'string' ? call.args.itemId.trim() : ''
      const target = state.nodes.find((node) => node.id === nodeId)

      if (!target || target.type !== 'cine') {
        return { ok: false, error: at('canvas.targetNodeNotFound') }
      }

      let operation: NodeOperation | undefined
      let operationPrompt = ''
      if (operationId) {
        operation = operationsForKind(target.data.kind).find(
          (entry) => entry.id === operationId
        )
        if (!operation) {
          return {
            ok: false,
            error: at('canvas.operationUnsupported', { operationId })
          }
        }
        const item = itemId
          ? operation.menu?.find((entry) => entry.id === itemId)
          : undefined
        if (itemId && !item) {
          return {
            ok: false,
            error: at('canvas.operationItemUnsupported', {
              operationId,
              itemId
            })
          }
        }
        operationPrompt = buildOperationPrompt(operation, item)
        if (operationId === 'image-to-3d') operationPrompt = ''
        if (!operationPrompt && operationId !== 'image-to-3d') {
          return {
            ok: false,
            error: at('canvas.operationNeedsItemOrPrompt', { operationId })
          }
        }
      }

      const prompt = customPrompt || operationPrompt
      if (!prompt && operationId !== 'image-to-3d') {
        return { ok: false, error: at('canvas.promptRequired') }
      }

      const targetOutput =
        target.data.kind === 'image'
          ? 'image'
          : target.data.kind === 'video'
            ? 'video'
            : target.data.kind === 'audio'
              ? 'audio'
              : undefined
      const selectedModel = targetOutput
        ? call.scope.generationModels?.[targetOutput]
        : undefined
      const effectiveModelKey =
        operationId === 'image-to-3d' ? modelKey : (selectedModel ?? modelKey)

      const explicitRefs = Array.isArray(call.args.refNodeIds)
        ? call.args.refNodeIds.filter(
            (id): id is string => typeof id === 'string' && Boolean(id)
          )
        : []
      const libraryRefs: LibraryRefInput[] = Array.isArray(
        call.args.libraryRefs
      )
        ? call.args.libraryRefs
            .filter(
              (item): item is Record<string, unknown> =>
                Boolean(item) &&
                typeof item === 'object' &&
                !Array.isArray(item)
            )
            .map((item): LibraryRefInput => {
              const role = item.role
              return {
                path: String(item.path ?? ''),
                kind: item.kind === 'video' ? 'video' : 'image',
                ...(role === 'firstFrame' ||
                role === 'lastFrame' ||
                role === 'reference'
                  ? { role: role as ReferenceInput['role'] }
                  : {})
              }
            })
            .filter((item) => item.path)
        : []

      const matchedLibraryNodeIds = libraryRefs
        .map((ref) => findNodeWithOutput(ref.path, 'global'))
        .filter((id): id is string => Boolean(id))
      const refNodeIds = [
        ...new Set([...explicitRefs, ...matchedLibraryNodeIds])
      ]
      const autoRefNodeIds =
        explicitRefs.length === 0 && libraryRefs.length === 0
          ? upstreamNodeIds(nodeId)
          : refNodeIds

      const libraryNodes: CanvasCommandNode[] = []
      const libraryNodeIds: string[] = []
      const matchedPaths = new Set(
        libraryRefs
          .map((ref) =>
            findNodeWithOutput(ref.path, 'global') ? ref.path : ''
          )
          .filter(Boolean)
      )
      let offsetY = 0
      for (const ref of libraryRefs) {
        if (matchedPaths.has(ref.path)) continue
        const node = libraryAssetNode(ref, target, state.nodes, offsetY)
        libraryNodes.push(node)
        libraryNodeIds.push(node.id)
        offsetY += NODE_META[ref.kind].height + TITLE_HEIGHT + 24
      }

      const collected = buildReferences(
        [...autoRefNodeIds, ...libraryNodeIds],
        libraryRefs
      )
      if (operationId) {
        const self = selectedNodeOutput(target)
        if (
          self?.kind === 'image' &&
          collected.refs.length < 3 &&
          !collected.refs.some(
            (ref) =>
              ref.path === self.path &&
              (ref.scope ?? 'project') === (self.scope ?? 'project')
          )
        ) {
          collected.refs.push({
            path: self.path,
            role: 'reference',
            ...(self.scope ? { scope: self.scope } : {})
          })
        }
      }
      if (
        (explicitRefs.length > 0 || libraryRefs.length > 0) &&
        collected.refs.length === 0 &&
        !collected.video
      ) {
        return {
          ok: false,
          error: at('canvas.referenceAssetsMissing')
        }
      }

      const baseParams =
        call.args.params &&
        typeof call.args.params === 'object' &&
        !Array.isArray(call.args.params)
          ? { ...(call.args.params as Record<string, unknown>) }
          : {}
      const negativePrompt =
        typeof call.args.negativePrompt === 'string'
          ? call.args.negativePrompt.trim()
          : ''
      if (negativePrompt) {
        baseParams.negative_prompt = negativePrompt
      }

      let finalPrompt = prompt
      let finalParams = baseParams
      let outpaintRatio: { exact?: boolean; effective?: string } | undefined
      if (operationId === 'outpaint') {
        if (!isOutpaintRatio(itemId)) {
          return { ok: false, error: at('canvas.outpaintRatioRequired') }
        }
        const model = await findModelByKey(effectiveModelKey)
        if (!model) {
          return {
            ok: false,
            error: at('canvas.outpaintModelMissing')
          }
        }
        if (!modelInputs(model).includes('image')) {
          return {
            ok: false,
            error: at('canvas.outpaintModelNeedsImageInput')
          }
        }
        const support = planOutpaint(model, prompt, itemId, baseParams)
        if (!support.supported) {
          return {
            ok: false,
            error:
              support.reason ??
              at('canvas.outpaintRatioUnsupported', { ratio: itemId })
          }
        }
        finalPrompt = support.prompt
        finalParams = support.params
        outpaintRatio = {
          exact: support.exact,
          effective: support.effective
        }
      }

      let model3dNodeId: string | undefined
      let model3dNodeCommand: CanvasCommand | undefined
      if (operationId === 'image-to-3d') {
        const self = selectedNodeOutput(target)
        if (!self || self.kind !== 'image') {
          return {
            ok: false,
            error: at('canvas.operationNeedsItemOrPrompt', { operationId })
          }
        }
        model3dNodeId = 'model3d-' + crypto.randomUUID().slice(0, 8)
        const targetWidth = target.measured?.width ?? target.width ?? 400
        model3dNodeCommand = {
          type: 'addNode',
          node: {
            id: model3dNodeId,
            type: 'cine',
            position: {
              x: target.position.x + targetWidth + 48,
              y: target.position.y
            },
            data: {
              kind: 'model3d',
              title: target.data.title + ' · 3D',
              status: 'idle',
              model3dSource: 'image',
              model3dSourcePath: self.path,
              model3dSourceNodeId: target.id,
              inputMode: 'image-to-3d',
              templates: []
            }
          }
        } as unknown as CanvasCommand
      }

      const count =
        typeof call.args.count === 'number' ? call.args.count : undefined

      try {
        const proposal = await window.api.agent.proposalCreate({
          turnId: call.turnId,
          request: {
            nodeId: model3dNodeId ?? nodeId,
            modelKey: effectiveModelKey,
            prompt: finalPrompt,
            params: finalParams,
            ...(operationId ? { op: operationId } : {}),
            ...(mask ? { mask } : {}),
            ...(collected.refs.length > 0 ? { refs: collected.refs } : {}),
            ...(collected.video ? { video: collected.video } : {})
          },
          nodeTitle: nodeTitleOf(target),
          ...(count !== undefined ? { count } : {})
        })

        const commands: CanvasCommand[] = libraryNodes.map((node) => ({
          type: 'addNode',
          node
        }))
        if (model3dNodeCommand && model3dNodeId) {
          commands.push(model3dNodeCommand)
          commands.push({
            type: 'connect',
            edge: {
              id: 'edge-' + crypto.randomUUID().slice(0, 8),
              source: nodeId,
              target: model3dNodeId,
              type: 'flow',
              data: { role: 'auto' }
            }
          } as unknown as CanvasCommand)
        }
        const existingSources = new Set(
          state.edges
            .filter((edge) => edge.target === nodeId)
            .map((edge) => edge.source)
        )
        const knownNodeIds = new Set([
          ...state.nodes.map((node) => node.id),
          ...libraryNodeIds
        ])
        const connectedNodeIds: string[] = []

        for (const sourceId of [...autoRefNodeIds, ...libraryNodeIds]) {
          if (sourceId === nodeId) continue
          if (!knownNodeIds.has(sourceId)) continue
          if (existingSources.has(sourceId)) {
            connectedNodeIds.push(sourceId)
            continue
          }
          existingSources.add(sourceId)
          connectedNodeIds.push(sourceId)
          commands.push({
            type: 'connect',
            edge: {
              id: `edge-${crypto.randomUUID().slice(0, 8)}`,
              source: sourceId,
              target: nodeId,
              type: 'flow',
              data: { role: 'auto' }
            }
          })
        }

        commands.push({
          type: 'updatePrompt',
          nodeId: model3dNodeId ?? nodeId,
          prompt
        })

        const change = useCanvasStore
          .getState()
          .applyCommands(commands, call.turnId)

        useCanvasStore.setState({
          nodes: useCanvasStore.getState().nodes.map((node) => ({
            ...node,
            selected: node.id === nodeId
          }))
        })

        return {
          ok: true,
          result: {
            ...proposalSummary(proposal),
            refs: collected.refs.map((ref) => ({
              path: ref.path,
              role: ref.role,
              scope: ref.scope ?? 'project'
            })),
            videoRef: collected.video
              ? {
                  path: collected.video.path,
                  scope: collected.video.scope ?? 'project'
                }
              : null,
            createdNodeIds: change.createdNodeIds,
            connectedNodeIds,
            ...(outpaintRatio ? { outpaintRatio } : {})
          },
          change
        }
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : at('canvas.proposalCreateFailed')
        }
      }
    }
  }

  const canvasHandler = canvasHandlers[call.name]
  if (canvasHandler) return canvasHandler(call)

  return {
    ok: false,
    error: at('canvas.toolNotImplemented', { name: call.name })
  }
}

