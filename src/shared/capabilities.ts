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

/** 输入侧特性：影响能接收什么素材 */
export type ModelInputFeature = 'mask' | 'reference-audio' | 'last-frame'

/** 输出侧特性：影响生成结果本身 */
export type ModelOutputFeature =
  | 'sequential'
  | 'layer'
  | 'ocr'
  | 'rgba'
  | 'audio'
  | 'multi-shot'

export interface AdapterCapability {
  /** 适配器真正会发送的媒体类型 */
  media: MediaInput[]
  /** 适配器真正实现的模式 */
  modes: ModelModeId[]
  /** 适配器真正处理的输入特性 */
  inputFeatures: ModelInputFeature[]
  /** 适配器真正处理的输出特性 */
  outputFeatures: ModelOutputFeature[]
  /** 适配器会读取的参数键；省略表示由模板或 extraBody 决定，不做限制 */
  params?: string[]
}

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
  /** 适配器读取的参数白名单；undefined 表示不限制 */
  params?: string[]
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

/**
 * 适配器能力表。
 *
 * 这里是「执行器真正能做到什么」的唯一来源，不从 modes 或 features 反推。
 * 模型显式声明的能力会与这张表取交集，差集写入 gaps。
 */
export const ADAPTER_CAPABILITIES: Record<string, AdapterCapability> = {
  'openai-compat': {
    media: ['text', 'image'],
    modes: ['t2i', 'i2i', 'layer'],
    inputFeatures: ['mask'],
    outputFeatures: ['layer', 'ocr', 'rgba', 'sequential']
  },
  'agnes-video': {
    media: ['text', 'image', 'audio', 'video'],
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    inputFeatures: ['reference-audio'],
    outputFeatures: [],
    params: ['duration', 'seconds', 'ratio', 'size', 'resolution']
  },
  'sora-video': {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    params: ['duration']
  },
  'minimax-video': {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    params: ['duration', 'resolution', 'ratio']
  },
  'minimax-legacy': {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    params: ['duration', 'resolution']
  },
  'kling-video': {
    media: ['text', 'image', 'video'],
    modes: ['t2v', 'first-frame', 'first-last', 'video-edit'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    params: [
      'mode',
      'duration',
      'ratio',
      'resolution',
      'generate_audio',
      'cfg_scale',
      'negative_prompt',
      'keep_original_sound'
    ]
  },
  'kling-image': {
    media: ['text', 'image'],
    modes: ['t2i', 'i2i'],
    inputFeatures: [],
    outputFeatures: [],
    params: ['resolution', 'aspect_ratio', 'n']
  },
  'firefly-image': {
    media: ['text'],
    modes: ['t2i'],
    inputFeatures: [],
    outputFeatures: [],
    params: ['width', 'height', 'n']
  },
  'volcengine-video': {
    media: ['text', 'image', 'video'],
    modes: [
      't2v',
      'first-frame',
      'first-last',
      'reference',
      'video-edit',
      'video-extend'
    ],
    inputFeatures: ['last-frame'],
    outputFeatures: ['audio'],
    params: [
      'resolution',
      'ratio',
      'duration',
      'watermark',
      'generate_audio'
    ]
  },
  'http-template': {
    media: ['text', 'image', 'video', 'audio'],
    modes: [
      't2i',
      'i2i',
      'layer',
      't2v',
      'first-frame',
      'first-last',
      'reference',
      'video-edit',
      'video-extend'
    ],
    inputFeatures: ['last-frame'],
    outputFeatures: ['audio']
  },
  'ark-audio': {
    media: ['text', 'image', 'audio', 'video'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: [
      'task',
      'format',
      'sample_rate',
      'speech_rate',
      'loudness_rate',
      'pitch_rate',
      'watermark',
      'target_language'
    ]
  },
  'volcengine-tts': {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: [
      'voice',
      'format',
      'sample_rate',
      'speed',
      'pitch',
      'volume',
      'language',
      'watermark'
    ]
  },
  'volcengine-music': {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: [
      'mode',
      'duration',
      'format',
      'lyrics',
      'language',
      'prompt_extend',
      'watermark'
    ]
  },
  'gemini-image': {
    media: ['text', 'image'],
    modes: ['t2i', 'i2i'],
    inputFeatures: [],
    outputFeatures: [],
    params: ['aspect_ratio', 'image_size', 'image_config']
  },
  'veo-video': {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    params: [
      'duration',
      'ratio',
      'resolution',
      'generate_audio',
      'negative_prompt'
    ]
  },
  'grok-image': {
    media: ['text'],
    modes: ['t2i'],
    inputFeatures: [],
    outputFeatures: [],
    params: ['aspect_ratio', 'ratio', 'resolution', 'quality', 'n']
  },
  'grok-video': {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    params: ['duration', 'ratio', 'resolution', 'generate_audio']
  },
  'recraft-image': {
    media: ['text'],
    modes: ['t2i'],
    inputFeatures: [],
    outputFeatures: [],
    params: ['ratio', 'size', 'n', 'image_format']
  },
  'flux-image': {
    media: ['text', 'image'],
    modes: ['t2i', 'i2i'],
    inputFeatures: [],
    outputFeatures: [],
    params: [
      'ratio',
      'aspect_ratio',
      'resolution',
      'width',
      'height',
      'mode',
      'output_format',
      'safety_tolerance',
      'grounding',
      'seed'
    ]
  },
  'flux-video': {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    params: [
      'duration',
      'ratio',
      'aspect_ratio',
      'resolution',
      'generate_audio',
      'safety_tolerance'
    ]
  },
  'gemini-omni': {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'reference'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    params: ['duration', 'ratio', 'resolution']
  },
  elevenlabs: {
    media: ['text', 'audio', 'video'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: [
      'kind',
      'model_id',
      'voice_id',
      'output_format',
      'stability',
      'similarity_boost',
      'speed',
      'language',
      'duration',
      'instrumental',
      'prompt_influence',
      'target_language',
      'source_language'
    ]
  },
  'gemini-tts': {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: ['voice', 'style', 'language']
  },
  lyria: {
    media: ['text', 'image'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: ['lyrics']
  },
  cartesia: {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: [
      'model_id',
      'voice_id',
      'container',
      'sample_rate',
      'bit_rate',
      'language',
      'volume',
      'speed'
    ]
  },
  'fish-audio': {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: [
      'model_id',
      'reference_id',
      'format',
      'sample_rate',
      'mp3_bitrate',
      'latency',
      'speed',
      'volume'
    ]
  },
  'stability-audio': {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: ['duration', 'steps', 'cfg_scale', 'output_format', 'seed']
  },
  'suno-experimental': {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: [],
    params: [
      'mv',
      'title',
      'style',
      'tags',
      'instrumental',
      'duration',
      'audio_format',
      'negative_tags',
      'vocal_gender',
      'auto_lyrics'
    ]
  }
}

export function resolveAdapter(model: ModelDef): string {
  if (model.adapter) return model.adapter
  const template = model.protocol
    ? findProtocolTemplate(model.protocol)
    : undefined
  if (template?.adapter) return template.adapter
  if (/^agnes-video/i.test(model.remoteModel)) return 'agnes-video'
  if (/^doubao-seed-audio/i.test(model.remoteModel)) return 'ark-audio'
  if (/^doubao-seed-tts/i.test(model.remoteModel)) return 'volcengine-tts'
  if (/gen-song|gen-bgm|music-/i.test(model.remoteModel)) {
    return 'volcengine-music'
  }
  if (/^gemini-.*image|nano-banana/i.test(model.remoteModel)) {
    return 'gemini-image'
  }
  if (/^veo-3/i.test(model.remoteModel)) return 'veo-video'
  if (/^grok-imagine-image/i.test(model.remoteModel)) return 'grok-image'
  if (/^grok-imagine-video/i.test(model.remoteModel)) return 'grok-video'
  if (/^recraftv4/i.test(model.remoteModel)) return 'recraft-image'
  if (/^flux-3(?:\.1)?-image/i.test(model.remoteModel)) return 'flux-image'
  if (/^flux-3-video/i.test(model.remoteModel)) return 'flux-video'
  if (/^gemini-omni/i.test(model.remoteModel)) return 'gemini-omni'
  if (/^eleven_|^music_v|^eleven_text_to_sound|^dubbing_v/i.test(model.remoteModel)) {
    return 'elevenlabs'
  }
  if (/^gemini-.*tts/i.test(model.remoteModel)) return 'gemini-tts'
  if (/^lyria-/i.test(model.remoteModel)) return 'lyria'
  if (/^sonic-/i.test(model.remoteModel)) return 'cartesia'
  if (/^(s3-pro|drama-3|s2\.1-pro|s2-pro)/i.test(model.remoteModel)) {
    return 'fish-audio'
  }
  if (/^firefly_image/i.test(model.remoteModel)) return 'firefly-image'
  if (/^stable-audio/i.test(model.remoteModel)) return 'stability-audio'
  if (/^chirp-v6/i.test(model.remoteModel)) return 'suno-experimental'
  if (model.capability === 'video.t2v') return 'volcengine-video'
  return 'openai-compat'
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

function adapterCapabilityFor(model: ModelDef): AdapterCapability {
  const adapter = resolveAdapter(model)
  const base = ADAPTER_CAPABILITIES[adapter] ?? FALLBACK_ADAPTER

  // 同一个适配器下可能有模型级差异：Flash 不支持参考视频。
  if (
    adapter === 'agnes-video' &&
    /^agnes-video-2\.5-flash/i.test(model.remoteModel)
  ) {
    return {
      ...base,
      media: base.media.filter((item) => item !== 'video')
    }
  }

  return base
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

  const base = adapterCapabilityFor(model)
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

  if (base.params) {
    const allowed = base.params
    for (const param of model.params) {
      if (allowed.includes(param.key)) continue
      gaps.push({
        kind: 'param',
        value: param.key,
        message: sharedT(
      'errors',
      'validation.capability.paramNotRead',
      { key: param.key, adapter },
      `模型声明了参数 ${param.key}，但 ${adapter} 适配器未读取`
    )
      })
    }
  }

  return {
    adapter,
    media,
    modes,
    inputFeatures,
    outputFeatures,
    ...(base.params ? { params: base.params } : {}),
    contract,
    gaps
  }
}
