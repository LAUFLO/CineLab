import type { XYPosition } from '@xyflow/react'
import {
  NODE_META,
  TITLE_HEIGHT,
  type NodeKind,
  type OutputRef
} from '@shared/canvas-schema'
import type { LibraryAsset, SaveAssetInput } from '@shared/library-schema'
import {
  useCanvasStore,
  isGroupNode,
  isStudioNode,
  type CineNode
} from '../stores/canvas'
import { fitNodeToMedia, probeMediaSize } from './media-size'
import { activeStageNodeId } from '../stage/stage-active'
import { useLibraryStore } from '../stores/library'
import { useUIStore } from '../stores/ui'

function toast(message: string, tone: 'info' | 'error' = 'info'): void {
  useUIStore.getState().showToast(message, tone)
}

function viewportCenter(): XYPosition {
  const { viewport } = useCanvasStore.getState()
  return {
    x: (window.innerWidth / 2 - viewport.x) / viewport.zoom,
    y: (window.innerHeight / 2 - viewport.y) / viewport.zoom
  }
}

function materialOutput(material: LibraryAsset): OutputRef {
  return {
    id: material.path,
    path: material.path,
    scope: 'global',
    kind: material.kind === 'template' ? 'image' : material.kind,
    createdAt: material.modifiedAt,
    model: '资产库'
  }
}

export async function uploadMaterialsAt(flow: XYPosition): Promise<number> {
  const materials = await window.api.library.importAssets('场景')
  if (materials.length === 0) return 0

  void useLibraryStore.getState().refresh()

  const store = useCanvasStore.getState()
  let offsetY = 0

  for (const material of materials) {
    const kind: NodeKind =
      material.kind === 'video'
        ? 'video'
        : material.kind === 'audio'
          ? 'audio'
          : 'image'
    const meta = NODE_META[kind]
    const output = materialOutput(material)
    const size = await probeMediaSize(output.path)
    const id = store.addNode(kind, {
      x: flow.x,
      y: flow.y + offsetY
    })

    store.patchNodeData(id, {
      title: material.name,
      status: 'done',
      assetOnly: true,
      outputs: [{ ...output, width: size?.width, height: size?.height }],
      selectedOutputId: output.id
    })

    const applied = fitNodeToMedia(id, size)
    offsetY += (applied ?? meta.height + TITLE_HEIGHT) + 24
  }

  toast(`已上传 ${materials.length} 个素材`)
  return materials.length
}

export function copySelection(): number {
  const count = useCanvasStore.getState().copySelection()
  if (count === 0) {
    toast('请先选中节点', 'error')
    return 0
  }

  toast(`已复制 ${count} 个节点`)
  return count
}

