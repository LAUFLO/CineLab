import type { StageCommand } from '@shared/stage-commands'
import type { DirectorStageDoc, StageObject, StageVec3 } from '@shared/stage-schema'

export interface StageModelObjectInput {
  sourceNodeId: string
  title: string
  assetPath: string
}

export function isStageGltfPath(path: string | null | undefined): boolean {
  if (!path) return false
  const ext = (path.split('.').pop() ?? '').toLowerCase()
  return ext === 'glb' || ext === 'gltf'
}

export function buildStageModelObject(
  input: StageModelObjectInput,
  options: { id?: string; position?: StageVec3 } = {}
): StageObject {
  return {
    id: options.id ?? 'object_' + crypto.randomUUID().slice(0, 8),
    type: 'gltf',
    name: input.title,
    transform: {
      position: options.position ?? [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1]
    },
    assetPath: input.assetPath,
    sourceNodeId: input.sourceNodeId
  }
}

/**
 * 单个 3D 模型节点在舞台中的对象命令：已有同源同版本对象则复用，
 * 换版则移除重建（保留原位置），首次加入按现有模型对象数量错开摆放。
 */
export function stageModelObjectCommands(
  doc: DirectorStageDoc,
  input: StageModelObjectInput
): {
  commands: StageCommand[]
  object: StageObject
  position: StageVec3
  added: boolean
} {
  const existing = doc.objects.find(
    (object) => object.sourceNodeId === input.sourceNodeId
  )
  if (existing && existing.assetPath === input.assetPath) {
    return {
      commands: [],
      object: existing,
      position: existing.transform.position,
      added: false
    }
  }
  const commands: StageCommand[] = []
  if (existing) {
    commands.push({ type: 'removeObject', objectId: existing.id })
  }
  const position: StageVec3 = existing
    ? existing.transform.position
    : [
        doc.objects.filter(
          (object) =>
            Boolean(object.sourceNodeId) &&
            object.sourceNodeId !== input.sourceNodeId
        ).length * 1.2,
        0,
        0
      ]
  const object = buildStageModelObject(input, { position })
  commands.push({ type: 'addObject', object })
  return { commands, object, position, added: true }
}
