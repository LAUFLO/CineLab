import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createClip, createTrack } from '@shared/timeline-schema'
import { useTimelineStore } from '../../stores/timeline'
import { useUIStore } from '../../stores/ui'
import { subtitleTextStyle } from './mobile-studio-utils'

export interface MobileTimelineToolsOptions {
  onAddSubtitle: () => void
  onSplitAtPlayhead: () => void
  onZoomIn: () => void
  onZoomOut: () => void
}

/** 移动端剪辑室工具面板的状态与动作（选择/切割/分割/字幕/自动字幕/导入字幕/撤销/重做/吸附/磁性/缩放） */
export function useMobileTimelineTools({
  onAddSubtitle,
  onSplitAtPlayhead,
  onZoomIn,
  onZoomOut
}: MobileTimelineToolsOptions) {
  const { t } = useTranslation('studio')
  const tool = useTimelineStore((state) => state.tool)
  const setTool = useTimelineStore((state) => state.setTool)
  const snap = useTimelineStore((state) => state.snap)
  const magnet = useTimelineStore((state) => state.magnet)
  const toggleSnap = useTimelineStore((state) => state.toggleSnap)
  const toggleMagnet = useTimelineStore((state) => state.toggleMagnet)
  const history = useTimelineStore((state) => state.history)
  const undo = useTimelineStore((state) => state.undo)
  const redo = useTimelineStore((state) => state.redo)
  const zoom = useTimelineStore((state) => state.zoom)
  const showToast = useUIStore((state) => state.showToast)
  const [transcribing, setTranscribing] = useState(false)
  const [transcribePercent, setTranscribePercent] = useState(0)

  const runAutoSubtitles = async (): Promise<void> => {
    if (transcribing) {
      void window.api.timeline.cancelTranscribe()
      return
    }

    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return

    const clip = currentDoc.clips.find(
      (item) =>
        state.selectedIds.includes(item.id) &&
        item.media &&
        (item.kind === 'video' || item.kind === 'audio') &&
        !item.muted
    )
    if (!clip && currentDoc.clips.length === 0) {
      showToast(t('timeline.emptyTimeline'), 'error')
      return
    }

    try {
      const status = await window.api.components.status()
      const ready = ['whisper-runtime', 'whisper-model'].every(
        (kind) =>
          status.find((item) => item.kind === kind)?.state === 'installed'
      )
      if (!ready) {
        showToast(t('mobile.componentsDesktopOnly'), 'error')
        return
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
      return
    }

    setTranscribing(true)
    setTranscribePercent(0)
    const unsubscribe = window.api.timeline.onTranscribeProgress(
      (progress) => setTranscribePercent(progress.percent)
    )

    try {
      const result = await window.api.timeline.transcribe(
        clip?.media
          ? {
              mode: 'clip',
              path: clip.media.path,
              scope: clip.media.scope,
              sourceStartMs: clip.sourceStartMs,
              durationMs: clip.durationMs,
              speed: clip.speed
            }
          : { mode: 'timeline', doc: currentDoc }
      )
      if (result.segments.length === 0) {
        showToast(t('timeline.noSpeech'), 'error')
        return
      }

      const latest = useTimelineStore.getState()
      let track = latest.doc?.tracks.find((item) => item.kind === 'subtitle')
      if (!track) {
        track = createTrack('subtitle', t('titles.subtitleTrack', { index: 1 }))
        latest.dispatch({ op: 'addTrack', track })
      }

      const speed = Math.max(0.1, Math.min(10, clip?.speed || 1))
      const clips = result.segments.map((segment) =>
        createClip({
          trackId: track.id,
          kind: 'text',
          name: segment.text.slice(0, 60),
          startMs: Math.max(
            0,
            Math.round(
              clip ? clip.startMs + segment.startMs / speed : segment.startMs
            )
          ),
          durationMs: Math.max(
            200,
            Math.round(
              clip ? segment.durationMs / speed : segment.durationMs
            )
          ),
          text: subtitleTextStyle(segment.text)
        })
      )

      latest.dispatch({ op: 'addClips', clips })
      latest.select([clips[0].id])
      showToast(
        result.language
          ? t('timeline.subtitlesGeneratedWithLanguage', {
              count: clips.length,
              language: result.language
            })
          : t('timeline.subtitlesGenerated', { count: clips.length })
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message !== '已取消') showToast(message, 'error')
    } finally {
      unsubscribe()
      setTranscribing(false)
      setTranscribePercent(0)
    }
  }

  const importSubtitles = async (): Promise<void> => {
    try {
      const result = await window.api.timeline.importSubtitles()
      if (!result) return
      if (result.cues.length === 0) {
        showToast(t('timeline.subtitleImportEmpty'), 'error')
        return
      }

      const latest = useTimelineStore.getState()
      if (!latest.doc) return
      let track = latest.doc.tracks.find((item) => item.kind === 'subtitle')
      if (!track) {
        track = createTrack('subtitle', t('titles.subtitleTrack', { index: 1 }))
        latest.dispatch({ op: 'addTrack', track })
      }

      const clips = result.cues.map((cue) =>
        createClip({
          trackId: track.id,
          kind: 'text',
          name: cue.text.slice(0, 60),
          startMs: cue.startMs,
          durationMs: Math.max(200, cue.endMs - cue.startMs),
          text: subtitleTextStyle(cue.text)
        })
      )

      latest.dispatch({ op: 'addClips', clips })
      latest.select([clips[0].id])
      showToast(
        t('timeline.subtitlesImported', {
          name: result.name,
          count: clips.length
        })
      )
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  return {
    tool,
    selectTool: () => setTool('select'),
    cutTool: () => setTool('cut'),
    snap,
    toggleSnap,
    magnet,
    toggleMagnet,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo,
    redo,
    zoom,
    canZoomOut: zoom > 0.5,
    canZoomIn: zoom < 4,
    zoomOut: onZoomOut,
    zoomIn: onZoomIn,
    transcribing,
    transcribePercent,
    runAutoSubtitles,
    importSubtitles,
    addSubtitle: onAddSubtitle,
    splitAtPlayhead: onSplitAtPlayhead,
    active: tool !== 'select' || transcribing
  }
}

export type MobileTimelineToolsState = ReturnType<typeof useMobileTimelineTools>
