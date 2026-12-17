import i18n from '../../i18n'
import { selectedNodeOutput, useCanvasStore, nodeSize, type StageNode } from '../../stores/canvas'
import { syncStageNodeSummary, useStageStore } from '../../stage/stageStore'
import { applyStageCommands, type StageCommand } from '@shared/stage-commands'
import type { StageVec3 } from '@shared/stage-schema'
import { isStageGltfPath, stageModelObjectCommands } from '../../stage/stage-model-objects'
import type { Model3dStageCameraPose } from './Model3dViewer'

const ms = i18n.getFixedT(null, 'canvas-model3d') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

const cm = i18n.getFixedT(null, 'canvas-menu') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

function findStageNode(nodeId: string): StageNode | undefined {
  const node = useCanvasStore.getState().nodes.find((entry) => entry.id === nodeId)
  return node && node.type === 'stage' ? node : undefined
}

/** 找到或创建导演台目标：已连线导演台 > 打开中的导演台 > 画布上现有导演台 > 新建。 */
export async function ensureStageTarget(modelNodeId: string): Promise<string | null> {
  const canvas = useCanvasStore.getState()
  for (const edge of canvas.edges) {
    if (edge.source !== modelNodeId) continue
    const target = findStageNode(edge.target)
    if (target) return target.id
  }
  const stageState = useStageStore.getState()
  if (stageState.open && stageState.nodeId) {
    const openStage = findStageNode(stageState.nodeId)
    if (openStage) return openStage.id
  }
  const existing = canvas.nodes.find((node) => node.type === 'stage')
  if (existing) return existing.id

  const modelNode = canvas.nodes.find((node) => node.id === modelNodeId)
  const position = modelNode
    ? {
        x: modelNode.position.x + nodeSize(modelNode).width + 120,
        y: modelNode.position.y
      }
    : { x: 0, y: 0 }
  const count = canvas.nodes.filter((node) => node.type === 'stage').length
  const doc = await window.api.stage.create(cm('addNode.stageName', { index: count + 1 }))
  return canvas.addStageNode(doc, position)
}

function addVec(base: StageVec3, delta: [number, number, number]): StageVec3 {
  return [base[0] + delta[0], base[1] + delta[1], base[2] + delta[2]]
}

/** 以查看器当前相机姿态为 3D 模型节点创建/追加导演台机位（模型归一化到 2 单位高，落地 y=0）。 */
export async function addStageCameraFromPose(
  modelNodeId: string,
  pose: Model3dStageCameraPose
): Promise<
  | { ok: true; name: string; stageName: string; objectSupported: boolean }
  | { ok: false; error: string }
> {
  const stageNodeId = await ensureStageTarget(modelNodeId)
  if (!stageNodeId) return { ok: false, error: ms('model3d.stageTargetMissing') }
  const canvas = useCanvasStore.getState()
  const stageNode = findStageNode(stageNodeId)
  if (!stageNode) return { ok: false, error: ms('model3d.stageTargetMissing') }
  if (
    !canvas.edges.some(
      (edge) => edge.source === modelNodeId && edge.target === stageNodeId
    )
  ) {
    canvas.onConnect({ source: modelNodeId, target: stageNodeId })
  }
  const store = useStageStore.getState()
  const isOpen = store.open && store.nodeId === stageNodeId && Boolean(store.doc)
  let baseDoc = isOpen
    ? store.doc!
    : await window.api.stage.load(stageNode.data.stageId)
  if (!baseDoc) return { ok: false, error: ms('model3d.stageTargetMissing') }

  const modelNode = useCanvasStore
    .getState()
    .nodes.find((entry) => entry.id === modelNodeId)
  const output = modelNode && modelNode.type === 'cine' ? selectedNodeOutput(modelNode) : null
  let objectCommands: StageCommand[] = []
  let objectPosition: StageVec3 = [0, 0, 0]
  let objectSupported = false
  if (
    modelNode &&
    modelNode.type === 'cine' &&
    output &&
    output.kind === 'model' &&
    isStageGltfPath(output.path)
  ) {
    objectSupported = true
    const plan = stageModelObjectCommands(baseDoc, {
      sourceNodeId: modelNodeId,
      title: modelNode.data.title || ms('model3d.model'),
      assetPath: output.path
    })
    objectCommands = plan.commands
    objectPosition = plan.position
  }

  const name = ms('model3d.stageCameraName', { index: baseDoc.cameras.length + 1 })
  const camera = {
    id: 'camera_' + crypto.randomUUID().slice(0, 8),
    name,
    position: addVec(objectPosition, pose.position),
    target: addVec(objectPosition, pose.target),
    fov: pose.fov,
    aspect: '16:9' as const,
    source: 'manual' as const
  }
  const commands: StageCommand[] = [
    ...objectCommands,
    { type: 'addCamera', camera },
    { type: 'setActiveCamera', cameraId: camera.id }
  ]
  if (isOpen) {
    const ok = useStageStore.getState().applyCommands(commands)
    if (!ok) return { ok: false, error: ms('model3d.stageCameraFailed', { message: '' }) }
  } else {
    const result = applyStageCommands(baseDoc, commands)
    if (!result.ok) {
      return {
        ok: false,
        error: result.error ?? ms('model3d.stageCameraFailed', { message: '' })
      }
    }
    await window.api.stage.save(result.doc)
    syncStageNodeSummary(stageNodeId, result.doc)
  }
  return {
    ok: true,
    name,
    stageName: stageNode.data.title || ms('model3d.stageTargetName'),
    objectSupported
  }
}
