import type { ModelDef } from '../provider-schema'
import { inferOutputContract } from './inference'
import type {
  AudioOutputContract,
  ImageOutputContract,
  OutputContract,
  OutputFallback,
  OutputWire,
  VideoOutputContract
} from './types'

export interface OutputContractIssue {
  code: string
  detail?: string
}

export interface OutputContractValidation {
  errors: OutputContractIssue[]
  warnings: OutputContractIssue[]
}

const IMAGE_STRATEGIES = new Set([
  'native-ratio',
  'native-size',
  'ratio+resolution',
  'ratio-size-map',
  'tier+prompt',
  'width-height',
  'fixed',
  'follow-input',
  'none'
])

const VIDEO_STRATEGIES = new Set([
  'ratio+resolution+duration',
  'ratio+resolution',
  'fixed',
  'follow-input',
  'adaptive',
  'none'
])

const AUDIO_STRATEGIES = new Set([
  'voice+format',
  'music',
  'scene',
  'dubbing',
  'none'
])

const FALLBACKS = new Set<OutputFallback>([
  'nearest',
  'prompt',
  'error',
  'fixed',
  'follow-input'
])

const RATIO_PATTERN = /^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/
const SPECIAL_RATIOS = new Set(['adaptive', 'auto'])

function push(
  list: OutputContractIssue[],
  code: string,
  detail?: string
): void {
  list.push({ code, ...(detail ? { detail } : {}) })
}

function validRatio(value: string): boolean {
  if (SPECIAL_RATIOS.has(value)) return true
  if (!RATIO_PATTERN.test(value)) return false
  const [left, right] = value.split(':').map(Number)
  return left > 0 && right > 0
}

function checkRatios(
  values: string[] | undefined,
  errors: OutputContractIssue[],
  path: string
): void {
  if (!values || values.length === 0) {
    push(errors, `${path}.ratiosMissing`)
    return
  }
  for (const value of values) {
    if (!validRatio(value)) {
      push(errors, `${path}.ratioInvalid`, value)
    }
  }
}

function checkStrings(
  values: string[] | undefined,
  errors: OutputContractIssue[],
  path: string
): void {
  if (!values || values.length === 0) {
    push(errors, `${path}.valuesMissing`)
    return
  }
  if (values.some((value) => !value.trim())) {
    push(errors, `${path}.valueEmpty`)
  }
}

function checkWire(
  wire: OutputWire | undefined,
  keys: Array<keyof OutputWire>,
  errors: OutputContractIssue[],
  path: string
): void {
  if (!wire) {
    push(errors, `${path}.wireMissing`)
    return
  }
  for (const key of keys) {
    if (!wire[key]?.trim()) {
      push(errors, `${path}.wireMissing`, key)
    }
  }
}

function checkPixel(
  contract: ImageOutputContract,
  errors: OutputContractIssue[],
  path: string
): void {
  const pixel = contract.pixel
  if (!pixel) return
  if (
    pixel.minArea !== undefined &&
    pixel.maxArea !== undefined &&
    pixel.minArea > pixel.maxArea
  ) {
    push(errors, `${path}.pixelAreaRange`)
  }
  if (
    pixel.minEdge !== undefined &&
    pixel.maxEdge !== undefined &&
    pixel.minEdge > pixel.maxEdge
  ) {
    push(errors, `${path}.pixelEdgeRange`)
  }
  if (pixel.step !== undefined && pixel.step <= 0) {
    push(errors, `${path}.pixelStep`)
  }
  if (
    pixel.minAspect !== undefined &&
    pixel.maxAspect !== undefined &&
    pixel.minAspect > pixel.maxAspect
  ) {
    push(errors, `${path}.pixelAspectRange`)
  }
}

