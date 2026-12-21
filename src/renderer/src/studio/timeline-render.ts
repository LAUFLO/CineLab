import type { TimelineDoc } from '@shared/timeline-schema'
import { createPools, renderTimeline, waitForMedia } from './renderer'

interface TimelineRenderBridge {
  writeFrame(buffer: ArrayBuffer): Promise<void>
  reportProgress(frame: number): void
}

declare global {
  interface Window {
    __setTimeline?: (doc: TimelineDoc) => void
    __renderRange?: (startFrame: number, endFrame: number, fps: number) => Promise<void>
    timelineRenderBridge?: TimelineRenderBridge
  }
}

const canvas = document.createElement('canvas')
document.body.appendChild(canvas)
const pools = createPools()
let doc: TimelineDoc | null = null
let ctx: CanvasRenderingContext2D | null = null

window.__setTimeline = (value: TimelineDoc): void => {
  doc = value
  canvas.width = value.video.width
  canvas.height = value.video.height
  ctx = canvas.getContext('2d')
}

window.__renderRange = async (startFrame: number, endFrame: number, fps: number): Promise<void> => {
  if (!doc || !ctx) throw new Error('timeline not ready')
  const bridge = window.timelineRenderBridge
  if (!bridge) throw new Error('timeline render bridge missing')
  for (let frame = startFrame; frame < endFrame; frame += 1) {
    const timeMs = (frame * 1000) / fps
    renderTimeline({ ctx, doc, timeMs, pools })
    const waited = await waitForMedia(doc, timeMs, pools)
    if (waited) renderTimeline({ ctx, doc, timeMs, pools })
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.95)
    )
    if (!blob) throw new Error('渲染帧为空')
    const buffer = await blob.arrayBuffer()
    await bridge.writeFrame(buffer)
    bridge.reportProgress(frame)
  }
}
