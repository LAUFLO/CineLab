import type { AgentToolCallRequest, AgentTurnChange } from '@shared/agent'
import type { ReferenceInput } from '@shared/generation'
import type { CanvasCommand, CanvasCommandNode } from '@shared/canvas-commands'
import {
  NODE_META,
  TITLE_HEIGHT,
  type CanvasDocKind
} from '@shared/canvas-schema'
import type { PipelineChange, PipelinePlan, PipelineStateSnapshot } from '@shared/pipeline-schema'
import { createTimeline, mainTrackId, type TimelineClip } from '@shared/timeline-schema'
import { isPipelinePlan } from '@shared/pipeline-schema'
import { buildPipelineLayout } from '@shared/pipeline-layout'
import {
  allPipelineChangeIds,
  changesForRetry,
  existingPipelineChangeIds
} from '@shared/pipeline-retry'
import { resolvePipelineSkills } from '@shared/pipeline-skills'
import { inferGenerationMode } from '@shared/shotplan-mode'
import { parseStoryMarkdown } from '@shared/story-schema'
import type { StoryDoc } from '@shared/story-types'
import { suggestGenerationUnits } from '@shared/shotplan-units'
import { parseShotPlanMarkdown } from '@shared/shotplan-schema'
import type {
  GenerationMode,
  ShotPlan,
  ShotPlanRow
} from '@shared/shotplan-types'
import { buildStageFromShotPlan } from '@shared/stage-from-shotplan'
import { useCanvasStore } from '../stores/canvas'
import { selectedNodeOutput } from '../stores/canvas-model'
import { useGenerationStore } from '../stores/generation'
import { useUIStore } from '../stores/ui'
import { usePreferencesStore } from '../stores/preferences'
import { createStudioFromNodes } from '../studio/nodes'
import { referencesFromDoc } from '../studio/references'
import { executeStageTool } from './stageBridge'
import {
  getPrevisCache,
  setPrevisCache,
  shotHash,
  stageDocHash,
  type PrevisSliceRange
} from '../stage/previs-cache'
import i18n from '../i18n'

const cancelledPlans = new Set<string>()
const runningPlans = new Set<string>()

const at = i18n.getFixedT(null, 'agent-tools') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export interface PipelineToolResult {
  ok: boolean
  result?: unknown
  error?: string
  change?: AgentTurnChange
}

function randomId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
}

function textNodeWithDoc(kind: 'script' | 'shotplan', nodeId?: string) {
  const nodes = useCanvasStore.getState().nodes
  const node = nodeId
    ? nodes.find((item) => item.id === nodeId)
    : nodes.find(
        (item) =>
          item.type === 'cine' &&
          item.data.kind === 'text' &&
          item.data.doc?.kind === kind
      )
  if (
    !node ||
    node.type !== 'cine' ||
    node.data.kind !== 'text' ||
    node.data.doc?.kind !== kind
  ) {
    throw new Error(
      at(kind === 'shotplan' ? 'pipeline.shotplanNotFound' : 'pipeline.storyNotFound')
    )
  }
  return node
}

function applyDocOverrides(
  node: { data: { doc?: { generationModeOverrides?: Record<string, string> } } },
  plan: ShotPlan
): ShotPlan {
  const overrides = node.data.doc?.generationModeOverrides
  if (!overrides) return plan
  return {
    ...plan,
    rows: plan.rows.map((row) => {
      const mode = overrides[row.id]
      return mode ? { ...row, generationMode: mode as GenerationMode } : row
    })
  }
}

function readShotPlan(nodeId?: string): { nodeId: string; plan: ShotPlan } {
  const node = textNodeWithDoc('shotplan', nodeId)
  const structured = node.data.doc?.structured
  if (
    structured &&
    typeof structured === 'object' &&
    'rows' in structured &&
    'scenes' in structured
  ) {
    return {
      nodeId: node.id,
      plan: applyDocOverrides(node, structured as ShotPlan)
    }
  }

  const parsed = parseShotPlanMarkdown(node.data.text ?? '')
  if (!parsed.ok) {
    const first = parsed.issues.find((issue) => issue.severity === 'error')
    throw new Error(
      at('pipeline.shotplanParseFailed', {
        line: first?.line ?? 1,
        code: first?.code ?? 'emptyTable'
      })
    )
  }
  return { nodeId: node.id, plan: applyDocOverrides(node, parsed.plan) }
}

function sceneRows(plan: ShotPlan, sceneId: string): ShotPlanRow[] {
  return plan.rows.filter((row) => row.sceneId === sceneId)
}

/** 场组起始 y：已有场组时排到最后一个场组下方，避免与新场组重叠 */
function pipelineStartY(): number {
  const groups = useCanvasStore
    .getState()
    .nodes.filter((node) => node.type === 'group')
  if (groups.length === 0) return 0
  return (
    Math.max(
      ...groups.map(
        (group) =>
          group.position.y + Number(group.style?.height ?? 0)
      )
    ) + 48
  )
}

function buildPlan(
  nodeId: string,
  plan: ShotPlan,
  sceneIds: string[],
  previsMode: 'reference-video' | 'first-frame' | 'camera-only' = 'reference-video'
): PipelinePlan {
  const selected = new Set(sceneIds)
  const scenes = plan.scenes.filter((scene) => selected.has(scene.id))
  const filtered: ShotPlan = {
    ...plan,
    scenes,
    rows: plan.rows.filter((row) => selected.has(row.sceneId))
  }
  const units = suggestGenerationUnits(filtered)
  const layout = buildPipelineLayout(
    filtered,
    { shotHeight: 420, sceneStartY: pipelineStartY() },
    units
  )
  const changes: PipelineChange[] = []
  const warnings: PipelinePlan['warnings'] = []

  if (scenes.length === 0) {
    warnings.push({
      code: 'noScene',
      message: '没有选中任何场景',
      blocking: true
    })
  }

  const modeLabel = (mode: string): string => {
    switch (mode) {
      case 'previs-to-video':
        return 'PREVIS'
      case 'keyframe-to-video':
        return 'I2V'
      case 'multi-reference':
        return '多参考'
      case 'first-last':
        return '首尾帧'
      default:
        return 'T2V'
    }
  }

  for (const scene of layout.scenes) {
    const rows = sceneRows(plan, scene.sceneId)
    const sceneUnits = units.filter((unit) => unit.sceneId === scene.sceneId)
    const groupChangeId = `group:${scene.sceneId}`
    changes.push({
      id: groupChangeId,
      stage: 'previs',
      action: 'create',
      kind: 'group',
      label: `场组 · ${scene.title}`,
      detail: `${rows.length} 镜 · ${sceneUnits.length} 个生成单元`,
      payload: {
        sceneId: scene.sceneId,
        title: scene.title,
        rect: scene.group
      },
      risk: 'write'
    })

    changes.push({
      id: `stage:${scene.sceneId}`,
      stage: 'previs',
      action: 'create',
      kind: 'stage.node',
      label: `导演台 · ${scene.title}`,
      payload: {
        sceneId: scene.sceneId,
        title: `导演台 · ${scene.title}`,
        position: scene.stage
      },
      risk: 'write',
      dependsOn: [groupChangeId]
    })

    let previousUnitId: string | undefined

    for (const slot of scene.shots) {
      const unit = sceneUnits.find((item) => item.id === slot.unitId)
      if (!unit) continue
      const unitRows = unit.shotIds
        .map((shotId) => rows.find((row) => row.id === shotId))
        .filter((row): row is ShotPlanRow => Boolean(row))
      const first = unitRows[0]
      const last = unitRows[unitRows.length - 1]
      const shotLabel =
        unit.shotIds.length > 1
          ? `镜 ${first?.shotNo}-${last?.shotNo}`
          : `镜 ${first?.shotNo}`
      const videoChangeId = `video:${unit.id}`

      changes.push({
        id: videoChangeId,
        stage: 'generation',
        action: 'create',
        kind: 'video.node',
        label: `${shotLabel} · ${unit.id} · ${modeLabel(unit.mode)}`,
        detail: first?.content,
        payload: {
          sceneId: scene.sceneId,
          shotIds: unit.shotIds,
          generationUnitId: unit.id,
          mode: unit.mode,
          durationMs: unit.durationMs,
          ...(unit.trimToMs !== undefined ? { trimToMs: unit.trimToMs } : {}),
          ...(previousUnitId && unit.mode === 'text-to-video'
            ? { continuityFromUnitId: previousUnitId }
            : {}),
          ...(unit.mode === 'previs-to-video'
            ? {
                previsMode,
                stageSceneId: scene.sceneId
              }
            : {}),
          position: { x: slot.x, y: slot.y + 200 },
          width: 260,
          height: 220
        },
        risk: 'write',
        dependsOn: [groupChangeId]
      })

      if (
        unit.mode === 'keyframe-to-video' ||
        unit.mode === 'multi-reference'
      ) {
        const imageChangeId = `image:${unit.id}`
        changes.push({
          id: imageChangeId,
          stage: 'generation',
          action: 'create',
          kind: 'image.node',
          label: `关键帧 · ${shotLabel}`,
          detail: first?.content,
          payload: {
            sceneId: scene.sceneId,
            shotIds: unit.shotIds,
            generationUnitId: unit.id,
            position: { x: slot.x, y: slot.y },
            width: 260,
            height: 160
          },
          risk: 'write',
          dependsOn: [groupChangeId]
        })
        changes.push({
          id: `edge:image-video:${unit.id}`,
          stage: 'generation',
          action: 'create',
          kind: 'edge',
          label: `关键帧 → 视频 · ${unit.id}`,
          payload: {
            sourceKind: 'image',
            sourceUnitId: unit.id,
            targetKind: 'video',
            targetUnitId: unit.id
          },
          risk: 'write',
          dependsOn: [imageChangeId, videoChangeId]
        })
      }

      if (unit.mode === 'previs-to-video' && previsMode !== 'camera-only') {
        changes.push({
          id: `edge:stage-video:${unit.id}`,
          stage: 'previs',
          action: 'create',
          kind: 'edge',
          label: `导演台 → 视频 · ${unit.id}`,
          payload: {
            sourceKind: 'stage',
            sourceSceneId: scene.sceneId,
            targetKind: 'video',
            targetUnitId: unit.id
          },
          risk: 'write',
          dependsOn: [`stage:${scene.sceneId}`, videoChangeId]
        })
      }

      previousUnitId = unit.id
    }

    changes.push({
      id: `edge:${scene.sceneId}`,
      stage: 'previs',
      action: 'create',
      kind: 'edge',
      label: `分镜表 → 导演台 · ${scene.title}`,
      payload: {
        sourceNodeId: nodeId,
        targetSceneId: scene.sceneId
      },
      risk: 'write',
      dependsOn: [`stage:${scene.sceneId}`]
    })

    if (rows.length === 0) {
      warnings.push({
        code: 'emptyScene',
        message: `${scene.title} 没有镜头`,
        changeId: groupChangeId,
        blocking: true
      })
    }
  }

  return {
    version: 1,
    id: randomId('plan'),
    stage: 'previs',
    title: `分镜 → 预演 · ${plan.title}`,
    summary: `${scenes.length} 场 · ${filtered.rows.length} 镜 · ${units.length} 个生成单元`,
    inputs: {
      shotplanNodeId: nodeId,
      sceneIds
    },
    changes,
    warnings,
    estimate: {
      nodeCount: changes.filter((change) => change.kind !== 'edge').length,
      videoGenerations: units.length,
      previsFrames: Math.ceil(
        (filtered.rows.reduce((sum, row) => sum + row.durationMs, 0) / 1000) *
          24
      )
    },
    confirm: warnings.some((warning) => warning.blocking)
      ? 'required'
      : 'light',
    status: 'draft',
    createdAt: new Date().toISOString()
  }
}

