import { NODE_META } from '@shared/canvas-schema'
import { sharedT } from '@shared/i18n'
import type { GeneratedAsset } from '@shared/generation'
import type { LibraryAsset } from '@shared/library-schema'
import { docDurationMs } from '@shared/timeline-layout'
import {
  createTimeline,
  mainTrackId,
  newClipId,
  type TimelineClip,
  type TimelineDoc
} from '@shared/timeline-schema'
import {
  absolutePosition,
  isGroupNode,
  isStudioNode,
  nodeOutputs,
  nodeSize,
  useCanvasStore,
  type CanvasNode
} from '../stores/canvas'
import { useLibraryStore } from '../stores/library'
import { studioFilmHasOutput } from '../stores/studio-film'
import { referencesFromDoc } from './references'

/** 在画布坐标创建剪辑室节点 */
export function createStudioAt(flow: { x: number; y: number }): string {
  return useCanvasStore.getState().addStudioNode(flow)
}

/** 在视口中心创建剪辑室，用于快捷键入口 */
export function createStudioAtViewportCenter(): string {
  const state = useCanvasStore.getState()
  const { viewport } = state
  const meta = NODE_META.studio
  const titleHeight = 28
  return state.addStudioNode({
    x: (window.innerWidth / 2 - viewport.x) / viewport.zoom - meta.width / 2,
    y:
      (window.innerHeight / 2 - viewport.y) / viewport.zoom -
      (meta.height + titleHeight) / 2
  })
}

/**
 * 从素材节点创建剪辑室：右侧 80px，自动连线，返回剪辑室节点 id。
 * 分组内的节点按绝对坐标计算。
 */
export function createStudioFromNode(nodeId: string): string | null {
  const state = useCanvasStore.getState()
  const node = state.nodes.find((entry) => entry.id === nodeId)
  if (!node || node.type === 'group' || node.type === 'studio') return null

  const absolute = absolutePosition(node, state.nodes)
  const width = nodeSize(node).width
  const studioId = state.addStudioNode({
    x: absolute.x + width + 80,
    y: absolute.y
  })
  state.onConnect({ source: nodeId, target: studioId })
  return studioId
}

function studioMaterials(nodes: CanvasNode[], nodeIds: string[]): CanvasNode[] {
  const result: CanvasNode[] = []
  const seen = new Set<string>()

  const push = (node: CanvasNode): void => {
    if (seen.has(node.id)) return
    if (node.type === 'group' || node.type === 'studio') return
    seen.add(node.id)
    result.push(node)
  }

  for (const id of nodeIds) {
    const node = nodes.find((entry) => entry.id === id)
    if (!node) continue
    if (isGroupNode(node)) {
      for (const child of nodes.filter((entry) => entry.parentId === node.id)) {
        push(child)
      }
    } else {
      push(node)
    }
  }

  return result
}

/**
 * 多选 / 分镜组创建剪辑室：按选择顺序展开分组子节点，
 * 在包围盒右侧 80px 创建，并依次连线。
 */
export function createStudioFromNodes(
  nodeIds: string[],
  title?: string
): string | null {
  const state = useCanvasStore.getState()
  const materials = studioMaterials(state.nodes, nodeIds)
  if (materials.length === 0) return null

  const absolute = materials.map((node) => absolutePosition(node, state.nodes))
  const minY = Math.min(...absolute.map((item) => item.y))
  const maxRight = Math.max(
    ...materials.map((node, index) => absolute[index].x + nodeSize(node).width)
  )

  const studioId = state.addStudioNode(
    { x: maxRight + 80, y: minY },
    title
  )

  for (const node of materials) {
    useCanvasStore.getState().onConnect({ source: node.id, target: studioId })
  }

  return studioId
}

function nodeKindOfLibraryAsset(kind: LibraryAsset['kind']): 'image' | 'video' | 'audio' {
  if (kind === 'video') return 'video'
  if (kind === 'audio') return 'audio'
  return 'image'
}

/**
 * 把已导入资产库的素材写入画布：
 * 1. 探测尺寸/时长
 * 2. 按类型创建素材节点并成组
 * 3. 每个节点自动连到剪辑室
 */
