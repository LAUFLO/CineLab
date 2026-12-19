import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  EMPTY_VIEW_SPAN_MS,
  docDurationMs,
  formatTimecode,
  rulerSteps
} from '@shared/timeline-layout'
import {
  MIN_CLIP_MS,
  clipEnd,
  clipsOfTrack,
  createClip,
  createTrack,
  type TimelineClip,
  type TimelineTrack
} from '@shared/timeline-schema'
import { snapTargets, snapValue } from '@shared/timeline-snap'
import { Icon } from '../../components/Icon'
import { Button, IconButton } from '../../components/ui'
import { useTimelineStore } from '../../stores/timeline'
import { useUIStore } from '../../stores/ui'
import { ClipMedia } from '../ClipMedia'
import {
  ADD_BUTTON_ACTIVE_CLASS,
  TRACK_GAP,
  TRACK_LANE_HEIGHT,
  TRACK_LETTER,
  TRACK_TONE,
  clipToneClass,
  subtitleTextStyle
} from './mobile-studio-utils'

type DragMode = 'move' | 'trim-start' | 'trim-end'

interface DragState {
  mode: DragMode
  clipId: string
  trackId: string
  startX: number
  startMs: number
  durationMs: number
  ripple: boolean
  startScrollLeft: number
}

interface PreviewState {
  startMs: number
  durationMs: number
  trackId: string
}

interface PendingClipPress {
  pointerId: number
  timer: number
  clip: TimelineClip
  el: HTMLDivElement
  startX: number
  startY: number
  cutMode: boolean
}

interface PendingSeek {
  pointerId: number
  startX: number
  startY: number
  startScrollLeft: number
  clearSelection: boolean
}

const LONG_PRESS_MS = 380
const MOVE_CANCEL_PX = 10
const LANE_ALT_CLASS =
  'bg-[color-mix(in_srgb,var(--text-1)_4%,transparent)]'

export interface MobileStudioTimelineProps {
  addTargetTrackId: string | null
  onAddTrack: (track: TimelineTrack) => void
  onAddSubtitle: () => void
  onSplitAtPlayhead: () => void
  onSelectClip: () => void
}

/**
 * 移动端竖屏时间线：
 * - 工具行横向滚动（选择/切割/分割/字幕/自动字幕/导入字幕/撤销/重做/吸附/磁性/缩放）
 * - 左侧固定添加按钮列（按轨道类型着色，横向滑动轨道时不动）
 * - 右侧滚动区（标尺/轨道/片段/播放头/标记；触控点选、裁剪把手、长按拖动、切刀分割）
 */
