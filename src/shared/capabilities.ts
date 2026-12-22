import type { MediaInput, ModelDef } from './provider-schema'
import { inferModelInputs, modelModeIds } from './provider-schema'
import type { ModelModeId } from './model-modes'
import { modelModeLabel } from './model-modes'
import { sharedT } from './i18n'
import { findProtocolTemplate } from './protocol-templates'
import {
  contractForAdapter,
  contractGapsForAdapter,
  type ModelContract
} from './model-contracts'
import {
  ADAPTER_CAPABILITIES,
  type AdapterCapability,
  type ModelInputFeature,
  type ModelOutputFeature
} from './adapter-registry'
import { inferAdapterForModel } from './adapter-inference'

export { ADAPTER_CAPABILITIES } from './adapter-registry'
export type {
  AdapterCapability,
  ModelInputFeature,
  ModelOutputFeature
} from './adapter-registry'

export type CapabilityGapKind =
  | 'input'
  | 'mode'
  | 'input-feature'
  | 'output-feature'
  | 'param'
  | 'contract'

export interface CapabilityGap {
  kind: CapabilityGapKind
  value: string
  message: string
}

export interface EffectiveCapabilities {
  adapter: string
  media: MediaInput[]
  modes: ModelModeId[]
  inputFeatures: ModelInputFeature[]
  outputFeatures: ModelOutputFeature[]
  /** 协议族契约；用户自定义适配器为 null */
  contract: ModelContract | null
  gaps: CapabilityGap[]
}

const FALLBACK_ADAPTER: AdapterCapability = {
  media: ['text', 'image'],
  modes: ['t2i', 'i2i'],
  inputFeatures: [],
  outputFeatures: []
}


export function resolveAdapter(model: ModelDef): string {
  if (model.adapter) return model.adapter
  const template = model.protocol
    ? findProtocolTemplate(model.protocol)
    : undefined
  if (template?.adapter) return template.adapter
  return inferAdapterForModel({
    remoteModel: model.remoteModel,
    capability: model.capability
  })
}

/** 取模型对应协议族的契约；用户自定义适配器返回 null */
export function contractFor(model: ModelDef): ModelContract | null {
  return contractForAdapter(resolveAdapter(model))
}

/**
 * 把历史 `features` 拆成输入侧和输出侧。
 *
 * `audio` 在 Agnes 上表示参考音频输入，在其他视频模型上表示输出原生音频；
 * 这个差异由适配器决定。配置格式暂时保持不变，能力层完成拆分。
 */
export function normalizeFeatureSets(model: ModelDef): {
  input: ModelInputFeature[]
  output: ModelOutputFeature[]
} {
  const adapter = resolveAdapter(model)
  const input: ModelInputFeature[] = []
  const output: ModelOutputFeature[] = []

  for (const feature of model.features ?? []) {
    if (feature === 'mask' || feature === 'last-frame') {
      input.push(feature)
    } else if (feature === 'audio') {
      if (adapter === 'agnes-video') {
        input.push('reference-audio')
      } else {
        output.push('audio')
      }
    } else {
      output.push(feature)
    }
  }

  return { input, output }
}

/**
 * 计算模型的有效能力。
 *
 * 声明的媒体与适配器能力取交集；差集作为缺口返回，供设置页、启动日志
 * 和审计脚本消费。没有显式 inputs 时使用推断结果，而不是 modes 推导。
 */
export function effectiveCapabilities(model: ModelDef): EffectiveCapabilities {
  const adapter = resolveAdapter(model)

  const declaredMedia =
    model.inputs && model.inputs.length > 0
      ? model.inputs
      : inferModelInputs(model)
  const declaredModes = modelModeIds(model)
  const declaredFeatures = normalizeFeatureSets(model)

  // 本地适配器完全信任：直接采用模型声明，不受官方能力白名单过滤。
  if (adapter.startsWith('local:')) {
    return {
      adapter,
      media: declaredMedia,
      modes: declaredModes,
      inputFeatures: declaredFeatures.input,
      outputFeatures: declaredFeatures.output,
      contract: null,
      gaps: []
    }
  }

  const base = ADAPTER_CAPABILITIES[adapter] ?? FALLBACK_ADAPTER
  const contract = contractForAdapter(adapter)

  const gaps: CapabilityGap[] = [
    ...contractGapsForAdapter(adapter, model)
  ]

  const media = declaredMedia.filter((item) => {
    if (base.media.includes(item)) return true
    gaps.push({
      kind: 'input',
      value: item,
      message: sharedT(
      'errors',
      'validation.capability.inputNotImplemented',
      { item, adapter },
      `模型声明了 ${item} 输入，但 ${adapter} 适配器未实现`
    )
    })
    return false
  })

  const modes = declaredModes.filter((item) => {
    if (base.modes.includes(item)) return true
    gaps.push({
      kind: 'mode',
      value: item,
      message: sharedT(
      'errors',
      'validation.capability.modeNotImplemented',
      { mode: modelModeLabel(item), adapter },
      `模型声明了「${modelModeLabel(item)}」模式，但 ${adapter} 适配器未实现`
    )
    })
    return false
  })

  const inputFeatures = declaredFeatures.input.filter((item) => {
    if (base.inputFeatures.includes(item)) return true
    gaps.push({
      kind: 'input-feature',
      value: item,
      message: sharedT(
      'errors',
      'validation.capability.inputFeatureNotImplemented',
      { item, adapter },
      `模型声明了 ${item} 输入特性，但 ${adapter} 适配器未实现`
    )
    })
    return false
  })

  const outputFeatures = declaredFeatures.output.filter((item) => {
    if (base.outputFeatures.includes(item)) return true
    gaps.push({
      kind: 'output-feature',
      value: item,
      message: sharedT(
      'errors',
      'validation.capability.outputFeatureNotImplemented',
      { item, adapter },
      `模型声明了 ${item} 输出特性，但 ${adapter} 适配器未实现`
    )
    })
    return false
  })

  return {
    adapter,
    media,
    modes,
    inputFeatures,
    outputFeatures,
    contract,
    gaps
  }
}
