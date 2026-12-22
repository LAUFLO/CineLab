import type { MediaInput } from './provider-schema'
import type { ModelModeId } from './model-modes'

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
}

export interface AdapterDefinition extends AdapterCapability {
  id: string
  label: string
  /** 是否接受源视频输入（视频编辑/续写） */
  sourceVideo?: boolean
}

function define(
  id: string,
  definition: Omit<AdapterDefinition, 'id' | 'label'> & { label?: string }
): AdapterDefinition {
  return {
    id,
    label: definition.label ?? id,
    media: definition.media,
    modes: definition.modes,
    inputFeatures: definition.inputFeatures,
    outputFeatures: definition.outputFeatures,
    ...(definition.sourceVideo ? { sourceVideo: true } : {})
  }
}

/**
 * 适配器注册表（单一片本真相源）。
 *
 * 能力、模式、输入/输出特性与源视频输入声明都从这里读取；
 * 校验白名单、能力审计、文档与 Skill 自动区均由本表派生。
 */
export const ADAPTER_DEFINITIONS: Record<string, AdapterDefinition> = {
  'openai-compat': define('openai-compat', {
    media: ['text', 'image'],
    modes: ['t2i', 'i2i', 'layer'],
    inputFeatures: ['mask'],
    outputFeatures: ['layer', 'ocr', 'rgba', 'sequential']
  }),
  'agnes-video': define('agnes-video', {
    media: ['text', 'image', 'audio', 'video'],
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    inputFeatures: ['reference-audio'],
    outputFeatures: [],
    sourceVideo: true
  }),
  'sora-video': define('sora-video', {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame'],
    inputFeatures: [],
    outputFeatures: ['audio']
  }),
  'minimax-video': define('minimax-video', {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    inputFeatures: [],
    outputFeatures: ['audio']
  }),
  'minimax-legacy': define('minimax-legacy', {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last'],
    inputFeatures: [],
    outputFeatures: ['audio']
  }),
  'kling-video': define('kling-video', {
    media: ['text', 'image', 'video'],
    modes: ['t2v', 'first-frame', 'first-last', 'video-edit'],
    inputFeatures: [],
    outputFeatures: ['audio'],
    sourceVideo: true
  }),
  'kling-image': define('kling-image', {
    media: ['text', 'image'],
    modes: ['t2i', 'i2i'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'firefly-image': define('firefly-image', {
    media: ['text'],
    modes: ['t2i'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'volcengine-video': define('volcengine-video', {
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
    sourceVideo: true
  }),
  'volcengine-3d': define('volcengine-3d', {
    media: ['text', 'image'],
    modes: ['text-to-3d', 'image-to-3d'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'tripo-3d': define('tripo-3d', {
    media: ['text', 'image'],
    modes: ['text-to-3d', 'image-to-3d'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'meshy-3d': define('meshy-3d', {
    media: ['text', 'image'],
    modes: ['text-to-3d', 'image-to-3d'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'http-template': define('http-template', {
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
      'video-extend',
      'text-to-3d',
      'image-to-3d'
    ],
    inputFeatures: ['last-frame'],
    outputFeatures: ['audio'],
    sourceVideo: true
  }),
  'ark-audio': define('ark-audio', {
    media: ['text', 'image', 'audio', 'video'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  'volcengine-tts': define('volcengine-tts', {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  'volcengine-music': define('volcengine-music', {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  'gemini-image': define('gemini-image', {
    media: ['text', 'image'],
    modes: ['t2i', 'i2i'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'veo-video': define('veo-video', {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    inputFeatures: [],
    outputFeatures: ['audio']
  }),
  'grok-image': define('grok-image', {
    media: ['text'],
    modes: ['t2i'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'grok-video': define('grok-video', {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    inputFeatures: [],
    outputFeatures: ['audio']
  }),
  'recraft-image': define('recraft-image', {
    media: ['text'],
    modes: ['t2i'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'flux-image': define('flux-image', {
    media: ['text', 'image'],
    modes: ['t2i', 'i2i'],
    inputFeatures: [],
    outputFeatures: []
  }),
  'flux-video': define('flux-video', {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'first-last'],
    inputFeatures: [],
    outputFeatures: ['audio']
  }),
  'pixverse-video': define('pixverse-video', {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame'],
    inputFeatures: [],
    outputFeatures: ['audio']
  }),
  'gemini-omni': define('gemini-omni', {
    media: ['text', 'image'],
    modes: ['t2v', 'first-frame', 'reference'],
    inputFeatures: [],
    outputFeatures: ['audio']
  }),
  elevenlabs: define('elevenlabs', {
    media: ['text', 'audio', 'video'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  'gemini-tts': define('gemini-tts', {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  lyria: define('lyria', {
    media: ['text', 'image'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  cartesia: define('cartesia', {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  'fish-audio': define('fish-audio', {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  'stability-audio': define('stability-audio', {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  }),
  'suno-experimental': define('suno-experimental', {
    media: ['text'],
    modes: [],
    inputFeatures: [],
    outputFeatures: []
  })
}

/** 内置适配器 ID 列表（顺序与注册表定义一致）。 */
export const BUILTIN_ADAPTER_IDS: string[] = Object.keys(ADAPTER_DEFINITIONS)

/** 兼容旧导出：仅能力字段表，从注册表派生。 */
export const ADAPTER_CAPABILITIES: Record<string, AdapterCapability> =
  Object.fromEntries(
    Object.entries(ADAPTER_DEFINITIONS).map(([id, definition]) => [
      id,
      {
        media: definition.media,
        modes: definition.modes,
        inputFeatures: definition.inputFeatures,
        outputFeatures: definition.outputFeatures
      }
    ])
  )

export function isBuiltinAdapter(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(ADAPTER_DEFINITIONS, id)
}

export function adapterAcceptsSourceVideo(id: string): boolean {
  return Boolean(ADAPTER_DEFINITIONS[id]?.sourceVideo)
}