export function MobileStudioTimeline({
  addTargetTrackId,
  onAddTrack,
  onAddSubtitle,
  onSplitAtPlayhead,
  onSelectClip
}: MobileStudioTimelineProps) {
  const { t } = useTranslation('studio')
  const doc = useTimelineStore((state) => state.doc)
  const selectedIds = useTimelineStore((state) => state.selectedIds)
  const playheadMs = useTimelineStore((state) => state.playheadMs)
  const zoom = useTimelineStore((state) => state.zoom)
  const tool = useTimelineStore((state) => state.tool)
  const snap = useTimelineStore((state) => state.snap)
  const magnet = useTimelineStore((state) => state.magnet)
  const playing = useTimelineStore((state) => state.playing)
  const referenceIssues = useTimelineStore((state) => state.referenceIssues)
  const history = useTimelineStore((state) => state.history)
  const setTool = useTimelineStore((state) => state.setTool)
  const toggleSnap = useTimelineStore((state) => state.toggleSnap)
  const toggleMagnet = useTimelineStore((state) => state.toggleMagnet)
  const setPlayhead = useTimelineStore((state) => state.setPlayhead)
  const setZoom = useTimelineStore((state) => state.setZoom)
  const select = useTimelineStore((state) => state.select)
  const undo = useTimelineStore((state) => state.undo)
  const redo = useTimelineStore((state) => state.redo)
  const pause = useTimelineStore((state) => state.pause)
  const dispatch = useTimelineStore((state) => state.dispatch)
  const showToast = useUIStore((state) => state.showToast)

  const [transcribing, setTranscribing] = useState(false)
  const [transcribePercent, setTranscribePercent] = useState(0)
  const [width, setWidth] = useState(320)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const previewRef = useRef<PreviewState | null>(null)
  const anchorRef = useRef<{ ms: number; x: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const fixedRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const lanesRef = useRef<HTMLDivElement>(null)
  const pendingClipRef = useRef<PendingClipPress | null>(null)
  const pendingSeekRef = useRef<PendingSeek | null>(null)
  const autoScrollRef = useRef<number | null>(null)
  const autoScrollSpeedRef = useRef(0)

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const update = (): void => setWidth(Math.max(1, element.clientWidth))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [doc?.id])

  useEffect(
    () => () => {
      const pending = pendingClipRef.current
      if (pending && pending.timer) window.clearTimeout(pending.timer)
      pendingClipRef.current = null
      pendingSeekRef.current = null
      if (autoScrollRef.current !== null) {
        cancelAnimationFrame(autoScrollRef.current)
        autoScrollRef.current = null
      }
    },
    []
  )

  const updatePreview = (value: PreviewState | null): void => {
    previewRef.current = value
    setPreview(value)
  }

  const clearPendingClipPress = (): void => {
    const pending = pendingClipRef.current
    if (!pending) return
    if (pending.timer) window.clearTimeout(pending.timer)
    pendingClipRef.current = null
  }

  const stopAutoScroll = (): void => {
    autoScrollSpeedRef.current = 0
    if (autoScrollRef.current !== null) {
      cancelAnimationFrame(autoScrollRef.current)
      autoScrollRef.current = null
    }
  }

  const startAutoScroll = (speed: number): void => {
    autoScrollSpeedRef.current = speed
    if (autoScrollRef.current !== null) return
    const tick = (): void => {
      const element = scrollRef.current
      if (!element || autoScrollSpeedRef.current === 0) {
        autoScrollRef.current = null
        return
      }
      element.scrollLeft += autoScrollSpeedRef.current
      autoScrollRef.current = requestAnimationFrame(tick)
    }
    autoScrollRef.current = requestAnimationFrame(tick)
  }

  const clipDuration = doc ? docDurationMs(doc) : 0
  const totalMs = clipDuration > 0 ? clipDuration : EMPTY_VIEW_SPAN_MS
  const pxPerMs = (width / totalMs) * zoom
  const contentWidth = Math.max(width, totalMs * pxPerMs)
  const fps = doc?.video.fps ?? 30
  const steps = rulerSteps(pxPerMs, fps)
  const ticks: { ms: number; label: string }[] = []
  for (let ms = 0; ms <= totalMs; ms += steps.majorMs) {
    ticks.push({ ms, label: formatTimecode(ms, fps, steps.frameLevel) })
  }

  const msAtClientX = (clientX: number): number => {
    const content = contentRef.current
    if (!content) return 0
    const rect = content.getBoundingClientRect()
    return Math.max(0, (clientX - rect.left) / pxPerMs)
  }

  const zoomAt = (nextZoom: number, anchorX: number): void => {
    const element = scrollRef.current
    if (!element) return
    const ms = (element.scrollLeft + anchorX) / pxPerMs
    anchorRef.current = { ms, x: anchorX }
    setZoom(nextZoom)
  }

  useEffect(() => {
    const anchor = anchorRef.current
    const element = scrollRef.current
    if (!anchor || !element) return
    anchorRef.current = null
    element.scrollLeft = Math.max(0, anchor.ms * pxPerMs - anchor.x)
  }, [zoom, pxPerMs])

  useEffect(() => {
    if (!playing) return
    const element = scrollRef.current
    if (!element) return
    const x = playheadMs * pxPerMs
    const margin = element.clientWidth * 0.8
    if (x < element.scrollLeft || x > element.scrollLeft + margin) {
      element.scrollLeft = Math.max(0, x - element.clientWidth * 0.3)
    }
  }, [playing, playheadMs, pxPerMs])

  const handleScroll = (): void => {
    const scroller = scrollRef.current
    if (fixedRef.current && scroller) {
      fixedRef.current.scrollTop = scroller.scrollTop
    }
  }

  const selectClip = (clip: TimelineClip): void => {
    select([clip.id])
    onSelectClip()
  }

  const splitClipAtPointer = (
    el: HTMLDivElement,
    clip: TimelineClip,
    clientX: number
  ): void => {
    const rect = el.getBoundingClientRect()
    const atMs = clip.startMs + (clientX - rect.left) / pxPerMs
    if (atMs <= clip.startMs + MIN_CLIP_MS || atMs >= clipEnd(clip) - MIN_CLIP_MS) {
      return
    }
    dispatch({ op: 'splitClips', clipIds: [clip.id], atMs })
  }

  const isClipLocked = (clip: TimelineClip): boolean =>
    useTimelineStore
      .getState()
      .doc?.tracks.find((item) => item.id === clip.trackId)?.locked === true

  const beginDrag = (
    clip: TimelineClip,
    mode: DragMode,
    clientX: number,
    ripple: boolean
  ): void => {
    if (isClipLocked(clip)) {
      select([clip.id])
      return
    }
    const element = scrollRef.current
    select([clip.id])
    updatePreview({
      startMs: clip.startMs,
      durationMs: clip.durationMs,
      trackId: clip.trackId
    })
    setDrag({
      mode,
      clipId: clip.id,
      trackId: clip.trackId,
      startX: clientX,
      startMs: clip.startMs,
      durationMs: clip.durationMs,
      ripple,
      startScrollLeft: element?.scrollLeft ?? 0
    })
  }

  const handleTrimDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    clip: TimelineClip,
    mode: DragMode
  ): void => {
    event.stopPropagation()
    event.preventDefault()
    clearPendingClipPress()
    select([clip.id])
    if (isClipLocked(clip)) return
    beginDrag(clip, mode, event.clientX, event.altKey || event.shiftKey)
  }

  const handleClipPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    clip: TimelineClip
  ): void => {
    if (isClipLocked(clip)) {
      event.stopPropagation()
      if (event.pointerType !== 'touch') {
        selectClip(clip)
        return
      }
      clearPendingClipPress()
      pendingClipRef.current = {
        pointerId: event.pointerId,
        timer: 0,
        clip,
        el: event.currentTarget,
        startX: event.clientX,
        startY: event.clientY,
        cutMode: false
      }
      return
    }
    if (tool === 'cut') {
      event.stopPropagation()
      if (event.pointerType !== 'touch') {
        const node = event.currentTarget
        const rect = node.getBoundingClientRect()
        const atMs = clip.startMs + (event.clientX - rect.left) / pxPerMs
        if (atMs > clip.startMs + MIN_CLIP_MS && atMs < clipEnd(clip) - MIN_CLIP_MS) {
          dispatch({ op: 'splitClips', clipIds: [clip.id], atMs })
        }
        return
      }
      clearPendingClipPress()
      pendingClipRef.current = {
        pointerId: event.pointerId,
        timer: 0,
        clip,
        el: event.currentTarget,
        startX: event.clientX,
        startY: event.clientY,
        cutMode: true
      }
      return
    }

    if (event.pointerType === 'touch') {
      event.stopPropagation()
      clearPendingClipPress()
      const el = event.currentTarget
      const startX = event.clientX
      const startY = event.clientY
      const pointerId = event.pointerId
      const timer = window.setTimeout(() => {
        const pending = pendingClipRef.current
        if (!pending || pending.pointerId !== pointerId) return
        pendingClipRef.current = null
        select([clip.id])
        onSelectClip()
        beginDrag(clip, 'move', pending.startX, false)
      }, LONG_PRESS_MS)
      pendingClipRef.current = {
        pointerId,
        timer,
        clip,
        el,
        startX,
        startY,
        cutMode: false
      }
      return
    }

    event.stopPropagation()
    event.preventDefault()
    selectClip(clip)
    beginDrag(clip, 'move', event.clientX, event.altKey)
  }

  const handleClipPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = pendingClipRef.current
    if (!pending || pending.pointerId !== event.pointerId) return
    if (
      Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) >
      MOVE_CANCEL_PX
    ) {
      clearPendingClipPress()
    }
  }

  const handleClipPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = pendingClipRef.current
    if (!pending || pending.pointerId !== event.pointerId) return
    clearPendingClipPress()
    if (!isClipLocked(pending.clip) && (pending.cutMode || tool === 'cut')) {
      const rect = pending.el.getBoundingClientRect()
      const atMs = pending.clip.startMs + (pending.startX - rect.left) / pxPerMs
      if (
        atMs > pending.clip.startMs + MIN_CLIP_MS &&
        atMs < clipEnd(pending.clip) - MIN_CLIP_MS
      ) {
        dispatch({ op: 'splitClips', clipIds: [pending.clip.id], atMs })
      }
      return
    }
    selectClip(pending.clip)
  }

  const handleClipPointerCancel = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = pendingClipRef.current
    if (pending && pending.pointerId === event.pointerId) {
      clearPendingClipPress()
    }
  }

  const handleSeekPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    clearSelection: boolean
  ): void => {
    if (event.pointerType === 'touch') {
      pendingSeekRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startScrollLeft: scrollRef.current?.scrollLeft ?? 0,
        clearSelection
      }
      return
    }
    if (event.button !== 0) return
    if (useTimelineStore.getState().playing) pause()
    setPlayhead(msAtClientX(event.clientX))
    if (clearSelection) select([])
  }

  const handleSeekPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = pendingSeekRef.current
    if (!pending || pending.pointerId !== event.pointerId) return
    if (
      Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) >
      MOVE_CANCEL_PX
    ) {
      pendingSeekRef.current = null
    }
  }

  const handleSeekPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = pendingSeekRef.current
    if (!pending || pending.pointerId !== event.pointerId) return
    pendingSeekRef.current = null
    const scroller = scrollRef.current
    if (scroller && scroller.scrollLeft !== pending.startScrollLeft) return
    if (useTimelineStore.getState().playing) pause()
    setPlayhead(msAtClientX(pending.startX))
    if (pending.clearSelection) select([])
  }

  const handleSeekPointerCancel = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = pendingSeekRef.current
    if (pending && pending.pointerId === event.pointerId) {
      pendingSeekRef.current = null
    }
  }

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
              clip
                ? clip.startMs + segment.startMs / speed
                : segment.startMs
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

  useEffect(() => {
    if (!drag || !doc) return
    const targets = snapTargets(doc, drag.trackId, drag.clipId, playheadMs)
    const threshold = 8 / pxPerMs

    const preventTouchScroll = (event: TouchEvent): void => {
      if (event.cancelable) event.preventDefault()
    }
    window.addEventListener('touchmove', preventTouchScroll, { passive: false })

    const onMove = (event: PointerEvent): void => {
      const snapOn = useTimelineStore.getState().snap
      const scrollDelta =
        (scrollRef.current?.scrollLeft ?? 0) - drag.startScrollLeft
      const deltaMs = (event.clientX - drag.startX + scrollDelta) / pxPerMs

      const element = scrollRef.current
      if (element && drag.mode === 'move') {
        const rect = element.getBoundingClientRect()
        const edge = 40
        if (event.clientX < rect.left + edge) startAutoScroll(-12)
        else if (event.clientX > rect.right - edge) startAutoScroll(12)
        else stopAutoScroll()
      }

      let targetTrackId = drag.trackId
      if (drag.mode === 'move' && lanesRef.current) {
        const rect = lanesRef.current.getBoundingClientRect()
        const y = event.clientY - rect.top
        const index = Math.min(
          doc.tracks.length - 1,
          Math.max(
            0,
            Math.floor(y / (TRACK_LANE_HEIGHT + TRACK_GAP))
          )
        )
        const targetTrack = doc.tracks[index]
        if (targetTrack) targetTrackId = targetTrack.id
      }

      if (drag.mode === 'move') {
        const raw = drag.startMs + deltaMs
        const start = snapOn ? snapValue(raw, targets, threshold) : raw
        updatePreview({
          startMs: Math.max(0, start),
          durationMs: drag.durationMs,
          trackId: targetTrackId
        })
        return
      }
      if (drag.mode === 'trim-start') {
        const raw = drag.startMs + deltaMs
        const snapped = snapOn ? snapValue(raw, targets, threshold) : raw
        const start = Math.min(
          drag.startMs + drag.durationMs - MIN_CLIP_MS,
          Math.max(0, snapped)
        )
        updatePreview({
          startMs: start,
          durationMs: drag.durationMs - (start - drag.startMs),
          trackId: drag.trackId
        })
        return
      }
      const raw = drag.startMs + drag.durationMs + deltaMs
      const snapped = snapOn ? snapValue(raw, targets, threshold) : raw
      updatePreview({
        startMs: drag.startMs,
        durationMs: Math.max(MIN_CLIP_MS, snapped - drag.startMs),
        trackId: drag.trackId
      })
    }

    const onUp = (): void => {
      stopAutoScroll()
      const current = previewRef.current
      if (current) {
        if (
          drag.mode === 'move' &&
          (Math.round(current.startMs) !== drag.startMs ||
            current.trackId !== drag.trackId)
        ) {
          dispatch({
            op: 'moveClips',
            moves: [
              {
                clipId: drag.clipId,
                startMs: Math.round(current.startMs),
                trackId: current.trackId
              }
            ],
            mode: 'insert'
          })
        } else if (drag.mode === 'trim-start') {
          const delta = Math.round(current.startMs - drag.startMs)
          if (delta !== 0) {
            dispatch({
              op: 'trimClip',
              clipId: drag.clipId,
              edge: 'start',
              deltaMs: delta,
              ripple: drag.ripple
            })
          }
        } else if (drag.mode === 'trim-end') {
          const delta = Math.round(current.durationMs - drag.durationMs)
          if (delta !== 0) {
            dispatch({
              op: 'trimClip',
              clipId: drag.clipId,
              edge: 'end',
              deltaMs: delta,
              ripple: drag.ripple
            })
          }
        }
      }
      setDrag(null)
      updatePreview(null)
    }

    const onCancel = (): void => {
      stopAutoScroll()
      setDrag(null)
      updatePreview(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('touchmove', preventTouchScroll)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }, [drag, doc, playheadMs, pxPerMs, dispatch])

  if (!doc) {
    return (
      <section className="mx-2.5 mt-2 flex h-32 shrink-0 items-center justify-center rounded-card border border-border bg-surface-raised text-xs text-fg-subtle" />
    )
  }

  const isSelected = (id: string): boolean => selectedIds.includes(id)
  const dragClip =
    drag && preview
      ? (doc.clips.find((clip) => clip.id === drag.clipId) ?? null)
      : null
  const toolButtonClass = (active: boolean): string =>
    active
      ? 'shrink-0 whitespace-nowrap !bg-[var(--ctl-selected-bg)] !px-2 !text-[11px] !font-normal !text-accent'
      : 'shrink-0 whitespace-nowrap !px-2 !text-[11px] !font-normal'

  return (
    <section
      className="relative mx-2.5 mt-2 shrink-0 overflow-hidden rounded-card border border-border bg-surface-raised"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="flex items-center gap-0.5 overflow-x-auto px-1.5 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={toolButtonClass(tool === 'select')}
          onClick={() => setTool('select')}
          title={t('mobile.selectToolHint')}
        >
          <Icon name="cursor" size={14} />
          <span>{t('timeline.select')}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={toolButtonClass(tool === 'cut')}
          onClick={() => setTool('cut')}
          title={t('mobile.cutToolHint')}
        >
          <Icon name="scissors" size={14} />
          <span>{t('timeline.cut')}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0 whitespace-nowrap !px-2 !text-[11px] !font-normal"
          onClick={onSplitAtPlayhead}
          title={t('mobile.splitAtPlayheadHint')}
        >
          <Icon name="split" size={14} />
          <span>{t('mobile.splitAtPlayhead')}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0 whitespace-nowrap !px-2 !text-[11px] !font-normal"
          onClick={onAddSubtitle}
          title={t('timeline.addSubtitleHint')}
        >
          <Icon name="text" size={14} />
          <span>{t('timeline.subtitle')}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`shrink-0 whitespace-nowrap !px-2 !text-[11px] !font-normal ${
            transcribing ? '!bg-surface-hover !text-fg' : ''
          }`}
          onClick={() => void runAutoSubtitles()}
          title={
            transcribing
              ? t('timeline.transcribeCancelHint')
              : t('timeline.transcribeHint')
          }
        >
          <Icon name="sparkles" size={14} />
          <span>
            {transcribing
              ? transcribePercent > 0
                ? t('timeline.transcribingPercent', {
                    percent: transcribePercent
                  })
                : t('timeline.transcribing')
              : t('timeline.autoSubtitles')}
          </span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0 whitespace-nowrap !px-2 !text-[11px] !font-normal"
          onClick={() => void importSubtitles()}
          title={t('timeline.importSubtitlesHint')}
        >
          <Icon name="download" size={14} />
          <span>{t('timeline.importSubtitles')}</span>
        </Button>
        <IconButton
          label={t('mobile.undo')}
          title={t('mobile.undo')}
          variant="ghost"
          onClick={undo}
          disabled={history.past.length === 0}
        >
          <Icon name="undo" size={16} />
        </IconButton>
        <IconButton
          label={t('mobile.redo')}
          title={t('mobile.redo')}
          variant="ghost"
          onClick={redo}
          disabled={history.future.length === 0}
        >
          <Icon name="redo" size={16} />
        </IconButton>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={toolButtonClass(snap)}
          onClick={toggleSnap}
          title={t('timeline.snap')}
        >
          <Icon name="target" size={14} />
          <span>{t('timeline.snap')}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={toolButtonClass(magnet)}
          onClick={toggleMagnet}
          title={t('timeline.magnet')}
        >
          <Icon name="magnet" size={14} />
          <span>{t('timeline.magnet')}</span>
        </Button>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-divider" />
        <IconButton
          label={t('timeline.zoomOut')}
          variant="ghost"
          onClick={() => zoomAt(zoom / 1.6, width / 2)}
          disabled={zoom <= 0.5}
        >
          <span className="text-sm leading-none">−</span>
        </IconButton>
        <span className="min-w-9 shrink-0 text-center text-[10px] tabular-nums text-fg-subtle">
          {Math.round(zoom * 100)}%
        </span>
        <IconButton
          label={t('timeline.zoomIn')}
          variant="ghost"
          onClick={() => zoomAt(zoom * 1.6, width / 2)}
          disabled={zoom >= 4}
        >
          <span className="text-sm leading-none">＋</span>
        </IconButton>
      </div>

      <div className="flex items-stretch">
        <div
          ref={fixedRef}
          className="relative z-[3] w-[52px] shrink-0 overflow-hidden border-r border-divider bg-surface-raised"
        >
          <div className="h-[18px]" />
          <div className="flex flex-col gap-1 py-1">
            {doc.tracks.map((track, trackIndex) => {
              const tone = TRACK_TONE[track.kind]
              const active = addTargetTrackId === track.id
              return (
                <div
                  key={track.id}
                  className={`flex h-11 items-center justify-center ${
                    trackIndex % 2 === 0 ? LANE_ALT_CLASS : ''
                  }`}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className={`w-8 !px-0 ${
                      active ? ADD_BUTTON_ACTIVE_CLASS : tone.addButtonClass
                    }`}
                    onClick={() => onAddTrack(track)}
                    aria-label={`${t('mobile.targetTrack')} ${track.name}`}
                    title={`${t('mobile.targetTrack')} ${track.name}`}
                  >
                    <span className="relative flex items-center justify-center">
                      <Icon name="plus" size={16} />
                      <span
                        className={`absolute -left-2 -top-2 text-[7px] font-extrabold leading-none ${
                          active ? 'text-accent' : tone.letterClass
                        }`}
                      >
                        {TRACK_LETTER[track.kind]}
                      </span>
                    </span>
                  </Button>
                </div>
              )
            })}
          </div>
        </div>

        <div className="relative min-w-0 flex-1 overflow-hidden">
          <div
            ref={scrollRef}
            className="max-h-[230px] overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            onScroll={handleScroll}
          >
            <div
              ref={contentRef}
              className="relative"
              style={{ width: contentWidth, minWidth: '100%' }}
            >
              <div
                className="relative h-[18px]"
                onPointerDown={(event) => handleSeekPointerDown(event, false)}
                onPointerMove={handleSeekPointerMove}
                onPointerUp={handleSeekPointerUp}
                onPointerCancel={handleSeekPointerCancel}
              >
                {ticks.map((tick) => (
                  <span
                    key={tick.ms}
                    className="pointer-events-none absolute top-0 flex h-full items-center border-l border-divider pl-1 text-[8px] font-medium tabular-nums text-fg-subtle"
                    style={{ left: tick.ms * pxPerMs }}
                  >
                    {tick.label}
                  </span>
                ))}
                {doc.markers.map((marker) => (
                  <Button
                    key={marker.id}
                    type="button"
                    variant="ghost"
                    size="none"
                    className="absolute bottom-0 z-[3] flex max-w-24 items-center gap-0.5 overflow-hidden whitespace-nowrap !rounded-[2px] !px-0.5 text-left text-[9px] leading-none !font-normal"
                    style={{
                      left: marker.atMs * pxPerMs,
                      width:
                        marker.durationMs !== undefined
                          ? Math.max(10, marker.durationMs * pxPerMs)
                          : undefined,
                      backgroundColor:
                        marker.durationMs !== undefined && marker.color
                          ? marker.color
                          : undefined
                    }}
                    aria-label={marker.label}
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      if (useTimelineStore.getState().playing) pause()
                      setPlayhead(marker.atMs)
                    }}
                  >
                    <span className="size-1.5 shrink-0 rotate-45 rounded-[1px] bg-pick-bar" />
                    <span className="truncate">{marker.label}</span>
                  </Button>
                ))}
              </div>

              <div
                ref={lanesRef}
                className="relative flex flex-col gap-1 py-1"
                onPointerDown={(event) => handleSeekPointerDown(event, true)}
                onPointerMove={handleSeekPointerMove}
                onPointerUp={handleSeekPointerUp}
                onPointerCancel={handleSeekPointerCancel}
              >
                {doc.tracks.map((track, trackIndex) => {
                  const dimmed =
                    track.kind === 'audio' ? track.muted : !track.visible
                  const ghost =
                    dragClip &&
                    preview &&
                    preview.trackId === track.id &&
                    dragClip.trackId !== track.id
                      ? dragClip
                      : null
                  return (
                    <div
                      key={track.id}
                      className={`relative h-11 ${
                        trackIndex % 2 === 0 ? LANE_ALT_CLASS : ''
                      }`}
                    >
                      {clipsOfTrack(doc, track.id).map((clip) => {
                        const active = drag?.clipId === clip.id
                        if (active && preview && preview.trackId !== track.id) {
                          return null
                        }
                        const startMs =
                          active && preview ? preview.startMs : clip.startMs
                        const durationMs =
                          active && preview ? preview.durationMs : clip.durationMs
                        const selected = isSelected(clip.id)
                        const widthPx = Math.max(2, durationMs * pxPerMs)
                        const issue = referenceIssues[clip.id]
                        return (
                          <div
                            key={clip.id}
                            data-clip-id={clip.id}
                            className={`absolute top-[3px] flex h-[38px] touch-manipulation select-none items-center overflow-hidden rounded-md border ${clipToneClass(clip)} ${
                              selected
                                ? 'z-[2] border-border-selected ring-2 ring-[var(--ctl-ring-color)]'
                                : 'border-border'
                            } ${dimmed ? 'opacity-50' : ''} ${track.locked ? 'cursor-default' : ''} ${active ? 'opacity-80' : ''}`}
                            style={{
                              left: startMs * pxPerMs,
                              width: widthPx
                            }}
                            onPointerDown={(event) =>
                              handleClipPointerDown(event, clip)
                            }
                            onPointerMove={handleClipPointerMove}
                            onPointerUp={handleClipPointerUp}
                            onPointerCancel={handleClipPointerCancel}
                          >
                            <ClipMedia clip={clip} widthPx={widthPx} />
                            {clip.kind === 'text' ? (
                              <span className="pointer-events-none relative z-[1] flex h-full w-full items-center gap-1 overflow-hidden px-1.5 text-[9.5px] font-medium text-fg">
                                <span className="flex size-3.5 shrink-0 items-center justify-center rounded-[3px] bg-group-amber/20 text-[8px] font-bold text-group-amber">
                                  T
                                </span>
                                <span className="truncate">
                                  {clip.text?.content || clip.name}
                                </span>
                              </span>
                            ) : (
                              <span className="pointer-events-none absolute left-1 top-0.5 z-[1] inline-flex max-w-[calc(100%-8px)] truncate rounded-[3px] bg-[var(--overlay)] px-1 text-[9px] leading-4 text-media-text">
                                {clip.name}
                              </span>
                            )}
                            {issue?.missing || issue?.updateAvailable ? (
                              <span
                                className="pointer-events-none absolute right-1 top-1 z-[1] size-1.5 rounded-full bg-warning"
                                title={
                                  issue.missing
                                    ? t('timeline.assetMissing')
                                    : t('timeline.updateAvailable')
                                }
                              />
                            ) : null}
                            {selected && !track.locked ? (
                              <>
                                <div
                                  className="absolute inset-y-0 left-0 z-[3] flex w-3.5 touch-none items-center justify-center border-r border-border bg-surface-raised"
                                  onPointerDown={(event) =>
                                    handleTrimDown(event, clip, 'trim-start')
                                  }
                                >
                                  <span className="h-3 w-0.5 rounded-full bg-accent" />
                                </div>
                                <div
                                  className="absolute inset-y-0 right-0 z-[3] flex w-3.5 touch-none items-center justify-center border-l border-border bg-surface-raised"
                                  onPointerDown={(event) =>
                                    handleTrimDown(event, clip, 'trim-end')
                                  }
                                >
                                  <span className="h-3 w-0.5 rounded-full bg-accent" />
                                </div>
                              </>
                            ) : null}
                          </div>
                        )
                      })}
                      {ghost && preview ? (
                        <div
                          className={`pointer-events-none absolute top-[3px] flex h-[38px] items-center overflow-hidden rounded-md border border-border opacity-60 ${clipToneClass(ghost)}`}
                          style={{
                            left: preview.startMs * pxPerMs,
                            width: Math.max(2, preview.durationMs * pxPerMs)
                          }}
                        >
                          <span className="truncate px-1.5 text-[9px] text-fg-muted">
                            {ghost.name}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>

              <div
                className="pointer-events-none absolute top-0 bottom-0 z-[5] w-[1.5px] bg-pick-bar"
                style={{ left: playheadMs * pxPerMs }}
              >
                <span className="absolute -left-[3px] top-0 size-2 rotate-45 rounded-[1px] bg-pick-bar" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
