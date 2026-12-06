import type { ModelDef, ParamDef } from '../provider-schema'
import type {
  AudioOutputContract,
  ImageOutputContract,
  OutputContract,
  VideoOutputContract
} from './types'
import {
  fluxOutputContract,
  geminiImageOutputContract,
  gptImageOutputContract,
  seedreamOutputContract
} from './presets'

function findParam(
  model: ModelDef,
  role: ParamDef['role'],
  ...keys: string[]
): ParamDef | undefined {
  const byRole = model.params.find((param) => param.role === role)
  if (byRole) return byRole
  for (const key of keys) {
    const match = model.params.find((param) => param.key === key)
    if (match) return match
  }
  return undefined
}

function optionValues(param: ParamDef | undefined): string[] {
  return (param?.options ?? []).map((option) => String(option.value))
}

function isPixelValue(value: string): boolean {
  return /^\d{2,5}[x*]\d{2,5}$/i.test(value)
}

function isTierValue(value: string): boolean {
  return /^\d+(?:\.\d+)?K$/i.test(value)
}

function imageContractFromParams(model: ModelDef): ImageOutputContract {
  const remote = model.remoteModel.toLowerCase()
  if (/seedream/i.test(remote)) {
    const size = findParam(model, 'size', 'size')
    const tiers = optionValues(size).filter(isTierValue)
    return {
      ...seedreamOutputContract(tiers.length > 0 ? tiers : undefined),
      confidence: 'inferred'
    }
  }
  if (/gpt-image|dall-e/i.test(remote)) return gptImageOutputContract()
  if (/gemini|nano-banana/i.test(remote)) return geminiImageOutputContract()
  if (/flux/i.test(remote)) return fluxOutputContract()

  const ratio = findParam(model, 'ratio', 'ratio', 'aspect_ratio')
  const size = findParam(model, 'size', 'size')
  const resolution = findParam(model, 'resolution', 'resolution')
  const width = findParam(model, 'width', 'width')
  const height = findParam(model, 'height', 'height')
  const sizes = optionValues(size)

  if (width && height) {
    return {
      strategy: 'width-height',
      wire: { width: width.key, height: height.key },
      ratios: optionValues(ratio),
      allowCustomSize: true,
      confidence: 'inferred',
      fallback: 'nearest'
    }
  }
  if (ratio && resolution) {
    return {
      strategy: 'ratio+resolution',
      wire: { ratio: ratio.key, resolution: resolution.key },
      ratios: optionValues(ratio),
      resolutions: optionValues(resolution),
      confidence: 'inferred',
      fallback: 'nearest'
    }
  }
  // 档位式 size（1K/2K）+ ratio：两路都要发，size 视为 resolution
  if (ratio && size && sizes.length > 0 && sizes.every(isTierValue)) {
    return {
      strategy: 'ratio+resolution',
      wire: { ratio: ratio.key, resolution: size.key },
      ratios: optionValues(ratio),
      resolutions: sizes,
      confidence: 'inferred',
      fallback: 'nearest'
    }
  }
  if (ratio) {
    return {
      strategy: 'native-ratio',
      wire: { ratio: ratio.key },
      ratios: optionValues(ratio),
      confidence: 'inferred',
      fallback: 'nearest'
    }
  }
  if (size && sizes.length > 0 && sizes.every(isPixelValue)) {
    return {
      strategy: 'native-size',
      wire: { size: size.key },
      sizes,
      allowCustomSize: size.allowCustom,
      confidence: 'inferred',
      fallback: 'nearest'
    }
  }
  if (size) {
    return {
      strategy: 'tier+prompt',
      wire: { size: size.key },
      resolutions: sizes,
      confidence: 'inferred',
      fallback: 'prompt'
    }
  }
  return { strategy: 'none', confidence: 'inferred' }
}

