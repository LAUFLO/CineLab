import type { VisionTaskEvent } from '@shared/media'
import { useCanvasStore } from './canvas'
import { useUIStore } from './ui'
import i18n from '../i18n'

const ft = i18n.getFixedT(null, 'common') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface VisionTaskMeta {
  mode: 'pending' | 'apply'
  nodeId: string
  pendingIds: string[]
  op: string
  title: string
}

const metas = new Map<string, VisionTaskMeta>()
let started = false

export function trackVisionTask(taskId: string, meta: VisionTaskMeta): void {
  metas.set(taskId, meta)
}

/** 从节点取消本地视觉任务；返回是否命中（云端生成不走这里） */
export function cancelVisionTaskFromNode(nodeId: string): boolean {
  for (const [taskId, meta] of metas) {
    const ids = meta.mode === 'pending' ? meta.pendingIds : [meta.nodeId]
    if (meta.nodeId === nodeId || ids.includes(nodeId)) {
      void window.api.media.cancelVisionTask(taskId)
      return true
    }
  }
  return false
}

export function subscribeVisionTasks(): () => void {
  if (started) return () => undefined
  started = true

  const unsubscribe = window.api.media.onVisionTaskEvent((event) => {
    handleEvent(event)
  })

  return () => {
    unsubscribe()
    started = false
  }
}

function setStatus(ids: string[], patch: Record<string, unknown>): void {
  const state = useCanvasStore.getState()
  for (const id of ids) state.patchNodeData(id, patch)
}

function handleEvent(event: VisionTaskEvent): void {
  const showToast = useUIStore.getState().showToast
  const meta = metas.get(event.taskId)
  if (!meta) return

  if (event.status === 'running' && typeof event.percent === 'number') {
    const ids = meta.mode === 'pending' ? meta.pendingIds : [meta.nodeId]
    setStatus(ids, {
      status: 'running',
      progress: Math.max(0, Math.min(100, event.percent)),
      error: undefined
    })
    return
  }

  if (event.status === 'error') {
    metas.delete(event.taskId)
    setStatus(
      meta.mode === 'pending' ? meta.pendingIds : [meta.nodeId],
      {
        status: 'error',
        error: event.error ?? ft('feedback.taskFailed', { name: meta.title })
      }
    )
    showToast(
      event.error ?? ft('feedback.taskFailed', { name: meta.title }),
      'error'
    )
    return
  }

  if (event.status === 'cancelled') {
    metas.delete(event.taskId)
    setStatus(
      meta.mode === 'pending' ? meta.pendingIds : [meta.nodeId],
      { status: 'error', error: ft('feedback.cancelled') }
    )
    showToast(ft('feedback.cancelledTask', { name: meta.title }))
    return
  }

  if (event.status !== 'done' || !event.result) return

  metas.delete(event.taskId)
  const state = useCanvasStore.getState()

  if (meta.mode === 'apply') {
    if (event.result.asset) {
      state.applyOutput(meta.nodeId, event.result.asset, meta.op)
    }
    showToast(ft('feedback.taskDone', { name: meta.title }))
    return
  }

  if (event.result.asset && meta.pendingIds[0]) {
    state.applyOutput(meta.pendingIds[0], event.result.asset, meta.op)
  }
  showToast(ft('feedback.taskDone', { name: meta.title }))
}
