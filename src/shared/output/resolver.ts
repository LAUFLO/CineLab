import type { ModelDef } from '../provider-schema'
import type { ModelModeId } from '../model-modes'
import type {
  AudioOutputContract,
  GenerationPlan,
  ImageOutputContract,
  OutputContract,
  PixelRules,
  RatioSizePreset,
  VideoOutputContract
} from './types'
import { inferOutputContract } from './inference'

export interface ResolveGenerationInput {
  model: ModelDef
  mode?: ModelModeId
  params: Record<string, unknown>
  prompt?: string
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function asNumber(value: unknown): number | undefined {
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function parseRatio(value: string | undefined): number | null {
  if (!value) return null
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(value.trim())
  if (!match) return null
  const width = Number(match[1])
  const height = Number(match[2])
  if (!width || !height) return null
  return width / height
}

function parseSize(value: string | undefined): { width: number; height: number } | null {
  if (!value) return null
  const match = /^(\d{2,5})x(\d{2,5})$/i.exec(value.trim())
  if (!match) return null
  return { width: Number(match[1]), height: Number(match[2]) }
}

function nearestRatio(value: string | undefined, options: string[] | undefined): string | undefined {
  if (!options || options.length === 0) return value
  if (value && options.includes(value)) return value
  const target = parseRatio(value)
  if (target === null) return options[0]
  let best = options[0]
  let bestError = Number.POSITIVE_INFINITY
  for (const option of options) {
    const actual = parseRatio(option)
    if (actual === null) continue
    const error = Math.abs(actual - target)
    if (error < bestError) {
      best = option
      bestError = error
    }
  }
  return best
}

function nearestSize(
  value: string | undefined,
  sizes: string[] | undefined
): { size: string; width: number; height: number } | null {
  if (!sizes || sizes.length === 0) return null
  if (value) {
    const exact = sizes.find((size) => size.toLowerCase() === value.toLowerCase())
    if (exact) {
      const parsed = parseSize(exact)
      if (parsed) return { size: exact, ...parsed }
    }
  }
  const target = parseRatio(value)
  let best: { size: string; width: number; height: number } | null = null
  let bestError = Number.POSITIVE_INFINITY
  for (const size of sizes) {
    const parsed = parseSize(size)
    if (!parsed) continue
    const error = target === null ? 0 : Math.abs(parsed.width / parsed.height - target)
    if (error < bestError) {
      best = { size, ...parsed }
      bestError = error
    }
  }
  return best
}

function nearestNumber(value: number | undefined, values: number[] | undefined, fallback: number): number {
  if (!values || values.length === 0) return value ?? fallback
  if (value !== undefined) {
    let best = values[0]
    let error = Math.abs(value - best)
    for (const item of values) {
      const next = Math.abs(value - item)
      if (next < error) {
        best = item
        error = next
      }
    }
    return best
  }
  return values[0]
}

function nearestString(value: string | undefined, values: string[] | undefined, fallback: string): string {
  if (!values || values.length === 0) return value ?? fallback
  if (value && values.includes(value)) return value
  return values[0]
}

function computePixelSize(
  ratio: string,
  pixel: PixelRules | undefined
): { width: number; height: number } | null {
  const target = parseRatio(ratio)
  if (target === null) return null
  const step = Math.max(1, pixel?.step ?? 1)
  const minArea = pixel?.minArea ?? 1024 * 1024
  const maxArea = pixel?.maxArea ?? 4096 * 4096
  let height = Math.sqrt(minArea / target)
  let width = height * target
  width = Math.max(step, Math.round(width / step) * step)
  height = Math.max(step, Math.round(height / step) * step)

  const scaleToMin = Math.sqrt(minArea / (width * height))
  if (scaleToMin > 1) {
    width = Math.ceil((width * scaleToMin) / step) * step
    height = Math.ceil((height * scaleToMin) / step) * step
  }
  const scaleToMax = Math.sqrt(maxArea / (width * height))
  if (scaleToMax < 1) {
    width = Math.floor((width * scaleToMax) / step) * step
    height = Math.floor((height * scaleToMax) / step) * step
  }

  if (pixel?.minEdge) {
    width = Math.max(width, pixel.minEdge)
    height = Math.max(height, pixel.minEdge)
  }
  if (pixel?.maxEdge) {
    width = Math.min(width, pixel.maxEdge)
    height = Math.min(height, pixel.maxEdge)
  }
  const minAspect = pixel?.minAspect ?? 1 / 16
  const maxAspect = pixel?.maxAspect ?? 16
  if (width / height < minAspect) width = Math.round(height * minAspect)
  if (width / height > maxAspect) height = Math.round(width / maxAspect)

  if (pixel?.step) {
    width = Math.max(step, Math.round(width / step) * step)
    height = Math.max(step, Math.round(height / step) * step)
  }

  // 取整和边界裁剪可能再次跌破最小面积，向上补齐。
  let guard = 0
  while (width * height < minArea && guard < 1000) {
    if (width / height < target) width += step
    else height += step
    guard += 1
  }
  return { width, height }
}

function cleanGeometry(params: Record<string, unknown>, keys: string[]): void {
  for (const key of keys) delete params[key]
}

function readPath(params: Record<string, unknown>, path: string | undefined): unknown {
  if (!path) return undefined
  if (!path.includes('.')) return params[path]
  let current: unknown = params
  for (const part of path.split('.')) {
    if (typeof current !== 'object' || current === null) return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

function readString(
  params: Record<string, unknown>,
  ...paths: Array<string | undefined>
): string | undefined {
  for (const path of paths) {
    const value = asString(readPath(params, path))
    if (value) return value
  }
  return undefined
}

const GEOMETRY_KEYS = ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution']
const IMAGE_WIRE_KEYS = [
  'ratio',
  'aspect_ratio',
  'size',
  'width',
  'height',
  'resolution',
  'image_size'
]

function setValue(params: Record<string, unknown>, path: string | undefined, value: unknown): void {
  if (!path) return
  if (path.includes('.')) {
    const parts = path.split('.')
    let current = params
    for (let index = 0; index < parts.length - 1; index += 1) {
      const part = parts[index]
      const next = current[part]
      if (typeof next === 'object' && next !== null && !Array.isArray(next)) {
        current = next as Record<string, unknown>
      } else {
        const created: Record<string, unknown> = {}
        current[part] = created
        current = created
      }
    }
    current[parts[parts.length - 1]] = value
    return
  }
  params[path] = value
}

function resolveImage(
  model: ModelDef,
  mode: ModelModeId | undefined,
  inputParams: Record<string, unknown>,
  contract: ImageOutputContract
): GenerationPlan {
  const params = { ...inputParams }
  const warnings: GenerationPlan['warnings'] = []
  const modeContract = mode ? contract.byMode?.[mode] : undefined
  const effectiveContract: ImageOutputContract = modeContract
    ? { ...contract, ...modeContract }
    : contract
  const strategy = effectiveContract.strategy
  const geometryKeys = Array.from(
    new Set([
      ...model.params
        .filter(
          (param) =>
            param.role === 'ratio' ||
            param.role === 'resolution' ||
            param.role === 'size' ||
            param.role === 'width' ||
            param.role === 'height'
        )
        .map((param) => param.key),
      ...IMAGE_WIRE_KEYS,
      'image_size'
    ])
  )

  if (strategy === 'none') {
    return {
      params,
      effective: { precision: 'nearest' },
      warnings: [
        {
          code: 'output.unsupported',
          message: '该模型没有声明画幅能力，已按原始参数发送'
        }
      ],
      strategy,
      confidence: effectiveContract.confidence ?? 'unknown'
    }
  }

  if (strategy === 'follow-input') {
    cleanGeometry(params, IMAGE_WIRE_KEYS)
    return {
      params,
      effective: { precision: 'follow-input' },
      warnings: [
        {
          code: 'output.followInput',
          message: '该模型图生图会跟随参考图比例，未发送画幅参数'
        }
      ],
      strategy,
      confidence: effectiveContract.confidence ?? 'inferred'
    }
  }

  const wire = effectiveContract.wire
  const explicitSize = readString(params, wire?.size, 'size')
  const explicitWidth = asNumber(readPath(params, wire?.width ?? 'width'))
  const explicitHeight = asNumber(readPath(params, wire?.height ?? 'height'))
  const requestedRatio =
    readString(params, 'ratio', 'aspect_ratio', wire?.ratio) ??
    readString(params, 'aspect_ratio', wire?.ratio)
  const requestedResolution =
    readString(params, 'resolution', 'image_size', wire?.resolution) ??
    (explicitSize && /^\d+(?:\.\d+)?K$/i.test(explicitSize)
      ? explicitSize
      : undefined)

  // 统一清掉所有画幅入口（含自定义 key 和 role 声明），后续只写 wire 字段。
  cleanGeometry(params, geometryKeys)

  if (strategy === 'native-ratio') {
    const ratio = nearestRatio(requestedRatio, effectiveContract.ratios)
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    if (ratio) setValue(params, effectiveContract.wire?.ratio ?? 'aspect_ratio', ratio)
    return {
      params,
      effective: { ratio, precision: ratio === requestedRatio ? 'exact' : 'nearest' },
      warnings:
        ratio && requestedRatio && ratio !== requestedRatio
          ? [
              {
                code: 'output.nearestRatio',
                message: `请求 ${requestedRatio}，实际使用最接近的 ${ratio}`,
                requested: requestedRatio,
                effective: ratio
              }
            ]
          : [],
      strategy,
      confidence: effectiveContract.confidence ?? 'inferred'
    }
  }

  if (strategy === 'native-size') {
    let resolved: { width: number; height: number } | null = null
    let sizeValue = explicitSize
    if (explicitWidth && explicitHeight) {
      resolved = { width: explicitWidth, height: explicitHeight }
      sizeValue = `${explicitWidth}x${explicitHeight}`
    } else if (explicitSize) {
      resolved = parseSize(explicitSize)
    }
    if (!resolved && effectiveContract.allowCustomSize) {
      const ratio = requestedRatio ?? '1:1'
      resolved = computePixelSize(ratio, effectiveContract.pixel)
      if (resolved) sizeValue = `${resolved.width}x${resolved.height}`
    }
    if (!resolved) {
      const nearest = nearestSize(sizeValue ?? requestedRatio, effectiveContract.sizes)
      if (nearest) {
        resolved = { width: nearest.width, height: nearest.height }
        sizeValue = nearest.size
      }
    }
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    if (sizeValue) setValue(params, effectiveContract.wire?.size ?? 'size', sizeValue)
    return {
      params,
      effective: {
        ...(resolved ?? {}),
        ratio: resolved ? `${resolved.width}:${resolved.height}` : requestedRatio,
        precision: 'exact'
      },
      warnings: [],
      strategy,
      confidence: effectiveContract.confidence ?? 'inferred'
    }
  }

  if (strategy === 'ratio+resolution') {
    const ratio = nearestRatio(requestedRatio, effectiveContract.ratios)
    const resolution = nearestString(
      requestedResolution ?? explicitSize,
      effectiveContract.resolutions,
      '1K'
    )
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    if (ratio) setValue(params, effectiveContract.wire?.ratio ?? 'aspect_ratio', ratio)
    setValue(params, effectiveContract.wire?.resolution ?? 'resolution', resolution)
    return {
      params,
      effective: { ratio, precision: ratio === requestedRatio ? 'exact' : 'nearest' },
      warnings:
        ratio && requestedRatio && ratio !== requestedRatio
          ? [
              {
                code: 'output.nearestRatio',
                message: `请求 ${requestedRatio}，实际使用最接近的 ${ratio}`,
                requested: requestedRatio,
                effective: ratio
              }
            ]
          : [],
      strategy,
      confidence: effectiveContract.confidence ?? 'inferred'
    }
  }

  if (strategy === 'ratio-size-map') {
    const tier =
      requestedResolution ??
      (explicitSize && /^\d+(?:\.\d+)?K$/i.test(explicitSize) ? explicitSize : undefined) ??
      effectiveContract.resolutions?.[0]
    const ratio = nearestRatio(requestedRatio, effectiveContract.ratios)
    const presets = effectiveContract.presets ?? []
    let match = presets.find(
      (preset) =>
        (!tier || String(preset.tier).toLowerCase() === tier.toLowerCase()) &&
        (!ratio || preset.ratio === ratio)
    )
    if (!match && ratio) {
      const sameTier = presets.filter((preset) => !tier || String(preset.tier).toLowerCase() === tier.toLowerCase())
      match = sameTier.find((preset) => preset.ratio === ratio) ?? sameTier[0] ?? presets[0]
    }
    if (!match) {
      return {
        params,
        effective: { ratio, precision: 'nearest' },
        warnings: [
          {
            code: 'output.noPreset',
            message: '该模型没有可用的画幅映射，已按原始参数发送'
          }
        ],
        strategy,
        confidence: effectiveContract.confidence ?? 'inferred'
      }
    }
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    setValue(params, effectiveContract.wire?.size ?? 'size', `${match.width}x${match.height}`)
    const exact = !requestedRatio || match.ratio === requestedRatio
    return {
      params,
      effective: {
        ratio: match.ratio,
        width: match.width,
        height: match.height,
        precision: exact ? 'exact' : 'nearest'
      },
      warnings: exact
        ? []
        : [
            {
              code: 'output.nearestRatio',
              message: `请求 ${requestedRatio ?? '默认'}，实际使用最接近的 ${match.ratio}`,
              requested: requestedRatio,
              effective: match.ratio
            }
          ],
      strategy,
      confidence: effectiveContract.confidence ?? 'inferred'
    }
  }

  if (strategy === 'width-height') {
    const ratio = requestedRatio ?? '1:1'
    const resolved =
      explicitWidth && explicitHeight
        ? { width: explicitWidth, height: explicitHeight }
        : computePixelSize(ratio, effectiveContract.pixel)
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    if (resolved) {
      setValue(params, effectiveContract.wire?.width ?? 'width', resolved.width)
      setValue(params, effectiveContract.wire?.height ?? 'height', resolved.height)
    }
    return {
      params,
      effective: resolved
        ? {
            width: resolved.width,
            height: resolved.height,
            ratio: `${resolved.width}:${resolved.height}`,
            precision: 'exact'
          }
        : { ratio, precision: 'nearest' },
      warnings: [],
      strategy,
      confidence: effectiveContract.confidence ?? 'inferred'
    }
  }

  if (strategy === 'fixed') {
    const size = explicitSize ?? effectiveContract.sizes?.[0]
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    if (size) setValue(params, effectiveContract.wire?.size ?? 'size', size)
    return {
      params,
      effective: { precision: 'fixed' },
      warnings: [],
      strategy,
      confidence: effectiveContract.confidence ?? 'inferred'
    }
  }

  // tier+prompt
  const tiers = effectiveContract.resolutions ?? []
  const size = requestedResolution ?? explicitSize ?? tiers[0] ?? '1K'
  const ratio = nearestRatio(requestedRatio, effectiveContract.ratios)
  cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
  setValue(params, effectiveContract.wire?.size ?? 'size', size)
  const suffix = ratio ? `画面比例为 ${ratio}。` : undefined
  return {
    params,
    promptSuffix: suffix,
    effective: { ratio, precision: 'prompt' },
    warnings: [
      {
        code: 'output.promptControlled',
        message: `该模型只能按档位 + 提示词控制画幅，已使用 ${size} 和“${suffix ?? ''}”`
      }
    ],
    strategy,
    confidence: effectiveContract.confidence ?? 'inferred'
  }
}

function resolveVideo(
  mode: ModelModeId | undefined,
  inputParams: Record<string, unknown>,
  contract: VideoOutputContract
): GenerationPlan {
  const params = { ...inputParams }
  const warnings: GenerationPlan['warnings'] = []
  if (contract.strategy === 'none') {
    return {
      params,
      effective: { precision: 'nearest' },
      warnings: [],
      strategy: contract.strategy,
      confidence: contract.confidence ?? 'unknown'
    }
  }

  const force = mode ? contract.forceByMode?.[mode] : undefined
  if (force?.ratio === 'adaptive' || contract.strategy === 'adaptive') {
    const requestedDuration = asNumber(
      readPath(params, contract.wire?.duration ?? 'duration')
    )
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    setValue(params, contract.wire?.ratio ?? 'ratio', 'adaptive')
    if (force?.duration !== undefined) setValue(params, contract.wire?.duration ?? 'duration', force.duration)
    if (force?.resolution) setValue(params, contract.wire?.resolution ?? 'resolution', force.resolution)
    const duration = force?.duration ?? requestedDuration
    return {
      params,
      effective: {
        ratio: 'adaptive',
        ...(duration !== undefined ? { duration } : {}),
        precision: 'adaptive'
      },
      warnings: [
        {
          code: 'output.adaptive',
          message: '该模式跟随输入素材比例，已锁定为自适应'
        }
      ],
      strategy: contract.strategy,
      confidence: contract.confidence ?? 'inferred'
    }
  }

  if (contract.strategy === 'follow-input') {
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    return {
      params,
      effective: { precision: 'follow-input' },
      warnings: [
        {
          code: 'output.followInput',
          message: '该模式跟随输入素材比例，未发送画幅参数'
        }
      ],
      strategy: contract.strategy,
      confidence: contract.confidence ?? 'inferred'
    }
  }

  if (contract.strategy === 'fixed') {
    const requestedSize = readString(
      params,
      contract.wire?.size ?? 'size',
      'size'
    )
    const resolution = nearestString(
      requestedSize,
      contract.resolutions,
      contract.resolutions?.[0] ?? ''
    )
    const durationValue = asNumber(
      readPath(params, contract.wire?.duration ?? 'duration')
    )
    const duration = contract.duration?.values
      ? nearestNumber(durationValue, contract.duration.values, contract.duration.values[0])
      : durationValue
    cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
    if (resolution) {
      setValue(params, contract.wire?.size ?? 'size', resolution)
    }
    if (duration !== undefined) {
      setValue(params, contract.wire?.duration ?? 'duration', duration)
    }
    return {
      params,
      effective: {
        ...(duration !== undefined ? { duration } : {}),
        precision: 'fixed'
      },
      warnings: [],
      strategy: contract.strategy,
      confidence: contract.confidence ?? 'inferred'
    }
  }

  const ratio = nearestRatio(
    readString(params, 'ratio', 'aspect_ratio', contract.wire?.ratio),
    contract.ratios
  )
  const resolution = nearestString(
    readString(params, 'resolution', contract.wire?.resolution),
    contract.resolutions,
    contract.resolutions?.[0] ?? ''
  )
  const durationValue = asNumber(
    readPath(params, contract.wire?.duration ?? 'duration')
  )
  const duration = contract.duration?.values
    ? nearestNumber(durationValue, contract.duration.values, contract.duration.values[0])
    : durationValue

  cleanGeometry(params, ['ratio', 'aspect_ratio', 'size', 'width', 'height', 'resolution'])
  if (ratio) setValue(params, contract.wire?.ratio ?? 'ratio', ratio)
  if (resolution) setValue(params, contract.wire?.resolution ?? 'resolution', resolution)
  if (duration !== undefined) setValue(params, contract.wire?.duration ?? 'duration', duration)

  return {
    params,
    effective: {
      ratio,
      duration,
      precision: 'exact'
    },
    warnings,
    strategy: contract.strategy,
    confidence: contract.confidence ?? 'inferred'
  }
}

function resolveAudio(
  inputParams: Record<string, unknown>,
  contract: AudioOutputContract
): GenerationPlan {
  return {
    params: { ...inputParams },
    effective: { precision: 'exact' },
    warnings: [],
    strategy: contract.strategy,
    confidence: contract.confidence ?? 'inferred'
  }
}

/**
 * 把用户选择（ratio / resolution / size）解析成模型能消费的 native 参数。
 * 解析器不访问网络，也不修改输入对象。
 */
export function resolveGenerationPlan(input: ResolveGenerationInput): GenerationPlan {
  const contract = inferOutputContract(input.model)
  if (input.model.capability === 'image.t2i' || input.model.capability === 'image.i2i') {
    return resolveImage(input.model, input.mode, input.params, contract as ImageOutputContract)
  }
  if (input.model.capability === 'video.t2v') {
    return resolveVideo(input.mode, input.params, contract as VideoOutputContract)
  }
  if (input.model.capability === 'audio.tts' || input.model.capability === 'audio.music') {
    return resolveAudio(input.params, contract as AudioOutputContract)
  }
  return {
    params: { ...input.params },
    effective: { precision: 'exact' },
    warnings: [],
    strategy: 'none',
    confidence: 'unknown'
  }
}
