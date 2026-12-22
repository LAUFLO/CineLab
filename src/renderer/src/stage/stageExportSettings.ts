import type { StageExportInput, StageExportItems } from '@shared/ipc-contract'

export interface StageExportSettings {
  scope: NonNullable<StageExportInput['scope']>
  resolution: StageExportInput['resolution']
  fps: StageExportInput['fps']
  quality: NonNullable<StageExportInput['quality']>
  hardware: boolean
  useRange: boolean
  /** 秒；仅 useRange 时生效 */
  rangeStartSec: number
  rangeEndSec: number
  items: StageExportItems
  frameDensity: NonNullable<StageExportInput['frameDensity']>
}

export const STAGE_EXPORT_STORAGE_KEY = 'cinelab.stage.export.v1'

export const DEFAULT_STAGE_EXPORT_SETTINGS: StageExportSettings = {
  scope: 'program',
  resolution: '720p',
  fps: 24,
  quality: 'high',
  hardware: true,
  useRange: false,
  rangeStartSec: 0,
  rangeEndSec: 0,
  items: {
    previs: true,
    clips: true,
    frames: true,
    overview: false,
    shotList: true,
    script: false
  },
  frameDensity: 'three'
}

export function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

export function normalizeStageExportSettings(
  raw: unknown
): StageExportSettings {
  const value = (raw && typeof raw === 'object'
    ? raw
    : {}) as Partial<StageExportSettings>
  const items = (value.items && typeof value.items === 'object'
    ? value.items
    : {}) as Partial<StageExportItems>
  return {
    scope: value.scope === 'shot' ? 'shot' : 'program',
    resolution: value.resolution === '1080p' ? '1080p' : '720p',
    fps: value.fps === 30 ? 30 : 24,
    quality:
      value.quality === 'balanced' || value.quality === 'compact'
        ? value.quality
        : 'high',
    hardware: value.hardware !== false,
    useRange: value.useRange === true,
    rangeStartSec: clampNumber(value.rangeStartSec, 0, 0, 86400),
    rangeEndSec: clampNumber(value.rangeEndSec, 0, 0, 86400),
    items: {
      previs: true,
      clips: items.clips !== false,
      frames: items.frames !== false,
      overview: items.overview === true,
      shotList: items.shotList !== false,
      script: items.script === true
    },
    frameDensity:
      value.frameDensity === 'first-only' ? 'first-only' : 'three'
  }
}

export function loadStageExportSettings(): StageExportSettings {
  try {
    const raw = window.localStorage.getItem(STAGE_EXPORT_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_STAGE_EXPORT_SETTINGS }
    return normalizeStageExportSettings(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_STAGE_EXPORT_SETTINGS }
  }
}

export function saveStageExportSettings(settings: StageExportSettings): void {
  try {
    window.localStorage.setItem(
      STAGE_EXPORT_STORAGE_KEY,
      JSON.stringify(settings)
    )
  } catch {
    // 本地存储不可用时忽略持久化
  }
}
