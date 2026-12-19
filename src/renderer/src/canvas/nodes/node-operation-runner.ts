import i18n from '../../i18n'
import type { AgentTurnChange } from '@shared/agent'

const nr = i18n.getFixedT(null, 'canvas-node-runner') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
const nt = i18n.getFixedT(null, 'node-operations') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
import { GRID_SPLIT_CELL_WIDTH, type NodeKind } from '@shared/canvas-schema'
import {
  isVideoOperation,
  type VideoOperationId
} from '@shared/operation-schema'
import {
  nodeOperationAgentSpec,
  validateNodeOperationParams,
  type NodeOperationParamSpec
} from '@shared/node-operation-specs'
import {
  parseAspectRatio,
  type SplitAvMode,
  type StemMode,
  type SubtitleRect,
  type VisionRect
} from '@shared/media'
import {
  absolutePosition,
  isGroupNode,
  nodeSize,
  selectedNodeOutput,
  useCanvasStore,
  type CanvasNode
} from '../../stores/canvas'
import { trackDepthTask } from '../../stores/depth-tasks'
import { trackStemTask } from '../../stores/stem-tasks'
import { trackVisionTask } from '../../stores/vision-tasks'
import { useUIStore } from '../../stores/ui'
import {
  buildOperationPrompt,
  operationsForKind,
  type NodeOperation,
  type OperationContext,
  type OperationMenuItem
} from './node-operations'
import { createStudyNodeFromVideo } from './film-study-runner'
import { addModel3dStageCamera, captureModel3dToImage, orbitModel3dToGroup } from './model3d-actions'
import { getModel3dViewerHandle } from './model3d-viewer-registry'

export type NodeOperationUiEffect =
  | {
      type: 'crop-dialog'
      path: string
      scope?: 'project' | 'global'
      width?: number
      height?: number
    }
  | { type: 'trim-dialog'; duration: number }
  | { type: 'video-crop-dialog'; defaultRatio: string }
  | {
      type: 'mask-dialog'
      op: NodeOperation
      item?: OperationMenuItem
      prompt: string
    }
  | {
      type: 'ai-dialog'
      op: NodeOperation
      item?: OperationMenuItem
      prompt: string
    }
  | {
      type: 'subtitle-dialog'
      mode: 'delogo' | 'vision'
      title: string
      path: string
      scope?: 'project' | 'global'
      width?: number
      height?: number
    }
  | {
      type: 'subject-dialog'
      mode: 'remove' | 'modify' | 'replace'
      title: string
      path: string
      scope?: 'project' | 'global'
      width?: number
      height?: number
    }
  | {
      type: 'box-dialog'
      purpose: 'cutout'
      path: string
      scope?: 'project' | 'global'
      width?: number
      height?: number
    }
  | { type: 'depth-dialog'; duration: number }
  | { type: 'sphere-dialog'; kind: 'light' | 'camera' }
  | {
      type: 'settings'
      panel: 'models' | 'components'
      message: string
    }

export interface NodeOperationUiHost {
  effect: (effect: NodeOperationUiEffect) => void
  toast: (message: string, kind?: 'info' | 'error') => void
  setRunning?: (running: boolean) => void
  getCurrentTime?: (nodeId: string) => number | undefined
}

export interface NodeOperationRequest {
  nodeId: string
  operationId: string
  itemId?: string
  params?: Record<string, unknown>
  turnId?: string
}

export interface NodeOperationResult {
  ok: boolean
  result?: unknown
  error?: string
  change?: AgentTurnChange
  needsUi?: boolean
  needsGeneration?: boolean
}

export interface NodeOperationSummary {
  id: string
  label: string
  section?: string
  implemented: boolean
  agentExecutable: boolean
  generationProposable: boolean
  requiresConfirm: boolean
  requires?: NodeOperation['requires']
  outputTarget?: 'version' | 'new-node'
  reason?: string
  hint?: string
  menu?: OperationMenuItem[]
  prompt?: string
  itemPrompts?: Record<string, string>
  params?: NodeOperationParamSpec[]
}

export interface NodeOperationsSummary {
  node: {
    id: string
    title: string
    kind: string
    outputKind?: string
    hasAudio?: boolean
  }
  operations: NodeOperationSummary[]
}

function emptyChange(): AgentTurnChange {
  return {
    createdNodeIds: [],
    updatedNodeIds: [],
    deletedNodeIds: [],
    createdEdgeIds: [],
    deletedEdgeIds: [],
    previousTitles: {},
    previousPositions: {}
  }
}

function findNode(nodeId: string): CanvasNode | undefined {
  return useCanvasStore.getState().nodes.find((node) => node.id === nodeId)
}

function operationContext(node: CanvasNode) {
  const output = selectedNodeOutput(node)
  return {
    kind: node.data.kind as NodeKind,
    hasOutput: Boolean(output),
    hasAudio: output?.hasAudio,
    modelKey: node.data.modelKey as string | undefined
  }
}

export function listNodeOperations(
  nodeId: string
): NodeOperationsSummary | null {
  const node = findNode(nodeId)
  if (!node || node.type !== 'cine') return null
  const ctx = operationContext(node)
  const output = selectedNodeOutput(node)

  return {
    node: {
      id: node.id,
      title: String(node.data.title ?? ''),
      kind: node.data.kind,
      ...(output ? { outputKind: output.kind } : {}),
      ...(output?.hasAudio !== undefined ? { hasAudio: output.hasAudio } : {})
    },
    operations: operationsForKind(ctx.kind).map((op) => {
      const spec = nodeOperationAgentSpec(op.id)
      const reason = op.disabledReason?.(ctx) ?? null
      return {
        id: op.id,
        label: op.label,
        ...(op.section ? { section: op.section } : {}),
        implemented: op.implemented === true,
        agentExecutable: op.implemented === true && spec?.executable === true,
        generationProposable:
          op.implemented === true && spec?.generationProposable === true,
        requiresConfirm: spec?.requiresConfirm === true,
        ...(op.requires ? { requires: op.requires } : {}),
        ...(op.outputTarget ? { outputTarget: op.outputTarget } : {}),
        ...(reason ? { reason } : spec?.reason ? { reason: spec.reason } : {}),
        ...(op.hint ? { hint: op.hint } : {}),
        ...(op.menu ? { menu: op.menu } : {}),
        ...(op.prompt ? { prompt: op.prompt } : {}),
        ...(op.promptByItem ? { itemPrompts: op.promptByItem } : {}),
        ...(spec?.params && spec.params.length > 0
          ? { params: spec.params }
          : {})
      }
    })
  }
}

