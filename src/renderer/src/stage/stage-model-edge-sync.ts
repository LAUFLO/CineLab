import { useEffect } from 'react'
import { selectedNodeOutput } from '../stores/canvas-model'
import { useCanvasStore } from '../stores/canvas'
import { useUIStore } from '../stores/ui'
import i18n from '../i18n'
import { useStageStore } from './stageStore'
import type { StageCommand } from '@shared/stage-commands'
import { buildStageModelObject, isStageGltfPath } from './stage-model-objects'

const tt = i18n.getFixedT(null, 'stage') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

const notifiedSources = new Set<string>()

/**
 * 画布 3D 模型节点连线到导演台节点：连上即把 glb/gltf 加入舞台文档（按 sourceNodeId 幂等），
 * 断线或模型换版即移除旧对象并补建。非 glb/gltf 只提示一次不加入。
 */
export function useStageModelEdgeSync(): void {
  const open = useStageStore((state) => state.open)
  const nodeId = useStageStore((state) => state.nodeId)
  const doc = useStageStore((state) => state.doc)

  useEffect(() => {
    if (!open || !nodeId || !doc) return

    const sync = (): void => {
      const stage = useStageStore.getState()
      const currentDoc = stage.doc
      if (!currentDoc || stage.nodeId !== nodeId) return
      const canvas = useCanvasStore.getState()
      const connected = new Map<string, { path: string | null; title: string }>()
      for (const edge of canvas.edges) {
        if (edge.target !== nodeId) continue
        const source = canvas.nodes.find((node) => node.id === edge.source)
        if (!source || source.type !== 'cine' || source.data.kind !== 'model3d') {
          continue
        }
        const output = selectedNodeOutput(source)
        if (!output || output.kind !== 'model') continue
        connected.set(source.id, {
          path: isStageGltfPath(output.path) ? output.path : null,
          title: source.data.title || tt('modelSync.modelFallback')
        })
      }

      const commands: StageCommand[] = []
      const removedSources = new Set<string>()
      for (const object of currentDoc.objects) {
        const sourceId = object.sourceNodeId
        if (!sourceId) continue
        const want = connected.get(sourceId)
        if (!want || !want.path || object.assetPath !== want.path) {
          commands.push({ type: 'removeObject', objectId: object.id })
          removedSources.add(sourceId)
        }
      }

      for (const [sourceId, want] of connected) {
        if (!want.path) {
          if (!notifiedSources.has(sourceId)) {
            notifiedSources.add(sourceId)
            useUIStore.getState().showToast(tt('modelSync.onlyGlb'), 'error')
          }
          continue
        }
        const kept = currentDoc.objects.some(
          (object) =>
            object.sourceNodeId === sourceId && !removedSources.has(sourceId)
        )
        if (kept) continue
        const siblingCount =
          currentDoc.objects.filter(
            (object) =>
              object.sourceNodeId && !removedSources.has(object.sourceNodeId)
          ).length + commands.filter((command) => command.type === 'addObject').length
        commands.push({
          type: 'addObject',
          object: buildStageModelObject(
            { sourceNodeId: sourceId, title: want.title, assetPath: want.path },
            { position: [siblingCount * 1.2, 0, 0] }
          )
        })
      }

      if (commands.length > 0) stage.applyCommands(commands)
    }

    sync()
    return useCanvasStore.subscribe(sync)
  }, [open, nodeId, doc])
}
