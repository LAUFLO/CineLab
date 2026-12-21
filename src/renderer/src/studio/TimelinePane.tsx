import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  docDurationMs,
  formatTimecode,
  rulerSteps
} from '@shared/timeline-layout'
import {
  MIN_CLIP_MS,
  clipEnd,
  createClip,
  createTrack,
  mainTrackId,
  type TimelineClip,
  type TimelineTrack
} from '@shared/timeline-schema'
import type { TimelineCommand } from '@shared/timeline-commands'
import { snapTargets, snapValue } from '@shared/timeline-snap'
import { buildTimelineIndex } from '@shared/timeline-index'
import {
  createSubtitleTextStyle,
  resolveSubtitleOverlaps,
  subtitleWordsToClipWords
} from '@shared/timeline-subtitles'
import { Icon } from '../components/Icon'
import { IconButton, Button, Popover, Input, cn } from '../components/ui'
import { useTimelineStore } from '../stores/timeline'
import {
  shortcutMatches,
  useShortcutLabel
} from '../shortcuts/useShortcut'
import { useSettingsStore } from '../stores/settings'
import { useUIStore } from '../stores/ui'
import { assetToClip, type PoolAsset } from './assets'
import { ClipMedia } from './ClipMedia'

const KIND_LETTER: Record<TimelineTrack['kind'], string> = {
  video: 'V',
  audio: 'A',
  subtitle: 'S'
}

const KIND_TONE: Record<TimelineTrack['kind'], string> = {
  video: 'text-group-cyan',
  audio: 'text-group-lime',
  subtitle: 'text-group-amber'
}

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
  group: GroupDragItem[]
}

interface PreviewState {
  startMs: number
  durationMs: number
  trackId: string
}

interface GroupDragItem {
  clipId: string
  startMs: number
  durationMs: number
  trackId: string
}

interface MarqueeState {
  startX: number
  startY: number
  x: number
  y: number
}

function trackHeight(track: TimelineTrack): number {
  if (track.height) return track.height
  if (track.kind === 'video') return 64
  if (track.kind === 'audio') return 56
  return 40
}

function clipClass(
  clip: TimelineClip,
  selected: boolean,
  issue?: { missing?: boolean; updateAvailable?: boolean },
  dragging?: boolean,
  locked = false,
  dimmed = false
): string {
  return cn(
    'studio-clip absolute top-0.5 bottom-0.5 flex touch-none select-none items-center overflow-hidden rounded-md border px-1.5',
    locked ? 'cursor-default' : 'cursor-pointer',
    selected ? 'border-border-selected' : 'border-border',
    clipTone(clip),
    dimmed ? 'opacity-50' : '',
    selected ? 'z-[2] shadow-[0_0_0_1px_var(--border-selected)]' : '',
    dragging ? 'pointer-events-none opacity-55' : '',
    issue?.missing
      ? 'opacity-55 after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-dashed after:border-border-strong after:content-[""]'
      : '',
    issue?.updateAvailable
      ? 'outline-1 -outline-offset-1 outline-border-strong'
      : ''
  )
}

/** 音频片段用斜纹底纹，颜色取 group-lime token */
const CLIP_AUDIO_TONE =
  'bg-[repeating-linear-gradient(90deg,color-mix(in_srgb,var(--group-lime)_12%,transparent)_0_2px,color-mix(in_srgb,var(--group-lime)_3%,transparent)_2px_4px)]'

/** 片段底色按素材类型取 token；图片沿用基础底色 */
function clipTone(clip: TimelineClip): string {
  if (clip.kind === 'text') return 'bg-group-amber/14'
  if (clip.kind === 'video') return 'bg-group-cyan/10'
  if (clip.kind === 'audio') return CLIP_AUDIO_TONE
  return 'bg-surface-raised'
}

const CLIP_LABEL =
  'relative z-[1] truncate text-[10px] [text-shadow:0_1px_4px_var(--overlay)]'

const CLIP_BADGE =
  'pointer-events-none absolute right-1.5 top-1 max-w-[calc(100%-12px)] truncate rounded-md border border-border-strong bg-surface px-[5px] text-[10px] leading-4 text-fg'

const CLIP_META =
  'pointer-events-none absolute bottom-1 rounded-md border border-border bg-surface px-1 text-[10px] leading-[15px] text-fg'

const PANEL_ROOT =
  'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-card border border-border bg-surface [grid-area:timeline]'

function TimelinePlayhead({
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
      className="pointer-events-none absolute top-0 bottom-0 z-[3] w-px bg-pick-bar before:absolute before:-left-1 before:top-0 before:h-2 before:w-[9px] before:bg-pick-bar before:content-[''] before:[clip-path:polygon(0_0,100%_0,50%_100%)]"
      style={{ left: playheadMs * pxPerMs }}
    />
  )
}

