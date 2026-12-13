import { create } from 'zustand'
import {
  mediaFrameNodeSize,
  mediaFramePixels,
  type CineNodeData,
  type OutputRef
} from '@shared/canvas-schema'
import type { GenerateRequest } from '@shared/generation'
import { useCanvasStore } from './canvas'
import i18n from '../i18n'

const ft = i18n.getFixedT(null, 'common') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
import { trimLayerOutputs } from '../canvas/nodes/layer-compose'
import { createTailFrameForTargets } from '../canvas/tail-frame'
import { useGenerationHistoryStore } from './generation-history'
import { usePreferencesStore } from './preferences'
import { useUIStore } from './ui'
import { useProjectStore } from './project'

const generationOriginId = (() => {
  try {
    const key = 'cinelab.generation.origin'
    const existing = globalThis.localStorage?.getItem(key)
    if (existing) return existing
    const next =
      globalThis.crypto?.randomUUID?.() ??
      `origin_${Date.now()}_${Math.random().toString(36).slice(2)}`
    globalThis.localStorage?.setItem(key, next)
    return next
  } catch {
    return `origin_${Date.now()}_${Math.random().toString(36).slice(2)}`
  }
})()

const heldGenerationLocks = new Map<string, { serverId: string; projectId: string }>()

async function releaseGenerationLock(nodeId: string): Promise<void> {
  const held = heldGenerationLocks.get(nodeId)
  if (!held) return
  heldGenerationLocks.delete(nodeId)
  await window.api.team
    .releaseGenerationLock(
      held.serverId,
      held.projectId,
      nodeId,
      generationOriginId
    )
    .catch(() => undefined)
}

function notifyGenerationDone(title: string): void {
  try {
    window.api.app.notify(
      ft('feedback.generationDoneTitle'),
      ft('feedback.generationDoneBody', { name: title })
    )
  } catch {
    // 系统通知失败不影响生成流程
  }
}

interface GenerationState {
  running: Record<string, string>
  subscribe: () => () => void
  run: (
    request: GenerateRequest,
    options?: { retry?: boolean }
  ) => Promise<void>
  cancel: (nodeId: string) => Promise<void>
}

const retryCounts = new Map<string, number>()

function patchNode(nodeId: string, patch: Partial<CineNodeData>): void {
  useCanvasStore.getState().patchNodeData(nodeId, patch)
}