function buildGroupNode(change: PipelineChange): CanvasCommandNode {
  const rect = change.payload.rect as { x: number; y: number; width: number; height: number }
  return {
    id: randomId('group'),
    type: 'group',
    position: { x: rect.x, y: rect.y },
    data: {
      kind: 'group',
      title: change.payload.title as string,
      color: 'blue',
      sceneId: change.payload.sceneId as string
    } as CanvasCommandNode['data'],
    style: { width: rect.width, height: rect.height }
  } as CanvasCommandNode
}

function buildStageNode(
  change: PipelineChange,
  stageId: string,
  groupId?: string,
  shotCount = 0
): CanvasCommandNode {
  const position = change.payload.position as { x: number; y: number }
  const meta = NODE_META.stage
  return {
    id: randomId('node-stage'),
    type: 'stage',
    position,
    ...(groupId ? { parentId: groupId, zIndex: 1 } : {}),
    data: {
      kind: 'stage',
      title: change.payload.title as string,
      status: 'idle',
      stageId,
      ...(change.payload.sceneId
        ? { sceneId: change.payload.sceneId as string }
        : {}),
      shotCount,
      templates: meta.templates
    },
    style: { width: meta.width, height: meta.height + TITLE_HEIGHT }
  } as CanvasCommandNode
}

function buildVideoNode(
  change: PipelineChange,
  groupId: string
): CanvasCommandNode {
  const position = change.payload.position as { x: number; y: number }
  const width = Number(change.payload.width ?? 260)
  const height = Number(change.payload.height ?? 220)
  return {
    id: randomId('node-video'),
    type: 'cine',
    position,
    ...(groupId ? { parentId: groupId, zIndex: 1 } : {}),
    data: {
      kind: 'video',
      title: change.label.replace(/^镜 /, '镜'),
      status: 'idle',
      templates: NODE_META.video.templates,
      shotIds: change.payload.shotIds as string[],
      sceneId: change.payload.sceneId as string,
      generationUnitId: change.payload.generationUnitId as string,
      ...(change.payload.previsMode
        ? { previsMode: change.payload.previsMode as string }
        : {}),
      ...(change.payload.stageSceneId
        ? { stageSceneId: change.payload.stageSceneId as string }
        : {}),
      generationMode: change.payload.mode as string,
      durationMs: change.payload.durationMs as number,
      ...(change.payload.trimToMs !== undefined
        ? { trimToMs: change.payload.trimToMs as number }
        : {})
    },
    style: { width, height }
  } as CanvasCommandNode
}

function buildImageNode(
  change: PipelineChange,
  groupId: string
): CanvasCommandNode {
  const position = change.payload.position as { x: number; y: number }
  const width = Number(change.payload.width ?? 260)
  const height = Number(change.payload.height ?? 160)
  return {
    id: randomId('node-image'),
    type: 'cine',
    position,
    ...(groupId ? { parentId: groupId, zIndex: 1 } : {}),
    data: {
      kind: 'image',
      title: change.label,
      status: 'idle',
      templates: NODE_META.image.templates,
      prompt: String(change.payload.detail ?? ''),
      shotIds: change.payload.shotIds as string[],
      sceneId: change.payload.sceneId as string,
      generationUnitId: change.payload.generationUnitId as string
    },
    style: { width, height }
  } as CanvasCommandNode
}

function collectGenerationRefs(
  nodeId: string,
  nodes: ReturnType<typeof useCanvasStore.getState>['nodes'],
  edges: ReturnType<typeof useCanvasStore.getState>['edges']
): ReferenceInput[] {
  const refs: ReferenceInput[] = []
  let firstImage = true
  for (const edge of edges.filter((item) => item.target === nodeId)) {
    const source = nodes.find((node) => node.id === edge.source)
    if (!source) continue
    const output = selectedNodeOutput(source)
    if (!output) continue
    const scope = output.scope ? { scope: output.scope } : {}
    if (output.kind === 'audio') {
      refs.push({ path: output.path, role: 'reference', media: 'audio', ...scope })
      continue
    }
    if (output.kind === 'video') {
      refs.push({ path: output.path, role: 'reference', media: 'video', ...scope })
      continue
    }
    refs.push({
      path: output.path,
      role: firstImage ? 'firstFrame' : 'reference',
      media: 'image',
      ...scope
    })
    firstImage = false
  }
  return refs
}