function trackTurn(
  request: NodeOperationRequest,
  before: { nodes: Set<string>; edges: Set<string> }
): AgentTurnChange {
  const state = useCanvasStore.getState()
  const change = emptyChange()
  const afterNodes = new Set(state.nodes.map((node) => node.id))
  const afterEdges = new Set(state.edges.map((edge) => edge.id))

  change.createdNodeIds.push(
    ...[...afterNodes].filter((id) => !before.nodes.has(id))
  )
  change.deletedNodeIds.push(
    ...[...before.nodes].filter((id) => !afterNodes.has(id))
  )
  change.createdEdgeIds.push(
    ...[...afterEdges].filter((id) => !before.edges.has(id))
  )
  change.deletedEdgeIds.push(
    ...[...before.edges].filter((id) => !afterEdges.has(id))
  )
  return change
}

function snapshot() {
  const state = useCanvasStore.getState()
  return {
    nodes: new Set(state.nodes.map((node) => node.id)),
    edges: new Set(state.edges.map((edge) => edge.id))
  }
}

function originFor(node: CanvasNode): { x: number; y: number } {
  const state = useCanvasStore.getState()
  const base = absolutePosition(node, state.nodes)
  return { x: base.x + nodeSize(node).width + 48, y: base.y }
}

function markFailed(nodeId: string, error: unknown): void {
  useCanvasStore.getState().patchNodeData(nodeId, {
    status: 'error',
    error: error instanceof Error ? error.message : String(error)
  })
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function rectParam(params: Record<string, unknown>): SubtitleRect | null {
  const value = params.rect
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const rect = value as Record<string, unknown>
  if (
    typeof rect.x !== 'number' ||
    typeof rect.y !== 'number' ||
    typeof rect.width !== 'number' ||
    typeof rect.height !== 'number'
  ) {
    return null
  }
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height
  }
}

async function visionReady(): Promise<boolean> {
  try {
    const status = await window.api.components.status()
    return (
      status.find((item) => item.kind === 'depth-runtime')?.state ===
        'installed' &&
      status.find((item) => item.kind === 'vision-models')?.state ===
        'installed'
    )
  } catch {
    return false
  }
}

async function depthReady(): Promise<boolean> {
  try {
    const status = await window.api.components.status()
    return (
      status.find((item) => item.kind === 'depth-runtime')?.state ===
        'installed' &&
      status.find((item) => item.kind === 'depth-model')?.state === 'installed'
    )
  } catch {
    return false
  }
}

function needsVision(host?: NodeOperationUiHost): NodeOperationResult {
  if (host) {
    host.effect({
      type: 'settings',
      panel: 'components',
      message: nr('nodeRunner.visionRuntimeMissing')
    })
    return { ok: false, needsUi: true, error: nr('nodeRunner.visionComponentRequired') }
  }
  return {
    ok: false,
    error: nr('nodeRunner.visionRuntimeMissing')
  }
}

async function stemReady(
  host?: NodeOperationUiHost
): Promise<NodeOperationResult | null> {
  let runtime = false
  let model = false
  try {
    const status = await window.api.components.status()
    runtime =
      status.find((item) => item.kind === 'depth-runtime')?.state ===
      'installed'
    model =
      status.find((item) => item.kind === 'stem-model')?.state === 'installed'
  } catch {
    // 状态读取失败时交给主进程兜底报错
    return null
  }

  if (runtime && model) return null

  const message = !runtime
    ? nr('nodeRunner.stemRuntimeMissing')
    : nr('nodeRunner.stemModelMissing')

  if (host) {
    host.effect({ type: 'settings', panel: 'components', message })
    return { ok: false, needsUi: true, error: message }
  }
  return { ok: false, error: message }
}

function stemModeLabel(mode: StemMode): string {
  return mode === 'vocal' ? nr('nodeRunner.vocal') : nr('nodeRunner.background')
}

// 操作定义保留中文 label 给 Agent 与回退，界面文案优先用 labelKey
function opLabel(op: NodeOperation): string {
  return op.labelKey ? nt(op.labelKey) : op.label
}

function itemLabel(item: OperationMenuItem | undefined, fallback = ''): string {
  if (!item) return fallback
  return item.labelKey ? nt(item.labelKey) : item.label
}

function requiresLabel(requires: NodeOperation['requires']): string {
  if (!requires) return ''
  return requires.labelKey ? nt(requires.labelKey) : requires.label
}

function disabledReasonOf(
  op: NodeOperation,
  ctx: OperationContext
): string | null {
  const reason = op.disabledReason?.(ctx) ?? null
  if (!reason) return null
  return op.disabledReasonKey ? nt(op.disabledReasonKey) : reason
}

function openAiDialog(
  host: NodeOperationUiHost | undefined,
  op: NodeOperation,
  item: OperationMenuItem | undefined
): NodeOperationResult {
  const prompt = buildOperationPrompt(op, item)
  if (!host) {
    return {
      ok: false,
      needsGeneration: true,
      error: nr('nodeRunner.needsModelPropose', {
        label: itemLabel(item) || opLabel(op)
      })
    }
  }
  if (!prompt) {
    return {
      ok: false,
      error: nr('nodeRunner.missingPrompt', {
        label: itemLabel(item) || opLabel(op)
      })
    }
  }
  host.effect({
    type: op.mask ? 'mask-dialog' : 'ai-dialog',
    op,
    ...(item ? { item } : {}),
    prompt
  })
  return { ok: true, result: { dialog: op.mask ? 'mask' : 'ai' } }
}

