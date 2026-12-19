import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import type { TimelineVideoCodec } from '@shared/ipc-contract'
import { docDurationMs } from '@shared/timeline-layout'
import { pauseAllPlayback } from '../../canvas/nodes/playbackBudget'
import { isStudioNode, useCanvasStore } from '../../stores/canvas'
import { useStudioStore } from '../../stores/studio'
import { useTimelineStore } from '../../stores/timeline'
import { useUIStore } from '../../stores/ui'
import { referencesFromDoc, upstreamSignature } from '../references'

/**
 * 移动端剪辑室导出：与画布 StudioNodeView 的导出链路保持一致
 * （保存时间线 → 暂停播放 → 标记 rendering → 进度事件 → hasAudio 探测 → 写回成片输出与上游签名）。
 */
export function useMobileStudioExport() {
  const { t } = useTranslation('canvas')
  const [codec, setCodec] = useState<TimelineVideoCodec>('h264')
  const [exporting, setExporting] = useState(false)
  const [progress, setProgress] = useState(0)
  const nodeId = useStudioStore((state) => state.nodeId)
  const filmStatus = useCanvasStore((state) => {
    if (!nodeId) return 'pending'
    const node = state.nodes.find((item) => item.id === nodeId)
    return node && isStudioNode(node) ? (node.data.filmStatus ?? 'pending') : 'pending'
  })
  const busy = exporting || filmStatus === 'rendering'

  const exportFilm = async (): Promise<void> => {
    const showToast = useUIStore.getState().showToast
    const id = useStudioStore.getState().nodeId
    if (!id) return
    const canvasState = useCanvasStore.getState()
    const studio = canvasState.nodes.find((node) => node.id === id)
    if (!studio || !isStudioNode(studio)) {
      showToast(t('studioNode.nodeNotFound'), 'error')
      return
    }
    const hasOutput = (studio.data.outputs?.length ?? 0) > 0
    const fallbackStatus = hasOutput ? 'stale' : 'pending'

    if (busy) {
      void window.api.timeline.cancelExport()
      return
    }

    const doc = useTimelineStore.getState().doc
    if (!doc || doc.clips.length === 0) {
      canvasState.setStudioFilmStatus(id, 'empty')
      showToast(t('studioNode.timelineEmpty'), 'error')
      return
    }

    await window.api.timeline.save(studio.data.timelineId, doc)
    pauseAllPlayback()
    useTimelineStore.getState().pause()
    showToast(t('studioNode.exportingPreviewPaused'))
    setExporting(true)
    setProgress(0)
    canvasState.setStudioFilmStatus(id, 'rendering')

    const unsubscribe = window.api.timeline.onExportProgress((value) => {
      setProgress(
        value.total > 0 ? Math.round((value.frame / value.total) * 100) : 0
      )
    })

    try {
      const result = await window.api.timeline.export(doc, { codec })
      if (result.canceled) {
        useCanvasStore.getState().setStudioFilmStatus(id, fallbackStatus)
        showToast(t('studioNode.exportCancelled'))
        return
      }
      if (!result.ok || !result.path) {
        useCanvasStore.getState().setStudioFilmStatus(id, fallbackStatus)
        showToast(t('studioNode.exportFailed'), 'error')
        return
      }

      const uniqueVideoPaths = [
        ...new Set(
          doc.clips
            .filter(
              (clip) =>
                clip.kind === 'video' && !clip.muted && Boolean(clip.media)
            )
            .map((clip) => clip.media!.path)
        )
      ]
      const videoHasAudio = (
        await Promise.all(
          uniqueVideoPaths.map((path) =>
            window.api.media
              .probe(path)
              .then((probe) => probe.hasAudio)
              .catch(() => false)
          )
        )
      ).some(Boolean)
      const hasAudio =
        videoHasAudio ||
        doc.clips.some(
          (clip) => clip.kind === 'audio' && !clip.muted && Boolean(clip.media)
        )

      const output: OutputRef = {
        id: `film_${Date.now().toString(36)}`,
        path: result.path,
        scope: 'project',
        kind: 'video',
        createdAt: new Date().toISOString(),
        model: t('studioNode.studio'),
        width: doc.video.width,
        height: doc.video.height,
        duration: docDurationMs(doc) / 1000,
        fps: doc.video.fps,
        hasAudio
      }

      const latestState = useCanvasStore.getState()
      latestState.applyStudioOutput(id, output)
      latestState.patchStudioNode(id, {
        upstreamAck: upstreamSignature(
          referencesFromDoc(doc),
          latestState.nodes
        )
      })
      showToast(t('studioNode.exportedFilm', { path: result.path }))
    } catch (error) {
      useCanvasStore.getState().setStudioFilmStatus(id, fallbackStatus)
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      unsubscribe()
      setExporting(false)
      setProgress(0)
    }
  }

  const exportSubtitles = async (): Promise<void> => {
    const showToast = useUIStore.getState().showToast
    const doc = useTimelineStore.getState().doc
    if (!doc) return
    if (doc.clips.length === 0) {
      showToast(t('studioNode.timelineEmptySubtitle'), 'error')
      return
    }
    try {
      const path = await window.api.timeline.exportVtt(doc)
      showToast(t('studioNode.subtitleExported', { path }))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  return {
    codec,
    setCodec,
    busy,
    progress,
    exportFilm,
    exportSubtitles
  }
}
