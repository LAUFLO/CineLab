import type { SceneDraft } from './scene-draft'

export interface DepthStats {
  width: number
  height: number
  /** 地平线在画面中的纵向位置，0 = 顶部，1 = 底部 */
  horizonY?: number
  /** 地面区域开始的位置，0 = 顶部，1 = 底部 */
  groundY?: number
  /** 深度中位数（米），用于粗略尺度 */
  medianDepth?: number
}

export interface CalibratedScene {
  camera: {
    heightM: number
    pitchDeg: number
    fovDeg: number
  }
  /** 相对尺度；1 表示按默认世界尺寸 */
  scale: number
  confidence: 'high' | 'medium' | 'low'
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * 从灰度深度图原始像素统计地平线与中位深度。
 * 深度图近亮远暗：行均值梯度最大处视为地平线；中心区域亮度映射为经验米制中位深度。
 */
export function depthStatsFromGray(
  gray: Uint8Array,
  width: number,
  height: number
): DepthStats | null {
  if (width <= 0 || height <= 0 || gray.length < width * height) return null
  const rowMean: number[] = []
  for (let y = 0; y < height; y += 1) {
    let sum = 0
    for (let x = 0; x < width; x += 1) sum += gray[y * width + x]!
    rowMean.push(sum / width)
  }
  const min = Math.min(...rowMean)
  const max = Math.max(...rowMean)
  if (max - min < 6) return null

  let horizonRow = 0
  let bestGrad = -1
  for (let y = 1; y < height; y += 1) {
    const grad = Math.abs(rowMean[y]! - rowMean[y - 1]!)
    if (grad > bestGrad) {
      bestGrad = grad
      horizonRow = y
    }
  }
  const horizonY = clamp(horizonRow / height, 0, 1)

  let centerSum = 0
  let centerCount = 0
  const x0 = Math.floor(width * 0.25)
  const x1 = Math.ceil(width * 0.75)
  const y0 = Math.floor(height * 0.3)
  const y1 = Math.ceil(height * 0.7)
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      centerSum += gray[y * width + x]!
      centerCount += 1
    }
  }
  if (centerCount === 0) return null
  const centerBrightness = centerSum / centerCount / 255
  const medianDepth = 2 + centerBrightness * 12

  return {
    width,
    height,
    horizonY,
    groundY: Math.min(1, horizonY + 0.05),
    medianDepth: Number(medianDepth.toFixed(2))
  }
}

export function calibrateScene(
  draft: SceneDraft,
  depth: DepthStats
): CalibratedScene {
  const fovDeg = clamp(draft.camera.fovHintDeg ?? 50, 20, 90)

  const horizonY =
    draft.camera.horizonY ??
    depth.horizonY ??
    (draft.camera.heightHint === 'high' ? 0.35 : 0.45)

  const heightM =
    draft.camera.heightHint === 'floor'
      ? 0.4
      : draft.camera.heightHint === 'high'
        ? 2.4
        : 1.6

  const pitchDeg = clamp((0.5 - horizonY) * 60, -30, 30)

  const medianDepth =
    typeof depth.medianDepth === 'number' && depth.medianDepth > 0
      ? depth.medianDepth
      : null
  const scale = medianDepth
    ? clamp(5 / medianDepth, 0.3, 3)
    : 1

  const confidence =
    draft.camera.horizonY !== undefined &&
    draft.camera.fovHintDeg !== undefined
      ? 'high'
      : depth.horizonY !== undefined
        ? 'medium'
        : 'low'

  return {
    camera: { heightM, pitchDeg, fovDeg },
    scale,
    confidence
  }
}