async function executeGridSplit(
  request: NodeOperationRequest,
  node: CanvasNode,
  item: OperationMenuItem | undefined,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  if (!item || item.id === 'custom') {
    return {
      ok: false,
      error:
        item?.id === 'custom'
          ? nr('nodeRunner.gridCustomNotOpen')
          : nr('nodeRunner.gridNeedSize')
    }
  }
  const [rows, cols] = item.id.split('x').map(Number)
  if (!rows || !cols) return { ok: false, error: nr('nodeRunner.gridInvalid') }

  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }

  host?.setRunning?.(true)
  consumeToast(host, nr('nodeRunner.splitting', { rows, cols }))

  const groupCount = useCanvasStore.getState().nodes.filter(isGroupNode).length
  const pendingIds = useCanvasStore
    .getState()
    .addPendingNodes(
      'image',
      originFor(node),
      rows * cols,
      `${node.data.title} · ${nr('nodeRunner.splitTitle')}`,
      node.id,
      {
        columns: cols,
        cellWidth: GRID_SPLIT_CELL_WIDTH,
        groupTitle: nr('nodeRunner.gridGroup', { index: groupCount + 1 }),
        groupColor: 'green'
      }
    )

  try {
    const result = await window.api.media.splitGrid({
      path: output.path,
      rows,
      cols
    })
    const state = useCanvasStore.getState()
    result.assets.forEach((asset, index) => {
      const pendingId = pendingIds[index]
      if (pendingId) state.applyOutput(pendingId, asset, 'grid-split')
    })
    consumeToast(host, nr('nodeRunner.splitDone', { count: result.assets.length }))
    return {
      ok: true,
      result: {
        rowCount: rows,
        columnCount: cols,
        cellCount: result.assets.length,
        createdNodeIds: pendingIds
      }
    }
  } catch (error) {
    pendingIds.forEach((id) => markFailed(id, error))
    const message = errorMessage(error, nr('nodeRunner.splitFailed'))
    host?.toast(message, 'error')
    return { ok: false, error: message }
  } finally {
    host?.setRunning?.(false)
  }
}

function consumeToast(
  host: NodeOperationUiHost | undefined,
  message: string,
  kind: 'info' | 'error' = 'info'
): void {
  host?.toast(message, kind)
}

async function executeCrop(
  request: NodeOperationRequest,
  node: CanvasNode,
  item: OperationMenuItem | undefined,
  params: Record<string, unknown>,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }
  const rect = rectParam(params)

  if (!item || item.id === 'free') {
    if (!rect) {
      if (!host) {
        return {
          ok: false,
          needsUi: true,
          error: nr('nodeRunner.cropNeedRect')
        }
      }
      const probe =
        output.width && output.height
          ? { width: output.width, height: output.height }
          : await window.api.media.probe(output.path)
      if (!probe.width || !probe.height) {
        return { ok: false, error: nr('nodeRunner.imageSizeFailed') }
      }
      host.effect({
        type: 'crop-dialog',
        path: output.path,
        ...(output.scope ? { scope: output.scope } : {}),
        width: probe.width,
        height: probe.height
      })
      return { ok: true, result: { dialog: 'crop' } }
    }
  }

  const targetTitle = rect
    ? nr('nodeRunner.cropFree')
    : itemLabel(item, nr('nodeRunner.crop'))
  const pendingId = useCanvasStore
    .getState()
    .addPendingNodes(
      'image',
      originFor(node),
      1,
      `${node.data.title} · ${targetTitle}`,
      node.id
    )[0]

  host?.setRunning?.(true)
  consumeToast(
    host,
    rect
      ? nr('nodeRunner.cropping')
      : nr('nodeRunner.croppingTo', { label: itemLabel(item) })
  )

  try {
    const result = rect
      ? await window.api.media.cropImageRect({ path: output.path, ...rect })
      : await window.api.media.cropImage({
          path: output.path,
          ratio: item?.id ?? '1:1'
        })
    useCanvasStore
      .getState()
      .applyOutput(pendingId, result.asset, rect ? 'crop-free' : 'crop')
    consumeToast(
      host,
      nr('nodeRunner.cropDone', {
        width: result.asset.width ?? 0,
        height: result.asset.height ?? 0
      })
    )
    return {
      ok: true,
      result: {
        createdNodeId: pendingId,
        outputId: result.asset.id,
        width: result.asset.width ?? null,
        height: result.asset.height ?? null
      }
    }
  } catch (error) {
    markFailed(pendingId, error)
    const message = errorMessage(error, nr('nodeRunner.cropFailed'))
    host?.toast(message, 'error')
    return { ok: false, error: message }
  } finally {
    host?.setRunning?.(false)
  }
}

async function executeVideoCrop(
  node: CanvasNode,
  item: OperationMenuItem | undefined,
  params: Record<string, unknown>,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }
  if (!item) return { ok: false, error: nr('nodeRunner.needRatio') }

  const customRatio =
    typeof params.ratio === 'string' ? params.ratio.trim() : ''
  const ratio = item.id === 'custom' ? customRatio : item.id
  if (item.id === 'custom' && !ratio) {
    if (!host) {
      return {
        ok: false,
        needsUi: true,
        error: nr('nodeRunner.customCropNeedRatio')
      }
    }
    host.effect({ type: 'video-crop-dialog', defaultRatio: '16:9' })
    return { ok: true, result: { dialog: 'video-crop' } }
  }
  if (!parseAspectRatio(ratio)) {
    return { ok: false, error: nr('nodeRunner.invalidRatio') }
  }

  const cropLabel = item.id === 'custom' ? ratio : itemLabel(item)
  const pendingId = useCanvasStore
    .getState()
    .addPendingNodes(
      'video',
      originFor(node),
      1,
      `${node.data.title} · ${nr('nodeRunner.cropRatioTitle', { label: cropLabel })}`,
      node.id
    )[0]

  host?.setRunning?.(true)
  consumeToast(host, nr('nodeRunner.croppingToLabel', { label: cropLabel }))
  try {
    const result = await window.api.media.cropVideo({
      path: output.path,
      ratio
    })
    useCanvasStore.getState().applyOutput(pendingId, result.asset, 'video-crop')
    consumeToast(
      host,
      nr('nodeRunner.cropRatioDone', {
        width: result.asset.width ?? 0,
        height: result.asset.height ?? 0
      })
    )
    return {
      ok: true,
      result: {
        createdNodeId: pendingId,
        outputId: result.asset.id,
        width: result.asset.width ?? null,
        height: result.asset.height ?? null
      }
    }
  } catch (error) {
    markFailed(pendingId, error)
    const message = errorMessage(error, nr('nodeRunner.cropRatioFailed'))
    host?.toast(message, 'error')
    return { ok: false, error: message }
  } finally {
    host?.setRunning?.(false)
  }
}

