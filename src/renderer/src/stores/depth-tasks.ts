import type { DepthTaskEvent } from '@shared/media'
import { useCanvasStore } from './canvas'
import { useUIStore } from './ui'
import i18n from '../i18n'

const ft = i18n.getFixedT(null, 'common') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface DepthTaskMeta {
  nodeId: string
  pendingNodeId: string
  title: string
}

const metas = new Map<string, DepthTaskMeta>()
let started = false
let unsubscribe: (() => void) | null = null

export function trackDepthTask(taskId: string, meta: DepthTaskMeta): void {
  metas.set(taskId, meta)
}

export function subscribeDepthTasks(): () => void {
  if (started) return () => undefined
  started = true

  unsubscribe = window.api.media.onDepthCaptureEvent((event) => {
    handleDepthEvent(event)
  })

  return () => {
    unsubscribe?.()
    unsubscribe = null
    started = false
  }
}

function markFailed(meta: DepthTaskMeta, message: string): void {
  useCanvasStore.getState().patchNodeData(meta.pendingNodeId, {
    status: 'error',
    error: message
  })
}

function handleDepthEvent(event: DepthTaskEvent): void {
  const showToast = useUIStore.getState().showToast
  const meta = metas.get(event.taskId)

  if (event.status === 'error') {
    metas.delete(event.taskId)
    if (meta) markFailed(meta, event.error ?? ft('feedback.depthCaptureFailed'))
    showToast(event.error ?? ft('feedback.depthCaptureFailed'), 'error')
    return
  }

  if (event.status === 'cancelled') {
    metas.delete(event.taskId)
    if (meta) markFailed(meta, ft('feedback.cancelled'))
    showToast(ft('feedback.depthCaptureCancelled'))
    return
  }

  if (event.status !== 'done' || !event.result) return

  metas.delete(event.taskId)
  if (!meta) return

  useCanvasStore
    .getState()
    .applyOutput(meta.pendingNodeId, event.result.asset, '深度动作捕捉')

  showToast(ft('feedback.depthCaptureDone'))
}
