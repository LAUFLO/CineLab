import { useEffect, useRef, useState, type RefObject } from 'react'
import { docDurationMs } from '@shared/timeline-layout'
import { useTimelineStore } from '../stores/timeline'
import { TimelineCanvas } from './TimelineCanvas'
import { useTimelineAudio } from './useTimelineAudio'

/** 按预览容器实际显示尺寸（含 DPR）决定画布分辨率，避免 4K 文档在小预览框全量绘制 */
function usePreviewRenderScale(
  containerRef: RefObject<HTMLDivElement | null>,
  width: number | undefined,
  height: number | undefined
): number {
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const element = containerRef.current
    if (!element || !width || !height) return
    const update = (): void => {
      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const next = Math.min(
        1,
        Math.max(
          0.25,
          (rect.width * dpr) / width,
          (rect.height * dpr) / height
        )
      )
      setScale(Math.round(next * 100) / 100)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [containerRef, width, height])
  return scale
}

export function PreviewStage({ muted = false }: { muted?: boolean }) {
  const doc = useTimelineStore((state) => state.doc)
  const playheadMs = useTimelineStore((state) => state.playheadMs)
  const playing = useTimelineStore((state) => state.playing)
  const containerRef = useRef<HTMLDivElement>(null)
  const renderScale = usePreviewRenderScale(
    containerRef,
    doc?.video.width,
    doc?.video.height
  )

  useEffect(() => {
    if (!playing || !doc) return
    let last = performance.now()
    let frame = 0
    const total = Math.max(docDurationMs(doc), 1)

    const tick = (now: number): void => {
      const delta = now - last
      last = now
      const state = useTimelineStore.getState()
      const next = Math.min(total, state.playheadMs + delta)
      state.setPlayhead(next)
      if (next >= total) {
        state.pause()
        return
      }
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, doc])

  useTimelineAudio(doc, playing, () => useTimelineStore.getState().playheadMs, muted)

  if (!doc) return null

  return (
    <div ref={containerRef} className="relative h-full w-full">
      <TimelineCanvas
        doc={doc}
        timeMs={playheadMs}
        playing={playing}
        renderScale={renderScale}
        className="block h-full w-full"
      />
    </div>
  )
}
