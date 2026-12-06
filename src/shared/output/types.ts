import type { ModelModeId } from '../model-modes'

/** 参数的语义角色；key 只是 wire 字段名，role 才决定它怎么被使用。 */
export type ParamRole =
  | 'ratio'
  | 'resolution'
  | 'size'
  | 'width'
  | 'height'
  | 'duration'
  | 'fps'
  | 'count'
  | 'seed'
  | 'quality'
  | 'format'
  | 'voice'
  | 'speed'
  | 'pitch'

export type OutputFallback = 'nearest' | 'prompt' | 'error' | 'fixed' | 'follow-input'

export interface PixelRules {
  minArea?: number
  maxArea?: number
  minEdge?: number
  maxEdge?: number
  step?: number
  minAspect?: number
  maxAspect?: number
}

export interface RatioSizePreset {
  tier?: string
  ratio: string
  width: number
  height: number
}

export interface OutputWire {
  /** 点路径，例如 `size` / `aspect_ratio` / `image_config.aspect_ratio` */
  ratio?: string
  size?: string
  resolution?: string
  width?: string
  height?: string
  duration?: string
  fps?: string
  voice?: string
  format?: string
  speed?: string
  pitch?: string
}

export type ImageOutputStrategy =
  | 'native-ratio'
  | 'native-size'
  | 'ratio+resolution'
  | 'ratio-size-map'
  | 'tier+prompt'
  | 'width-height'
  | 'fixed'
  | 'follow-input'
  | 'none'

export interface ImageOutputContract {
  strategy: ImageOutputStrategy
  wire?: OutputWire
  ratios?: string[]
  resolutions?: string[]
  sizes?: string[]
  allowCustomSize?: boolean
  pixel?: PixelRules
  presets?: RatioSizePreset[]
  byMode?: Partial<Record<ModelModeId, Partial<ImageOutputContract>>>
  fallback?: OutputFallback
  confidence?: 'declared' | 'inferred'
}

export type VideoOutputStrategy =
  | 'ratio+resolution+duration'
  | 'ratio+resolution'
  | 'fixed'
  | 'follow-input'
  | 'adaptive'
  | 'none'

export interface DurationResolutionRow {
  duration: number[]
  resolution: string[]
  ratios?: string[]
}

export interface VideoOutputContract {
  strategy: VideoOutputStrategy
  wire?: OutputWire
  ratios?: string[]
  resolutions?: string[]
  duration?: { min?: number; max?: number; step?: number; values?: number[] }
  fps?: number[]
  durationResolutionMap?: DurationResolutionRow[]
  forceByMode?: Partial<Record<ModelModeId, { ratio?: 'adaptive'; duration?: number; resolution?: string }>>
  fallback?: OutputFallback
  confidence?: 'declared' | 'inferred'
}

export type AudioOutputStrategy = 'voice+format' | 'music' | 'scene' | 'dubbing' | 'none'

export interface AudioOutputContract {
  strategy: AudioOutputStrategy
  wire?: OutputWire
  voices?: Array<{ id: string; label: string }>
  formats?: string[]
  sampleRates?: number[]
  speed?: { min?: number; max?: number; default?: number }
  pitch?: { min?: number; max?: number; default?: number }
  duration?: { min?: number; max?: number; values?: number[]; viaPrompt?: boolean }
  confidence?: 'declared' | 'inferred'
}

export type OutputContract = ImageOutputContract | VideoOutputContract | AudioOutputContract

export interface OutputIntent {
  ratio?: string
  resolution?: string
  size?: string
  width?: number
  height?: number
  duration?: number
  voice?: string
  format?: string
  speed?: number
  pitch?: number
  count?: number
}

export interface GenerationEffective {
  ratio?: string
  width?: number
  height?: number
  duration?: number
  precision: 'exact' | 'nearest' | 'prompt' | 'fixed' | 'follow-input' | 'adaptive'
}

export interface GenerationWarning {
  code: string
  message: string
  requested?: unknown
  effective?: unknown
}

export interface GenerationPlan {
  params: Record<string, unknown>
  promptSuffix?: string
  effective: GenerationEffective
  warnings: GenerationWarning[]
  strategy: string
  confidence: 'declared' | 'inferred' | 'unknown'
}
