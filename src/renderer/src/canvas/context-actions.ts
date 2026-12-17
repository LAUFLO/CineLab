import type { XYPosition } from '@xyflow/react'
import {
  NODE_META,
  TITLE_HEIGHT,
  type NodeKind,
  type OutputRef
} from '@shared/canvas-schema'
import type { GeneratedAsset } from '@shared/generation'
import type { SaveAssetInput } from '@shared/library-schema'
import {
  useCanvasStore,
  isGroupNode,
  isStudioNode,
  type CineNode
} from '../stores/canvas'
import { fitNodeToMedia, probeMediaSize } from './media-size'
import { activeStageNodeId } from '../stage/stage-active'
import { useUIStore } from '../stores/ui'
import i18n from '../i18n'

const cm = i18n.getFixedT(null, 'canvas-menu') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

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

function projectOutput(asset: GeneratedAsset): OutputRef {
  return {
    id: asset.id,
    path: asset.path,
    scope: 'project',
    kind: asset.kind,
    createdAt: asset.createdAt,
    model: asset.model,
    width: asset.width,
    height: asset.height,
    duration: asset.duration,
    fps: asset.fps,
    hasAudio: asset.hasAudio,
    ...(asset.thumbPath ? { thumbPath: asset.thumbPath } : {})
  }
}

export async function uploadMaterialsAt(flow: XYPosition): Promise<number> {
  const imported = await window.api.project.importAssets()
  if (imported.length === 0) return 0

  const store = useCanvasStore.getState()
  let offsetY = 0
  let count = 0

  for (const { asset, name } of imported) {
    if (
      asset.kind !== 'image' &&
      asset.kind !== 'video' &&
      asset.kind !== 'audio' &&
      asset.kind !== 'model'
    ) {
      continue
    }
    const kind: NodeKind =
      asset.kind === 'video'
        ? 'video'
        : asset.kind === 'audio'
          ? 'audio'
          : asset.kind === 'model'
            ? 'model3d'
            : 'image'
    const meta = NODE_META[kind]
    const output = projectOutput(asset)
    const size =
      kind === 'model3d'
        ? undefined
        : asset.width && asset.height
          ? { width: asset.width, height: asset.height }
          : await probeMediaSize(asset.path)
    const id = store.addNode(kind, {
      x: flow.x,
      y: flow.y + offsetY
    })

    store.patchNodeData(id, {
      title: name,
      status: 'done',
      assetOnly: true,
      ...(kind === 'model3d' ? { model3dSource: 'file' as const } : {}),
      outputs: [{ ...output, width: size?.width, height: size?.height }],
      selectedOutputId: output.id
    })

    const applied = fitNodeToMedia(id, size ?? null)
    offsetY += (applied ?? meta.height + TITLE_HEIGHT) + 24
    count += 1
  }

  toast(cm('contextActions.uploaded', { count }))
  return count
}

export function copySelection(): number {
  const count = useCanvasStore.getState().copySelection()
  if (count === 0) {
    toast(cm('contextActions.selectFirst'), 'error')
    return 0
  }

  toast(cm('contextActions.copied', { count }))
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
        toast(cm('contextActions.pasted', { count }))
        return count
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error')
      return 0
    }
  }

  const count = store.pasteNodes(position)
  if (count > 0) {
    toast(cm('contextActions.pasted', { count }))
    return count
  }

  try {
    const content = await window.api.clipboard.read()
    if (!content) {
      toast(cm('contextActions.clipboardEmpty'), 'error')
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
      toast(cm('contextActions.pastedText'))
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

    toast(cm('contextActions.pastedImage'))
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
        scope: output.scope ?? 'project',
        name: node.data.title || cm('contextActions.defaultAssetName')
      })
    }
  }

  const total = groups.image.length + groups.video.length + groups.audio.length
  if (total === 0) {
    toast(cm('contextActions.noMedia'), 'error')
    return
  }

  // 资产库子目录同样使用英文名，避免中文路径兼容问题
  const folders = { image: 'images', video: 'videos', audio: 'audio' } as const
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
      ? cm('contextActions.savedPartial', { saved, failed })
      : cm('contextActions.saved', { saved }),
    failed > 0 ? 'error' : 'info'
  )
}