async function executeFrame(
  request: NodeOperationRequest,
  node: CanvasNode,
  item: OperationMenuItem | undefined,
  params: Record<string, unknown>,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }
  if (!item) return { ok: false, error: nr('nodeRunner.extractNeedFrame') }

  const time =
    item.id === 'current'
      ? typeof params.time === 'number'
        ? params.time
        : (host?.getCurrentTime?.(node.id) ?? 0)
      : undefined

  host?.setRunning?.(true)
  consumeToast(host, nr('nodeRunner.extracting', { label: itemLabel(item) }))
  const pendingId = useCanvasStore
    .getState()
    .addPendingNodes(
      'image',
      originFor(node),
      1,
      `${node.data.title} · ${itemLabel(item)}`,
      node.id
    )[0]

  try {
    const result = await window.api.media.extractFrame({
      path: output.path,
      mode: item.id as 'first' | 'last' | 'current',
      ...(time !== undefined ? { time } : {})
    })
    useCanvasStore
      .getState()
      .applyOutput(pendingId, result.asset, `frame-${item.id}`)
    consumeToast(host, nr('nodeRunner.extractDone', { label: itemLabel(item) }))
    return {
      ok: true,
      result: {
        createdNodeId: pendingId,
        mode: item.id,
        outputId: result.asset.id
      }
    }
  } catch (error) {
    markFailed(pendingId, error)
    const message = errorMessage(error, nr('nodeRunner.extractFailed'))
    host?.toast(message, 'error')
    return { ok: false, error: message }
  } finally {
    host?.setRunning?.(false)
  }
}

async function executeSplitAv(
  request: NodeOperationRequest,
  node: CanvasNode,
  item: OperationMenuItem | undefined,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }

  const mode = (item?.id as SplitAvMode | undefined) ?? 'av'
  if (mode !== 'av' && mode !== 'vocal' && mode !== 'background') {
    return { ok: false, error: nr('nodeRunner.unsupportedSeparate', { mode }) }
  }
  if (node.data.kind === 'audio' && mode === 'av') {
    return {
      ok: false,
      error: nr('nodeRunner.audioNodeNoSeparate')
    }
  }

  if (mode !== 'av') {
    const notReady = await stemReady(host)
    if (notReady) return notReady
  }

  const state = useCanvasStore.getState()
  const origin = originFor(node)
  const sourceTitle = String(node.data.title ?? '素材')
  const hasVideo = node.data.kind === 'video'
  const groupCount = state.nodes.filter(isGroupNode).length

  if (mode === 'av') {
    const pendingVideoId = state.addPendingNodes(
      'video',
      origin,
      1,
      `${sourceTitle} · ${nr('nodeRunner.silent')}`,
      node.id
    )[0]
    const pendingAudioId = state.addPendingNodes(
      'audio',
      { x: origin.x, y: origin.y + 420 },
      1,
      `${sourceTitle} · ${nr('nodeRunner.audioTrack')}`,
      node.id
    )[0]
    const groupId = state.createGroupFromNodes(
      [pendingVideoId, pendingAudioId],
      {
        columns: 1,
        title: nr('nodeRunner.avGroup', { index: groupCount + 1 }),
        color: 'cyan'
      }
    )

    host?.setRunning?.(true)
    consumeToast(host, nr('nodeRunner.separating'))

    try {
      const result = await window.api.media.splitAv({ path: output.path })
      useCanvasStore
        .getState()
        .applyOutput(pendingVideoId, result.video, 'split-av-video')
      if (result.audio) {
        useCanvasStore
          .getState()
          .applyOutput(pendingAudioId, result.audio, 'split-av-audio')
      } else {
        markFailed(pendingAudioId, nr('nodeRunner.noAudioTrack'))
      }
      consumeToast(
        host,
        result.audio ? nr('nodeRunner.separatedBoth') : nr('nodeRunner.separatedSilent')
      )
      return {
        ok: true,
        result: {
          videoNodeId: pendingVideoId,
          audioNodeId: result.audio ? pendingAudioId : null,
          groupId
        }
      }
    } catch (error) {
      markFailed(pendingVideoId, error)
      markFailed(pendingAudioId, error)
      const message = errorMessage(error, nr('nodeRunner.separateFailed'))
      host?.toast(message, 'error')
      return { ok: false, error: message }
    } finally {
      host?.setRunning?.(false)
    }
  }

  const pendingVideoId = hasVideo
    ? state.addPendingNodes(
        'video',
        origin,
        1,
        `${sourceTitle} · ${nr('nodeRunner.silent')}`,
        node.id
      )[0]
    : undefined
  const pendingAudioId = state.addPendingNodes(
    'audio',
    hasVideo ? { x: origin.x, y: origin.y + 420 } : origin,
    1,
    `${sourceTitle} · ${mode === 'vocal' ? nr('nodeRunner.vocalShort') : nr('nodeRunner.backgroundShort')}`,
    node.id
  )[0]
  const pendingIds = [pendingVideoId, pendingAudioId].filter(
    (id): id is string => Boolean(id)
  )

  const groupId =
    hasVideo && pendingVideoId
      ? state.createGroupFromNodes([pendingVideoId, pendingAudioId], {
          columns: 1,
          title: nr('nodeRunner.stemGroup', { label: stemModeLabel(mode), index: groupCount + 1 }),
          color: 'cyan'
        })
      : null

  // 先写入模式/源节点/占位 ID，再做异步启动；这样工程自动保存或切换时
  // 即使 taskId 还没回来，也能识别出这是未完成的分离占位节点。
  for (const id of pendingIds) {
    useCanvasStore.getState().patchNodeData(id, {
      stemMode: mode,
      stemSourceNodeId: node.id,
      stemPendingIds: pendingIds
    })
  }

  try {
    const { taskId, queuePosition } = await window.api.media.startStemTask({
      path: output.path,
      mode,
      sourceKind: node.data.kind === 'video' ? 'video' : 'audio',
      title: sourceTitle
    })

    trackStemTask(taskId, {
      ...(pendingVideoId ? { pendingVideoId } : {}),
      pendingAudioId,
      sourceNodeId: node.id,
      mode,
      title: stemModeLabel(mode)
    })

    for (const id of pendingIds) {
      useCanvasStore.getState().patchNodeData(id, {
        status: queuePosition > 1 ? 'queued' : 'running',
        progress: 0,
        error: undefined,
        stemTaskId: taskId,
        stemQueuePosition: queuePosition,
        stemMode: mode,
        stemSourceNodeId: node.id,
        stemPendingIds: pendingIds
      })
    }

    consumeToast(host, nr('nodeRunner.stemStarted', { label: stemModeLabel(mode) }))
    return {
      ok: true,
      result: {
        taskId,
        pendingVideoId: pendingVideoId ?? null,
        pendingAudioId,
        groupId
      }
    }
  } catch (error) {
    for (const id of pendingIds) markFailed(id, error)
    const message = errorMessage(error, nr('nodeRunner.stemFailed', { label: stemModeLabel(mode) }))
    host?.toast(message, 'error')
    return { ok: false, error: message }
  }
}

