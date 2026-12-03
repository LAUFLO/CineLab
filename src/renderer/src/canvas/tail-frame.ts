import type { GeneratedAsset } from '@shared/generation'
import { nodeSize, useCanvasStore } from '../stores/canvas'

interface ContinuityMeta {
  fromNodeId?: string
  tailFrameNodeId?: string
  mode?: 'tail-to-head' | 'scene-anchor'
  at?: 'shot-end' | 'video-end'
}

function absolutePosition(
  node: { position: { x: number; y: number }; parentId?: string },
  nodes: Array<{ id: string; position: { x: number; y: number }; parentId?: string }>
): { x: number; y: number } {
  let x = node.position.x
  let y = node.position.y
  let parentId = node.parentId
  const seen = new Set<string>()
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId)
    const parent = nodes.find((item) => item.id === parentId)
    if (!parent) break
    x += parent.position.x
    y += parent.position.y
    parentId = parent.parentId
  }
  return { x, y }
}

/**
 * 视频 A 生成完成后，为所有把 A 作为尾帧来源的视频 B 抽尾帧：
 * 建/更新「尾帧」image 节点，连到 B 的首帧输入，并标记 B 待更新。
 */
export async function createTailFrameForTargets(
  sourceNodeId: string,
  sourceAsset: GeneratedAsset
): Promise<void> {
  const store = useCanvasStore.getState()
  const source = store.nodes.find((node) => node.id === sourceNodeId)
  if (!source || source.type !== 'cine' || source.data.kind !== 'video') {
    return
  }

  const targets = store.nodes.filter((node) => {
    if (node.type !== 'cine' || node.data.kind !== 'video') return false
    const continuity = node.data.continuity as ContinuityMeta | undefined
    return continuity?.fromNodeId === sourceNodeId
  })
  if (targets.length === 0) return

  const result = await window.api.media.extractFrame({
    path: sourceAsset.path,
    mode: 'last'
  })
  const asset = result.asset
  const size = nodeSize(source)
  const origin = absolutePosition(source, store.nodes)
  const frameOrigin = {
    x: origin.x + size.width + 24,
    y: origin.y
  }

  for (const target of targets) {
    const continuity = target.data.continuity as ContinuityMeta | undefined

    if (continuity?.tailFrameNodeId) {
      const existing = useCanvasStore
        .getState()
        .nodes.find((node) => node.id === continuity.tailFrameNodeId)
      if (existing && existing.type === 'cine') {
        useCanvasStore.getState().patchNodeData(existing.id, {
          status: 'done',
          outputs: [
            ...(existing.data.outputs ?? []),
            {
              id: asset.id,
              path: asset.path,
              kind: asset.kind,
              createdAt: asset.createdAt,
              model: asset.model,
              width: asset.width,
              height: asset.height
            }
          ],
          selectedOutputId: asset.id
        })
        useCanvasStore.getState().patchNodeData(target.id, {
          pipelineStale: true,
          pipelineWaiting: undefined
        })
        continue
      }
    }

    const ids = useCanvasStore.getState().addAssetNodes(
      'image',
      frameOrigin,
      [asset],
      '尾帧',
      undefined,
      { columns: 1 },
      true
    )
    const imageId = ids[0]
    if (!imageId) continue

    useCanvasStore.getState().applyCommands([
      {
        type: 'connect',
        edge: {
          id: `edge-tail-${imageId}`,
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
          continuity: {
            ...(continuity ?? {}),
            fromNodeId: sourceNodeId,
            tailFrameNodeId: imageId,
            mode: 'tail-to-head',
            at: 'video-end'
          },
          pipelineStale: true,
          pipelineWaiting: undefined
        }
      }
    ])
  }
}