export async function uploadAssetsToStudio(
  studioNodeId: string,
  assets: LibraryAsset[]
): Promise<number> {
  if (assets.length === 0) return 0

  const state = useCanvasStore.getState()
  const studio = state.nodes.find((node) => node.id === studioNodeId)
  if (!studio || !isStudioNode(studio)) return 0

  const absolute = absolutePosition(studio, state.nodes)
  const origin = { x: absolute.x - 520, y: absolute.y }
  const created: string[] = []

  for (const kind of ['image', 'video', 'audio'] as const) {
    const group = assets.filter(
      (asset) => nodeKindOfLibraryAsset(asset.kind) === kind
    )
    if (group.length === 0) continue

    const generated: GeneratedAsset[] = []
    for (const asset of group) {
      const probe = await window.api.media.probe(asset.path).catch(() => null)
      generated.push({
        id: asset.path,
        path: asset.path,
        kind,
        createdAt: asset.modifiedAt,
        model: '资产库',
        width: probe?.width,
        height: probe?.height,
        duration: probe?.duration,
        fps: probe?.fps,
        hasAudio: probe?.hasAudio
      })
    }

    const ids = useCanvasStore.getState().addAssetNodes(
      kind,
      origin,
      generated,
      '剪辑室素材',
      undefined,
      { columns: 2, cellWidth: 240, scope: 'global' },
      true
    )
    ids.forEach((id, index) => {
      useCanvasStore
        .getState()
        .patchNodeData(id, {
          title:
            group[index]?.name ??
            sharedT('studio', 'titles.asset', { index: index + 1 }, `剪辑室素材 ${index + 1}`)
        })
    })
    created.push(...ids)
  }

  if (created.length > 0) {
    const groupCount = useCanvasStore
      .getState()
      .nodes.filter(isGroupNode).length
    useCanvasStore.getState().createGroupFromNodes(created, {
      title: sharedT(
        'studio',
        'titles.asset',
        { index: groupCount + 1 },
        `剪辑室素材 ${groupCount + 1}`
      ),
      color: 'cyan',
      columns: 2,
      allowSingle: true
    })
  }

  for (const id of created) {
    useCanvasStore.getState().onConnect({ source: id, target: studioNodeId })
  }

  void useLibraryStore.getState().refresh()
  return created.length
}

export async function uploadToStudio(studioNodeId: string): Promise<number> {
  const assets = await window.api.library.importAssets('剪辑室素材')
  return uploadAssetsToStudio(studioNodeId, assets)
}

if (import.meta.env.DEV) {
  ;(
    window as unknown as {
      __uploadAssetsToStudio?: typeof uploadAssetsToStudio
    }
  ).__uploadAssetsToStudio = uploadAssetsToStudio
}

/**
 * 保存时间线后同步剪辑室摘要与成片状态：
 * - 时间线为空：成片标记 empty
 * - 成片已完成且时间线有改动：标记 stale
 */
export function syncStudioAfterSave(
  studioNodeId: string,
  doc: TimelineDoc,
  options: { markStale?: boolean } = {}
): void {
  const markStale = options.markStale ?? true
  const state = useCanvasStore.getState()
  const studio = state.nodes.find((node) => node.id === studioNodeId)
  if (!studio || !isStudioNode(studio)) return

  const clipCount = doc.clips.length
  const durationMs = docDurationMs(doc)
  const references = referencesFromDoc(doc)
  const status = clipCount > 0 ? 'done' : 'idle'
  const summaryUnchanged =
    studio.data.status === status &&
    studio.data.clipCount === clipCount &&
    studio.data.durationMs === durationMs &&
    JSON.stringify(studio.data.references ?? null) === JSON.stringify(references)
  if (!summaryUnchanged) {
    state.patchStudioNode(studioNodeId, {
      status,
      clipCount,
      durationMs,
      references
    })
  }
  const refreshed = useCanvasStore.getState().nodes.find((node) => node.id === studioNodeId)
  if (!refreshed || !isStudioNode(refreshed)) return
  const studioData = refreshed.data
  const current = studioData.filmStatus
  const hasOutput = studioFilmHasOutput(state.nodes, refreshed)

  if (clipCount === 0) {
    // 时间线清空但已有成片时保留成片，只标记待更新
    state.setStudioFilmStatus(studioNodeId, hasOutput ? 'stale' : 'empty')
    return
  }

  if (markStale) {
    if (current === 'ready' || current === 'rendering') {
      state.setStudioFilmStatus(studioNodeId, 'stale')
    } else if (current === 'empty' || current === 'missing' || !current) {
      state.setStudioFilmStatus(studioNodeId, 'pending')
    }
    return
  }

  // 只是打开/加载：不把已完成的成片标脏
  if (current === 'rendering') {
    state.setStudioFilmStatus(studioNodeId, hasOutput ? 'ready' : 'pending')
  } else if (current === 'empty' || current === 'missing' || !current) {
    state.setStudioFilmStatus(studioNodeId, 'pending')
  }
}