async function executeTrim(
  request: NodeOperationRequest,
  node: CanvasNode,
  params: Record<string, unknown>,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }

  const start = typeof params.start === 'number' ? params.start : undefined
  const end = typeof params.end === 'number' ? params.end : undefined
  if (start === undefined || end === undefined) {
    if (!host) {
      return {
        ok: false,
        needsUi: true,
        error: nr('nodeRunner.trimNeedParams')
      }
    }
    const duration =
      output.duration && output.duration > 0
        ? output.duration
        : (await window.api.media.probe(output.path)).duration
    if (!duration) return { ok: false, error: nr('nodeRunner.durationFailed') }
    host.effect({ type: 'trim-dialog', duration })
    return { ok: true, result: { dialog: 'trim' } }
  }
  if (end <= start) {
    return { ok: false, error: nr('nodeRunner.endBeforeStart') }
  }

  const pendingId = useCanvasStore
    .getState()
    .addPendingNodes(
      'video',
      originFor(node),
      1,
      `${node.data.title} · ${nr('nodeRunner.trimTitle')}`,
      node.id
    )[0]

  host?.setRunning?.(true)
  consumeToast(host, nr('nodeRunner.trimming'))
  try {
    const result = await window.api.media.trimVideo({
      path: output.path,
      start,
      end
    })
    useCanvasStore.getState().applyOutput(pendingId, result.asset, 'trim')
    consumeToast(
      host,
      nr('nodeRunner.trimDone', {
        seconds: (result.asset.duration ?? end - start).toFixed(1)
      })
    )
    return {
      ok: true,
      result: {
        createdNodeId: pendingId,
        outputId: result.asset.id,
        duration: result.asset.duration ?? end - start
      }
    }
  } catch (error) {
    markFailed(pendingId, error)
    const message = errorMessage(error, nr('nodeRunner.trimFailed'))
    host?.toast(message, 'error')
    return { ok: false, error: message }
  } finally {
    host?.setRunning?.(false)
  }
}

async function executeFilmStudy(
  _request: NodeOperationRequest,
  node: CanvasNode,
  params: Record<string, unknown>,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  if (node.type !== 'cine' || node.data.kind !== 'video') {
    return { ok: false, error: nr('nodeRunner.studyVideoOnly') }
  }
  const interval = typeof params.interval === 'number' ? params.interval : 0
  const studyNodeId = createStudyNodeFromVideo(node.id, interval)
  if (!studyNodeId) {
    return { ok: false, error: nr('nodeRunner.studyNoVideo') }
  }

  consumeToast(
    host,
    interval > 0
      ? nr('nodeRunner.studyCreatedInterval', { interval })
      : nr('nodeRunner.studyCreatedPending')
  )
  return {
    ok: true,
    result: { studyNodeId }
  }
}

async function executeMotionCapture(
  request: NodeOperationRequest,
  node: CanvasNode,
  params: Record<string, unknown>,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }

  const quality =
    params.quality === 'standard' || params.quality === 'long'
      ? params.quality
      : 'fast'
  const fps = typeof params.fps === 'number' ? params.fps : 0
  const explicit =
    typeof params.quality === 'string' || typeof params.fps === 'number'

  if (!explicit && host) {
    if (!(await depthReady())) {
      host.effect({
        type: 'settings',
        panel: 'components',
        message:
          nr('nodeRunner.depthRuntimeMissing')
      })
      return { ok: false, needsUi: true, error: nr('nodeRunner.depthComponentRequired') }
    }
    const probe = await window.api.media.probe(output.path)
    if (!probe.duration) {
      return { ok: false, error: nr('nodeRunner.durationFailed') }
    }
    host.effect({ type: 'depth-dialog', duration: probe.duration })
    return { ok: true, result: { dialog: 'depth' } }
  }

  if (!(await depthReady())) {
    if (host) {
      host.effect({
        type: 'settings',
        panel: 'components',
        message:
          nr('nodeRunner.depthRuntimeMissing2')
      })
      return { ok: false, error: nr('nodeRunner.depthComponentRequired') }
    }
    return {
      ok: false,
      error: nr('nodeRunner.depthRuntimeMissing2')
    }
  }

  const pendingId = useCanvasStore
    .getState()
    .addPendingNodes(
      'video',
      originFor(node),
      1,
      `${node.data.title} · ${nr('nodeRunner.depthTitle')}`,
      node.id,
      {
        localTask: {
          kind: 'depth',
          op: 'motion-capture',
          sourceNodeId: node.id
        }
      }
    )[0]
  try {
    const { taskId } = await window.api.media.startDepthCapture({
      path: output.path,
      quality,
      ...(fps > 0 ? { fps } : {})
    })
    trackDepthTask(taskId, {
      nodeId: node.id,
      pendingNodeId: pendingId,
      title: String(node.data.title ?? '')
    })
    consumeToast(host, nr('nodeRunner.depthStarted'))
    return {
      ok: true,
      result: { taskId, pendingNodeId: pendingId, quality, fps }
    }
  } catch (error) {
    markFailed(pendingId, error)
    const message = errorMessage(error, nr('nodeRunner.depthStartFailed'))
    host?.toast(message, 'error')
    return { ok: false, error: message }
  }
}

