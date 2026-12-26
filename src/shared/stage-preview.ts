import {
  stageAspectRatio,
  type DirectorStageDoc,
  type StageAspect,
  type StageShot
} from './stage-schema'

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

/** 截图到画布固定 720p 短边，按所选画幅输出（16:9→1280×720、21:9→1680×720、9:16→720×1280 等） */
export const STAGE_CAPTURE_RESOLUTION: StagePreviewResolution = '720p'

export function stageCaptureSize(aspect: StageAspect): StagePreviewSize {
  return stagePreviewSize(aspect, STAGE_CAPTURE_RESOLUTION)
}

/**
 * 解析截图应使用的画幅：跟随选中机位（未显式选中时取激活机位、首机位）；
 * 机位未单独设置 aspect 时回退到绑定镜头（仅当前选中镜头且属于该机位），最后回退 16:9。
 * 导演视角与机位视角共用（导演视角截取当前导演相机画面，但按选中机位画幅输出）。
 */
export function resolveStageCaptureAspect(
  doc: Pick<DirectorStageDoc, 'cameras' | 'shots' | 'activeCameraId'> | null | undefined,
  selectedCameraId: string | null | undefined,
  selectedShotId: string | null | undefined
): StageAspect | null {
  if (!doc) return null
  const cameras = doc.cameras
  const selected = selectedCameraId
    ? cameras.find((item) => item.id === selectedCameraId)
    : undefined
  const camera =
    selected ??
    cameras.find((item) => item.id === doc.activeCameraId) ??
    cameras[0]
  if (!camera) return null
  const shot = doc.shots.find(
    (item) => item.id === selectedShotId && item.cameraId === camera.id
  )
  return camera.aspect ?? shot?.aspect ?? '16:9'
}

