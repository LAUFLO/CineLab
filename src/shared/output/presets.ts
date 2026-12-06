import type { ImageOutputContract, PixelRules, RatioSizePreset } from './types'

const SEEDREAM_RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9']

const seedreamTierMap: Record<string, Record<string, [number, number]>> = {
  '1K': {
    '1:1': [1024, 1024],
    '4:3': [1152, 864],
    '3:4': [864, 1152],
    '16:9': [1424, 800],
    '9:16': [800, 1424],
    '3:2': [1248, 832],
    '2:3': [832, 1248],
    '21:9': [1568, 672]
  },
  '1.5K': {
    '1:1': [1536, 1536],
    '4:3': [1792, 1344],
    '3:4': [1344, 1792],
    '16:9': [2048, 1152],
    '9:16': [1152, 2048],
    '3:2': [1872, 1248],
    '2:3': [1248, 1872],
    '21:9': [2352, 1008]
  },
  '2K': {
    '1:1': [2048, 2048],
    '4:3': [2368, 1776],
    '3:4': [1776, 2368],
    '16:9': [2816, 1584],
    '9:16': [1584, 2816],
    '3:2': [2496, 1664],
    '2:3': [1664, 2496],
    '21:9': [3136, 1344]
  }
}

export function seedreamPresets(): RatioSizePreset[] {
  return Object.entries(seedreamTierMap).flatMap(([tier, ratios]) =>
    Object.entries(ratios).map(([ratio, [width, height]]) => ({
      tier,
      ratio,
      width,
      height
    }))
  )
}

export const SEEDREAM_PIXEL_RULES: PixelRules = {
  minArea: 921600,
  maxArea: 8294400,
  minEdge: 256,
  maxEdge: 6000,
  minAspect: 1 / 16,
  maxAspect: 16
}

export function seedreamOutputContract(
  tiers: string[] = ['1K', '1.5K', '2K']
): ImageOutputContract {
  return {
    strategy: 'ratio-size-map',
    wire: { size: 'size' },
    ratios: SEEDREAM_RATIOS,
    resolutions: tiers,
    presets: seedreamPresets().filter((preset) => !preset.tier || tiers.includes(preset.tier)),
    allowCustomSize: true,
    pixel: SEEDREAM_PIXEL_RULES,
    fallback: 'error',
    confidence: 'inferred'
  }
}

export const GPT_IMAGE_PIXEL_RULES: PixelRules = {
  minArea: 655360,
  maxArea: 8294400,
  minEdge: 256,
  maxEdge: 3840,
  step: 16,
  minAspect: 1 / 3,
  maxAspect: 3
}

export function gptImageOutputContract(): ImageOutputContract {
  return {
    strategy: 'native-size',
    wire: { size: 'size' },
    ratios: ['1:1', '3:2', '2:3', '16:9', '9:16'],
    sizes: ['1024x1024', '1536x1024', '1024x1536', '2048x1152', '1152x2048'],
    allowCustomSize: true,
    pixel: GPT_IMAGE_PIXEL_RULES,
    fallback: 'nearest',
    confidence: 'inferred'
  }
}

export const GEMINI_IMAGE_RATIOS = [
  '1:1',
  '1:4',
  '1:8',
  '2:3',
  '3:2',
  '3:4',
  '4:1',
  '4:3',
  '4:5',
  '5:4',
  '8:1',
  '9:16',
  '16:9',
  '21:9'
]

export function geminiImageOutputContract(): ImageOutputContract {
  return {
    strategy: 'ratio+resolution',
    wire: { ratio: 'image_config.aspect_ratio', resolution: 'image_config.image_size' },
    ratios: GEMINI_IMAGE_RATIOS,
    resolutions: ['1K', '2K', '4K'],
    fallback: 'nearest',
    confidence: 'inferred'
  }
}

export const FLUX_PIXEL_RULES: PixelRules = {
  minArea: 65536,
  maxArea: 4194304,
  minEdge: 64,
  maxEdge: 2048,
  step: 16,
  minAspect: 1 / 8,
  maxAspect: 8
}

export function fluxOutputContract(): ImageOutputContract {
  return {
    strategy: 'width-height',
    wire: { width: 'width', height: 'height' },
    ratios: ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'],
    allowCustomSize: true,
    pixel: FLUX_PIXEL_RULES,
    fallback: 'nearest',
    confidence: 'inferred'
  }
}
