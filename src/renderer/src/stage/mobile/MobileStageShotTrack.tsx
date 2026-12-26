import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import { buildProgramTimeline } from '@shared/stage-program'
import { STAGE_LIMITS } from '@shared/stage-schema'
import { Icon } from '../../components/Icon'
import { useStageStore } from '../stageStore'
import {
  clampStageShotDuration,
  formatStageTime,
  reorderStageEntries,
  stageProgramEntries
} from './mobile-stage-utils'

const MIN_SHOT_MS = 100
const LONG_PRESS_MS = 380
const MOVE_THRESHOLD = 6
const MIN_PX_PER_SEC = 28

interface ClipPress {
  index: number
  startX: number
  startScroll: number
  timer: number | null
  moved: boolean
  longPressed: boolean
}

interface DragState {
  index: number
  insertIndex: number
  dropX: number
}

interface TrimState {
  index: number
  side: 'start' | 'end'
  originalMs: number
  previewMs: number
}

function clampRatio(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/**
 * 移动端成片镜头轨（方案 §4.5/§6.6）：
 * - 轻点片段选中镜头；点标尺/轨道空白跳转播放头（并切到整片播放）；
 * - 长按片段 380ms 后左右拖动重排成片顺序（短滑为手动横滑轨道）；
 * - 选中片段两端把手拖动调整镜头时长（松手一次性提交 setShotDuration，等比缩放关键帧/路径）。
 * 轨道按容器宽度自适应缩放（短成片占满宽度，长成片最小 28px/s 横向滚动）。
 */
export function MobileStageShotTrack() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const playbackScope = useStageStore((state) => state.playbackScope)
  const playbackMs = useStageStore((state) => state.playbackMs)
  const programMs = useStageStore((state) => state.programMs)
  const playing = useStageStore((state) => state.playing)
  const selectShot = useStageStore((state) => state.selectShot)
  const setShotDuration = useStageStore((state) => state.setShotDuration)
  const seekProgram = useStageStore((state) => state.seekProgram)
  const pause = useStageStore((state) => state.pause)
  const setPlaybackScope = useStageStore((state) => state.setPlaybackScope)

  const [containerWidth, setContainerWidth] = useState(0)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [trim, setTrim] = useState<TrimState | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const pressRef = useRef<ClipPress | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const trimRef = useRef<TrimState | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  const timeline = useMemo(
    () =>
      doc ? buildProgramTimeline(doc) : { segments: [], durationMs: 0 },
    [doc]
  )
  const entries = useMemo(() => (doc ? stageProgramEntries(doc) : []), [doc])
  const totalMs = timeline.durationMs

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const update = (): void => setContainerWidth(el.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    return () => {
      cleanupRef.current?.()
      if (pressRef.current?.timer) {
        window.clearTimeout(pressRef.current.timer)
      }
    }
  }, [])

  // 拖动把手时用预览时长参与总时长/轨道宽度计算
  const previewDeltaMs =
    trim && trim.previewMs !== trim.originalMs
      ? trim.previewMs - trim.originalMs
      : 0
  const displayTotalMs = Math.max(1, totalMs + previewDeltaMs)
  const trackPaddingPx = 8
  const trackGapPx = Math.max(0, entries.length - 1) * 4
  const availableForClips = Math.max(0, containerWidth - trackPaddingPx - trackGapPx)
  const pxPerMs =
    totalMs > 0
      ? Math.max(
          containerWidth > 0 ? availableForClips / displayTotalMs : 0,
          MIN_PX_PER_SEC / 1000
        )
      : MIN_PX_PER_SEC / 1000
  const contentWidth = Math.max(
    containerWidth,
    Math.ceil(displayTotalMs * pxPerMs + trackPaddingPx + trackGapPx)
  )
  const pxPerSec = pxPerMs * 1000

  const stepCandidates = [0.5, 1, 2, 5, 10, 15, 30, 60]
  const stepSec =
    stepCandidates.find((candidate) => candidate * pxPerSec >= 46) ?? 60
  const totalSec = displayTotalMs / 1000
  const ticks: number[] = []
  for (let sec = 0; sec <= totalSec + 1e-6; sec += stepSec) {
    ticks.push(sec)
  }

  const programPlayhead =
    playbackScope === 'program'
      ? programMs
      : (() => {
          const segment = timeline.segments.find(
            (item) => item.shotId === selectedShotId
          )
          return segment
            ? Math.min(segment.endMs, segment.startMs + playbackMs)
            : 0
        })()

  const durationOf = (index: number, shotId: string): number => {
    if (trim && trim.index === index) return trim.previewMs
    const shot = doc?.shots.find((item) => item.id === shotId)
    return shot?.durationMs ?? 5000
  }

  const insertIndexAt = (clientX: number): number => {
    const root = contentRef.current
    if (!root) return 0
    const clipEls = [
      ...root.querySelectorAll<HTMLElement>('[data-shot-clip-index]')
    ]
    let index = 0
    for (const el of clipEls) {
      const rect = el.getBoundingClientRect()
      if (clientX > rect.left + rect.width / 2) index += 1
    }
    return index
  }

  const dropXAt = (insertIndex: number): number => {
    const root = contentRef.current
    if (!root) return 0
    const contentLeft = root.getBoundingClientRect().left
    const clipEls = [
      ...root.querySelectorAll<HTMLElement>('[data-shot-clip-index]')
    ]
    if (clipEls.length === 0) return 0
    if (insertIndex <= 0) {
      return clipEls[0].getBoundingClientRect().left - contentLeft - 2
    }
    if (insertIndex >= clipEls.length) {
      const last = clipEls[clipEls.length - 1].getBoundingClientRect()
      return last.right - contentLeft + 2
    }
    const target = clipEls[insertIndex].getBoundingClientRect()
    return target.left - contentLeft - 2
  }

  const cleanupWindowListeners = (): void => {
    cleanupRef.current?.()
    cleanupRef.current = null
  }

  const startClipPress = (
    event: ReactPointerEvent<HTMLDivElement>,
    index: number
  ): void => {
    if (event.button !== 0) return
    event.stopPropagation()
    const entry = entries[index]
    const shot = doc?.shots.find((item) => item.id === entry?.shotId)
    if (!entry || !shot) return
    cleanupWindowListeners()
    const scroll = scrollRef.current
    const press: ClipPress = {
      index,
      startX: event.clientX,
      startScroll: scroll?.scrollLeft ?? 0,
      timer: null,
      moved: false,
      longPressed: false
    }
    pressRef.current = press

    const activate = (): void => {
      press.timer = null
      press.longPressed = true
      const insertIndex = insertIndexAt(press.startX)
      const dropX = dropXAt(insertIndex)
      const next: DragState = { index, insertIndex, dropX }
      dragRef.current = next
      setDrag(next)
      selectShot(shot.id)
    }
    press.timer = window.setTimeout(activate, LONG_PRESS_MS)

    const onMove = (moveEvent: PointerEvent): void => {
      const dx = moveEvent.clientX - press.startX
      if (!press.longPressed) {
        if (Math.abs(dx) > MOVE_THRESHOLD) {
          if (press.timer) {
            window.clearTimeout(press.timer)
            press.timer = null
          }
          press.moved = true
          if (scroll) scroll.scrollLeft = press.startScroll - dx
        }
        return
      }
      const insertIndex = insertIndexAt(moveEvent.clientX)
      const next: DragState = {
        index,
        insertIndex,
        dropX: dropXAt(insertIndex)
      }
      dragRef.current = next
      setDrag(next)
    }

    const finish = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      cleanupRef.current = null
      if (press.timer) {
        window.clearTimeout(press.timer)
        press.timer = null
      }
      if (press.longPressed) {
        const current = dragRef.current
        if (current) {
          const to =
            current.insertIndex > current.index
              ? current.insertIndex - 1
              : current.insertIndex
          if (to !== current.index && to >= 0 && to < entries.length) {
            useStageStore.getState().applyCommands([
              {
                type: 'setProgram',
                program: {
                  version: 1,
                  entries: reorderStageEntries(entries, current.index, to)
                }
              }
            ])
          }
        }
        dragRef.current = null
        setDrag(null)
        pressRef.current = null
        return
      }
      if (!press.moved) {
        selectShot(shot.id)
      }
      pressRef.current = null
    }
    const onUp = (): void => finish()
    const onCancel = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      cleanupRef.current = null
      if (press.timer) window.clearTimeout(press.timer)
      dragRef.current = null
      setDrag(null)
      pressRef.current = null
    }
    cleanupRef.current = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  const startTrim = (
    event: ReactPointerEvent<HTMLDivElement>,
    index: number,
    side: 'start' | 'end'
  ): void => {
    if (event.button !== 0) return
    event.stopPropagation()
    const entry = entries[index]
    const shot = doc?.shots.find((item) => item.id === entry?.shotId)
    if (!entry || !shot) return
    cleanupWindowListeners()
    selectShot(shot.id)
    const startX = event.clientX
    const originalMs = shot.durationMs
    const deltaPerPx = 1 / Math.max(pxPerMs, 0.0001)
    // 左手柄向左拉（dx<0）加长，右手柄向右拉（dx>0）加长
    const direction = side === 'end' ? 1 : -1
    const next: TrimState = {
      index,
      side,
      originalMs,
      previewMs: originalMs
    }
    trimRef.current = next
    setTrim(next)

    const onMove = (moveEvent: PointerEvent): void => {
      const current = trimRef.current
      if (!current) return
      const dx = moveEvent.clientX - startX
      const previewMs = clampStageShotDuration(
        current.originalMs + dx * direction * deltaPerPx,
        MIN_SHOT_MS,
        STAGE_LIMITS.maxDurationMs
      )
      const updated: TrimState = { ...current, previewMs }
      trimRef.current = updated
      setTrim(updated)
    }
    const finish = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      cleanupRef.current = null
      const current = trimRef.current
      trimRef.current = null
      setTrim(null)
      if (current && current.previewMs !== current.originalMs) {
        useStageStore.getState().setShotDuration(current.previewMs)
      }
    }
    const onUp = (): void => finish()
    const onCancel = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      cleanupRef.current = null
      trimRef.current = null
      setTrim(null)
    }
    cleanupRef.current = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  const seekFromPointer = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    const root = contentRef.current
    if (!root || totalMs <= 0) return
    const rect = root.getBoundingClientRect()
    const clipSpan = Math.max(1, totalMs * pxPerMs)
    const ratio = clampRatio((event.clientX - rect.left - 4) / clipSpan)
    if (playing) pause()
    setPlaybackScope('program')
    seekProgram(ratio * totalMs)
  }

  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-medium text-fg-subtle">
          {t('mobile.shotTrack')}
        </span>
        <span className="min-w-0 flex-1 truncate text-[10px] text-fg-subtle">
          {t('mobile.shotTrackHint')}
        </span>
      </div>
      <div className="overflow-hidden rounded-md border border-border bg-surface-hover">
        <div
          ref={scrollRef}
          className="relative touch-pan-x overflow-x-auto overflow-y-hidden"
          style={{ scrollbarWidth: 'none' }}
        >
          <div
            ref={contentRef}
            className="relative select-none"
            style={{ width: contentWidth }}
          >
            <div
              className="relative h-6 touch-pan-x bg-surface-raised"
              onPointerDown={seekFromPointer}
              aria-label={t('timeline.programAria')}
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="pointer-events-none absolute top-0 bottom-0"
                  style={{ left: 4 + sec * pxPerSec }}
                >
                  <span className="absolute top-1 left-0 block h-2 w-px bg-border-strong" />
                  <span className="absolute bottom-0.5 left-1 text-[9px] leading-none whitespace-nowrap text-fg-subtle tabular-nums">
                    {Number.isInteger(stepSec)
                      ? `${Math.round(sec)}s`
                      : `${sec.toFixed(1)}s`}
                  </span>
                </div>
              ))}
            </div>

            <div
              className="relative flex min-h-[68px] touch-pan-x items-stretch gap-1 p-1"
              onPointerDown={seekFromPointer}
            >
              {entries.length === 0 ? (
                <span className="pointer-events-none flex h-[60px] w-full items-center justify-center px-2 text-center text-[10px] text-fg-subtle">
                  {t('timeline.programEmpty')}
                </span>
              ) : (
                entries.map((entry, index) => {
                  const item = doc?.shots.find(
                    (candidate) => candidate.id === entry.shotId
                  )
                  if (!item) return null
                  const selected = item.id === selectedShotId
                  const durationMs = durationOf(index, item.id)
                  const widthPx = Math.max(28, durationMs * pxPerMs)
                  const dragging = drag?.index === index
                  return (
                    <div
                      key={`${entry.shotId}-${index}`}
                      data-shot-clip-index={index}
                      data-shot-clip-selected={selected ? '1' : undefined}
                      className={`relative flex h-[60px] shrink-0 touch-none flex-col justify-between overflow-hidden rounded-md border p-1.5 ${
                        dragging
                          ? 'z-[2] border-accent bg-[var(--ctl-selected-bg)] opacity-80'
                          : selected
                            ? 'z-[1] border-accent bg-[var(--ctl-selected-bg)]'
                            : 'border-border bg-surface'
                      }`}
                      style={{ width: widthPx }}
                      onPointerDown={(event) => startClipPress(event, index)}
                    >
                      <span className="pointer-events-none flex min-w-0 items-center gap-1 text-[10px] font-semibold text-fg">
                        <Icon name="film" size={11} />
                        <span className="truncate">
                          {index + 1}. {item.name ?? item.id}
                        </span>
                      </span>
                      <span className="pointer-events-none flex items-center justify-between text-[9px] text-fg-subtle tabular-nums">
                        <span>{formatStageTime(durationMs)}</span>
                        {entry.front ? (
                          <span className="text-warning">F{entry.front}</span>
                        ) : null}
                      </span>
                      {selected && !dragging ? (
                        <>
                          <div
                            className="absolute top-0 bottom-0 left-0 z-[2] flex w-3 touch-none cursor-ew-resize items-center justify-center bg-[color-mix(in_srgb,var(--accent)_26%,transparent)]"
                            onPointerDown={(event) =>
                              startTrim(event, index, 'start')
                            }
                            role="presentation"
                            data-trim-handle="start"
                          >
                            <span className="block h-5 w-0.5 rounded-full bg-accent" />
                          </div>
                          <div
                            className="absolute top-0 right-0 bottom-0 z-[2] flex w-3 touch-none cursor-ew-resize items-center justify-center bg-[color-mix(in_srgb,var(--accent)_26%,transparent)]"
                            onPointerDown={(event) =>
                              startTrim(event, index, 'end')
                            }
                            role="presentation"
                            data-trim-handle="end"
                          >
                            <span className="block h-5 w-0.5 rounded-full bg-accent" />
                          </div>
                        </>
                      ) : null}
                    </div>
                  )
                })
              )}
              {drag ? (
                <span
                  className="pointer-events-none absolute top-1 bottom-1 z-[3] block w-0.5 rounded-full bg-accent"
                  style={{ left: drag.dropX }}
                />
              ) : null}
            </div>

            {totalMs > 0 ? (
              <span
                className="pointer-events-none absolute top-0 bottom-0 z-[3] block w-px bg-warning"
                style={{
                  left: 4 + clampRatio(programPlayhead / totalMs) * totalMs * pxPerMs
                }}
              />
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