async function executeSubtitle(
  request: NodeOperationRequest,
  node: CanvasNode,
  item: OperationMenuItem | undefined,
  params: Record<string, unknown>,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }
  if (!item) return { ok: false, error: nr('nodeRunner.subtitleNeedMode') }

  const title =
    typeof params.title === 'string' && params.title.trim()
      ? params.title.trim()
      : item.id === 'box'
        ? nr('nodeRunner.subtitleBox')
        : nr('nodeRunner.subtitleSmart')
  let rect = rectParam(params)

  if (item.id === 'box' && !rect) {
    if (!host) {
      return {
        ok: false,
        needsUi: true,
        error: nr('nodeRunner.subtitleNeedRect')
      }
    }
    host.effect({
      type: 'subtitle-dialog',
      mode: 'delogo',
      title,
      path: output.path,
      ...(output.scope ? { scope: output.scope } : {}),
      ...(output.width ? { width: output.width } : {}),
      ...(output.height ? { height: output.height } : {})
    })
    return { ok: true, result: { dialog: 'subtitle-box' } }
  }

  if (item.id === 'smart') {
    if (!(await visionReady())) return needsVision(host)
    if (!rect) {
      const detected = await window.api.media
        .detectSubtitleRect(output.path, output.scope)
        .catch(() => null)
      if (!detected) {
        if (!host) {
          return {
            ok: false,
            error: nr('nodeRunner.subtitleNoRegion')
          }
        }
        host.effect({
          type: 'subtitle-dialog',
          mode: 'vision',
          title,
          path: output.path,
          ...(output.scope ? { scope: output.scope } : {}),
          ...(output.width ? { width: output.width } : {}),
          ...(output.height ? { height: output.height } : {})
        })
        return { ok: true, result: { dialog: 'subtitle-vision' } }
      }
      rect = detected
    }

    const pendingId = useCanvasStore
      .getState()
      .addPendingNodes(
        'video',
        originFor(node),
        1,
        `${node.data.title} · ${title}`,
        node.id,
        {
          localTask: {
            kind: 'vision',
            op: 'subtitle',
            itemId: 'smart',
            sourceNodeId: node.id
          }
        }
      )[0]
    try {
      const { taskId } = await window.api.media.startVisionTask({
        kind: 'repair-video',
        path: output.path,
        ...(output.scope ? { scope: output.scope } : {}),
        maskMode: 'subtitle',
        rect
      })
      trackVisionTask(taskId, {
        mode: 'pending',
        nodeId: node.id,
        pendingIds: [pendingId],
        op: title,
        title
      })
      consumeToast(host, nr('nodeRunner.subtitleStarted', { title }))
      return { ok: true, result: { taskId, pendingNodeId: pendingId } }
    } catch (error) {
      markFailed(pendingId, error)
      const message = errorMessage(error, nr('nodeRunner.subtitleFailed', { title }))
      host?.toast(message, 'error')
      return { ok: false, error: message }
    }
  }

  if (!rect) return { ok: false, error: nr('nodeRunner.subtitleMissingRect') }
  const pendingId = useCanvasStore
    .getState()
    .addPendingNodes(
      'video',
      originFor(node),
      1,
      `${node.data.title} · ${title}`,
      node.id,
      {
        localTask: {
          kind: 'vision',
          op: 'subtitle',
          itemId: 'box',
          sourceNodeId: node.id
        }
      }
    )[0]
  host?.setRunning?.(true)
  consumeToast(host, nr('nodeRunner.subtitleRunning'))
  try {
    const result = await window.api.media.removeSubtitles({
      path: output.path,
      ...rect
    })
    useCanvasStore
      .getState()
      .applyOutput(pendingId, result.asset, 'subtitle-box')
    consumeToast(host, nr('nodeRunner.subtitleDone'))
    return {
      ok: true,
      result: { createdNodeId: pendingId, outputId: result.asset.id }
    }
  } catch (error) {
    markFailed(pendingId, error)
    const message = errorMessage(error, nr('nodeRunner.subtitleFailed2'))
    host?.toast(message, 'error')
    return { ok: false, error: message }
  } finally {
    host?.setRunning?.(false)
  }
}

/** 创建视频抠像占位节点并提交任务；UI 内联编辑器和 Agent 共用。 */
export async function startVideoMatting(
  nodeId: string,
  rect?: VisionRect
): Promise<NodeOperationResult> {
  const node = findNode(nodeId)
  if (!node || node.type !== 'cine') {
    return { ok: false, error: nr('nodeRunner.nodeNotFound') }
  }
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }
  if (!(await visionReady())) {
    return { ok: false, error: nr('nodeRunner.visionRuntimeMissing') }
  }

  const pendingId = useCanvasStore
    .getState()
    .addPendingNodes(
      'video',
      originFor(node),
      1,
      `${node.data.title} · ${nr('nodeRunner.mattingShort')}`,
      node.id,
      {
        localTask: {
          kind: 'vision',
          op: 'matting',
          sourceNodeId: node.id
        }
      }
    )[0]
  try {
    const { taskId } = await window.api.media.startVisionTask({
      kind: 'matte-video',
      path: output.path,
      ...(output.scope ? { scope: output.scope } : {}),
      ...(rect ? { rect } : {})
    })
    trackVisionTask(taskId, {
      mode: 'pending',
      nodeId: node.id,
      pendingIds: [pendingId],
      op: 'matting',
      title: nr('nodeRunner.mattingTitle')
    })
    return { ok: true, result: { taskId, createdNodeId: pendingId } }
  } catch (error) {
    markFailed(pendingId, error)
    return {
      ok: false,
      error: errorMessage(error, nr('nodeRunner.mattingFailed'))
    }
  }
}

