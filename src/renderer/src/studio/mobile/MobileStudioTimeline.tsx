import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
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
  type TimelineClip,
  type TimelineTrack
} from '@shared/timeline-schema'
import { snapTargets, snapValue } from '@shared/timeline-snap'
import { buildTimelineIndex } from '@shared/timeline-index'
import { Icon } from '../../components/Icon'
import { Button } from '../../components/ui'
import { useTimelineStore } from '../../stores/timeline'
import { ClipMedia } from '../ClipMedia'
import {
  ADD_BUTTON_ACTIVE_CLASS,
  computeMarqueeSelection,
  TRACK_GAP,
  TRACK_LANE_HEIGHT,
  TRACK_LANE_PADDING,
  TRACK_LETTER,
  TRACK_TONE,
  clipToneClass
} from './mobile-studio-utils'

type DragMode = 'move' | 'trim-start' | 'trim-end'

interface GroupDragItem {
  clipId: string
  startMs: number
  durationMs: number
  trackId: string
}

interface DragState {
  mode: DragMode
  clipId: string
  trackId: string
  startX: number
  startMs: number
  durationMs: number
  startScrollLeft: number
  group: GroupDragItem[]
}

interface MarqueeState {
  startX: number
  startY: number
  x: number
  y: number
}

interface PendingMarquee {
  pointerId: number
  startX: number
  startY: number
  moved: boolean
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
  multiSelect?: boolean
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
  onSelectClip: () => void
  multiSelect?: boolean
}

export interface MobileStudioTimelineHandle {
  zoomBy: (factor: number) => void
}

function MobilePlayhead({
  pxPerMs,
  scrollRef
}: {
  pxPerMs: number
  scrollRef: React.RefObject<HTMLDivElement | null>
}) {
  const playheadMs = useTimelineStore((state) => state.playheadMs)
  const playing = useTimelineStore((state) => state.playing)
  useEffect(() => {
    if (!playing) return
    const element = scrollRef.current
    if (!element) return
    const x = playheadMs * pxPerMs
    const margin = element.clientWidth * 0.8
    if (x < element.scrollLeft || x > element.scrollLeft + margin) {
      element.scrollLeft = Math.max(0, x - element.clientWidth * 0.3)
    }
  }, [playing, playheadMs, pxPerMs, scrollRef])
  return (
    <div
      className="pointer-events-none absolute top-0 bottom-0 z-[5] w-[1.5px] bg-pick-bar"
      style={{ left: playheadMs * pxPerMs }}
    >
      <span className="absolute -left-[3px] top-0 size-2 rotate-45 rounded-[1px] bg-pick-bar" />
    </div>
  )
}

/**
 * 移动端竖屏时间线：
 * - 左侧固定添加按钮列（按轨道类型着色，横向滑动轨道时不动）
 * - 右侧滚动区（标尺/轨道/片段/播放头/标记；触控点选、裁剪把手、长按拖动、切刀分割）
 * - 工具菜单由底部 dock「工具」弹出面板承载
 */
export const MobileStudioTimeline = forwardRef<
  MobileStudioTimelineHandle,
  MobileStudioTimelineProps
