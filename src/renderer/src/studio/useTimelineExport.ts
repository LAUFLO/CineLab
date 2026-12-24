import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import { docDurationMs } from '@shared/timeline-layout'
import type { TimelineDoc } from '@shared/timeline-schema'
import { pauseAllPlayback } from '../canvas/nodes/playbackBudget'
import { isStudioNode, useCanvasStore } from '../stores/canvas'
import { studioFilmHasOutput } from '../stores/studio-film'
import { useStudioStore } from '../stores/studio'
import { useTimelineStore } from '../stores/timeline'
import { useUIStore } from '../stores/ui'
import { referencesFromDoc, upstreamSignature } from './references'

export interface TimelineExportHookOptions {
  nodeId: string | null
  resolveDoc: () => Promise<TimelineDoc | null>
  /** 导出前是否先保存时间线文件；函数形式按节点判断（画布节点在剪辑室打开时才需保存） */
  saveBeforeExport?: boolean | ((nodeId: string) => boolean)
}

/**
 * 剪辑室导出共用流程（画布成片节点 + 移动端共用）：
 * 保存 → 暂停播放 → 标记 rendering → 进度 → hasAudio 探测 → 写回成片/上游签名/取消。
 */
export function useTimelineExport({
  nodeId: nodeIdOption,
  resolveDoc,
  saveBeforeExport = false
}: TimelineExportHookOptions) {
  const { t } = useTranslation('canvas')
  const [exporting, setExporting] = useState(false)
  const exportingRef = useRef(false)
  const [progress, setProgress] = useState(0)
  const storeNodeId = useStudioStore((state) => state.nodeId)
  const nodeId = nodeIdOption ?? storeNodeId
  const filmStatus = useCanvasStore((state) => {
    const id = nodeId ?? nodeIdOption
    if (!id) return 'pending'
    const node = state.nodes.find((item) => item.id === id)
    return node && isStudioNode(node) ? (node.data.filmStatus ?? 'pending') : 'pending'
  })
  const busy = exporting || filmStatus === 'rendering'

  const exportFilm = async (): Promise<void> => {
    const showToast = useUIStore.getState().showToast
    const id = nodeId
    if (!id) return
    const studio = useCanvasStore.getState().nodes.find((node) => node.id === id)
    if (!studio || !isStudioNode(studio)) {
      showToast(t('studioNode.nodeNotFound'), 'error')
      return
    }
    const hasOutput = studioFilmHasOutput(
      useCanvasStore.getState().nodes,
      studio
    )
    const fallbackStatus = hasOutput ? 'stale' : 'pending'

    const currentStatus = studio.data.filmStatus ?? 'pending'
    if (exportingRef.current || currentStatus === 'rendering') {
      void window.api.timeline.cancelExport()
      return
    }

    const doc = await resolveDoc()
    if (!doc || doc.clips.length === 0) {
      useCanvasStore.getState().setStudioFilmStatus(id, 'empty')
      showToast(t('studioNode.timelineEmpty'), 'error')
      return
    }

    const shouldSave =
      typeof saveBeforeExport === 'function'
        ? saveBeforeExport(id)
        : saveBeforeExport
    if (shouldSave) {
      await window.api.timeline.save(studio.data.timelineId, doc)
    }
    pauseAllPlayback()
    useTimelineStore.getState().pause()
    showToast(t('studioNode.exportingPreviewPaused'))
    exportingRef.current = true
    setExporting(true)
    setProgress(0)
    useCanvasStore.getState().setStudioFilmStatus(id, 'rendering')
    const studioState = useStudioStore.getState()

    const unsubscribe = window.api.timeline.onExportProgress((value) => {
      setProgress(value.total > 0 ? Math.round((value.frame / value.total) * 100) : 0)
    })

    try {
      const result = await window.api.timeline.export(doc, {
        codec: studioState.exportCodec,
        quality: studioState.exportQuality,
        hardware: studioState.exportHardware
      })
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
      const filmResult = latestState.applyStudioFilmOutput(id, output, {
        upstreamAck: upstreamSignature(
          referencesFromDoc(doc),
          latestState.nodes
        )
      })
      showToast(
        filmResult?.created
          ? t('studioNode.exportedFilmCreated', { path: result.path })
          : t('studioNode.exportedFilm', { path: result.path })
      )
    } catch (error) {
      useCanvasStore.getState().setStudioFilmStatus(id, fallbackStatus)
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      unsubscribe()
      exportingRef.current = false
      setExporting(false)
      setProgress(0)
      showToast(t('studioNode.exportFinished'))
    }
  }

  const exportSubtitles = async (): Promise<void> => {
    const showToast = useUIStore.getState().showToast
    const doc = await resolveDoc()
    if (!doc || doc.clips.length === 0) {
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
    nodeId,
    busy,
    exporting,
    progress,
    exportFilm,
    exportSubtitles
  }
}