async function executeMatting(
  request: NodeOperationRequest,
  node: CanvasNode,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }

  // UI 入口先进入节点原位编辑：选择自动/框选后再提交。
  if (host && !request.turnId) {
    useUIStore.getState().openInlineEditor({
      nodeId: node.id,
      operationId: 'matting',
      mode: 'matting'
    })
    return { ok: true, result: { dialog: 'matting' } }
  }

  const result = await startVideoMatting(node.id)
  if (result.ok) {
    consumeToast(host, nr('nodeRunner.mattingStarted'))
  } else if (result.error) {
    consumeToast(host, result.error, 'error')
  }
  return result
}

async function executeObjectRemove(
  _request: NodeOperationRequest,
  node: CanvasNode,
  item: OperationMenuItem | undefined,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }
  if (!host) {
    return {
      ok: false,
      needsUi: true,
      error: nr('nodeRunner.subjectNeedUi')
    }
  }
  const mode =
    item?.id === 'modify'
      ? 'modify'
      : item?.id === 'replace'
        ? 'replace'
        : 'remove'
  host.effect({
    type: 'subject-dialog',
    mode,
    title: itemLabel(item, nr('nodeRunner.subjectRemove')),
    path: output.path,
    ...(output.scope ? { scope: output.scope } : {}),
    ...(output.width ? { width: output.width } : {}),
    ...(output.height ? { height: output.height } : {})
  })
  return { ok: true, result: { dialog: 'object-remove' } }
}

async function executeCutout(
  node: CanvasNode,
  op: NodeOperation,
  item: OperationMenuItem | undefined,
  operationParams: Record<string, unknown>,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const output = selectedNodeOutput(node)
  if (!output) return { ok: false, error: nr('nodeRunner.noOutput') }

  if (!(await visionReady())) {
    return openAiDialog(host, op, item)
  }

  const boxRect = item?.id === 'box' ? rectParam(operationParams) : null
  if (item?.id === 'box' && !boxRect) {
    if (!host) {
      return {
        ok: false,
        needsUi: true,
        error: nr('nodeRunner.cutoutNeedRect')
      }
    }
    host.effect({
      type: 'box-dialog',
      purpose: 'cutout',
      path: output.path,
      ...(output.scope ? { scope: output.scope } : {}),
      ...(output.width ? { width: output.width } : {}),
      ...(output.height ? { height: output.height } : {})
    })
    return { ok: true, result: { dialog: 'cutout-box' } }
  }

  const params = {
    kind: 'matte-image' as const,
    path: output.path,
    ...(output.scope ? { scope: output.scope } : {}),
    ...(boxRect ? { rect: boxRect } : {})
  }

  const label = item?.id === 'box' ? nr('nodeRunner.cutout') : opLabel(op)
  const pendingId = useCanvasStore
    .getState()
    .addPendingNodes(
      'image',
      originFor(node),
      1,
      `${node.data.title} · ${label}`,
      node.id,
      {
        localTask: {
          kind: 'vision',
          op: op.id,
          ...(item?.id ? { itemId: item.id } : {}),
          sourceNodeId: node.id
        }
      }
    )[0]

  try {
    const { taskId } = await window.api.media.startVisionTask(params)
    trackVisionTask(taskId, {
      mode: 'pending',
      nodeId: node.id,
      pendingIds: [pendingId],
      op: op.id,
      title: label
    })
    consumeToast(host, nr('nodeRunner.stemStarted', { label }))
    return { ok: true, result: { taskId, createdNodeId: pendingId } }
  } catch (error) {
    markFailed(pendingId, error)
    const message = errorMessage(
      error,
      nr('nodeRunner.stemFailed', { label: opLabel(op) })
    )
    host?.toast(message, 'error')
    return { ok: false, error: message }
  }
}

function executeImageTo3d(
  request: NodeOperationRequest,
  node: CanvasNode
): NodeOperationResult {
  const output = selectedNodeOutput(node)
  if (!output || output.kind !== 'image') {
    return { ok: false, error: nr('nodeRunner.needImageOutput') }
  }
  const state = useCanvasStore.getState()
  const base = absolutePosition(node, state.nodes)
  const createdId = state.addNode('model3d', {
    x: base.x + nodeSize(node).width + 48,
    y: base.y
  })
  state.patchNodeData(createdId, {
    title: node.data.title + ' · 3D',
    model3dSource: 'image',
    model3dSourcePath: output.path,
    model3dSourceNodeId: node.id,
    inputMode: 'image-to-3d'
  })
  state.onConnect({ source: node.id, target: createdId })
  return { ok: true, result: { createdNodeIds: [createdId] } }
}
async function executeModel3dOperation(
  opId: string,
  node: CanvasNode,
  request: NodeOperationRequest
): Promise<NodeOperationResult> {
  if (opId === 'model3d-capture') {
    const bg = request.itemId
    if (bg !== undefined && bg !== 'transparent' && bg !== 'white' && bg !== 'dark') {
      return {
        ok: false,
        error: nr('nodeRunner.unsupportedItem', {
          id: opId,
          itemId: request.itemId ?? ''
        })
      }
    }
    if (bg) {
      useCanvasStore.getState().patchNodeData(node.id, { model3dCaptureBg: bg })
    }
    const res = await captureModel3dToImage(
      node.id,
      bg === 'transparent' || bg === 'white' || bg === 'dark' ? bg : undefined
    )
    return res.ok
      ? { ok: true, result: { createdNodeIds: res.createdNodeIds ?? [] } }
      : { ok: false, error: res.error }
  }
  if (opId === 'model3d-orbit') {
    const res = await orbitModel3dToGroup(node.id)
    return res.ok
      ? { ok: true, result: { createdNodeIds: res.createdNodeIds ?? [] } }
      : { ok: false, error: res.error }
  }
  if (opId === 'model3d-stage-camera') {
    const res = await addModel3dStageCamera(node.id)
    return res.ok ? { ok: true, result: {} } : { ok: false, error: res.error }
  }
  if (opId === 'model3d-reset-view') {
    getModel3dViewerHandle(node.id)?.resetView()
    return { ok: true, result: {} }
  }
  return { ok: false, error: nr('nodeRunner.unavailable', { label: opId }) }
}