export const useGenerationStore = create<GenerationState>((set, get) => ({
  running: {},

  subscribe: () =>
    window.api.generate.onEvent((event) => {
      switch (event.type) {
        case 'queued': {
          set({ running: { ...get().running, [event.nodeId]: event.runId } })
          useGenerationHistoryStore
            .getState()
            .bindRun(event.nodeId, event.runId)
          patchNode(event.nodeId, {
            status: 'queued',
            progress: 0,
            error: undefined,
            pipelineStale: undefined,
            pipelineWaiting: undefined
          })
          break
        }

        case 'progress': {
          patchNode(event.nodeId, {
            status: 'running',
            progress: event.percent
          })
          break
        }

        case 'done': {
          const found = useCanvasStore
            .getState()
            .nodes.find((item) => item.id === event.nodeId)
          const node = found && found.type === 'cine' ? found : undefined

          const hasLayers = event.assets.some((asset) => asset.layer)
          const sortedAssets = hasLayers
            ? [...event.assets].sort(
                (a, b) => (a.layer?.zIndex ?? 0) - (b.layer?.zIndex ?? 0)
              )
            : event.assets
          const baseAsset = hasLayers
            ? (sortedAssets.find((asset) => asset.layer?.zIndex === 0) ??
              sortedAssets[0])
            : undefined
          const baseWidth = baseAsset?.width ?? 0
          const baseHeight = baseAsset?.height ?? 0
          const groupId = hasLayers ? event.runId : undefined

          const layerTransform = (asset: (typeof event.assets)[number]) => {
            if (!asset.layer) return undefined
            const absolute = asset.layer.boundingBox?.absolute
            if (absolute) {
              return {
                x: absolute[0],
                y: absolute[1],
                width: Math.max(1, absolute[2] - absolute[0]),
                height: Math.max(1, absolute[3] - absolute[1])
              }
            }
            const normalized = asset.layer.boundingBox?.normalized
            if (normalized && baseWidth > 0 && baseHeight > 0) {
              return {
                x: (normalized[0] / 1000) * baseWidth,
                y: (normalized[1] / 1000) * baseHeight,
                width: Math.max(
                  1,
                  ((normalized[2] - normalized[0]) / 1000) * baseWidth
                ),
                height: Math.max(
                  1,
                  ((normalized[3] - normalized[1]) / 1000) * baseHeight
                )
              }
            }
            if (asset.layer.zIndex === 0 && baseWidth > 0 && baseHeight > 0) {
              return { x: 0, y: 0, width: baseWidth, height: baseHeight }
            }
            return undefined
          }

          const incoming: OutputRef[] = sortedAssets.map((asset) => ({
            id: asset.id,
            path: asset.path,
            kind: asset.kind,
            createdAt: asset.createdAt,
            model: asset.model,
            width: asset.width,
            height: asset.height,
            ...(asset.thumbPath ? { thumbPath: asset.thumbPath } : {}),
            op: asset.op,
            ...(asset.layer
              ? {
                  layer: asset.layer,
                  ...(groupId ? { layerGroupId: groupId } : {}),
                  ...(layerTransform(asset)
                    ? { layerTransform: layerTransform(asset) }
                    : {}),
                  layerAttached: true,
                  layerVisible: true,
                  layerLocked: asset.layer.zIndex === 0
                }
              : {}),
            ...(asset.textRecognition
              ? { textRecognition: asset.textRecognition }
              : {})
          }))

          // 图层拆分最多返回 1 张底图 + 99 个图层，不能按普通版本数量截断
          const activeGroupId = incoming.find(
            (output) => output.layerGroupId
          )?.layerGroupId
          const outputs = trimLayerOutputs(
            incoming,
            node?.data.outputs ?? [],
            activeGroupId
          )
          const baseOutput = incoming.find(
            (output) => output.layer?.zIndex === 0
          )

          const text = event.assets.find(
            (asset) => asset.kind === 'text' && asset.text
          )?.text

          patchNode(event.nodeId, {
            status: 'done',
            progress: 100,
            error: undefined,
            errorDetail: undefined,
            outputs,
            selectedOutputId: baseOutput?.id ?? outputs[0]?.id,
            pipelineWaiting: undefined,
            ...(text ? { text } : {})
          })

          if (node?.data.kind === 'video') {
            const videoAsset = event.assets.find(
              (asset) => asset.kind === 'video'
            )
            if (videoAsset) {
              void createTailFrameForTargets(event.nodeId, videoAsset)
            }
          }

          const sized = sortedAssets.find(
            (asset) => asset.width && asset.height && asset.width > 0
          )
          if (
            sized?.width &&
            sized.height &&
            node &&
            (node.data.kind === 'image' || node.data.kind === 'video')
          ) {
            const frame = node.data.mediaFrame ?? 'standard'
            const size = mediaFrameNodeSize(
              sized.width,
              sized.height,
              mediaFramePixels(frame)
            )
            useCanvasStore
              .getState()
              .resizeNode(event.nodeId, size.height, size.width)
            if (node.parentId) {
              useCanvasStore
                .getState()
                .syncGroupBounds(node.parentId)
            }
          }

          const running = { ...get().running }
          delete running[event.nodeId]
          set({ running })
          void releaseGenerationLock(event.nodeId)
          retryCounts.delete(event.nodeId)
          useGenerationHistoryStore.getState().finish(event.nodeId, 'done')

          const preferences = usePreferencesStore.getState().preferences
          if (
            preferences.generation.notifyOnComplete &&
            typeof document !== 'undefined' &&
            !document.hasFocus()
          ) {
            notifyGenerationDone(node?.data.title ?? ft('feedback.generationTask'))
          }
          break
        }

        case 'error': {
          const preferences = usePreferencesStore.getState().preferences
          const attempts = retryCounts.get(event.nodeId) ?? 0
          const entry = useGenerationHistoryStore
            .getState()
            .entries.find((item) => item.nodeId === event.nodeId)
          const shouldRetry =
            event.retryable &&
            Boolean(entry) &&
            attempts < preferences.generation.autoRetry

          useGenerationHistoryStore
            .getState()
            .fail(event.nodeId, event.message, event.retryable)

          const running = { ...get().running }
          delete running[event.nodeId]
          set({ running })
          void releaseGenerationLock(event.nodeId)

          if (shouldRetry && entry) {
            retryCounts.set(event.nodeId, attempts + 1)
            patchNode(event.nodeId, {
              status: 'queued',
              progress: 0,
              error: undefined,
              errorDetail: undefined
            })
            // 重试等待期间同样先占位，避免节点被误判为“任务已中断”
            set({
              running: { ...get().running, [event.nodeId]: 'pending' }
            })
            useUIStore
              .getState()
              .showToast(
                ft('feedback.autoRetry', {
                  attempt: attempts + 1,
                  total: preferences.generation.autoRetry
                }),
                'error'
              )
            window.setTimeout(() => {
              void get().run(entry.request, { retry: true })
            }, 800)
            break
          }

          patchNode(event.nodeId, {
            status: 'error',
            progress: 0,
            error: event.message,
            errorDetail: event.detail
          })
          useUIStore
            .getState()
            .showToast(
              event.retryable
                ? ft('feedback.generationFailedRetryable', {
                    message: event.message
                  })
                : ft('feedback.generationFailed', { message: event.message }),
              'error'
            )
          break
        }

        case 'cancelled': {
          patchNode(event.nodeId, { status: 'idle', progress: 0 })

          const running = { ...get().running }
          delete running[event.nodeId]
          set({ running })
          void releaseGenerationLock(event.nodeId)
          retryCounts.delete(event.nodeId)
          useGenerationHistoryStore
            .getState()
            .finish(event.nodeId, 'cancelled')
          break
        }
      }
    }),

  run: async (request, options) => {
    const node = useCanvasStore
      .getState()
      .nodes.find((entry) => entry.id === request.nodeId)
    if (node?.type === 'cine' && node.data.pipelineWaiting) {
      useUIStore
        .getState()
        .showToast(ft('feedback.waitingUpstream'), 'error')
      return
    }
    if (!options?.retry) retryCounts.delete(request.nodeId)
    const remote = useProjectStore.getState().remote
    if (remote) {
      try {
        await window.api.team.acquireGenerationLock(
          remote.serverId,
          remote.projectId,
          request.nodeId,
          generationOriginId
        )
        heldGenerationLocks.set(request.nodeId, {
          serverId: remote.serverId,
          projectId: remote.projectId
        })
      } catch (error) {
        const code = (error as { code?: string })?.code
        if (code === 'team.generationConflict') {
          const params = (
            error as { params?: Record<string, string | number> }
          )?.params
          const userName =
            typeof params?.userName === 'string' ? params.userName : ''
          useUIStore
            .getState()
            .showToast(
              userName
                ? ft('feedback.generationConflictNamed', { userName })
                : ft('feedback.generationConflict'),
              'error'
            )
        } else {
          useUIStore
            .getState()
            .showToast(
              error instanceof Error ? error.message : String(error),
              'error'
            )
        }
        return
      }
    }
    // 节点创建到队列 queued 事件之间还没有 runId，先占位；
    // 否则 CineNodeView 会把 busy 且无 runId 的节点误判为“任务已中断”。
    set({ running: { ...get().running, [request.nodeId]: 'pending' } })
    useGenerationHistoryStore.getState().start(request)
    try {
      await window.api.generate.run(request)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const running = { ...get().running }
      delete running[request.nodeId]
      set({ running })
      void releaseGenerationLock(request.nodeId)
      patchNode(request.nodeId, {
        status: 'error',
        error: message,
        errorDetail: message.slice(0, 2000)
      })
      useGenerationHistoryStore.getState().fail(request.nodeId, message, false)
      useUIStore
        .getState()
        .showToast(ft('feedback.generationFailed', { message }), 'error')
    }
  },

  cancel: async (nodeId) => {
    const runId = get().running[nodeId]
    if (runId && runId !== 'pending') {
      await window.api.generate.cancel(runId)
    }
  }
}))