function videoContractFromParams(model: ModelDef): VideoOutputContract {
  const ratio = findParam(model, 'ratio', 'ratio', 'aspect_ratio')
  const resolution = findParam(model, 'resolution', 'resolution')
  const size = findParam(model, 'size', 'size')
  const duration = findParam(model, 'duration', 'duration', 'seconds')
  const forceAdaptive = model.modes?.some(
    (mode) => typeof mode === 'string' && mode === 'first-frame'
  )

  if (!ratio && !resolution) {
    if (size) {
      return {
        strategy: 'fixed',
        wire: {
          size: size.key,
          ...(duration ? { duration: duration.key } : {})
        },
        resolutions: optionValues(size),
        duration: duration
          ? {
              min: duration.min,
              max: duration.max,
              values: optionNumbers(duration)
            }
          : undefined,
        confidence: 'inferred',
        fallback: 'fixed'
      }
    }
    return {
      strategy: 'none',
      wire: {},
      confidence: 'inferred',
      fallback: 'error'
    }
  }

  return {
    strategy:
      resolution && duration ? 'ratio+resolution+duration' : 'ratio+resolution',
    wire: {
      ...(ratio ? { ratio: ratio.key } : {}),
      ...(resolution ? { resolution: resolution.key } : {}),
      ...(duration ? { duration: duration.key } : {})
    },
    ratios: optionValues(ratio),
    resolutions: optionValues(resolution),
    duration: duration
      ? { min: duration.min, max: duration.max, values: optionNumbers(duration) }
      : undefined,
    forceByMode: forceAdaptive
      ? {
          'first-frame': { ratio: 'adaptive' },
          'first-last': { ratio: 'adaptive' }
        }
      : undefined,
    confidence: 'inferred',
    fallback: 'nearest'
  }
}

function optionNumbers(param: ParamDef): number[] | undefined {
  const values = optionValues(param)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
  return values.length > 0 ? values : undefined
}

function audioContractFromParams(model: ModelDef): AudioOutputContract {
  const voice = findParam(model, 'voice', 'voice')
  const format = findParam(model, 'format', 'format')
  const speed = findParam(model, 'speed', 'speed')
  const pitch = findParam(model, 'pitch', 'pitch')
  const duration = findParam(model, 'duration', 'duration')

  if (model.capability === 'audio.music') {
    return {
      strategy: 'music',
      wire: {
        ...(format ? { format: format.key } : {}),
        ...(duration ? { duration: duration.key } : {})
      },
      formats: optionValues(format),
      duration: duration
        ? {
            min: duration.min,
            max: duration.max,
            values: optionNumbers(duration)
          }
        : undefined,
      confidence: 'inferred'
    }
  }

  return {
    strategy: voice || format ? 'voice+format' : 'none',
    wire: {
      ...(voice ? { voice: voice.key } : {}),
      ...(format ? { format: format.key } : {}),
      ...(speed ? { speed: speed.key } : {}),
      ...(pitch ? { pitch: pitch.key } : {})
    },
    voices: (voice?.options ?? []).map((option) => ({
      id: String(option.value),
      label: option.label
    })),
    formats: optionValues(format),
    speed: speed
      ? {
          min: speed.min,
          max: speed.max ?? 2,
          default: Number(speed.defaultValue ?? 1)
        }
      : undefined,
    pitch: pitch
      ? {
          min: pitch.min,
          max: pitch.max,
          default: Number(pitch.defaultValue ?? 0)
        }
      : undefined,
    confidence: 'inferred'
  }
}

export function inferOutputContract(model: ModelDef): OutputContract {
  if (model.output) return model.output
  if (model.capability === 'image.t2i' || model.capability === 'image.i2i') {
    return imageContractFromParams(model)
  }
  if (model.capability === 'video.t2v') return videoContractFromParams(model)
  if (model.capability === 'audio.tts' || model.capability === 'audio.music') {
    return audioContractFromParams(model)
  }
  return { strategy: 'none', confidence: 'inferred' }
}