export async function executeNodeOperation(
  request: NodeOperationRequest,
  host?: NodeOperationUiHost
): Promise<NodeOperationResult> {
  const node = findNode(request.nodeId)
  if (!node || node.type !== 'cine') {
    return { ok: false, error: nr('nodeRunner.nodeNotFound') }
  }
  const op = operationsForKind(node.data.kind as NodeKind).find(
    (entry) => entry.id === request.operationId
  )
  if (!op) {
    return { ok: false, error: nr('nodeRunner.unsupportedOperation', { id: request.operationId }) }
  }

  const ctx = operationContext(node)
  const disabled = disabledReasonOf(op, ctx)
  if (disabled) return { ok: false, error: disabled }
  if (!op.implemented) {
    return {
      ok: false,
      error: op.requires
        ? `${opLabel(op)}：${requiresLabel(op.requires)}`
        : nr('nodeRunner.unavailable', { label: opLabel(op) })
    }
  }

  const item = request.itemId
    ? op.menu?.find((entry) => entry.id === request.itemId)
    : undefined
  if (request.itemId && !item) {
    return { ok: false, error: nr('nodeRunner.unsupportedItem', {
        id: op.id,
        itemId: request.itemId
      }) }
  }

  const spec = nodeOperationAgentSpec(op.id)
  const params = request.params ?? {}
  if (!host) {
    const paramError = validateNodeOperationParams(
      op.id,
      request.itemId,
      params
    )
    if (paramError) return { ok: false, error: paramError }
    if (spec && !spec.executable) {
      return {
        ok: false,
        needsGeneration: true,
        error: spec.reason ?? nr('nodeRunner.needUi', { label: opLabel(op) })
      }
    }
  }

  const before = snapshot()
  if (request.turnId) {
    useCanvasStore.getState().beginToolTurn(request.turnId)
  }

  try {
    let result: NodeOperationResult

    if (item?.disabled) {
      return {
        ok: false,
        error: nr('nodeRunner.unavailable', { label: itemLabel(item) })
      }
    }

    if (op.id === 'grid-split') {
      result = await executeGridSplit(request, node, item, host)
    } else if (op.id === 'crop') {
      result = await executeCrop(request, node, item, params, host)
    } else if (op.id === 'video-crop') {
      result = await executeVideoCrop(node, item, params, host)
    } else if (op.id === 'frame-study') {
      result = await executeFrame(request, node, item, params, host)
    } else if (op.id === 'split-av') {
      result = await executeSplitAv(request, node, item, host)
    } else if (op.id === 'clip-trim') {
      result = await executeTrim(request, node, params, host)
    } else if (op.id === 'film-study') {
      result = await executeFilmStudy(request, node, params, host)
    } else if (op.id === 'motion-capture') {
      result = await executeMotionCapture(request, node, params, host)
    } else if (op.id === 'subtitle') {
      result = await executeSubtitle(request, node, item, params, host)
    } else if (op.id === 'layer-split') {
      result = {
        ok: false,
        needsGeneration: true,
        error: nr('nodeRunner.layerNeedModel')
      }
    } else if (op.id === 'matting') {
      result = await executeMatting(request, node, host)
    } else if (op.id === 'object-remove') {
      result = await executeObjectRemove(request, node, item, host)
    } else if (op.id === 'outpaint') {
      result = openAiDialog(host, op, item)
    } else if (op.id === 'image-to-3d') {
      result = executeImageTo3d(request, node)
    } else if (op.id.startsWith('model3d-')) {
      result = await executeModel3dOperation(op.id, node, request)
    } else if (op.id === 'cutout') {
      result = await executeCutout(node, op, item, params, host)
    } else if (isVideoOperation(op.id)) {
      const id = useCanvasStore
        .getState()
        .addVideoOpNode(node.id, op.id as VideoOperationId)
      result = {
        ok: true,
        result: { videoOpNodeId: id }
      }
    } else if (op.id === 'relight' && item?.id === 'custom' && host) {
      host.effect({ type: 'sphere-dialog', kind: 'light' })
      result = { ok: true, result: { dialog: 'sphere-light' } }
    } else if (op.id === 'multi-angle' && item?.id === 'custom' && host) {
      host.effect({ type: 'sphere-dialog', kind: 'camera' })
      result = { ok: true, result: { dialog: 'sphere-camera' } }
    } else if (!host) {
      result = {
        ok: false,
        needsGeneration: true,
        error: nr('nodeRunner.needsModel', { label: opLabel(op) })
      }
    } else {
      result = openAiDialog(host, op, item)
    }

    if (result.ok) {
      const change = trackTurn(request, before)
      if (result.result && typeof result.result === 'object') {
        const created = (result.result as { createdNodeIds?: unknown })
          .createdNodeIds
        if (Array.isArray(created)) {
          change.createdNodeIds.push(
            ...created.filter(
              (id): id is string =>
                typeof id === 'string' && !change.createdNodeIds.includes(id)
            )
          )
        }
      }
      result.change = change
    }
    return result
  } finally {
    if (request.turnId) {
      useCanvasStore.getState().endToolTurn()
    }
  }
}