export function TimelinePane() {
  const { t } = useTranslation('studio')
  const doc = useTimelineStore((state) => state.doc)
  const selectedIds = useTimelineStore((state) => state.selectedIds)
  const tool = useTimelineStore((state) => state.tool)
  const snap = useTimelineStore((state) => state.snap)
  const magnet = useTimelineStore((state) => state.magnet)
  const zoom = useTimelineStore((state) => state.zoom)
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
  const undoShortcut = useShortcutLabel('timeline.undo')
  const redoShortcut = useShortcutLabel('timeline.redo')
  const dispatch = useTimelineStore((state) => state.dispatch)
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const openSettings = useSettingsStore((state) => state.openPanel)
  const [transcribing, setTranscribing] = useState(false)
  const [transcribePercent, setTranscribePercent] = useState(0)

  const scrollRef = useRef<HTMLDivElement>(null)
  const lanesRef = useRef<HTMLDivElement>(null)
  const headsRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(900)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const previewRef = useRef<PreviewState | null>(null)
  const anchorRef = useRef<{ ms: number; x: number } | null>(null)
  const [groupPreview, setGroupPreview] = useState<GroupDragItem[] | null>(null)
  const groupPreviewRef = useRef<GroupDragItem[] | null>(null)
  const [marquee, setMarquee] = useState<MarqueeState | null>(null)
  const [addTrackOpen, setAddTrackOpen] = useState(false)
  const addTrackRef = useRef<HTMLButtonElement>(null)
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null)
  const [trackNameDraft, setTrackNameDraft] = useState('')
  const timelineIndex = useMemo(
    () => (doc ? buildTimelineIndex(doc) : null),
    [doc]
  )
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const update = (): void => setWidth(element.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [doc?.id])

  const updatePreview = (value: PreviewState | null): void => {
    previewRef.current = value
    setPreview(value)
  }

  const autoScrollRef = useRef<number | null>(null)
  const autoScrollSpeedRef = useRef(0)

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

  const stopAutoScroll = (): void => {
    autoScrollSpeedRef.current = 0
    if (autoScrollRef.current !== null) {
      cancelAnimationFrame(autoScrollRef.current)
      autoScrollRef.current = null
    }
  }

  const totalMs = doc ? Math.max(docDurationMs(doc), 1000) : 1000
  const pxPerMs = (width / totalMs) * zoom
  const mainId = doc ? mainTrackId(doc) : null
  const fps = doc?.video.fps ?? 30
  const steps = rulerSteps(pxPerMs, fps)
  const ticks: { ms: number; label: string }[] = []
  for (let ms = 0; ms <= totalMs; ms += steps.majorMs) {
    ticks.push({ ms, label: formatTimecode(ms, fps, steps.frameLevel) })
  }

  useEffect(() => {
    const anchor = anchorRef.current
    const element = scrollRef.current
    if (!anchor || !element) return
    anchorRef.current = null
    element.scrollLeft = Math.max(0, anchor.ms * pxPerMs - anchor.x)
  }, [zoom, pxPerMs])

  const seekRuler = (event: ReactPointerEvent<HTMLElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (useTimelineStore.getState().playing) useTimelineStore.getState().pause()
    setPlayhead((event.clientX - rect.left) / pxPerMs)
  }

  const seekLanes = (event: ReactPointerEvent<HTMLElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (useTimelineStore.getState().playing) useTimelineStore.getState().pause()
    setPlayhead((event.clientX - rect.left) / pxPerMs)
    select([])
  }

  const lanesPointerRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    moved: boolean
    baseSelected: string[]
    shift: boolean
  } | null>(null)

  const clipsInMarquee = (
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): string[] => {
    if (!doc) return []
    const left = Math.min(x1, x2)
    const right = Math.max(x1, x2)
    const top = Math.min(y1, y2)
    const bottom = Math.max(y1, y2)
    const result: string[] = []
    let trackTop = 0
    for (const track of doc.tracks) {
      const height = trackHeight(track)
      if (trackTop + height > top && trackTop < bottom) {
        for (const clip of timelineIndex?.clipsByTrack.get(track.id) ?? []) {
          const clipLeft = clip.startMs * pxPerMs
          const clipRight = (clip.startMs + clip.durationMs) * pxPerMs
          if (clipRight >= left && clipLeft <= right) result.push(clip.id)
        }
      }
      trackTop += height
    }
    return result
  }

  const handleLanesPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    if (event.button !== 0 && event.pointerType !== 'touch') return
    const element = lanesRef.current
    if (!element) return
    if (useTimelineStore.getState().playing) useTimelineStore.getState().pause()
    const rect = element.getBoundingClientRect()
    const startX = event.clientX - rect.left
    const startY = event.clientY - rect.top
    const state = useTimelineStore.getState()
    lanesPointerRef.current = {
      pointerId: event.pointerId,
      startX,
      startY,
      moved: false,
      baseSelected: event.shiftKey ? state.selectedIds : [],
      shift: event.shiftKey
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setMarquee({ startX, startY, x: startX, y: startY })
  }

  const handleLanesPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = lanesPointerRef.current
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
    const hits = clipsInMarquee(pending.startX, pending.startY, x, y)
    const nextIds = pending.shift
      ? [...new Set([...pending.baseSelected, ...hits])]
      : hits
    useTimelineStore.getState().select(nextIds)
  }

  const handleLanesPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const pending = lanesPointerRef.current
    if (!pending || pending.pointerId !== event.pointerId) return
    lanesPointerRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setMarquee(null)
    if (pending.moved) return
    setPlayhead(pending.startX / pxPerMs)
    if (!pending.shift) select([])
  }

  const handleLanesPointerCancel = (): void => {
    lanesPointerRef.current = null
    setMarquee(null)
  }

  const addSubtitle = (): void => {
    let track = doc?.tracks.find((item) => item.kind === 'subtitle')
    if (!track) {
      track = createTrack('subtitle', t('titles.subtitleTrack', { index: 1 }))
      dispatch({ op: 'addTrack', track })
    }

    const label = t('titles.newSubtitle')
    const clip = createClip({
      trackId: track.id,
      kind: 'text',
      name: label,
      startMs: Math.max(0, Math.round(useTimelineStore.getState().playheadMs)),
      durationMs: 3000,
      text: createSubtitleTextStyle(label)
    })

    dispatch({ op: 'addClip', clip })
    select([clip.id])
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
        requestConfirm({
          title: t('timeline.subtitleComponentTitle'),
          message: t('timeline.subtitleComponentMessage'),
          confirmLabel: t('timeline.goToSettings'),
          onConfirm: () => openSettings('components')
        })
        return
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
      return
    }

    setTranscribing(true)
    setTranscribePercent(0)
    const unsubscribe = window.api.timeline.onTranscribeProgress((progress) => {
      setTranscribePercent(progress.percent)
    })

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
      const timed = result.segments.map((segment) => {
        const startMs = Math.max(
          0,
          Math.round(clip ? clip.startMs + segment.startMs / speed : segment.startMs)
        )
        const durationMs = Math.max(
          200,
          Math.round(clip ? segment.durationMs / speed : segment.durationMs)
        )
        return {
          startMs,
          endMs: startMs + durationMs,
          durationMs,
          text: segment.text,
          words: segment.words
        }
      })
      const resolved = resolveSubtitleOverlaps(timed).cues
      const clips = resolved.map((segment) => {
        const durationMs = Math.max(200, segment.endMs - segment.startMs)
        const words = subtitleWordsToClipWords(segment.words, durationMs)
        const text = createSubtitleTextStyle(segment.text, {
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
        return createClip({
          trackId: track.id,
          kind: 'text',
          name: segment.text.slice(0, 60),
          startMs: segment.startMs,
          durationMs,
          text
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

      const cues = resolveSubtitleOverlaps(result.cues).cues
      const clips = cues.map((cue) =>
        createClip({
          trackId: track.id,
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

  const freezingRef = useRef(false)

  const freezeFrame = async (): Promise<void> => {
    if (freezingRef.current) return
    const state = useTimelineStore.getState()
    const doc = state.doc
    if (!doc) return
    const playhead = state.playheadMs
    const trackById = new Map(doc.tracks.map((track) => [track.id, track]))
    const candidates = doc.clips.filter(
      (clip) =>
        clip.startMs < playhead &&
        clipEnd(clip) > playhead &&
        trackById.get(clip.trackId)?.locked !== true &&
        (clip.kind === 'video' || clip.kind === 'image') &&
        clip.media
    )
    const source =
      candidates.find((clip) => state.selectedIds.includes(clip.id)) ??
      candidates[0]
    if (!source?.media) {
      showToast(t('timeline.freezeMovePlayhead'), 'error')
      return
    }
    if (source.media.scope === 'global') {
      showToast(t('timeline.freezeProjectOnly'), 'error')
      return
    }

    const atMs = Math.min(
      clipEnd(source) - 1,
      Math.max(source.startMs + 1, playhead)
    )

    freezingRef.current = true
    try {
      let media = source.media
      if (source.kind === 'video') {
        const seconds =
          (source.sourceStartMs + (atMs - source.startMs) * source.speed) / 1000
        const result = await window.api.media.extractFrame({
          path: source.media.path,
          mode: 'current',
          time: seconds
        })
        media = {
          path: result.asset.path,
          kind: 'image',
          scope: 'project'
        }
      }

      const clip = createClip({
        trackId: source.trackId,
        kind: 'image',
        name: t('titles.freezeFrame'),
        startMs: atMs,
        durationMs: 2000,
        media
      })
      dispatch({
        op: 'addClipsInSequence',
        clips: [clip],
        trackId: source.trackId,
        atMs,
        mode: 'insert'
      })
      state.select([clip.id])
      showToast(t('timeline.freezeInserted'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      freezingRef.current = false
    }
  }

  const beginDrag = (
    event: ReactPointerEvent<HTMLElement>,
    clip: TimelineClip,
    mode: DragMode
  ): void => {
    event.stopPropagation()
    event.preventDefault()
    const store = useTimelineStore.getState()
    const track = store.doc?.tracks.find((item) => item.id === clip.trackId)
    if (track?.locked) {
      select([clip.id])
      return
    }
    const wasSelected = store.selectedIds.includes(clip.id)
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      store.toggleSelection(clip.id, true)
      return
    }
    const groupIds =
      wasSelected && store.selectedIds.length > 1 ? store.selectedIds : [clip.id]
    if (!wasSelected) select([clip.id])
    const lockedTracks = new Set(
      (store.doc?.tracks ?? []).filter((item) => item.locked).map((item) => item.id)
    )
    const group: GroupDragItem[] = (store.doc?.clips ?? [])
      .filter((item) => groupIds.includes(item.id) && !lockedTracks.has(item.trackId))
      .map((item) => ({
        clipId: item.id,
        startMs: item.startMs,
        durationMs: item.durationMs,
        trackId: item.trackId
      }))
    if (group.length === 0) group.push({
      clipId: clip.id,
      startMs: clip.startMs,
      durationMs: clip.durationMs,
      trackId: clip.trackId
    })
    groupPreviewRef.current = group
    setGroupPreview(group)
    setDrag({
      mode,
      clipId: clip.id,
      trackId: clip.trackId,
      startX: event.clientX,
      startMs: clip.startMs,
      durationMs: clip.durationMs,
      ripple: event.altKey,
      startScrollLeft: scrollRef.current?.scrollLeft ?? 0,
      group
    })
    updatePreview({
      startMs: clip.startMs,
      durationMs: clip.durationMs,
      trackId: clip.trackId
    })
  }

  const handleClipPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    clip: TimelineClip
  ): void => {
    const track = doc?.tracks.find((item) => item.id === clip.trackId)
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      event.stopPropagation()
      event.preventDefault()
      useTimelineStore.getState().toggleSelection(clip.id, true)
      return
    }
    if (track?.locked) {
      event.stopPropagation()
      select([clip.id])
      return
    }
    if (tool === 'cut') {
      event.stopPropagation()
      const rect = event.currentTarget.getBoundingClientRect()
      const atMs = clip.startMs + (event.clientX - rect.left) / pxPerMs
      dispatch({ op: 'splitClips', clipIds: [clip.id], atMs })
      return
    }
    beginDrag(event, clip, 'move')
  }

  const zoomAt = (nextZoom: number, anchorX: number): void => {
    const element = scrollRef.current
    if (!element) return
    const ms = (element.scrollLeft + anchorX) / pxPerMs
    anchorRef.current = { ms, x: anchorX }
    setZoom(nextZoom)
  }

  const onWheel = (event: React.WheelEvent<HTMLDivElement>): void => {
    const element = scrollRef.current
    if (!element) return
    if (event.ctrlKey) {
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
      zoomAt(zoom * factor, event.clientX - rect.left)
      return
    }
    if (event.shiftKey) {
      event.preventDefault()
      element.scrollLeft += event.deltaY || event.deltaX
    }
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
        let y = event.clientY - rect.top
        for (const track of doc.tracks) {
          const height = trackHeight(track)
          if (y < height) {
            targetTrackId = track.id
            break
          }
          y -= height
        }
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
      groupPreviewRef.current = null
      setGroupPreview(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [drag, doc, pxPerMs, dispatch])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target
      if (
        target instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      ) {
        return
      }

      const state = useTimelineStore.getState()
      const doc = state.doc
      if (!doc) return
      const targets = state.selectedIds.length
        ? doc.clips.filter((clip) => state.selectedIds.includes(clip.id))
        : doc.clips.filter(
            (clip) =>
              clip.startMs < state.playheadMs &&
              clipEnd(clip) > state.playheadMs
          )

      if (shortcutMatches(event, 'timeline.copy')) {
        event.preventDefault()
        state.copySelection()
        return
      }

      if (shortcutMatches(event, 'timeline.cut')) {
        event.preventDefault()
        state.cutSelection()
        return
      }

      if (shortcutMatches(event, 'timeline.paste')) {
        event.preventDefault()
        state.pasteClipboard(state.playheadMs)
        return
      }

      if (shortcutMatches(event, 'timeline.duplicate')) {
        event.preventDefault()
        state.duplicateSelection(0)
        return
      }

      if (shortcutMatches(event, 'timeline.selectAll')) {
        event.preventDefault()
        state.selectAll()
        return
      }

      if (shortcutMatches(event, 'timeline.deleteRipple')) {
        if (state.selectedIds.length === 0) return
        event.preventDefault()
        dispatch({
          op: 'removeClips',
          clipIds: state.selectedIds,
          ripple: true
        })
        state.select([])
        return
      }

      if (shortcutMatches(event, 'timeline.delete')) {
        if (state.selectedIds.length === 0) return
        event.preventDefault()
        dispatch({
          op: 'removeClips',
          clipIds: state.selectedIds,
          ripple: false
        })
        state.select([])
        return
      }

      if (shortcutMatches(event, 'timeline.undo')) {
        event.preventDefault()
        state.undo()
        return
      }

      if (shortcutMatches(event, 'timeline.redo')) {
        event.preventDefault()
        state.redo()
        return
      }

      if (shortcutMatches(event, 'timeline.splitAtPlayhead')) {
        if (targets.length === 0) return
        event.preventDefault()
        dispatch({
          op: 'splitClips',
          clipIds: targets.map((clip) => clip.id),
          atMs: state.playheadMs
        })
        return
      }

      if (shortcutMatches(event, 'timeline.splitSelected')) {
        if (state.selectedIds.length === 0) return
        event.preventDefault()
        dispatch({
          op: 'splitClips',
          clipIds: state.selectedIds,
          atMs: state.playheadMs
        })
        return
      }

      const trimStart = shortcutMatches(event, 'timeline.trimStart')
      const trimEnd = shortcutMatches(event, 'timeline.trimEnd')
      if (trimStart || trimEnd) {
        const commands: TimelineCommand[] = []
        for (const clip of targets) {
          const end = clipEnd(clip)
          if (state.playheadMs <= clip.startMs || state.playheadMs >= end) {
            continue
          }
          commands.push({
            op: 'trimClip',
            clipId: clip.id,
            edge: trimStart ? 'start' : 'end',
            deltaMs: trimStart
              ? state.playheadMs - clip.startMs
              : state.playheadMs - end,
            ripple: state.magnet || event.shiftKey
          })
        }
        if (commands.length > 0) {
          event.preventDefault()
          dispatch({
            op: 'batch',
            commands,
            label: trimStart
              ? t('timeline.removeLeft')
              : t('timeline.removeRight')
          })
        }
        return
      }

      if (shortcutMatches(event, 'timeline.freeze')) {
        event.preventDefault()
        void freezeFrame()
        return
      }

      if (shortcutMatches(event, 'timeline.mute')) {
        const selected = targets.filter(
          (clip) =>
            state.selectedIds.includes(clip.id) &&
            (clip.kind === 'video' || clip.kind === 'audio')
        )
        if (selected.length === 0) return
        event.preventDefault()
        const shouldMute = !selected.every((clip) => clip.muted)
        dispatch({
          op: 'batch',
          label: t('timeline.toggleMute'),
          commands: selected.map((clip) => ({
            op: 'updateClip',
            clipId: clip.id,
            patch: { muted: shouldMute }
          }))
        })
        return
      }

      if (shortcutMatches(event, 'timeline.snap')) {
        event.preventDefault()
        state.toggleSnap()
        return
      }

      if (shortcutMatches(event, 'timeline.tool.select')) {
        state.setTool('select')
        return
      }

      if (shortcutMatches(event, 'timeline.tool.cut')) {
        state.setTool('cut')
        return
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dispatch, showToast, t])

  const addNewTrack = (kind: TimelineTrack['kind']): void => {
    if (!doc) return
    if (doc.tracks.length >= 50) {
      showToast(t('timeline.trackLimit'), 'error')
      return
    }
    const index = doc.tracks.filter((track) => track.kind === kind).length + 1
    const name =
      kind === 'video'
        ? `V${index}`
        : kind === 'audio'
          ? `A${index}`
          : t('titles.subtitleTrack', { index })
    dispatch({ op: 'addTrack', track: createTrack(kind, name) })
    setAddTrackOpen(false)
  }

  const commitTrackName = (trackId: string): void => {
    const name = trackNameDraft.trim()
    setEditingTrackId(null)
    if (name) dispatch({ op: 'updateTrack', trackId, patch: { name } })
  }

  const removeTrack = (track: TimelineTrack): void => {
    if (!doc || track.id === mainId || doc.tracks.length <= 1) return
    const count = doc.clips.filter((clip) => clip.trackId === track.id).length
    const run = (): void =>
      dispatch({ op: 'removeTrack', trackId: track.id })
    if (count > 0) {
      requestConfirm({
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

  if (!doc) {
    return <section className={PANEL_ROOT} />
  }

  const isSelected = (id: string): boolean => selectedSet.has(id)
  const dragClip =
    drag && preview
      ? (doc.clips.find((clip) => clip.id === drag.clipId) ?? null)
      : null

  return (
    <section className={PANEL_ROOT}>
      <div className="flex h-10 shrink-0 items-center gap-0.5 px-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`gap-1 !rounded-md px-2 text-xs !font-normal whitespace-nowrap ${ tool === 'select' ? '!bg-surface-hover !text-fg' : '' }`}
          onClick={() => setTool('select')}
          title={t('timeline.selectHint', { key: 'V' })}
        >
          <Icon name="cursor" size={13} />
          {t('timeline.select')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`gap-1 !rounded-md px-2 text-xs !font-normal whitespace-nowrap ${ tool === 'cut' ? '!bg-surface-hover !text-fg' : '' }`}
          onClick={() => setTool('cut')}
          title={t('timeline.cutHint', { key: 'C' })}
        >
          <Icon name="scissors" size={13} />
          {t('timeline.cut')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1 !rounded-md px-2 text-xs !font-normal whitespace-nowrap"
          onClick={addSubtitle}
          title={t('timeline.addSubtitleHint')}
        >
          <Icon name="text" size={13} />
          {t('timeline.subtitle')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`gap-1 !rounded-md px-2 text-xs !font-normal whitespace-nowrap ${ transcribing ? '!bg-surface-hover !text-fg' : '' }`}
          onClick={() => void runAutoSubtitles()}
          title={
            transcribing
              ? t('timeline.transcribeCancelHint')
              : t('timeline.transcribeHint')
          }
        >
          <Icon name="sparkles" size={13} />
          {transcribing
            ? transcribePercent > 0
              ? t('timeline.transcribingPercent', { percent: transcribePercent })
              : t('timeline.transcribing')
            : t('timeline.autoSubtitles')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1 !rounded-md px-2 text-xs !font-normal whitespace-nowrap"
          onClick={() => void importSubtitles()}
          title={t('timeline.importSubtitlesHint')}
        >
          <Icon name="download" size={13} />
          {t('timeline.importSubtitles')}
        </Button>
        <span className="mx-1 h-4 w-px bg-divider" />
        <IconButton
          label={t('timeline.undoHint', { key: undoShortcut })}
          onClick={undo}
          disabled={history.past.length === 0}
        >
          ↶
        </IconButton>
        <IconButton
          label={t('timeline.redoHint', { key: redoShortcut })}
          onClick={redo}
          disabled={history.future.length === 0}
        >
          ↷
        </IconButton>
        <IconButton
          label={t('timeline.copyClip')}
          onClick={() => useTimelineStore.getState().copySelection()}
          disabled={selectedIds.length === 0}
        >
          <Icon name="copy" size={13} />
        </IconButton>
        <IconButton
          label={t('timeline.pasteClip')}
          onClick={() =>
            useTimelineStore
              .getState()
              .pasteClipboard(useTimelineStore.getState().playheadMs)
          }
        >
          <Icon name="paperclip" size={13} />
        </IconButton>
        <span className="mx-1 h-4 w-px bg-divider" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`gap-1 !rounded-md px-2 text-xs !font-normal whitespace-nowrap ${ snap ? '!bg-surface-hover !text-fg' : '' }`}
          onClick={toggleSnap}
        >
          <Icon name="target" size={13} />
          {t('timeline.snap')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`gap-1 !rounded-md px-2 text-xs !font-normal whitespace-nowrap ${ magnet ? '!bg-surface-hover !text-fg' : '' }`}
          onClick={toggleMagnet}
        >
          <Icon name="magnet" size={13} />
          {t('timeline.magnet')}
        </Button>
        <span className="flex-1" />
        <IconButton
          label={t('timeline.zoomOut')}
          onClick={() => zoomAt(zoom / 1.6, width / 2)}
          disabled={zoom <= 0.5}
        >
          −
        </IconButton>
        <span className="min-w-9 text-center text-[11px] text-fg-subtle">
          {Math.round(zoom * 100)}%
        </span>
        <IconButton
          label={t('timeline.zoomIn')}
          onClick={() => zoomAt(zoom * 1.6, width / 2)}
          disabled={zoom >= 4}
        >
          ＋
        </IconButton>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          className="w-[176px] shrink-0 overflow-hidden border-r border-divider"
          ref={headsRef}
        >
          <div className="flex h-7 items-center justify-between gap-1 bg-surface-hover/35 px-2">
            <span className="text-[10px] text-fg-subtle">{t('timeline.tracksLabel')}</span>
            <IconButton
              ref={addTrackRef}
              label={t('timeline.addTrack')}
              onClick={() => setAddTrackOpen((value) => !value)}
            >
              <Icon name="plus" size={12} />
            </IconButton>
          </div>
          <Popover
            open={addTrackOpen}
            onClose={() => setAddTrackOpen(false)}
            anchorRef={addTrackRef}
            placement="bottom"
            align="start"
            width={176}
            ariaLabel={t('timeline.addTrack')}
          >
            <div className="flex flex-col gap-1 p-1">
              {(['video', 'audio', 'subtitle'] as const).map((kind) => (
                <Button
                  key={kind}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full !justify-start !gap-2 !font-normal"
                  onClick={() => addNewTrack(kind)}
                >
                  <Icon
                    name={kind === 'video' ? 'video' : kind === 'audio' ? 'audio' : 'text'}
                    size={14}
                  />
                  {kind === 'video'
                    ? t('timeline.addVideoTrack')
                    : kind === 'audio'
                      ? t('timeline.addAudioTrack')
                      : t('timeline.addSubtitleTrack')}
                </Button>
              ))}
            </div>
          </Popover>
          {doc.tracks.map((track, index) => {
            const isAudio = track.kind === 'audio'
            const toggleActive = isAudio ? track.muted : track.visible
            const toggleTitle = isAudio
              ? toggleActive
                ? t('timeline.unmuteTrack')
                : t('timeline.muteTrack')
              : toggleActive
                ? t('timeline.hideTrack')
                : t('timeline.showTrack')
            const dimmed = isAudio ? track.muted : !track.visible
            return (
              <div
                key={track.id}
                className={`flex items-center justify-between gap-1 px-2 ${
                  index % 2 === 1 ? 'bg-surface-hover/45' : 'bg-surface'
                } ${
                  track.id === mainId
                    ? 'shadow-[inset_2px_0_0_var(--pick-bar)]'
                    : ''
                }`}
                style={{ height: trackHeight(track) }}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={`inline-flex h-4 w-4 items-center justify-center rounded-md bg-surface-hover text-[10px] font-bold ${KIND_TONE[track.kind]}`}
                  >
                    {KIND_LETTER[track.kind]}
                  </span>
                  {editingTrackId === track.id ? (
                    <Input
                      autoFocus
                      className="min-w-0 flex-1 !px-1 !text-[11px]"
                      value={trackNameDraft}
                      onChange={(event) => setTrackNameDraft(event.target.value)}
                      onBlur={() => commitTrackName(track.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          commitTrackName(track.id)
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          setEditingTrackId(null)
                        }
                      }}
                    />
                  ) : (
                    <span
                      className={`truncate text-[11px] ${
                        dimmed ? 'text-fg-subtle opacity-70' : 'text-fg-muted'
                      }`}
                      title={track.name}
                      onDoubleClick={() => {
                        setEditingTrackId(track.id)
                        setTrackNameDraft(track.name)
                      }}
                    >
                      {track.name}
                    </span>
                  )}
                  {track.id === mainId ? (
                    <span className="whitespace-nowrap rounded-[3px] bg-surface-hover px-1 py-px text-[10px] text-fg-subtle">
                      {t('timeline.mainTrack')}
                    </span>
                  ) : null}
                </div>
                <div className="flex shrink-0 gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={`h-[18px] w-[18px] !rounded-md text-[10px] !font-normal hover:!text-fg ${
                      toggleActive ? '!text-fg-muted' : '!text-fg-subtle'
                    }`}
                    title={toggleTitle}
                    aria-label={toggleTitle}
                    onClick={() =>
                      dispatch({
                        op: 'setTrackFlag',
                        trackId: track.id,
                        flag: isAudio ? 'muted' : 'visible',
                        value: !toggleActive
                      })
                    }
                  >
                    <Icon
                      name={
                        isAudio
                          ? toggleActive
                            ? 'volume-mute'
                            : 'volume'
                          : toggleActive
                            ? 'eye'
                            : 'eye-off'
                      }
                      size={12}
                    />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={`h-[18px] w-[18px] !rounded-md text-[10px] !font-normal ${
                      track.locked
                        ? '!text-warning hover:!text-warning'
                        : '!text-fg-subtle hover:!text-fg'
                    }`}
                    title={
                      track.locked
                        ? t('timeline.unlockTrack')
                        : t('timeline.lockTrack')
                    }
                    aria-label={
                      track.locked
                        ? t('timeline.unlockTrack')
                        : t('timeline.lockTrack')
                    }
                    onClick={() =>
                      dispatch({
                        op: 'setTrackFlag',
                        trackId: track.id,
                        flag: 'locked',
                        value: !track.locked
                      })
                    }
                  >
                    <Icon
                      name={track.locked ? 'lock' : 'unlock'}
                      size={12}
                    />
                  </Button>
                  {track.id !== mainId && doc.tracks.length > 1 ? (
                    <IconButton
                      variant="ghost"
                      label={t('timeline.deleteTrack')}
                      onClick={() => removeTrack(track)}
                    >
                      <Icon name="trash" size={12} />
                    </IconButton>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>

        <div
          className="min-w-0 flex-1 overflow-auto"
          ref={scrollRef}
          onWheel={onWheel}
          onScroll={() => {
            if (headsRef.current && scrollRef.current) {
              headsRef.current.scrollTop = scrollRef.current.scrollTop
            }
          }}
        >
          <div
            className="relative min-h-full"
            style={{ width: Math.max(width, totalMs * pxPerMs) }}
          >
            <div
              className="relative h-7 cursor-ew-resize bg-surface-hover/35"
              onPointerDown={seekRuler}
            >
              {ticks.map((tick) => (
                <span
                  key={tick.ms}
                  className="pointer-events-none absolute top-0 flex h-full items-center whitespace-nowrap border-l border-divider pl-1 text-[10px] text-fg-subtle [transform:translateX(-0.5px)]"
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
                  className={`absolute bottom-0 z-[3] h-3 max-w-24 gap-0.5 overflow-hidden whitespace-nowrap text-left text-[10px] leading-none !font-normal [transform:translateX(-3px)] hover:!bg-transparent ${
                    marker.durationMs
                      ? '!justify-start !rounded-[2px] px-0.5 !text-fg'
                      : '!justify-start !rounded-none'
                  }`}
                  style={{
                    left: marker.atMs * pxPerMs,
                    width:
                      marker.durationMs !== undefined
                        ? Math.max(10, marker.durationMs * pxPerMs)
                        : undefined,
                    backgroundColor:
                      marker.durationMs !== undefined && marker.color
                        ? `${marker.color}33`
                        : undefined
                  }}
                  title={`${marker.label} · ${formatTimecode(marker.atMs, fps)}`}
                  onPointerDown={(event) => {
                    event.stopPropagation()
                    setPlayhead(marker.atMs)
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-pick-bar [transform:rotate(45deg)]"
                    style={
                      marker.color ? { background: marker.color } : undefined
                    }
                  />
                  <span className="truncate">{marker.label}</span>
                </Button>
              ))}
            </div>

            <div
              className="relative touch-none"
              ref={lanesRef}
              onPointerDown={handleLanesPointerDown}
              onPointerMove={handleLanesPointerMove}
              onPointerUp={handleLanesPointerUp}
              onPointerCancel={handleLanesPointerCancel}
            >
              {doc.tracks.map((track, index) => {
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
                    className={`relative ${
                      index % 2 === 1 ? 'bg-surface-hover/45' : ''
                    }`}
                    style={{ height: trackHeight(track) }}
                    onDragOver={(event) => {
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'copy'
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      const raw = event.dataTransfer.getData(
                        'application/x-cinelab-asset'
                      )
                      let asset: PoolAsset | null = null
                      try {
                        asset = JSON.parse(raw) as PoolAsset
                      } catch {
                        asset = null
                      }
                      if (!asset?.path || track.locked) return
                      const rect = event.currentTarget.getBoundingClientRect()
                      const atMs = Math.max(
                        0,
                        (event.clientX - rect.left) / pxPerMs
                      )
                      dispatch({
                        op: 'addClipsInSequence',
                        clips: [assetToClip(asset, track.id, 0)],
                        trackId: track.id,
                        atMs,
                        mode: 'insert'
                      })
                    }}
                  >
                    {(timelineIndex?.clipsByTrack.get(track.id) ?? []).map((clip) => {
                      const active = drag?.clipId === clip.id
                      if (active && preview && preview.trackId !== track.id)
                        return null
                      const startMs =
                        active && preview ? preview.startMs : clip.startMs
                      const durationMs =
                        active && preview ? preview.durationMs : clip.durationMs
                      const issue = referenceIssues[clip.id]
                      return (
                        <div
                          key={clip.id}
                          className={clipClass(
                            clip,
                            isSelected(clip.id),
                            issue,
                            undefined,
                            track.locked,
                            dimmed
                          )}
                          style={{
                            left: startMs * pxPerMs,
                            width: Math.max(2, durationMs * pxPerMs)
                          }}
                          onPointerDown={(event) =>
                            handleClipPointerDown(event, clip)
                          }
                        >
                          <span
                            className={`${CLIP_LABEL} ${
                              isSelected(clip.id)
                                ? 'text-fg'
                                : 'text-fg-muted'
                            }`}
                          >
                            {clip.kind === 'text'
                              ? clip.text?.content || clip.name
                              : clip.name}
                          </span>
                          {issue?.missing ? (
                            <span className={`${CLIP_BADGE} border-dashed`}>
                              {t('timeline.assetMissing')}
                            </span>
                          ) : issue?.updateAvailable ? (
                            <span className={CLIP_BADGE}>
                              {t('timeline.updateAvailable')}
                            </span>
                          ) : null}
                          {clip.speed !== 1 ? (
                            <span className={`${CLIP_META} left-1.5`}>
                              {clip.speed}×
                            </span>
                          ) : null}
                          {clip.transitionIn ? (
                            <span className={`${CLIP_META} right-1.5`}>
                              {{
                                fade: t('timeline.transitionFade'),
                                'dip-black': t('timeline.transitionDipBlack'),
                                'wipe-left': t('timeline.transitionWipe'),
                                'wipe-right': t('timeline.transitionWipe'),
                                'slide-left': t('timeline.transitionSlide'),
                                'slide-right': t('timeline.transitionSlide'),
                                'zoom-in': t('timeline.transitionZoom')
                              }[clip.transitionIn.type] ??
                                t('timeline.transitionFallback')}
                            </span>
                          ) : null}
                          <ClipMedia
                            clip={clip}
                            widthPx={Math.max(2, durationMs * pxPerMs)}
                          />
                          {!track.locked ? (
                            <>
                              <div
                                className={`absolute inset-y-0 left-0 z-[3] w-1.5 cursor-ew-resize ${
                                  isSelected(clip.id)
                                    ? 'bg-border-selected opacity-30'
                                    : ''
                                }`}
                                onPointerDown={(event) =>
                                  beginDrag(event, clip, 'trim-start')
                                }
                              />
                              <div
                                className={`absolute inset-y-0 right-0 z-[3] w-1.5 cursor-ew-resize ${
                                  isSelected(clip.id)
                                    ? 'bg-border-selected opacity-30'
                                    : ''
                                }`}
                                onPointerDown={(event) =>
                                  beginDrag(event, clip, 'trim-end')
                                }
                              />
                            </>
                          ) : null}
                        </div>
                      )
                    })}
                    {ghost && preview ? (
                      <div
                        className={clipClass(ghost, false, undefined, true)}
                        style={{
                          left: preview.startMs * pxPerMs,
                          width: Math.max(2, preview.durationMs * pxPerMs)
                        }}
                      >
                        <span className={`${CLIP_LABEL} text-fg-muted`}>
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
                            className={clipClass(groupClip, false, undefined, true)}
                            style={{
                              left: item.startMs * pxPerMs,
                              width: Math.max(2, item.durationMs * pxPerMs)
                            }}
                          >
                            <span className={`${CLIP_LABEL} text-fg-muted`}>
                              {groupClip.name}
                            </span>
                          </div>
                        )
                      })}
                  </div>
                )
              })}
            </div>

            {marquee ? (
              <div
                className="pointer-events-none absolute z-[4] rounded-md border border-border-selected bg-accent/10"
                style={{
                  left: Math.min(marquee.startX, marquee.x),
                  top: Math.min(marquee.startY, marquee.y),
                  width: Math.abs(marquee.x - marquee.startX),
                  height: Math.abs(marquee.y - marquee.startY)
                }}
              />
            ) : null}
            <TimelinePlayhead pxPerMs={pxPerMs} scrollRef={scrollRef} />
          </div>
        </div>
      </div>
    </section>
  )
}