function validateImage(
  contract: ImageOutputContract,
  errors: OutputContractIssue[],
  warnings: OutputContractIssue[],
  path: string
): void {
  if (!IMAGE_STRATEGIES.has(contract.strategy)) {
    push(errors, `${path}.strategyInvalid`, contract.strategy)
    return
  }
  if (contract.strategy === 'none') {
    push(warnings, `${path}.strategyNone`)
  }
  if (contract.fallback && !FALLBACKS.has(contract.fallback)) {
    push(errors, `${path}.fallbackInvalid`, contract.fallback)
  }

  switch (contract.strategy) {
    case 'native-ratio':
      checkRatios(contract.ratios, errors, path)
      checkWire(contract.wire, ['ratio'], errors, path)
      break
    case 'native-size':
      if (!contract.sizes?.length && !contract.resolutions?.length) {
        push(errors, `${path}.sizesMissing`)
      }
      checkWire(contract.wire, ['size'], errors, path)
      break
    case 'ratio+resolution':
      checkRatios(contract.ratios, errors, path)
      checkStrings(contract.resolutions, errors, path)
      checkWire(contract.wire, ['ratio', 'resolution'], errors, path)
      break
    case 'ratio-size-map':
      checkRatios(contract.ratios, errors, path)
      if (!contract.presets?.length) {
        push(warnings, `${path}.presetsMissing`)
      }
      checkWire(contract.wire, ['size'], errors, path)
      break
    case 'tier+prompt':
      checkStrings(contract.resolutions, errors, path)
      break
    case 'width-height':
      checkWire(contract.wire, ['width', 'height'], errors, path)
      break
    case 'fixed':
      if (!contract.presets?.length && !contract.sizes?.length) {
        push(warnings, `${path}.fixedValuesMissing`)
      }
      break
    case 'follow-input':
      break
  }

  for (const preset of contract.presets ?? []) {
    if (!validRatio(preset.ratio)) {
      push(errors, `${path}.presetRatioInvalid`, preset.ratio)
    }
    if (!Number.isInteger(preset.width) || preset.width <= 0) {
      push(errors, `${path}.presetWidthInvalid`, String(preset.width))
    }
    if (!Number.isInteger(preset.height) || preset.height <= 0) {
      push(errors, `${path}.presetHeightInvalid`, String(preset.height))
    }
    if (
      preset.tier &&
      contract.resolutions?.length &&
      !contract.resolutions.includes(preset.tier)
    ) {
      push(warnings, `${path}.presetTierUnknown`, preset.tier)
    }
  }

  checkPixel(contract, errors, path)

  for (const [mode, override] of Object.entries(contract.byMode ?? {})) {
    if (!override || typeof override !== 'object') {
      push(errors, `${path}.byModeInvalid`, mode)
      continue
    }
    const { byMode: _nested, ...base } = contract
    const merged: ImageOutputContract = { ...base, ...override }
    validateImage(merged, errors, warnings, `${path}.byMode.${mode}`)
  }
}