async function copyStudioTimelines(
  nodes: { id: string; type: string; data: unknown }[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  for (const node of nodes) {
    if (node.type !== 'studio') continue
    const timelineId = (node.data as { timelineId?: string }).timelineId
    if (!timelineId) continue
    map.set(node.id, await window.api.timeline.duplicate(timelineId))
  }
  return map
}

async function copyStageDocs(
  nodes: { id: string; type: string; data: unknown }[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  for (const node of nodes) {
    if (node.type !== 'stage') continue
    const stageId = (node.data as { stageId?: string }).stageId
    if (!stageId) continue
    const doc = await window.api.stage.duplicate(stageId)
    map.set(node.id, doc.stageId)
  }
  return map
}

/** 创建副本：剪辑室时间线与导演台场景深拷贝，成片不复制 */
export async function duplicateSelectionDeep(): Promise<number> {
  const store = useCanvasStore.getState()
  const selected = store.nodes.filter((node) => node.selected)
  const ids = new Set(selected.map((node) => node.id))
  for (const group of selected.filter(isGroupNode)) {
    for (const child of store.nodes.filter(
      (node) => node.parentId === group.id
    )) {
      ids.add(child.id)
    }
  }
  const studios = store.nodes.filter(
    (node) => ids.has(node.id) && isStudioNode(node)
  )
  const stages = store.nodes.filter(
    (node) => ids.has(node.id) && node.type === 'stage'
  )
  const [studioTimelines, stageDocs] = await Promise.all([
    copyStudioTimelines(studios),
    copyStageDocs(stages)
  ])
  return store.duplicateSelection(studioTimelines, stageDocs)
}

export async function pasteAt(position?: XYPosition): Promise<number> {
  const store = useCanvasStore.getState()
  const clipboard = store.clipboard

  if (
    clipboard &&
    clipboard.nodes.some(
      (node) => node.type === 'studio' || node.type === 'stage'
    )
  ) {
    try {
      const [studioTimelines, stageDocs] = await Promise.all([
        copyStudioTimelines(clipboard.nodes),
        copyStageDocs(clipboard.nodes)
      ])
      const count = store.pasteNodes(position, studioTimelines, stageDocs)
      if (count > 0) {
        toast(`已粘贴 ${count} 个节点`)
        return count
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error')
      return 0
    }
  }

  const count = store.pasteNodes(position)
  if (count > 0) {
    toast(`已粘贴 ${count} 个节点`)
    return count
  }

  try {
    const content = await window.api.clipboard.read()
    if (!content) {
      toast('剪贴板为空', 'error')
      return 0
    }

    if (content.kind === 'text') {
      const target = position ?? viewportCenter()
      const id = store.addNode('text', target)
      store.patchNodeData(id, {
        status: 'done',
        text: content.text,
        assetOnly: true
      })
      toast('已粘贴文本')
      return 1
    }

    const asset = content.asset
    const center = position ?? viewportCenter()
    const width = NODE_META.image.width
    const id = store.addNode('image', {
      x: center.x - width / 2,
      y: center.y - NODE_META.image.height / 2
    })

    store.patchNodeData(id, {
      status: 'done',
      assetOnly: true,
      outputs: [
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

    if (asset.width && asset.height) {
      fitNodeToMedia(id, {
        width: asset.width,
        height: asset.height
      })
    }

    const stageNodeId = activeStageNodeId()
    if (stageNodeId) {
      store.onConnect({ source: id, target: stageNodeId })
    }

    toast('已粘贴图片')
    return 1
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error), 'error')
    return 0
  }
}

/** 把选中节点的媒体输出保存到资产库；按类型分文件夹，部分失败不回滚。 */
export async function saveSelectionToLibrary(): Promise<void> {
  const nodes = useCanvasStore
    .getState()
    .nodes.filter((node): node is CineNode => node.type === 'cine' && node.selected === true)
  const groups: Record<'image' | 'video' | 'audio', SaveAssetInput[]> = {
    image: [],
    video: [],
    audio: []
  }

  for (const node of nodes) {
    for (const output of node.data.outputs ?? []) {
      if (
        output.kind !== 'image' &&
        output.kind !== 'video' &&
        output.kind !== 'audio'
      ) {
        continue
      }
      groups[output.kind].push({
        path: output.path,
        scope: 'project',
        name: node.data.title || '画布素材'
      })
    }
  }

  const total = groups.image.length + groups.video.length + groups.audio.length
  if (total === 0) {
    toast('选中的节点没有可保存的媒体输出', 'error')
    return
  }

  const folders = { image: '图片', video: '视频', audio: '音频' } as const
  let saved = 0
  let failed = 0

  for (const kind of ['image', 'video', 'audio'] as const) {
    const inputs = groups[kind]
    if (inputs.length === 0) continue
    try {
      await window.api.library.saveAssets(inputs, folders[kind])
      saved += inputs.length
    } catch {
      failed += inputs.length
    }
  }

  toast(
    failed > 0
      ? '已保存 ' + saved + ' 个素材，失败 ' + failed + ' 个'
      : '已保存 ' + saved + ' 个素材到资产库',
    failed > 0 ? 'error' : 'info'
  )
}