export interface AssembleTimelineOutput {
  nodeId: string
  title: string
  outputId: string
  path: string
  scope: 'project' | 'global'
  kind: 'video' | 'image'
  durationMs: number
  width?: number
  height?: number
}

/** 把按顺序整理好的画布输出组装成 TimelineDoc（供分镜组一键成片与流水线复用） */
export function buildTimelineFromOutputs(input: {
  timelineId: string
  title: string
  width?: number
  height?: number
  fps?: number
  outputs: AssembleTimelineOutput[]
}): TimelineDoc {
  const draft = createTimeline({
    id: input.timelineId,
    name: input.title,
    width: input.width ?? 1920,
    height: input.height ?? 1080,
    fps: input.fps ?? 24
  })
  const trackId = mainTrackId(draft)
  if (!trackId) return draft
  let cursor = 0
  const clips: TimelineClip[] = input.outputs.map((item) => {
    const durationMs = Math.max(1, Math.round(item.durationMs))
    const clip: TimelineClip = {
      id: newClipId(),
      trackId,
      kind: item.kind,
      name: item.title,
      startMs: cursor,
      durationMs,
      sourceStartMs: 0,
      speed: 1,
      media: {
        scope: item.scope,
        path: item.path,
        nodeId: item.nodeId,
        outputId: item.outputId,
        kind: item.kind,
        ...(item.width ? { width: item.width } : {}),
        ...(item.height ? { height: item.height } : {})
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
  return createTimeline({
    id: input.timelineId,
    name: input.title,
    width: input.width ?? 1920,
    height: input.height ?? 1080,
    fps: input.fps ?? 24,
    tracks: draft.tracks,
    clips
  })
}

/**
 * 分镜组/多选一键成片：创建剪辑室节点、按顺序收集可用输出、写入时间线并同步摘要。
 * 返回缺失镜头数，便于 UI 提示。
 */
export async function assembleStudioFromNodes(
  nodeIds: string[],
  title?: string
): Promise<{ studioId: string; timelineId: string; clipCount: number; missing: number } | null> {
  const state = useCanvasStore.getState()
  const materials = studioMaterials(state.nodes, nodeIds)
  if (materials.length === 0) return null
  const studioId = createStudioFromNodes(nodeIds, title)
  if (!studioId) return null
  const studio = useCanvasStore.getState().nodes.find((node) => node.id === studioId)
  if (!studio || !isStudioNode(studio)) return null
  const timelineId = studio.data.timelineId
  const outputs: AssembleTimelineOutput[] = []
  let missing = 0
  for (const node of materials) {
    if (node.type !== 'cine' && node.type !== 'film') {
      missing += 1
      continue
    }
    const output = nodeOutputs(node)[0]
    if (!output || (output.kind !== 'video' && output.kind !== 'image')) {
      missing += 1
      continue
    }
    const durationMs =
      Number(node.data.durationMs ?? 0) ||
      Math.round(Number(output.duration ?? 0) * 1000) ||
      3000
    outputs.push({
      nodeId: node.id,
      title: node.data.title || '素材',
      outputId: output.id,
      path: output.path,
      scope: (output.scope as 'project' | 'global' | undefined) ?? 'project',
      kind: output.kind,
      durationMs,
      width: output.width,
      height: output.height
    })
  }
  const doc = buildTimelineFromOutputs({
    timelineId,
    title: title ?? studio.data.title,
    width: outputs[0]?.width ?? 1920,
    height: outputs[0]?.height ?? 1080,
    outputs
  })
  await window.api.timeline.save(timelineId, doc)
  syncStudioAfterSave(studioId, doc, { markStale: false })
  useCanvasStore.getState().patchStudioNode(studioId, {
    filmStatus: outputs.length > 0 ? 'pending' : 'empty'
  })
  return { studioId, timelineId, clipCount: outputs.length, missing }
}