function validateVideo(
  contract: VideoOutputContract,
  errors: OutputContractIssue[],
  warnings: OutputContractIssue[],
  path: string
): void {
  if (!VIDEO_STRATEGIES.has(contract.strategy)) {
    push(errors, `${path}.strategyInvalid`, contract.strategy)
    return
  }
  if (contract.strategy === 'none') {
    push(warnings, `${path}.strategyNone`)
  }
  if (contract.fallback && !FALLBACKS.has(contract.fallback)) {
    push(errors, `${path}.fallbackInvalid`, contract.fallback)
  }

  switch (contract.strategy) {
    case 'ratio+resolution+duration':
      if (contract.ratios?.length) checkRatios(contract.ratios, errors, path)
      if (contract.resolutions?.length) {
        checkStrings(contract.resolutions, errors, path)
      }
      if (contract.ratios?.length && !contract.wire?.ratio?.trim()) {
        push(errors, `${path}.wireMissing`, 'ratio')
      }
      if (contract.resolutions?.length && !contract.wire?.resolution?.trim()) {
        push(errors, `${path}.wireMissing`, 'resolution')
      }
      if (!contract.wire?.duration?.trim()) {
        push(errors, `${path}.wireMissing`, 'duration')
      }
      break
    case 'ratio+resolution':
      if (contract.ratios?.length) checkRatios(contract.ratios, errors, path)
      if (contract.resolutions?.length) {
        checkStrings(contract.resolutions, errors, path)
      }
      if (contract.ratios?.length && !contract.wire?.ratio?.trim()) {
        push(errors, `${path}.wireMissing`, 'ratio')
      }
      if (contract.resolutions?.length && !contract.wire?.resolution?.trim()) {
        push(errors, `${path}.wireMissing`, 'resolution')
      }
      break
    case 'fixed':
      if (
        !contract.wire?.size &&
        !contract.wire?.resolution &&
        !contract.wire?.ratio
      ) {
        push(warnings, `${path}.fixedWireMissing`)
      }
      break
    case 'follow-input':
    case 'adaptive':
      break
  }

  const duration = contract.duration
  if (duration) {
    if (
      duration.min !== undefined &&
      duration.max !== undefined &&
      duration.min > duration.max
    ) {
      push(errors, `${path}.durationRange`)
    }
    if (duration.step !== undefined && duration.step <= 0) {
      push(errors, `${path}.durationStep`)
    }
    for (const value of duration.values ?? []) {
      if (!(value > 0)) {
        push(errors, `${path}.durationValue`, String(value))
      }
    }
  }

  for (const fps of contract.fps ?? []) {
    if (!(fps > 0)) push(errors, `${path}.fpsValue`, String(fps))
  }

  for (const row of contract.durationResolutionMap ?? []) {
    if (!row.duration.length) push(errors, `${path}.mapDurationMissing`)
    if (!row.resolution.length) push(errors, `${path}.mapResolutionMissing`)
    if (row.duration.some((value) => !(value > 0))) {
      push(errors, `${path}.mapDurationValue`)
    }
    if (row.resolution.some((value) => !value.trim())) {
      push(errors, `${path}.mapResolutionEmpty`)
    }
    if (row.ratios) checkRatios(row.ratios, errors, `${path}.map`)
  }
}

function validateAudio(
  contract: AudioOutputContract,
  errors: OutputContractIssue[],
  warnings: OutputContractIssue[],
  path: string
): void {
  if (!AUDIO_STRATEGIES.has(contract.strategy)) {
    push(errors, `${path}.strategyInvalid`, contract.strategy)
    return
  }
  if (contract.strategy === 'none') {
    push(warnings, `${path}.strategyNone`)
  }

  if (contract.strategy === 'voice+format') {
    if (!contract.formats?.length) {
      push(warnings, `${path}.formatsMissing`)
    }
    if (!contract.voices?.length) {
      push(warnings, `${path}.voicesMissing`)
    }
  }

  for (const [name, range] of [
    ['speed', contract.speed],
    ['pitch', contract.pitch],
    ['duration', contract.duration]
  ] as const) {
    if (!range) continue
    if (
      range.min !== undefined &&
      range.max !== undefined &&
      range.min > range.max
    ) {
      push(errors, `${path}.${name}Range`)
    }
  }
}

/**
 * 校验单个模型的输出契约是否自洽。
 *
 * 只检查能静态判断的问题，不请求上游；模型配置页、审计脚本和测试共用。
 */
export function validateOutputContract(
  model: ModelDef,
  contract: OutputContract = inferOutputContract(model)
): OutputContractValidation {
  const errors: OutputContractIssue[] = []
  const warnings: OutputContractIssue[] = []

  if (!contract || typeof contract !== 'object') {
    push(errors, 'contract.invalid')
    return { errors, warnings }
  }
  if (!contract.strategy) {
    push(errors, 'contract.strategyMissing')
    return { errors, warnings }
  }
  if (contract.confidence && !['declared', 'inferred'].includes(contract.confidence)) {
    push(errors, 'contract.confidenceInvalid', contract.confidence)
  }

  if (model.capability.startsWith('image.')) {
    validateImage(contract as ImageOutputContract, errors, warnings, 'image')
  } else if (model.capability === 'video.t2v') {
    validateVideo(contract as VideoOutputContract, errors, warnings, 'video')
  } else if (model.capability.startsWith('audio.')) {
    validateAudio(contract as AudioOutputContract, errors, warnings, 'audio')
  }

  return { errors, warnings }
}
