import { stageAspectRatio, type StageAspect, type StageShot } from './stage-schema'

export type StagePreviewResolution = '720p' | '1080p'

export interface StagePreviewSize {
  width: number
  height: number
}

/** H.264 要求宽高为偶数 */
function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2)
}

/**
 * 按画幅计算导出尺寸：720p / 1080p 的短边固定为 720 / 1080，
 * 长边按画幅比例计算并取偶数。
 */
export function stagePreviewSize(
  aspect: StageAspect,
  resolution: StagePreviewResolution
): StagePreviewSize {
  const base = resolution === '1080p' ? 1080 : 720
  const ratio = stageAspectRatio(aspect)
  if (ratio >= 1) {
    return { width: even(base * ratio), height: base }
  }
  return { width: base, height: even(base / ratio) }
}

export function stagePreviewFrameCount(
  durationMs: number,
  fps: number
): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 1
  if (!Number.isFinite(fps) || fps <= 0) return 1
  return Math.max(1, Math.ceil((durationMs / 1000) * fps))
}

export function previewSizeForShot(
  shot: Pick<StageShot, 'aspect'>,
  resolution: StagePreviewResolution
): StagePreviewSize {
  return stagePreviewSize(shot.aspect, resolution)
}

