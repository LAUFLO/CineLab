import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ComponentKind } from '@shared/components'
import {
  clipEnd,
  createClip,
  createTrack,
  mainTrackId,
  type TimelineTrackKind
} from '@shared/timeline-schema'
import type { TimelineCommand } from '@shared/timeline-commands'
import { useTimelineStore } from '../../stores/timeline'
import { useUIStore } from '../../stores/ui'
import {
  createSubtitleTextStyle,
  resolveSubtitleOverlaps,
  subtitleWordsToClipWords
} from '@shared/timeline-subtitles'
import { freezeFrameAtPlayhead } from '../freeze-frame'

const SUBTITLE_COMPONENTS: ComponentKind[] = ['whisper-runtime', 'whisper-model']

type TranscribeRequest = Parameters<typeof window.api.timeline.transcribe>[0]

interface TranscribeJob {
  request: TranscribeRequest
  clipStartMs: number | null
  clipSpeed: number
}

export interface MobileTimelineToolsOptions {
  onAddSubtitle: () => void
  onSplitAtPlayhead: () => void
  onZoomIn: () => void
  onZoomOut: () => void
}

/** 移动端剪辑室工具面板的状态与动作（选择/切割/分割/字幕/自动字幕/导入字幕/撤销/重做/吸附/磁性/缩放/多选/波纹/轨道/定格帧） */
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
  const doc = useTimelineStore((state) => state.doc)
  const selectedIds = useTimelineStore((state) => state.selectedIds)
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const [transcribing, setTranscribing] = useState(false)
  const [transcribePercent, setTranscribePercent] = useState(0)
  const [installingComponents, setInstallingComponents] = useState(false)
  const [componentInstallPercent, setComponentInstallPercent] = useState(0)
  const [multiSelect, setMultiSelect] = useState(false)
  const transcribingRef = useRef(false)
  const installingRef = useRef(false)

  const buildTranscribeJob = (): TranscribeJob | null => {
    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return null

    const clip = currentDoc.clips.find(
      (item) =>
        state.selectedIds.includes(item.id) &&
        item.media &&
        (item.kind === 'video' || item.kind === 'audio') &&
        !item.muted
    )
    if (!clip && currentDoc.clips.length === 0) {
      showToast(t('timeline.emptyTimeline'), 'error')
      return null
    }
    if (clip?.media) {
      return {
        request: {
          mode: 'clip',
          path: clip.media.path,
          scope: clip.media.scope,
          sourceStartMs: clip.sourceStartMs,
          durationMs: clip.durationMs,
          speed: clip.speed
        },
        clipStartMs: clip.startMs,
        clipSpeed: Math.max(0.1, Math.min(10, clip.speed || 1))
      }
    }
    return {
      request: { mode: 'timeline', doc: currentDoc },
      clipStartMs: null,
      clipSpeed: 1
    }
  }

  const executeTranscribe = async (job: TranscribeJob): Promise<void> => {
    if (transcribingRef.current) return
    transcribingRef.current = true
    setTranscribing(true)
    setTranscribePercent(0)
    const unsubscribe = window.api.timeline.onTranscribeProgress((progress) =>
      setTranscribePercent(progress.percent)
    )
    try {
      const result = await window.api.timeline.transcribe(job.request)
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

      const speed = job.clipSpeed
      const timed = result.segments.map((segment) => {
        const startMs = Math.max(
          0,
          Math.round(
            job.clipStartMs !== null
              ? job.clipStartMs + segment.startMs / speed
              : segment.startMs
          )
        )
        const durationMs = Math.max(
          200,
          Math.round(
            job.clipStartMs !== null
              ? segment.durationMs / speed
              : segment.durationMs
          )
        )
        return {
          startMs,
          endMs: startMs + durationMs,
          durationMs,
          text: segment.text,
          words: segment.words
        }
      })
      const clips = resolveSubtitleOverlaps(timed).cues.map((segment) => {
        const durationMs = Math.max(200, segment.endMs - segment.startMs)
        const words = subtitleWordsToClipWords(segment.words, durationMs)
        return createClip({
          trackId: track!.id,
          kind: 'text',
          name: segment.text.slice(0, 60),
          startMs: segment.startMs,
          durationMs,
          text: createSubtitleTextStyle(segment.text, {
            ...(words
              ? {
                  words,
                  wordHighlight: {
                    enabled: true,
                    activeColor: '#ffd84d',
                    activeScale: 1.08,
                    bold: true
                  }
                }
              : {})
          })
        })
      })
      if (clips.length === 0) return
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
      transcribingRef.current = false
      setTranscribing(false)
      setTranscribePercent(0)
    }
  }

  const installComponentsAndResume = (
    missing: ComponentKind[],
    job: TranscribeJob
  ): void => {
    if (installingRef.current) return
    installingRef.current = true
    setInstallingComponents(true)
    setComponentInstallPercent(0)
    const percents = new Map<ComponentKind, number>(
      missing.map((kind) => [kind, 0])
    )
    let finished = false
    let unsubscribe = (): void => undefined

    const finish = (): void => {
      if (finished) return
      finished = true
      unsubscribe()
      installingRef.current = false
      setInstallingComponents(false)
      setComponentInstallPercent(0)
    }

    const checkAllInstalled = async (): Promise<void> => {
      try {
        const status = await window.api.components.status()
        const done = missing.every(
          (kind) =>
            status.find((item) => item.kind === kind)?.state === 'installed'
        )
        if (done && !finished) {
          finish()
          showToast(t('mobile.componentsReady'))
          void executeTranscribe(job)
        }
      } catch {
        // 状态查询失败时继续等待后续事件
      }
    }

    unsubscribe = window.api.components.onEvent((event) => {
      if (!missing.includes(event.kind)) return
      if (event.state === 'error') {
        finish()
        showToast(
          event.error || t('mobile.componentsInstallFailed'),
          'error'
        )
        return
      }
      percents.set(
        event.kind,
        Math.max(
          0,
          Math.min(
            100,
            event.percent ?? (event.state === 'installed' ? 100 : 0)
          )
        )
      )
      const values = [...percents.values()]
      setComponentInstallPercent(
        Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
      )
      if (event.state === 'installed') void checkAllInstalled()
    })

    for (const kind of missing) {
      void window.api.components.install(kind).catch((error: unknown) => {
        finish()
        showToast(error instanceof Error ? error.message : String(error), 'error')
      })
    }
    // 若下载已在桌面端进行，补一次完成检查避免错过事件
    void checkAllInstalled()
  }

  const runAutoSubtitles = async (): Promise<void> => {
    if (installingRef.current) return
    if (transcribingRef.current) {
      void window.api.timeline.cancelTranscribe()
      return
    }

    const job = buildTranscribeJob()
    if (!job) return

    let missing: ComponentKind[] = []
    try {
      const status = await window.api.components.status()
      missing = SUBTITLE_COMPONENTS.filter(
        (kind) => status.find((item) => item.kind === kind)?.state !== 'installed'
      )
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
      return
    }

    if (missing.length > 0) {
      requestConfirm({
        title: t('timeline.subtitleComponentTitle'),
        message: t('timeline.subtitleComponentMessage'),
        confirmLabel: t('mobile.installComponentsAndRun'),
        onConfirm: () => installComponentsAndResume(missing, job)
      })
      return
    }

    await executeTranscribe(job)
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

      const clips = resolveSubtitleOverlaps(result.cues).cues.map((cue) =>
        createClip({
          trackId: track!.id,
          kind: 'text',
          name: cue.text.slice(0, 60),
          startMs: cue.startMs,
          durationMs: Math.max(200, cue.endMs - cue.startMs),
          text: createSubtitleTextStyle(cue.text)
        })
      )
      if (clips.length === 0) return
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

  const copySelection = (): void => {
    const ok = useTimelineStore.getState().copySelection()
    showToast(ok ? t('mobile.copiedClips') : t('mobile.nothingSelected'))
  }
  const cutSelection = (): void => {
    const ok = useTimelineStore.getState().cutSelection()
    showToast(ok ? t('mobile.cutClips') : t('mobile.nothingSelected'))
  }
  const pasteClipboard = (): void => {
    const state = useTimelineStore.getState()
    const ok = state.pasteClipboard(state.playheadMs)
    showToast(ok ? t('mobile.pastedClips') : t('mobile.clipboardEmpty'))
  }
  const duplicateSelection = (): void => {
    const ok = useTimelineStore.getState().duplicateSelection(0)
    showToast(ok ? t('mobile.duplicatedClips') : t('mobile.nothingSelected'))
  }
  const selectAllClips = (): void => {
    useTimelineStore.getState().selectAll()
  }
  const deleteSelection = (): void => {
    const state = useTimelineStore.getState()
    if (!state.doc || state.selectedIds.length === 0) {
      showToast(t('mobile.nothingSelected'), 'error')
      return
    }
    state.dispatch({
      op: 'removeClips',
      clipIds: state.selectedIds,
      ripple: false
    })
    state.select([])
    showToast(t('mobile.deletedClips'))
  }
  const rippleDeleteSelection = (): void => {
    const state = useTimelineStore.getState()
    if (!state.doc || state.selectedIds.length === 0) {
      showToast(t('mobile.nothingSelected'), 'error')
      return
    }
    state.dispatch({
      op: 'removeClips',
      clipIds: state.selectedIds,
      ripple: true
    })
    state.select([])
    showToast(t('mobile.rippleDeletedClips'))
  }
  const trimSelectionToPlayhead = (edge: 'start' | 'end'): void => {
    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return
    const targets = currentDoc.clips.filter(
      (clip) =>
        state.selectedIds.includes(clip.id) &&
        clip.startMs < state.playheadMs &&
        clipEnd(clip) > state.playheadMs
    )
    if (targets.length === 0) {
      showToast(t('mobile.playheadNotOnClip'), 'error')
      return
    }
    const commands: TimelineCommand[] = targets.map((clip) => ({
      op: 'trimClip',
      clipId: clip.id,
      edge,
      deltaMs:
        edge === 'start'
          ? state.playheadMs - clip.startMs
          : state.playheadMs - clipEnd(clip),
      ripple: state.magnet
    }))
    state.dispatch({
      op: 'batch',
      commands,
      label: edge === 'start' ? t('timeline.removeLeft') : t('timeline.removeRight')
    })
  }

  const addTrack = (kind: TimelineTrackKind): void => {
    const state = useTimelineStore.getState()
    const current = state.doc
    if (!current) return
    if (current.tracks.length >= 50) {
      showToast(t('timeline.trackLimit'), 'error')
      return
    }
    const index = current.tracks.filter((track) => track.kind === kind).length + 1
    const name =
      kind === 'video'
        ? `V${index}`
        : kind === 'audio'
          ? `A${index}`
          : t('titles.subtitleTrack', { index })
    state.dispatch({ op: 'addTrack', track: createTrack(kind, name) })
  }

  const renameTrack = (trackId: string, name: string): void => {
    const trimmed = name.trim()
    if (!trimmed) return
    useTimelineStore.getState().dispatch({
      op: 'updateTrack',
      trackId,
      patch: { name: trimmed }
    })
  }

  const removeTrack = (trackId: string): void => {
    const state = useTimelineStore.getState()
    const current = state.doc
    const track = current?.tracks.find((item) => item.id === trackId)
    if (!current || !track) return
    if (track.id === mainTrackId(current) || current.tracks.length <= 1) return
    const count = current.clips.filter((clip) => clip.trackId === trackId).length
    const run = (): void =>
      useTimelineStore.getState().dispatch({ op: 'removeTrack', trackId })
    if (count > 0) {
      useUIStore.getState().requestConfirm({
        title: t('timeline.deleteTrackTitle'),
        message: t('timeline.deleteTrackMessage', { name: track.name, count }),
        confirmLabel: t('timeline.deleteTrack'),
        danger: true,
        onConfirm: run
      })
    } else {
      run()
    }
  }

  const setTrackFlag = (
    trackId: string,
    flag: 'visible' | 'muted' | 'locked',
    value: boolean
  ): void => {
    useTimelineStore.getState().dispatch({
      op: 'setTrackFlag',
      trackId,
      flag,
      value
    })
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
    installingComponents,
    componentInstallPercent,
    runAutoSubtitles,
    importSubtitles,
    addSubtitle: onAddSubtitle,
    splitAtPlayhead: onSplitAtPlayhead,
    freezeFrame: () => freezeFrameAtPlayhead(),
    trimLeft: () => trimSelectionToPlayhead('start'),
    trimRight: () => trimSelectionToPlayhead('end'),
    active: tool !== 'select' || transcribing || installingComponents,
    multiSelect,
    toggleMultiSelect: () => setMultiSelect((value) => !value),
    copySelection,
    cutSelection,
    pasteClipboard,
    duplicateSelection,
    selectAllClips,
    deleteSelection,
    rippleDeleteSelection,
    selectionCount: selectedIds.length,
    tracks: doc?.tracks ?? [],
    addTrack,
    renameTrack,
    removeTrack,
    setTrackFlag
  }
}

export type MobileTimelineToolsState = ReturnType<typeof useMobileTimelineTools>