>(function MobileStudioTimeline(
  { addTargetTrackId, onAddTrack, onSelectClip, multiSelect = false },
  ref
) {
  const { t } = useTranslation('studio')
  const doc = useTimelineStore((state) => state.doc)
  const selectedIds = useTimelineStore((state) => state.selectedIds)
  const zoom = useTimelineStore((state) => state.zoom)
  const tool = useTimelineStore((state) => state.tool)
  const playing = useTimelineStore((state) => state.playing)
  const referenceIssues = useTimelineStore((state) => state.referenceIssues)
  const setPlayhead = useTimelineStore((state) => state.setPlayhead)
  const setZoom = useTimelineStore((state) => state.setZoom)
  const select = useTimelineStore((state) => state.select)
  const pause = useTimelineStore((state) => state.pause)
  const dispatch = useTimelineStore((state) => state.dispatch)

  const [width, setWidth] = useState(320)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const previewRef = useRef<PreviewState | null>(null)
  const [marquee, setMarquee] = useState<MarqueeState | null>(null)
  const marqueeRef = useRef<PendingMarquee | null>(null)
  const [groupPreview, setGroupPreview] = useState<GroupDragItem[] | null>(null)
  const groupPreviewRef = useRef<GroupDragItem[] | null>(null)
  const anchorRef = useRef<{ ms: number; x: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const fixedRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const lanesRef = useRef<HTMLDivElement>(null)
  const pendingClipRef = useRef<PendingClipPress | null>(null)
  const pendingSeekRef = useRef<PendingSeek | null>(null)
  const timelineIndex = useMemo(
    () => (doc ? buildTimelineIndex(doc) : null),
    [doc]
  )
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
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
      marqueeRef.current = null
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

  useImperativeHandle(
    ref,
    () => ({
      zoomBy: (factor: number) => {
        const next = Math.min(4, Math.max(0.5, zoom * factor))
        if (next === zoom) return
        const element = scrollRef.current
        if (element) {
          anchorRef.current = {
            ms: (element.scrollLeft + width / 2) / pxPerMs,
            x: width / 2
          }
        }
        setZoom(next)
      }
    }),
    [zoom, width, pxPerMs, setZoom]
  )

  const handleScroll = (): void => {
    const scroller = scrollRef.current
    if (fixedRef.current && scroller) {
      fixedRef.current.scrollTop = scroller.scrollTop
    }
  }

  const selectClip = (clip: TimelineClip): void => {
    if (multiSelect) {
      useTimelineStore.getState().toggleSelection(clip.id, true)
      return
    }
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

  const groupDragItems = (primary: TimelineClip): GroupDragItem[] => {
    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return []
    const ids =
      multiSelect && state.selectedIds.includes(primary.id)
        ? state.selectedIds
        : [primary.id]
    const locked = new Set(
      currentDoc.tracks.filter((track) => track.locked).map((track) => track.id)
    )
    const items = currentDoc.clips
      .filter((item) => ids.includes(item.id) && !locked.has(item.trackId))
      .map((item) => ({
        clipId: item.id,
        startMs: item.startMs,
        durationMs: item.durationMs,
        trackId: item.trackId
      }))
    return items.length > 0
      ? items
      : [{ clipId: primary.id, startMs: primary.startMs, durationMs: primary.durationMs, trackId: primary.trackId }]
  }

  const beginDrag = (
    clip: TimelineClip,
    mode: DragMode,
    clientX: number
  ): void => {
    if (isClipLocked(clip)) return
    const element = scrollRef.current
    const state = useTimelineStore.getState()
    if (mode !== 'move' || !(multiSelect && state.selectedIds.includes(clip.id))) {
      select([clip.id])
    }
    const group = mode === 'move' ? groupDragItems(clip) : []
    groupPreviewRef.current = group.length > 1 ? group : null
    setGroupPreview(group.length > 1 ? group : null)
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
      startScrollLeft: element?.scrollLeft ?? 0,
      group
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
    beginDrag(clip, mode, event.clientX)
  }

  const handleClipPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    clip: TimelineClip
  ): void => {
    if (multiSelect) {
      event.stopPropagation()
      clearPendingClipPress()
      const el = event.currentTarget
      const startX = event.clientX
      const startY = event.clientY
      const pointerId = event.pointerId
      const touch = event.pointerType === 'touch'
      let timer = 0
      if (touch) {
        timer = window.setTimeout(() => {
          const pending = pendingClipRef.current
          if (!pending || pending.pointerId !== pointerId) return
          pendingClipRef.current = null
          const store = useTimelineStore.getState()
          if (!store.selectedIds.includes(clip.id)) store.select([clip.id])
          beginDrag(clip, 'move', pending.startX)
        }, LONG_PRESS_MS)
      } else {
        el.setPointerCapture(pointerId)
      }
      pendingClipRef.current = {
        pointerId,
        timer,
        clip,
        el,
        startX,
        startY,
        cutMode: false,
        multiSelect: true
      }
      return
    }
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
        beginDrag(clip, 'move', pending.startX)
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
    beginDrag(clip, 'move', event.clientX)
  }

  const handleClipPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = pendingClipRef.current
    if (!pending || pending.pointerId !== event.pointerId) return
    const distance = Math.hypot(
      event.clientX - pending.startX,
      event.clientY - pending.startY
    )
    if (pending.multiSelect && distance > 6) {
      clearPendingClipPress()
      const store = useTimelineStore.getState()
      if (!store.selectedIds.includes(pending.clip.id)) {
        store.select([pending.clip.id])
      }
      beginDrag(pending.clip, 'move', pending.startX)
      return
    }
    if (distance > MOVE_CANCEL_PX) {
      clearPendingClipPress()
    }
  }

  const handleClipPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = pendingClipRef.current
    if (!pending || pending.pointerId !== event.pointerId) return
    clearPendingClipPress()
    if (pending.multiSelect) {
      useTimelineStore.getState().toggleSelection(pending.clip.id, true)
      return
    }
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

  const updateMarqueeSelection = (
    startX: number,
    startY: number,
    x: number,
    y: number
  ): void => {
    const currentDoc = useTimelineStore.getState().doc
    if (!currentDoc) return
    const hits = computeMarqueeSelection(
      currentDoc,
      { left: startX, top: startY, right: x, bottom: y },
      pxPerMs,
      { lanePadding: TRACK_LANE_PADDING }
    )
    useTimelineStore.getState().select(hits)
  }

  const handleMarqueePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    if (event.button !== 0 && event.pointerType !== 'touch') return
    const element = lanesRef.current
    if (!element) return
    event.preventDefault()
    event.stopPropagation()
    const rect = element.getBoundingClientRect()
    const startX = event.clientX - rect.left
    const startY = event.clientY - rect.top
    const state = useTimelineStore.getState()
    if (state.playing) pause()
    marqueeRef.current = {
      pointerId: event.pointerId,
      startX,
      startY,
      moved: false
    }
    element.setPointerCapture(event.pointerId)
    setMarquee({ startX, startY, x: startX, y: startY })
  }

  const handleMarqueePointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = marqueeRef.current
    const element = lanesRef.current
    if (!pending || pending.pointerId !== event.pointerId || !element) return
    const rect = element.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    if (
      !pending.moved &&
      Math.hypot(x - pending.startX, y - pending.startY) > 4
    ) {
      pending.moved = true
    }
    if (!pending.moved) return
    setMarquee({ startX: pending.startX, startY: pending.startY, x, y })
    updateMarqueeSelection(pending.startX, pending.startY, x, y)
  }

  const handleMarqueePointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = marqueeRef.current
    if (!pending || pending.pointerId !== event.pointerId) return
    marqueeRef.current = null
    const element = lanesRef.current
    if (element?.hasPointerCapture(event.pointerId)) {
      element.releasePointerCapture(event.pointerId)
    }
    setMarquee(null)
    if (!pending.moved) useTimelineStore.getState().select([])
  }

  const handleMarqueePointerCancel = (): void => {
    marqueeRef.current = null
    setMarquee(null)
  }

  useEffect(() => {
    if (!drag || !doc) return
    const targets = snapTargets(
      doc,
      drag.trackId,
      drag.clipId,
      useTimelineStore.getState().playheadMs
    )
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
        const nextStart = Math.max(0, start)
        updatePreview({
          startMs: nextStart,
          durationMs: drag.durationMs,
          trackId: targetTrackId
        })
        if (drag.group.length > 1) {
          const delta = nextStart - drag.startMs
          const nextGroup = drag.group.map((item) => ({
            ...item,
            startMs: Math.max(0, item.startMs + delta),
            trackId: item.clipId === drag.clipId ? targetTrackId : item.trackId
          }))
          groupPreviewRef.current = nextGroup
          setGroupPreview(nextGroup)
        }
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
        const group = groupPreviewRef.current ?? drag.group
        const groupMoved =
          group.length > 1 &&
          group.some(
            (item, index) =>
              Math.round(item.startMs) !== drag.group[index]?.startMs ||
              item.trackId !== drag.group[index]?.trackId
          )
        if (
          drag.mode === 'move' &&
          (Math.round(current.startMs) !== drag.startMs ||
            current.trackId !== drag.trackId ||
            groupMoved)
        ) {
          const moves =
            group.length > 1
              ? group.map((item) => ({
                  clipId: item.clipId,
                  startMs: Math.round(item.startMs),
                  trackId: item.trackId
                }))
              : [
                  {
                    clipId: drag.clipId,
                    startMs: Math.round(current.startMs),
                    trackId: current.trackId
                  }
                ]
          dispatch({
            op: 'moveClips',
            moves,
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
              ripple: useTimelineStore.getState().magnet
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
              ripple: useTimelineStore.getState().magnet
            })
          }
        }
      }
      setDrag(null)
      updatePreview(null)
      groupPreviewRef.current = null
      setGroupPreview(null)
    }

    const onCancel = (): void => {
      stopAutoScroll()
      setDrag(null)
      updatePreview(null)
      groupPreviewRef.current = null
      setGroupPreview(null)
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
  }, [drag, doc, pxPerMs, dispatch])

  if (!doc) {
    return (
      <section className="mx-2.5 mt-2 flex h-32 shrink-0 items-center justify-center rounded-card border border-border bg-surface-raised text-xs text-fg-subtle" />
    )
  }

  const isSelected = (id: string): boolean => selectedSet.has(id)
  const dragClip =
    drag && preview
      ? (doc.clips.find((clip) => clip.id === drag.clipId) ?? null)
      : null
  return (
    <section
      className="relative mx-2.5 mt-2 max-h-[min(214px,28dvh)] shrink-0 overflow-hidden rounded-card border border-border bg-surface-raised"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="flex items-stretch">
        <div
          ref={fixedRef}
          className="relative z-[3] max-h-[min(214px,28dvh)] w-[52px] shrink-0 overflow-hidden border-r border-divider bg-surface-raised"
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
            className="max-h-[min(214px,28dvh)] overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                    className="absolute bottom-0 z-[3] flex max-w-24 items-center gap-0.5 overflow-hidden whitespace-nowrap !rounded-[2px] !px-0.5 text-left text-[10px] leading-none !font-normal"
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
                style={{ touchAction: multiSelect ? 'none' : undefined }}
                onPointerDown={(event) => {
                  if (multiSelect) {
                    handleMarqueePointerDown(event)
                    return
                  }
                  handleSeekPointerDown(event, true)
                }}
                onPointerMove={(event) => {
                  if (multiSelect) {
                    handleMarqueePointerMove(event)
                    return
                  }
                  handleSeekPointerMove(event)
                }}
                onPointerUp={(event) => {
                  if (multiSelect) {
                    handleMarqueePointerUp(event)
                    return
                  }
                  handleSeekPointerUp(event)
                }}
                onPointerCancel={(event) => {
                  if (multiSelect) {
                    handleMarqueePointerCancel()
                    return
                  }
                  handleSeekPointerCancel(event)
                }}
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
                      {(timelineIndex?.clipsByTrack.get(track.id) ?? []).map((clip) => {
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
                              <span className="pointer-events-none relative z-[1] flex h-full w-full items-center gap-1 overflow-hidden px-1.5 text-[10px] font-medium text-fg">
                                <span className="flex size-3.5 shrink-0 items-center justify-center rounded-[3px] bg-group-amber/20 text-[8px] font-bold text-group-amber">
                                  T
                                </span>
                                <span className="truncate">
                                  {clip.text?.content || clip.name}
                                </span>
                              </span>
                            ) : (
                              <span className="pointer-events-none absolute left-1 top-0.5 z-[1] inline-flex max-w-[calc(100%-8px)] truncate rounded-[3px] bg-[var(--overlay)] px-1 text-[10px] leading-4 text-media-text">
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
                          <span className="truncate px-1.5 text-[10px] text-fg-muted">
                            {ghost.name}
                          </span>
                        </div>
                      ) : null}
                      {groupPreview
                        ?.filter(
                          (item) =>
                            item.trackId === track.id && item.clipId !== drag?.clipId
                        )
                        .map((item) => {
                          const groupClip = doc.clips.find((clip) => clip.id === item.clipId)
                          if (!groupClip) return null
                          return (
                            <div
                              key={`group-${item.clipId}`}
                              className={`pointer-events-none absolute top-[3px] flex h-[38px] items-center overflow-hidden rounded-md border border-border opacity-60 ${clipToneClass(groupClip)}`}
                              style={{
                                left: item.startMs * pxPerMs,
                                width: Math.max(2, item.durationMs * pxPerMs)
                              }}
                            >
                              <span className="truncate px-1.5 text-[10px] text-fg-muted">
                                {groupClip.name}
                              </span>
                            </div>
                          )
                        })}
                    </div>
                  )
                })}
                {marquee ? (
                  <div
                    className="pointer-events-none absolute z-[6] rounded-md border border-border-selected bg-accent/10"
                    style={{
                      left: Math.min(marquee.startX, marquee.x),
                      top: Math.min(marquee.startY, marquee.y),
                      width: Math.abs(marquee.x - marquee.startX),
                      height: Math.abs(marquee.y - marquee.startY)
                    }}
                  />
                ) : null}
              </div>

              <MobilePlayhead pxPerMs={pxPerMs} scrollRef={scrollRef} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
})
