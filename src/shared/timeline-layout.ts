import { clipEnd, type TimelineClip, type TimelineDoc } from './timeline-schema'

/** 空时间线默认显示的时间跨度 */
export const EMPTY_VIEW_SPAN_MS = 30_000
/** 主刻度之间至少这么多像素 */
const MIN_MAJOR_PX = 80

export interface VisibleRange {
  startMs: number
  endMs: number
}

export interface RulerSteps {
  majorMs: number
  minorMs: number
  /** 主刻度是否落在帧上 */
  frameLevel: boolean
}

const STEP_CANDIDATES = [
  1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000,
  60_000, 120_000, 300_000, 600_000
]

/** 按当前像素密度选择刻度间隔 */
export function rulerSteps(pxPerMsValue: number, fps = 30): RulerSteps {
  const frameMs = 1000 / Math.max(fps, 1)
  const minMajorMs = MIN_MAJOR_PX / Math.max(pxPerMsValue, 1e-6)
  if (minMajorMs <= frameMs) {
    return { majorMs: frameMs, minorMs: frameMs / 5, frameLevel: true }
  }
  const majorMs =
    STEP_CANDIDATES.find((candidate) => candidate >= minMajorMs) ??
    STEP_CANDIDATES[STEP_CANDIDATES.length - 1]
  return {
    majorMs,
    minorMs: majorMs >= 1000 ? majorMs / 5 : majorMs / 2,
    frameLevel: majorMs <= frameMs + 0.001
  }
}

function pad(value: number): string {
  return String(Math.floor(value)).padStart(2, '0')
}

/** 00:05 / 01:30 / 01:02:30；帧级时带上帧号 00:05:12 */
export function formatTimecode(ms: number, fps = 30, withFrames = false): string {
  const total = Math.max(0, Math.round(ms))
  const totalSeconds = Math.floor(total / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (withFrames) {
    const frame = Math.floor(((total % 1000) / 1000) * fps)
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frame)}`
  }
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  return `${pad(minutes)}:${pad(seconds)}`
}

/** 时间线总时长（毫秒） */
export function docDurationMs(doc: TimelineDoc): number {
  return doc.clips.reduce((max, clip) => Math.max(max, clipEnd(clip)), 0)
}