function buildDocTextNode(
  title: string,
  text: string,
  docKind: CanvasDocKind
): CanvasCommandNode {
  const nodes = useCanvasStore.getState().nodes
  const maxY = nodes.reduce(
    (max, node) =>
      Math.max(max, node.position.y + Number(node.style?.height ?? 0)),
    0
  )
  const meta = NODE_META.text
  // 全片层左右排列：剧本在左，分镜在中；位置被占用时下移
  const preferred =
    docKind === 'script' ? { x: 0, y: 0 } : { x: 348 + 120, y: 0 }
  const occupied = nodes.some(
    (node) =>
      Math.abs(node.position.x - preferred.x) < 40 &&
      Math.abs(node.position.y - preferred.y) < 40
  )
  const position = occupied ? { x: preferred.x, y: maxY + 80 } : preferred
  return {
    id: randomId('node-text'),
    type: 'cine',
    position,
    data: {
      kind: 'text',
      title,
      status: 'idle',
      text,
      templates: meta.templates,
      doc: { kind: docKind, version: 0 }
    },
    style: { width: meta.width, height: meta.height + TITLE_HEIGHT }
  } as CanvasCommandNode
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

async function runPlan(
  plan: PipelinePlan,
  turnId: string,
  force = false
): Promise<{
  change: AgentTurnChange
  created: Array<{ changeId: string; nodeId: string; kind: string }>
  cancelled: boolean
  remaining: PipelineChange[]
}> {
  const commands: CanvasCommand[] = []
  const existing = force
    ? new Set<string>()
    : allPipelineChangeIds(useCanvasStore.getState().nodes)
  const pending = plan.changes.filter((change) => !existing.has(change.id))
  const created: Array<{ changeId: string; nodeId: string; kind: string }> = []
  const groupIds = new Map<string, string>()
  const stageNodeIds = new Map<string, string>()
  const videoNodeIds = new Map<string, string>()
  const imageNodeIds = new Map<string, string>()

  const edgeChangeIds = new Map<string, string[]>()
  const connect = (source: string, target: string, changeId?: string): void => {
    commands.push({
      type: 'connect',
      edge: {
        id: randomId('edge'),
        source,
        target,
        type: 'flow',
        data: { role: 'auto' }
      }
    })
    if (changeId) {
      const list = edgeChangeIds.get(source) ?? []
      list.push(`${plan.id}:${changeId}`)
      edgeChangeIds.set(source, list)
    }
  }

  let cancelled = false
  let processed = 0

  for (const change of pending) {
    if (cancelledPlans.has(plan.id)) {
      cancelled = true
      break
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (cancelledPlans.has(plan.id)) {
      cancelled = true
      break
    }
    processed += 1
    if (change.kind === 'group') {
      const node = buildGroupNode(change)
      commands.push({ type: 'addNode', node })
      commands.push({
        type: 'updateNodeData',
        nodeId: node.id,
        data: {
          pipelinePlan: {
            planId: plan.id,
            changeId: change.id,
            stage: change.stage
          }
        }
      })
      groupIds.set(String(change.payload.sceneId), node.id)
      created.push({ changeId: change.id, nodeId: node.id, kind: 'group' })
      continue
    }

    if (change.kind === 'stage.node') {
      const sceneId = String(change.payload.sceneId)
      const groupId = groupIds.get(sceneId)
      if (!groupId) throw new Error(at('pipeline.groupMissing'))
      const doc = await window.api.stage.create(
        String(change.payload.title ?? '导演台')
      )
      let shotCount = 0
      if (plan.inputs.shotplanNodeId) {
        const { plan: shotPlan } = readShotPlan(plan.inputs.shotplanNodeId)
        const built = buildStageFromShotPlan({
          plan: shotPlan,
          sceneId,
          stageId: doc.stageId,
          stageName: String(change.payload.title ?? '导演台')
        })
        await window.api.stage.save(built.doc)
        shotCount = built.doc.shots.length
      }
      const node = buildStageNode(change, doc.stageId, groupId, shotCount)
      commands.push({ type: 'addNode', node })
      commands.push({
        type: 'updateNodeData',
        nodeId: node.id,
        data: {
          pipelinePlan: {
            planId: plan.id,
            changeId: change.id,
            stage: change.stage
          }
        }
      })
      stageNodeIds.set(sceneId, node.id)
      created.push({ changeId: change.id, nodeId: node.id, kind: 'stage' })
      continue
    }

    if (change.kind === 'image.node') {
      const sceneId = String(change.payload.sceneId)
      const groupId = groupIds.get(sceneId)
      if (!groupId) throw new Error(at('pipeline.groupMissing'))
      const node = buildImageNode(change, groupId)
      commands.push({ type: 'addNode', node })
      commands.push({
        type: 'updateNodeData',
        nodeId: node.id,
        data: {
          pipelinePlan: {
            planId: plan.id,
            changeId: change.id,
            stage: change.stage
          }
        }
      })
      imageNodeIds.set(
        String(change.payload.generationUnitId),
        node.id
      )
      created.push({ changeId: change.id, nodeId: node.id, kind: 'image' })
      continue
    }

    if (change.kind === 'video.node') {
      const sceneId = String(change.payload.sceneId)
      const groupId = groupIds.get(sceneId)
      if (!groupId) throw new Error(at('pipeline.groupMissing'))
      const node = buildVideoNode(change, groupId)
      commands.push({ type: 'addNode', node })
      commands.push({
        type: 'updateNodeData',
        nodeId: node.id,
        data: {
          pipelinePlan: {
            planId: plan.id,
            changeId: change.id,
            stage: change.stage
          }
        }
      })
      videoNodeIds.set(
        String(change.payload.generationUnitId),
        node.id
      )
      const fromUnitId = change.payload.continuityFromUnitId
      const fromNodeId = fromUnitId
        ? videoNodeIds.get(String(fromUnitId))
        : undefined
      if (fromNodeId) {
        commands.push({
          type: 'updateNodeData',
          nodeId: node.id,
          data: {
            continuity: {
              fromNodeId,
              mode: 'tail-to-head',
              at: 'video-end'
            },
            pipelineWaiting: true
          }
        })
      }
      created.push({ changeId: change.id, nodeId: node.id, kind: 'video' })
      continue
    }

    if (change.kind === 'edge') {
      const sourceKind = change.payload.sourceKind
      const targetKind = change.payload.targetKind

      if (sourceKind === 'image' && targetKind === 'video') {
        const source = imageNodeIds.get(String(change.payload.sourceUnitId))
        const target = videoNodeIds.get(String(change.payload.targetUnitId))
        if (source && target) connect(source, target, change.id)
        continue
      }

      if (sourceKind === 'stage' && targetKind === 'video') {
        const source = stageNodeIds.get(
          String(change.payload.sourceSceneId)
        )
        const target = videoNodeIds.get(String(change.payload.targetUnitId))
        if (source && target) connect(source, target, change.id)
        continue
      }

      // 旧格式：分镜表 → 导演台
      const source = String(change.payload.sourceNodeId ?? '')
      const sceneId = String(change.payload.targetSceneId ?? '')
      const target = stageNodeIds.get(sceneId)
      if (source && target) connect(source, target, change.id)
    }
  }

  for (const [nodeId, ids] of edgeChangeIds) {
    const node = useCanvasStore
      .getState()
      .nodes.find((item) => item.id === nodeId)
    const existing = Array.isArray(node?.data?.pipelineEdgeChanges)
      ? (node.data.pipelineEdgeChanges as string[])
      : []
    commands.push({
      type: 'updateNodeData',
      nodeId,
      data: {
        pipelineEdgeChanges: [...new Set([...existing, ...ids])]
      }
    })
  }

  const change = useCanvasStore.getState().applyCommands(commands, turnId)
  return {
    change: change ?? emptyChange(),
    created,
    cancelled,
    remaining: pending.slice(processed)
  }
}

/**
 * 流水线工具清单。
 * 与 executePipelineTool 里的 handlers 保持一致，供统一工具入口路由使用。
 */
export const PIPELINE_TOOL_NAMES = [
  'asset_get',
  'asset_update',
  'document_set_kind',
  'generation_batch',
  'pipeline_cancel',
  'pipeline_focus',
  'pipeline_get',
  'pipeline_plan',
  'pipeline_retry',
  'pipeline_run',
  'previs_render',
  'shotplan_get',
  'shotplan_rebuild_unit',
  'shotplan_to_prompts',
  'shotplan_to_stage',
  'shotplan_update',
  'shotplan_validate',
  'story_get',
  'story_save',
  'story_standardize',
  'story_to_shotplan',
  'timeline_assemble'
] as const

export function isPipelineToolName(name: string): boolean {
  return (PIPELINE_TOOL_NAMES as readonly string[]).includes(name)
}

export async function executePipelineTool(
  call: AgentToolCallRequest
): Promise<PipelineToolResult> {
  const handlers: Record<
    (typeof PIPELINE_TOOL_NAMES)[number],
    (call: AgentToolCallRequest) => Promise<PipelineToolResult>
  > = {
    shotplan_rebuild_unit: async (call) => {
      const shotId = String(call.args.shotId ?? '')
      const generationMode = String(
        call.args.generationMode ?? ''
      ) as GenerationMode
      const allowed: GenerationMode[] = [
        'text-to-video',
        'keyframe-to-video',
        'previs-to-video',
        'first-last',
        'multi-reference'
      ]
      if (!shotId || !allowed.includes(generationMode)) {
        return { ok: false, error: at('pipeline.rebuildInvalid') }
      }
      const node = textNodeWithDoc(
        'shotplan',
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      )
      const { plan } = readShotPlan(node.id)
      const row = plan.rows.find((item) => item.id === shotId)
      if (!row) return { ok: false, error: at('pipeline.shotNotFound') }
      const overridden: ShotPlan = {
        ...plan,
        rows: plan.rows.map((item) =>
          item.id === shotId ? { ...item, generationMode } : item
        )
      }
      const units = suggestGenerationUnits(overridden)
      const unit = units.find((item) => item.shotIds.includes(shotId))
      if (!unit) return { ok: false, error: at('pipeline.unitNotFound') }

      const nodes = useCanvasStore.getState().nodes
      const edges = useCanvasStore.getState().edges
      const oldVideos = nodes.filter(
        (item) =>
          item.type === 'cine' &&
          item.data.kind === 'video' &&
          Array.isArray(item.data.shotIds) &&
          (item.data.shotIds as string[]).includes(shotId)
      )
      const oldUnitIds = new Set(
        oldVideos.map((item) => String(item.data.generationUnitId ?? ''))
      )
      const removeIds = new Set(oldVideos.map((item) => item.id))
      for (const item of nodes) {
        if (
          item.type === 'cine' &&
          item.data.kind === 'image' &&
          oldUnitIds.has(String(item.data.generationUnitId ?? ''))
        ) {
          removeIds.add(item.id)
        }
      }
      for (const edge of edges) {
        if (!removeIds.has(edge.target)) continue
        const source = nodes.find((item) => item.id === edge.source)
        if (source?.type === 'cine' && source.data.kind === 'image') {
          removeIds.add(source.id)
        }
      }

      const anchor = oldVideos[0]
      const position = anchor?.position ?? { x: 0, y: 0 }
      const parentId = anchor?.parentId
      const commands: CanvasCommand[] = []
      const doc = node.data.doc
      commands.push({
        type: 'updateNodeData',
        nodeId: node.id,
        data: {
          doc: {
            ...(doc ?? {}),
            generationModeOverrides: {
              ...(doc?.generationModeOverrides ?? {}),
              [shotId]: generationMode
            }
          }
        }
      })
      for (const id of removeIds) {
        commands.push({ type: 'removeNode', nodeId: id })
      }

      const label =
        generationMode === 'previs-to-video'
          ? 'PREVIS'
          : generationMode === 'keyframe-to-video'
            ? 'I2V'
            : generationMode === 'multi-reference'
              ? '多参考'
              : generationMode === 'first-last'
                ? '首尾帧'
                : 'T2V'
      const videoChange: PipelineChange = {
        id: `rebuild-video:${unit.id}`,
        stage: 'generation',
        action: 'create',
        kind: 'video.node',
        label: `镜 ${row.shotNo} · ${unit.id} · ${label}`,
        detail: row.content,
        payload: {
          sceneId: row.sceneId,
          shotIds: unit.shotIds,
          generationUnitId: unit.id,
          mode: unit.mode,
          durationMs: unit.durationMs,
          ...(unit.trimToMs !== undefined ? { trimToMs: unit.trimToMs } : {}),
          ...(unit.mode === 'previs-to-video'
            ? { previsMode: 'reference-video', stageSceneId: row.sceneId }
            : {}),
          position,
          width: 260,
          height: 220
        },
        risk: 'write'
      }
      const videoNode = buildVideoNode(videoChange, parentId ?? '')
      commands.push({ type: 'addNode', node: videoNode })
      const createdNodeIds = [videoNode.id]

      if (
        unit.mode === 'keyframe-to-video' ||
        unit.mode === 'multi-reference'
      ) {
        const imageChange: PipelineChange = {
          id: `rebuild-image:${unit.id}`,
          stage: 'generation',
          action: 'create',
          kind: 'image.node',
          label: `关键帧 · 镜 ${row.shotNo}`,
          detail: row.content,
          payload: {
            sceneId: row.sceneId,
            shotIds: unit.shotIds,
            generationUnitId: unit.id,
            position: { x: position.x, y: position.y - 200 },
            width: 260,
            height: 160
          },
          risk: 'write'
        }
        const imageNode = buildImageNode(imageChange, parentId ?? '')
        commands.push({ type: 'addNode', node: imageNode })
        createdNodeIds.unshift(imageNode.id)
        commands.push({
          type: 'connect',
          edge: {
            id: randomId('edge'),
            source: imageNode.id,
            target: videoNode.id,
            type: 'flow',
            data: { role: 'auto' }
          }
        })
      }

      if (unit.mode === 'previs-to-video') {
        const stageNode = nodes.find(
          (item) =>
            item.type === 'stage' && item.data.sceneId === row.sceneId
        )
        if (stageNode) {
          commands.push({
            type: 'connect',
            edge: {
              id: randomId('edge'),
              source: stageNode.id,
              target: videoNode.id,
              type: 'flow',
              data: { role: 'auto' }
            }
          })
        }
      }

      const change = useCanvasStore
        .getState()
        .applyCommands(commands, call.turnId)
      return {
        ok: true,
        result: {
          shotId,
          unitId: unit.id,
          mode: unit.mode,
          removedNodeIds: [...removeIds],
          createdNodeIds
        },
        change: change ?? emptyChange()
      }
    },

    story_standardize: async (call) => {
      const node = textNodeWithDoc(
        'script',
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      )
      const current = node.data.text ?? ''
      const doc = node.data.doc

      if (call.args.restore === true) {
        const original = doc?.originalMarkdown
        if (!original) {
          return { ok: false, error: at('pipeline.restoreUnavailable') }
        }
        const change = useCanvasStore.getState().applyCommands(
          [
            {
              type: 'updateDocKind',
              nodeId: node.id,
              docKind: 'script',
              text: original
            },
            {
              type: 'updateNodeData',
              nodeId: node.id,
              data: {
                doc: {
                  ...(doc ?? { kind: 'script', version: 0 }),
                  originalMarkdown: undefined,
                  convertedAt: undefined
                }
              }
            }
          ],
          call.turnId
        )
        return {
          ok: true,
          result: { status: 'restored', nodeId: node.id },
          change: change ?? emptyChange()
        }
      }

      const parsed = parseStoryMarkdown(current)
      if (parsed.ok && parsed.doc.scenes.length > 0) {
        return {
          ok: true,
          result: {
            status: 'already-standard',
            nodeId: node.id,
            sceneCount: parsed.doc.scenes.length
          }
        }
      }

      if (call.args.confirm !== true) {
        return {
          ok: true,
          result: {
            status: 'needs-confirmation',
            nodeId: node.id,
            issues: parsed.issues,
            originalLength: current.length,
            instructions: [
              '向用户确认是否转成标准剧本格式',
              '确认后由 CineBot 按【场景X：地点 / 时间 / 视觉】重写，并带上 confirm=true 与 text',
              '原文会备份到 doc.originalMarkdown，可用 restore=true 恢复'
            ]
          }
        }
      }

      const text = typeof call.args.text === 'string' ? call.args.text : ''
      if (!text.trim()) {
        return { ok: false, error: at('pipeline.standardTextRequired') }
      }
      const converted = parseStoryMarkdown(text)
      if (!converted.ok || converted.doc.scenes.length === 0) {
        return {
          ok: true,
          result: {
            status: 'conversion-invalid',
            nodeId: node.id,
            issues: converted.issues
          }
        }
      }

      const change = useCanvasStore.getState().applyCommands(
        [
          {
            type: 'updateNodeData',
            nodeId: node.id,
            data: {
              doc: {
                ...(doc ?? { kind: 'script', version: 0 }),
                originalMarkdown: current,
                convertedAt: new Date().toISOString()
              }
            }
          },
          {
            type: 'updateDocKind',
            nodeId: node.id,
            docKind: 'script',
            text
          }
        ],
        call.turnId
      )
      return {
        ok: true,
        result: {
          status: 'converted',
          nodeId: node.id,
          sceneCount: converted.doc.scenes.length,
          issues: converted.issues
        },
        change: change ?? emptyChange()
      }
    },

    story_get: async (call) => {
      const node = textNodeWithDoc(
        'script',
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      )
      const structured = node.data.doc?.structured
      const parsed = parseStoryMarkdown(node.data.text ?? '')
      const story =
        structured && typeof structured === 'object' && 'scenes' in structured
          ? (structured as StoryDoc)
          : parsed.doc
      const sceneId =
        typeof call.args.sceneId === 'string' ? call.args.sceneId : undefined
      return {
        ok: true,
        result: {
          nodeId: node.id,
          needsStandardization:
            !parsed.ok || parsed.doc.scenes.length === 0,
          issues: parsed.issues,
          story: sceneId
            ? {
                ...story,
                scenes: story.scenes.filter((scene) => scene.id === sceneId)
              }
            : story
        }
      }
    },

    asset_get: async () => {
      const nodes = useCanvasStore.getState().nodes
      const anchors = nodes
        .filter(
          (node) =>
            node.type === 'cine' &&
            node.data.kind === 'text' &&
            node.data.doc?.kind === 'anchor'
        )
        .map((node) => ({
          nodeId: node.id,
          title: node.data.title,
          text: node.data.text ?? ''
        }))
      const groups = nodes
        .filter((node) => node.type === 'group')
        .map((node) => ({
          nodeId: node.id,
          title: node.data.title,
          memberIds: nodes
            .filter((child) => child.parentId === node.id)
            .map((child) => child.id)
        }))
      return { ok: true, result: { anchors, groups } }
    },

    asset_update: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const text = String(call.args.text ?? '')
      const node = useCanvasStore
        .getState()
        .nodes.find((item) => item.id === nodeId)
      if (
        !node ||
        node.type !== 'cine' ||
        node.data.kind !== 'text' ||
        node.data.doc?.kind !== 'anchor'
      ) {
        return { ok: false, error: at('pipeline.anchorNotFound') }
      }
      const change = useCanvasStore
        .getState()
        .applyCommands([{ type: 'updateText', nodeId, text }], call.turnId)
      return {
        ok: true,
        result: { nodeId },
        change: change ?? emptyChange()
      }
    },

    generation_batch: async (call) => {
      const sceneId =
        typeof call.args.sceneId === 'string' ? call.args.sceneId : undefined
      const nodeIds = Array.isArray(call.args.nodeIds)
        ? call.args.nodeIds.filter(
            (value): value is string => typeof value === 'string'
          )
        : undefined
      const submit = call.args.submit === true
      const { plan } = readShotPlan()
      const nodes = useCanvasStore.getState().nodes
      const defaultVideoModel =
        usePreferencesStore.getState().preferences.generation.defaultModels
          .video ?? ''
      const modelKey =
        typeof call.args.modelKey === 'string' && call.args.modelKey.trim()
          ? call.args.modelKey.trim()
          : defaultVideoModel
      const videos = nodes.filter(
        (node) =>
          node.type === 'cine' &&
          node.data.kind === 'video' &&
          (!sceneId || node.data.sceneId === sceneId) &&
          (!nodeIds || nodeIds.includes(node.id))
      )
      const ready: Array<Record<string, unknown>> = []
      const blocked: Array<Record<string, unknown>> = []

      for (const node of videos) {
        const shotIds = Array.isArray(node.data.shotIds)
          ? (node.data.shotIds as string[])
          : []
        const rows = plan.rows.filter((row) => shotIds.includes(row.id))
        const missing: string[] = []
        if (node.data.pipelineWaiting) missing.push('等待上游尾帧')
        if (rows.length === 0) missing.push('找不到分镜行')
        if (
          rows.length > 0 &&
          !rows.some((row) => row.prompt) &&
          !node.data.prompt
        ) {
          missing.push('缺少提示词')
        }
        if (!modelKey) missing.push('未配置视频模型')
        const entry = {
          nodeId: node.id,
          title: node.data.title,
          shotIds,
          sceneId: node.data.sceneId ?? null,
          mode: node.data.generationMode ?? null,
          durationMs:
            node.data.durationMs ??
            rows.reduce((sum, row) => sum + row.durationMs, 0),
          prompt: node.data.prompt ?? rows[0]?.content ?? '',
          ...(node.data.trimToMs !== undefined
            ? { trimToMs: node.data.trimToMs }
            : {})
        }
        if (missing.length > 0) {
          blocked.push({ ...entry, missing })
        } else {
          ready.push(entry)
        }
      }

      const submitted: string[] = []
      if (submit) {
        if (!modelKey) {
          return { ok: false, error: at('pipeline.modelMissing') }
        }
        for (const entry of ready) {
          const nodeId = String(entry.nodeId)
          const refs = collectGenerationRefs(
            nodeId,
            useCanvasStore.getState().nodes,
            useCanvasStore.getState().edges
          )
          const durationSeconds = Math.min(
            12,
            Math.max(4, Math.round(Number(entry.durationMs ?? 5000) / 1000))
          )
          await useGenerationStore.getState().run({
            nodeId,
            modelKey,
            prompt: String(entry.prompt ?? ''),
            params: { duration: durationSeconds },
            ...(refs.length > 0 ? { refs } : {})
          })
          submitted.push(nodeId)
        }
      }

      return {
        ok: true,
        result: {
          sceneId: sceneId ?? null,
          modelKey: modelKey || null,
          ready,
          blocked,
          submitted,
          instructions: [
            'submit=false 只列清单；submit=true 才提交生成，必须由用户明确授权',
            '提交前会收集上游图片/视频作为参考，第一张图片作为首帧',
            '缺提示词、分镜行、模型或等待上游尾帧的节点不会提交'
          ]
        }
      }
    },

    previs_render: async (call) => {
      const stageNodeId =
        typeof call.args.stageNodeId === 'string'
          ? call.args.stageNodeId
          : undefined
      const sceneId =
        typeof call.args.sceneId === 'string' ? call.args.sceneId : undefined
      const nodes = useCanvasStore.getState().nodes
      const stageNode = stageNodeId
        ? nodes.find(
            (node) => node.id === stageNodeId && node.type === 'stage'
          )
        : nodes.find(
            (node) =>
              node.type === 'stage' &&
              (!sceneId || node.data.sceneId === sceneId)
          )
      if (!stageNode || stageNode.type !== 'stage') {
        return { ok: false, error: at('pipeline.stageNodeNotFound') }
      }

      const stageDoc = await window.api.stage.load(stageNode.data.stageId)
      if (!stageDoc) {
        return { ok: false, error: at('pipeline.stageNodeNotFound') }
      }
      const resolution =
        call.args.resolution === '1080p' ? '1080p' : '720p'
      const cacheKey = sceneId ?? stageNode.id
      const hash = stageDocHash(stageDoc)
      const cached = getPrevisCache(cacheKey, resolution)
      if (
        call.args.force !== true &&
        cached &&
        cached.hash === hash
      ) {
        return {
          ok: true,
          result: {
            stageNodeId: stageNode.id,
            path: cached.path,
            cached: true,
            slices: cached.slices,
            staleSliceIds: []
          }
        }
      }

      let slices: PrevisSliceRange[] = []
      if (sceneId) {
        try {
          const { plan } = readShotPlan()
          const sceneRows = plan.rows
            .filter((row) => row.sceneId === sceneId)
            .sort((a, b) => a.shotNo - b.shotNo)
          let cursor = 0
          slices = sceneRows.map((row) => {
            const startMs = cursor
            cursor += row.durationMs
            return {
              shotId: row.id,
              startMs,
              endMs: cursor,
              hash: shotHash(stageDoc, `shot_${row.shotNo}`)
            }
          })
        } catch {
          slices = []
        }
      }
      const staleSliceIds = (cached?.slices ?? [])
        .filter(
          (slice) =>
            shotHash(stageDoc, `shot_${slice.shotId.replace(/^shot-/, '')}`) !==
            slice.hash
        )
        .map((slice) => slice.shotId)

      const result = await executeStageTool({
        ...call,
        name: 'stage_export_preview',
        args: {
          nodeId: stageNode.id,
          scope: 'program',
          ...(typeof call.args.resolution === 'string'
            ? { resolution: call.args.resolution }
            : {}),
          ...(typeof call.args.startMs === 'number'
            ? { startMs: call.args.startMs }
            : {}),
          ...(typeof call.args.endMs === 'number'
            ? { endMs: call.args.endMs }
            : {}),
          ...(typeof call.args.shotId === 'string'
            ? { shotId: call.args.shotId }
            : {})
        }
      })
      if (!result.ok) return { ok: false, error: result.error }

      const resultPath = (result.result as { path?: string } | undefined)?.path
      if (resultPath) {
        setPrevisCache({
          sceneId: cacheKey,
          hash,
          resolution,
          path: resultPath,
          createdAt: Date.now(),
          slices
        })
      }
      if (resultPath && sceneId) {
        const targets = useCanvasStore
          .getState()
          .nodes.filter(
            (node) =>
              node.type === 'cine' &&
              node.data.kind === 'video' &&
              node.data.stageSceneId === sceneId &&
              node.data.previsMode === 'first-frame'
          )
        if (targets.length > 0) {
          const { plan } = readShotPlan()
          const sceneRows = plan.rows
            .filter((row) => row.sceneId === sceneId)
            .sort((a, b) => a.shotNo - b.shotNo)
          for (const target of targets) {
            const shotIds = Array.isArray(target.data.shotIds)
              ? (target.data.shotIds as string[])
              : []
            const firstRow = sceneRows.find((row) => shotIds.includes(row.id))
            if (!firstRow) continue
            const startMs = sceneRows
              .filter((row) => row.shotNo < firstRow.shotNo)
              .reduce((sum, row) => sum + row.durationMs, 0)
            const frame = await window.api.media.extractFrame({
              path: resultPath,
              mode: 'current',
              time: startMs / 1000
            })
            const ids = useCanvasStore.getState().addAssetNodes(
              'image',
              { x: target.position.x, y: target.position.y - 200 },
              [frame.asset],
              '预演首帧',
              undefined,
              { columns: 1 },
              true
            )
            const imageId = ids[0]
            if (!imageId) continue
            useCanvasStore.getState().applyCommands(
              [
                {
                  type: 'connect',
                  edge: {
                    id: `edge-previs-${imageId}`,
                    source: imageId,
                    target: target.id,
                    type: 'flow',
                    data: { role: 'auto' }
                  }
                },
                {
                  type: 'updateNodeData',
                  nodeId: target.id,
                  data: {
                    previsFrameNodeId: imageId,
                    pipelineStale: true
                  }
                }
              ],
              call.turnId
            )
          }
        }
      }

      const previsNodeId = (result.result as
        | { nodeId?: string | null }
        | undefined)?.nodeId
      const referenceTargets = resultPath
        ? useCanvasStore
            .getState()
            .nodes.filter(
              (node) =>
                node.type === 'cine' &&
                node.data.kind === 'video' &&
                Boolean(sceneId) &&
                node.data.stageSceneId === sceneId &&
                node.data.previsMode !== 'first-frame' &&
                node.data.previsMode !== 'camera-only'
            )
        : []
      const commands: CanvasCommand[] = []
      for (const target of referenceTargets) {
        const shotIds = Array.isArray(target.data.shotIds)
          ? (target.data.shotIds as string[])
          : []
        const slice = slices.find((item) => shotIds.includes(item.shotId))
        commands.push({
          type: 'updateNodeData',
          nodeId: target.id,
          data: {
            previsRef: {
              path: resultPath ?? '',
              startMs: slice?.startMs ?? 0,
              endMs: slice?.endMs ?? 0,
              mode: 'reference-video',
              ...(previsNodeId ? { nodeId: previsNodeId } : {})
            }
          }
        })
        if (
          previsNodeId &&
          !useCanvasStore
            .getState()
            .edges.some(
              (edge) =>
                edge.source === previsNodeId && edge.target === target.id
            )
        ) {
          commands.push({
            type: 'connect',
            edge: {
              id: randomId('edge'),
              source: previsNodeId,
              target: target.id,
              type: 'flow',
              data: { role: 'auto' }
            }
          })
        }
      }
      const staleNodes = useCanvasStore
        .getState()
        .nodes.filter(
          (node) =>
            node.type === 'cine' &&
            node.data.kind === 'video' &&
            Boolean(sceneId) &&
            node.data.stageSceneId === sceneId
        )
      commands.push(
        ...staleNodes.map((node) => ({
          type: 'updateNodeData' as const,
          nodeId: node.id,
          data: { pipelineStale: true }
        }))
      )
      const change =
        commands.length > 0
          ? useCanvasStore.getState().applyCommands(commands, call.turnId)
          : undefined

      return {
        ok: true,
        result: {
          stageNodeId: stageNode.id,
          stageResult: result.result,
          path: resultPath,
          cached: false,
          slices,
          staleSliceIds,
          previsNodeId: previsNodeId ?? null,
          referenceVideoNodeIds: referenceTargets.map((node) => node.id),
          staleVideoNodeIds: staleNodes.map((node) => node.id)
        },
        ...(change ? { change } : {})
      }
    },

    pipeline_retry: async (call) => {
      let raw = call.args.plan
      if (!isPipelinePlan(raw) && typeof call.args.planId === 'string') {
        raw = await window.api.pipeline.loadPlan(call.args.planId)
      }
      if (!isPipelinePlan(raw)) {
        return { ok: false, error: at('pipeline.planInvalid') }
      }
      const fromChangeId =
        typeof call.args.fromChangeId === 'string'
          ? call.args.fromChangeId
          : undefined
      const nodes = useCanvasStore.getState().nodes
      const existing = existingPipelineChangeIds(nodes, raw.id)
      const changes = changesForRetry(raw, existing, fromChangeId)
      if (changes.length === 0) {
        return {
          ok: true,
          result: {
            planId: raw.id,
            created: [],
            skipped: raw.changes.length
          }
        }
      }
      runningPlans.add(raw.id)
      cancelledPlans.delete(raw.id)
      try {
        const { change, created, cancelled, remaining } = await runPlan(
          { ...raw, changes },
          call.turnId
        )
        return {
          ok: true,
          result: {
            planId: raw.id,
            created,
            skipped: raw.changes.length - changes.length,
            cancelled,
            remainingChangeIds: remaining.map((item) => item.id)
          },
          change
        }
      } finally {
        runningPlans.delete(raw.id)
      }
    },

    pipeline_focus: async (call) => {
      const sceneId =
        typeof call.args.sceneId === 'string' ? call.args.sceneId : undefined
      const shotId =
        typeof call.args.shotId === 'string' ? call.args.shotId : undefined
      const explicitId =
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      const nodes = useCanvasStore.getState().nodes
      let target = explicitId
        ? nodes.find((node) => node.id === explicitId)
        : undefined

      if (!target && shotId) {
        target = nodes.find(
          (node) =>
            node.type === 'cine' &&
            node.data.kind === 'video' &&
            Array.isArray(node.data.shotIds) &&
            (node.data.shotIds as string[]).includes(shotId)
        )
      }
      if (!target && sceneId) {
        const stage = nodes.find(
          (node) => node.type === 'stage' && node.data.sceneId === sceneId
        )
        target = stage
          ? (stage.parentId
              ? nodes.find((node) => node.id === stage.parentId) ?? stage
              : stage)
          : undefined
      }
      if (!target && sceneId) {
        const group = nodes.find(
          (node) =>
            node.type === 'group' &&
            ((node.data as { sceneId?: string }).sceneId === sceneId ||
              (node.data as { pipelinePlan?: { changeId?: string } })
                .pipelinePlan?.changeId === `group:${sceneId}` ||
              String(node.data.title ?? '').includes(sceneId))
        )
        target = group
      }
      if (!target) {
        return { ok: false, error: at('pipeline.focusNotFound') }
      }

      useUIStore.getState().requestFocusNode(target.id)
      return {
        ok: true,
        result: {
          nodeId: target.id,
          kind: target.type,
          sceneId: sceneId ?? target.data.sceneId ?? null,
          shotId: shotId ?? null
        }
      }
    },
    pipeline_cancel: async (call) => {
      const planId =
        typeof call.args.planId === 'string' ? call.args.planId : undefined
      if (!planId) {
        return {
          ok: true,
          result: { cancelled: false, reason: '需要 planId' }
        }
      }
      if (!runningPlans.has(planId)) {
        return {
          ok: true,
          result: { cancelled: false, reason: '计划未在运行' }
        }
      }
      cancelledPlans.add(planId)
      return { ok: true, result: { cancelled: true, planId } }
    },

    shotplan_validate: async (call) => {
      const { nodeId, plan } = readShotPlan(
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      )
      const sceneId =
        typeof call.args.sceneId === 'string' ? call.args.sceneId : undefined
      const rows = sceneId
        ? plan.rows.filter((row) => row.sceneId === sceneId)
        : plan.rows
      const scopedPlan = {
        ...plan,
        scenes: sceneId
          ? plan.scenes.filter((scene) => scene.id === sceneId)
          : plan.scenes,
        rows
      }
      const node = useCanvasStore
        .getState()
        .nodes.find((item) => item.id === nodeId)
      const parseIssues =
        node && node.type === 'cine' && node.data.kind === 'text'
          ? (node.data.doc?.parseIssues ??
            parseShotPlanMarkdown(node.data.text ?? '').issues)
          : []
      const units = suggestGenerationUnits(scopedPlan)
      const warnings: string[] = []

      for (const unit of units) {
        if (unit.trimToMs !== undefined) {
          warnings.push(
            `${unit.id}：分镜总时长 ${unit.trimToMs}ms 低于模型下限，生成后需裁剪`
          )
        }
        if (unit.mode === 'previs-to-video') {
          warnings.push(`${unit.id}：预演驱动，需要先导出预演片段`)
        }
      }

      return {
        ok: true,
        result: {
          nodeId,
          sceneId: sceneId ?? null,
          ok: parseIssues.every((issue) => issue.severity !== 'error'),
          issues: parseIssues,
          units,
          warnings
        }
      }
    },

    document_set_kind: async (call) => {
      const nodeId = String(call.args.nodeId ?? '')
      const docKind = String(call.args.docKind ?? '') as CanvasDocKind
      if (
        !nodeId ||
        !['note', 'script', 'shotplan', 'anchor'].includes(docKind)
      ) {
        return { ok: false, error: at('pipeline.docKindInvalid') }
      }
      const text =
        typeof call.args.text === 'string' ? call.args.text : undefined
      const change = useCanvasStore
        .getState()
        .applyCommands(
          [
            {
              type: 'updateDocKind',
              nodeId,
              docKind,
              ...(text ? { text } : {})
            }
          ],
          call.turnId
        )
      return {
        ok: true,
        result: { nodeId, docKind },
        change: change ?? emptyChange()
      }
    },

    story_save: async (call) => {
      const text = String(call.args.text ?? '')
      const nodeId =
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      const existing = nodeId
        ? useCanvasStore
            .getState()
            .nodes.find((node) => node.id === nodeId)
        : undefined

      if (
        existing &&
        existing.type === 'cine' &&
        existing.data.kind === 'text'
      ) {
        const change = useCanvasStore
          .getState()
          .applyCommands(
            [
              {
                type: 'updateDocKind',
                nodeId: existing.id,
                docKind: 'script',
                text
              }
            ],
            call.turnId
          )
        return {
          ok: true,
          result: { nodeId: existing.id, created: false },
          change: change ?? emptyChange()
        }
      }

      const node = buildDocTextNode(
        typeof call.args.title === 'string' ? call.args.title : '剧本',
        text,
        'script'
      )
      useCanvasStore
        .getState()
        .applyCommands([{ type: 'addNode', node }], call.turnId)
      const change = useCanvasStore
        .getState()
        .applyCommands(
          [{ type: 'updateDocKind', nodeId: node.id, docKind: 'script', text }],
          call.turnId
        )
      return {
        ok: true,
        result: { nodeId: node.id, created: true },
        change: change ?? emptyChange()
      }
    },

    shotplan_update: async (call) => {
      const text = String(call.args.text ?? '')
      const nodeId =
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      const existing = nodeId
        ? useCanvasStore
            .getState()
            .nodes.find((node) => node.id === nodeId)
        : undefined

      if (
        existing &&
        existing.type === 'cine' &&
        existing.data.kind === 'text'
      ) {
        const change = useCanvasStore
          .getState()
          .applyCommands(
            [
              {
                type: 'updateDocKind',
                nodeId: existing.id,
                docKind: 'shotplan',
                text
              }
            ],
            call.turnId
          )
        return {
          ok: true,
          result: { nodeId: existing.id, created: false },
          change: change ?? emptyChange()
        }
      }

      const node = buildDocTextNode(
        typeof call.args.title === 'string' ? call.args.title : '分镜表',
        text,
        'shotplan'
      )
      useCanvasStore
        .getState()
        .applyCommands([{ type: 'addNode', node }], call.turnId)
      const change = useCanvasStore
        .getState()
        .applyCommands(
          [
            {
              type: 'updateDocKind',
              nodeId: node.id,
              docKind: 'shotplan',
              text
            }
          ],
          call.turnId
        )
      return {
        ok: true,
        result: { nodeId: node.id, created: true },
        change: change ?? emptyChange()
      }
    },

    pipeline_get: async () => {
      const nodes = useCanvasStore.getState().nodes
      const story = nodes.find(
        (node) =>
          node.type === 'cine' &&
          node.data.kind === 'text' &&
          node.data.doc?.kind === 'script'
      )
      const shotplan = nodes.find(
        (node) =>
          node.type === 'cine' &&
          node.data.kind === 'text' &&
          node.data.doc?.kind === 'shotplan'
      )
      const stageNodeIds = nodes
        .filter((node) => node.type === 'stage')
        .map((node) => node.id)
      const videoNodeIds = nodes
        .filter(
          (node) => node.type === 'cine' && node.data.kind === 'video'
        )
        .map((node) => node.id)

      let shotplanSnapshot: PipelineStateSnapshot['docs']['shotplan'] | undefined
      if (shotplan && shotplan.type === 'cine' && shotplan.data.kind === 'text') {
        try {
          const { plan } = readShotPlan(shotplan.id)
          shotplanSnapshot = {
            nodeId: shotplan.id,
            version: shotplan.data.doc?.version ?? 0,
            sceneCount: plan.scenes.length,
            shotCount: plan.rows.length,
            durationMs: plan.totalDurationMs,
            ...(shotplan.data.doc?.parseError
              ? { parseError: shotplan.data.doc.parseError }
              : {})
          }
        } catch {
          shotplanSnapshot = {
            nodeId: shotplan.id,
            version: shotplan.data.doc?.version ?? 0,
            sceneCount: 0,
            shotCount: 0,
            durationMs: 0,
            ...(shotplan.data.doc?.parseError
              ? { parseError: shotplan.data.doc.parseError }
              : {})
          }
        }
      }

      return {
        ok: true,
        result: {
          docs: {
            ...(story && story.type === 'cine' && story.data.kind === 'text'
              ? {
                  story: {
                    nodeId: story.id,
                    version: story.data.doc?.version ?? 0,
                    sceneCount:
                      (
                        story.data.doc?.structured as {
                          scenes?: unknown[]
                        }
                      )?.scenes?.length ?? 0
                  }
                }
              : {}),
            ...(shotplanSnapshot ? { shotplan: shotplanSnapshot } : {}),
            stageNodeIds,
            videoNodeIds,
            staleSceneIds: [
              ...new Set(
                nodes
                  .filter(
                    (node) =>
                      node.type === 'cine' &&
                      node.data.kind === 'video' &&
                      node.data.pipelineStale &&
                      typeof node.data.sceneId === 'string'
                  )
                  .map((node) => node.data.sceneId as string)
              )
            ]
          },
          skills: resolvePipelineSkills(await window.api.skills.list()),
          next: shotplanSnapshot ? 'previs' : 'shotplan',
          warnings: []
        } satisfies PipelineStateSnapshot
      }
    },

    shotplan_get: async (call) => {
      const sceneId =
        typeof call.args.sceneId === 'string' ? call.args.sceneId : undefined
      const { nodeId, plan } = readShotPlan(
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      )
      const rows = sceneId
        ? plan.rows.filter((row) => row.sceneId === sceneId)
        : plan.rows
      return {
        ok: true,
        result: {
          nodeId,
          title: plan.title,
          aspect: plan.aspect,
          totalDurationMs: plan.totalDurationMs,
          scenes: sceneId
            ? plan.scenes.filter((scene) => scene.id === sceneId)
            : plan.scenes,
          rows,
          ...(typeof call.args.includeMarkdown === 'boolean' &&
          call.args.includeMarkdown
            ? { markdown: plan.markdown }
            : {})
        }
      }
    },

    pipeline_plan: async (call) => {
      const { nodeId, plan } = readShotPlan(
        typeof call.args.shotplanNodeId === 'string'
          ? call.args.shotplanNodeId
          : undefined
      )
      const sceneIds = Array.isArray(call.args.sceneIds)
        ? call.args.sceneIds.filter(
            (value): value is string => typeof value === 'string'
          )
        : plan.scenes.map((scene) => scene.id)
      const previsMode =
        call.args.previsMode === 'first-frame' ||
        call.args.previsMode === 'camera-only'
          ? call.args.previsMode
          : 'reference-video'
      const pipelinePlan = buildPlan(nodeId, plan, sceneIds, previsMode)
      pipelinePlan.inputs.skills = resolvePipelineSkills(
        await window.api.skills.list()
      )
      await window.api.pipeline.savePlan(pipelinePlan)
      return { ok: true, result: pipelinePlan }
    },

    pipeline_run: async (call) => {
      let raw = call.args.plan
      if (!isPipelinePlan(raw) && typeof call.args.planId === 'string') {
        raw = await window.api.pipeline.loadPlan(call.args.planId)
      }
      if (!isPipelinePlan(raw)) {
        return { ok: false, error: at('pipeline.planInvalid') }
      }
      runningPlans.add(raw.id)
      cancelledPlans.delete(raw.id)
      try {
        const { change, created, cancelled, remaining } = await runPlan(
          raw,
          call.turnId,
          call.args.force === true
        )
        return {
          ok: true,
          result: {
            planId: raw.id,
            createdNodeIds: created.map((item) => item.nodeId),
            created,
            cancelled,
            remainingChangeIds: remaining.map((item) => item.id)
          },
          change
        }
      } finally {
        runningPlans.delete(raw.id)
      }
    },

    shotplan_to_stage: async (call) => {
      const { nodeId, plan } = readShotPlan(
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      )
      const sceneId =
        typeof call.args.sceneId === 'string' ? call.args.sceneId : undefined
      const scene = sceneId
        ? plan.scenes.find((item) => item.id === sceneId)
        : undefined
      const created = await window.api.stage.create(
        scene ? `预演 · ${scene.heading}` : `预演 · ${plan.title}`
      )
      const built = buildStageFromShotPlan({
        plan,
        ...(sceneId ? { sceneId } : {}),
        stageId: created.stageId,
        stageName: scene ? `预演 · ${scene.heading}` : `预演 · ${plan.title}`
      })
      await window.api.stage.save(built.doc)

      const position = { x: 0, y: 0 }
      const change: PipelineChange = {
        id: `stage:${nodeId}:${sceneId ?? 'all'}`,
        stage: 'previs',
        action: 'create',
        kind: 'stage.node',
        label: '导演台',
        payload: {
          title: built.doc.name,
          position,
          ...(sceneId ? { sceneId } : {})
        },
        risk: 'write'
      }
      const node = buildStageNode(
        change,
        built.doc.stageId,
        undefined,
        built.doc.shots.length
      )
      const turnChange = useCanvasStore
        .getState()
        .applyCommands([{ type: 'addNode', node }], call.turnId)

      return {
        ok: true,
        result: {
          nodeId: node.id,
          stageId: built.doc.stageId,
          shotCount: built.doc.shots.length,
          warnings: built.warnings
        },
        change: turnChange ?? emptyChange()
      }
    },

    story_to_shotplan: async (call) => {
      const node = textNodeWithDoc(
        'script',
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      )
      const parsedStory = parseStoryMarkdown(node.data.text ?? '')
      if (!parsedStory.ok || parsedStory.doc.scenes.length === 0) {
        return {
          ok: true,
          result: {
            nodeId: node.id,
            needsStandardization: true,
            issues: parsedStory.issues
          }
        }
      }
      const structured = node.data.doc?.structured
      const story =
        structured && typeof structured === 'object' && 'scenes' in structured
          ? (structured as StoryDoc)
          : parsedStory.doc
      const aspect =
        typeof call.args.aspect === 'string' ? call.args.aspect : '16:9'
      const lines = [
        `# 《${story.title}》分镜表`,
        '',
        `> 画幅：${aspect} | 场次：${story.scenes.length}`,
        ''
      ]
      story.scenes.forEach((scene, index) => {
        lines.push(
          `### 场景 ${index + 1}：${scene.location || '地点'} / ${scene.timeOfDay || '时间'}`
        )
        lines.push('')
        lines.push(
          '| 镜号 | 时长 | 摄影角度 | 景别 | 画面内容 | 场景 | 声音 | 备注 | 叙事目的 | 生成方式 | 提示词 |'
        )
        lines.push('|---|---|---|---|---|---|---|---|---|---|---|')
        lines.push(
          `| 1 | 00:00-00:03 | 平视 | 中景 | ${scene.dialogue[0]?.text ?? scene.beats[0] ?? '待填写'} | ${scene.location || ''} | ${scene.dialogue.map((item) => `${item.characterName}：${item.text}`).join(' / ')} |  |  |  |  |`
        )
        lines.push('')
      })

      return {
        ok: true,
        result: {
          nodeId: node.id,
          title: story.title,
          aspect,
          sceneCount: story.scenes.length,
          scenes: story.scenes.map((scene, index) => ({
            sceneId: scene.id,
            order: index + 1,
            heading: scene.heading,
            location: scene.location,
            timeOfDay: scene.timeOfDay,
            beatCount: scene.beats.length,
            dialogueCount: scene.dialogue.length
          })),
          skeleton: lines.join('\n'),
          instructions: [
            '按导演 skill 的九列格式拆镜，镜号全片连续，不按场重置',
            '单镜时长 1–15 秒；短镜先保留分镜行，生成单元由 pipeline_plan 合并',
            '「生成方式」列可留空，由规则推断；「提示词」列暂不填',
            '完成后写回分镜表 text 节点，并把节点文档类型设为分镜'
          ]
        }
      }
    },

    shotplan_to_prompts: async (call) => {
      const { nodeId, plan } = readShotPlan(
        typeof call.args.nodeId === 'string' ? call.args.nodeId : undefined
      )
      const sceneId =
        typeof call.args.sceneId === 'string' ? call.args.sceneId : undefined
      const rows = (
        sceneId
          ? plan.rows.filter((row) => row.sceneId === sceneId)
          : plan.rows
      ).sort((a, b) => a.shotNo - b.shotNo)
      const anchors = useCanvasStore
        .getState()
        .nodes.filter(
          (node) =>
            node.type === 'cine' &&
            node.data.kind === 'text' &&
            node.data.doc?.kind === 'anchor'
        )
        .map((node) => ({
          nodeId: node.id,
          title: node.data.title,
          text: node.data.text ?? ''
        }))

      return {
        ok: true,
        result: {
          nodeId,
          title: plan.title,
          model: call.args.model,
          sceneId,
          anchors,
          tasks: rows.map((row) => {
            const inferred = inferGenerationMode(row)
            return {
              shotId: row.id,
              shotNo: row.shotNo,
              sceneId: row.sceneId,
              durationMs: row.durationMs,
              framing: row.framing,
              angle: row.angle,
              content: row.content,
              sound: row.sound,
              note: row.note,
              generationMode: row.generationMode ?? inferred.mode,
              modeReasons: inferred.reasons,
              promptColumn: '提示词'
            }
          }),
          instructions: [
            '按提示词 skill 的五步工作流执行：核对、锚定串、关键帧提示词、视频提示词、质检',
            '锚定串逐字复现，不改写；叙事目的不进提示词',
            '视频提示词只写变化，不重复关键帧已有的外观',
            '完成后回写分镜表「提示词」列；关键帧提示词留在关键帧 image 节点'
          ]
        }
      }
    },

    timeline_assemble: async (call) => {
      const { plan } = readShotPlan(
        typeof call.args.shotplanNodeId === 'string'
          ? call.args.shotplanNodeId
          : undefined
      )
      const nodes = useCanvasStore.getState().nodes
      const ordered: Array<{
        node: (typeof nodes)[number]
        output: NonNullable<
          ReturnType<typeof selectedNodeOutput>
        >
      }> = []
      const missing: number[] = []

      for (const row of [...plan.rows].sort((a, b) => a.shotNo - b.shotNo)) {
        const video = nodes.find(
          (node) =>
            node.type === 'cine' &&
            node.data.kind === 'video' &&
            Array.isArray(node.data.shotIds) &&
            (node.data.shotIds as string[]).includes(row.id) &&
            (node.data.outputs?.length ?? 0) > 0
        )
        if (!video || video.type !== 'cine') {
          missing.push(row.shotNo)
          continue
        }
        const output = selectedNodeOutput(video)
        if (!output) {
          missing.push(row.shotNo)
          continue
        }
        if (!ordered.some((item) => item.node.id === video.id)) {
          ordered.push({ node: video, output })
        }
      }

      if (ordered.length === 0) {
        return { ok: false, error: at('pipeline.noVideoOutputs') }
      }

      const title =
        typeof call.args.title === 'string'
          ? call.args.title
          : `成片 · ${plan.title}`
      const studioId = createStudioFromNodes(
        ordered.map((item) => item.node.id),
        title
      )
      if (!studioId) {
        return { ok: false, error: at('pipeline.timelineAssembleFailed') }
      }

      const timelineId = randomId('timeline')
      const draft = createTimeline({ id: timelineId, name: title })
      const trackId = mainTrackId(draft)
      if (!trackId) {
        return { ok: false, error: at('pipeline.timelineAssembleFailed') }
      }

      let cursor = 0
      const clips: TimelineClip[] = ordered.map((item) => {
        const durationMs = Math.max(
          1,
          Number(item.node.data.durationMs ?? 0) ||
            Math.round(Number(item.output.duration ?? 0) * 1000) ||
            3000
        )
        const clip: TimelineClip = {
          id: randomId('clip'),
          trackId,
          kind: 'video',
          name: item.node.data.title,
          startMs: cursor,
          durationMs,
          sourceStartMs: 0,
          speed: 1,
          media: {
            scope: item.output.scope ?? 'project',
            path: item.output.path,
            nodeId: item.node.id,
            outputId: item.output.id,
            kind: 'video',
            ...(item.output.width ? { width: item.output.width } : {}),
            ...(item.output.height ? { height: item.output.height } : {})
          },
          opacity: 1,
          blend: 'normal',
          volume: 1,
          fadeInMs: 0,
          fadeOutMs: 0,
          muted: false,
          preservePitch: true,
          keys: []
        }
        cursor += durationMs
        return clip
      })

      const doc = createTimeline({
        id: timelineId,
        name: title,
        width: ordered[0].output.width ?? 1920,
        height: ordered[0].output.height ?? 1080,
        fps: 24,
        tracks: draft.tracks,
        clips
      })
      await window.api.timeline.save(timelineId, doc)
      useCanvasStore.getState().patchStudioNode(studioId, {
        timelineId,
        references: referencesFromDoc(doc),
        clipCount: clips.length,
        durationMs: cursor
      })

      return {
        ok: true,
        result: {
          studioNodeId: studioId,
          timelineId,
          clipCount: clips.length,
          durationMs: cursor,
          missingShots: missing
        }
      }
    }
  }

  const handler = handlers[call.name as keyof typeof handlers]
  if (!handler) {
    return { ok: false, error: at('pipeline.toolNotFound', { name: call.name }) }
  }

  try {
    return await handler(call)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : at('pipeline.toolFailed')
    }
  }
}
