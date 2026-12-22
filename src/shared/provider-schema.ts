import modelPresetsData from './catalog/model-presets.json'
import { inferAdapterForModel } from './adapter-inference'
import type { HttpTemplate } from './http-template'
import type { OutputContract, ParamRole } from './output/types'
import type { ModelProfileOverride } from './output/profile'
import type { VideoOperationId } from './operation-schema'
import type {
  ModelModeConfig,
  ModelModeId,
  OperationSupport
} from './model-modes'
import {
  highestOperationSupport,
  modeMediaKinds,
  modeOperationIds,
  modeSupportsOperation,
  normalizeModelModes
} from './model-modes'
import { sharedT } from './i18n'
import type { ProviderAuth } from './auth-strategy'
import type { ProviderDiscovery, ProviderProbe } from './discovery'
import type { RuntimePolicy } from './runtime-policy'

export type Capability =
  | 'image.t2i'
  | 'image.i2i'
  | 'text.chat'
  | 'video.t2v'
  | 'audio.tts'
  | 'audio.music'
  | 'audio.scene'
  | 'model3d.generate'

/** 模型实际可接收的输入媒体类型 */
export type MediaInput = 'text' | 'image' | 'video' | 'audio'

export const MEDIA_INPUTS: MediaInput[] = ['text', 'image', 'video', 'audio']

export const MEDIA_INPUT_LABEL: Record<MediaInput, string> = {
  text: '文本',
  image: '图片',
  video: '视频',
  audio: '音频'
}

/** 输入媒体显示名的 content key */
export const MEDIA_INPUT_LABEL_KEY: Record<MediaInput, string> = {
  text: 'mediaInput.text',
  image: 'mediaInput.image',
  video: 'mediaInput.video',
  audio: 'mediaInput.audio'
}

/** 输入媒体显示名；界面优先用翻译，未注册 i18n 时回退中文 */
export function mediaInputText(input: MediaInput): string {
  return sharedT(
    'content',
    MEDIA_INPUT_LABEL_KEY[input],
    undefined,
    MEDIA_INPUT_LABEL[input]
  )
}

export type ProviderType = 'openai-compat' | 'kling'

export interface ParamOption {
  value: string
  label: string
  /** content namespace 的显示名 key；界面优先用它，label 作为中文回退 */
  labelKey?: string
}

export interface ParamCondition {
  mode?: ModelModeId
  params?: Record<string, unknown>
}

export interface ParamForce {
  when: ParamCondition
  value: unknown
}

export interface ParamDeny {
  when: ParamCondition
  values: unknown[]
}

export type ParamTransport = 'body' | 'url' | 'query' | 'header' | 'control'

export interface ParamDef {
  key: string
  label: string
  /**
   * 最终发送路径；省略时等于 key。
   * 支持 `settings.audio`、`response_format[0].duration` 这类路径。
   * key 是界面/节点存储标识，wirePath 是真正进入请求的位置。
   */
  wirePath?: string
  /** 传输位置；url/query/header/branch 不参与 body 直传 */
  transport?: ParamTransport
  /** 迁移前的旧 key；仅运行时用于归一化旧节点和旧配置 */
  legacyKey?: string
  /** preset：内置默认参数；user：用户新增/覆盖的参数 */
  origin?: 'preset' | 'user'
  /** content namespace 的显示名 key；界面优先用它，label 作为中文回退 */
  labelKey?: string
  type: 'select' | 'number' | 'text' | 'boolean'
  /** 参数面板中的分组名称，例如「比例」「清晰度」「生成数量」 */
  group?: string
  /** 分组名的 content key */
  groupKey?: string
  options?: ParamOption[]
  defaultValue?: string | number | boolean
  min?: number
  max?: number
  /** 允许在 Prompt Bar 中不选预设、直接输入自定义值 */
  allowCustom?: boolean
  /** 给用户看的一句说明 */
  description?: string
  /** 说明的 content key */
  descriptionKey?: string
  /** v2：只在这些模式出现 */
  appliesTo?: ModelModeId[]
  /** v2：满足条件才显示 */
  when?: ParamCondition
  /** v2：满足条件时锁定值，可以写多条 */
  force?: ParamForce | ParamForce[]
  /** v2：这些字段存在时不发送当前字段 */
  forbid?: string[]
  /** v2：满足条件时禁用这些值，可以写多条 */
  deny?: ParamDeny | ParamDeny[]
  /**
   * 参数的语义角色。key 只是 wire 字段名；role 决定输出解析器如何使用它。
   * 未声明时按 key 名称推断，保持旧配置可用。
   */
  role?: ParamRole
  /** 被 profileOverrides 停用；保留定义但不显示、不发送 */
  disabled?: boolean
}

/** 参数显示名；界面优先用翻译，未注册 i18n 时回退中文 label */
export function paramLabelText(param: ParamDef): string {
  if (!param.labelKey) return param.label
  return sharedT('content', param.labelKey, undefined, param.label)
}

const KEY_ROLE: Record<string, ParamRole> = {
  ratio: 'ratio',
  aspect_ratio: 'ratio',
  size: 'size',
  resolution: 'resolution',
  width: 'width',
  height: 'height',
  duration: 'duration',
  seconds: 'duration',
  fps: 'fps',
  n: 'count',
  seed: 'seed',
  quality: 'quality',
  format: 'format',
  output_format: 'format',
  voice: 'voice',
  voice_id: 'voice',
  speed: 'speed',
  pitch: 'pitch'
}

/** 旧配置没有写 role 时，按 key 名称补齐；显式 role 优先 */
export function applyParamRoles(params: ParamDef[]): ParamDef[] {
  return params.map((param) => {
    if (param.role) return param
    const role = KEY_ROLE[param.key]
    return role ? { ...param, role } : param
  })
}

/** 参数分组名；没有分组时返回空串，由调用方决定回退 */
export function paramGroupText(param: ParamDef): string {
  if (!param.groupKey) return param.group ?? ''
  return sharedT('content', param.groupKey, undefined, param.group ?? '')
}

/** 参数说明；视频时长等文案用 min/max 插值 */
export function paramDescriptionText(param: ParamDef): string {
  if (!param.descriptionKey) return param.description ?? ''
  return sharedT(
    'content',
    param.descriptionKey,
    { min: param.min ?? '', max: param.max ?? '' },
    param.description ?? ''
  )
}

/** 选项显示名；界面优先用翻译，未注册 i18n 时回退中文 label */
export function optionLabelText(option: ParamOption): string {
  if (!option.labelKey) return option.label
  return sharedT('content', option.labelKey, undefined, option.label)
}

export type ModelFeature =
  | 'sequential'
  | 'layer'
  | 'ocr'
  | 'rgba'
  | 'audio'
  | 'last-frame'
  | 'multi-shot'
  | 'mask'

export interface ConfigSource {
  kind: 'preset' | 'template' | 'manual' | 'agent'
  url?: string
  retrievedAt?: string
  /** 最近一次人工/脚本验证能力的日期 */
  verifiedAt?: string
  confidence?: 'high' | 'medium' | 'low'
  notes?: string
}

export interface ModelDef {
  id: string
  name: string
  capability: Capability
  remoteModel: string
  params: ParamDef[]
  /** 实际可接收的输入媒体；缺省按能力、适配器和模板推断 */
  inputs?: MediaInput[]
  /** 最多可接收的参考图片数量；缺省或 0 表示不做数量限制 */
  maxImages?: number
  /** 最多可接收的参考音频数量；缺省或 0 表示不做数量限制 */
  maxAudios?: number
  /** 最多可接收的参考视频数量；缺省或 0 表示不做数量限制 */
  maxVideos?: number
  /** 支持以已有模型产物做重贴图（保留几何，仅重绘贴图） */
  retexture?: boolean
  /** 该模型支持的视频专用操作；缺省按 http-template 模板推断 */
  operations?: VideoOperationId[]
  /** v2 能力模式；缺省从 capability / inputs / operations 推断 */
  modes?: Array<ModelModeId | ModelModeConfig>
  /** 输出特性，例如组图、图层、OCR、原生音频 */
  features?: ModelFeature[]
  /** 同系列变体分组，仅用于 UI，不参与能力判断 */
  family?: string
  /** 协议模板 ID，仅用于展示和默认值 */
  protocol?: string
  /** 能力信息来源，Agent 生成时写入 */
  source?: ConfigSource
  /** 该模型只出现在指定类型的供应商下；缺省为 openai-compat */
  providerType?: ProviderType
  /** 生成执行器，缺省按 remoteModel 推断 */
  adapter?: string
  /** 本地适配器 ID；adapter 为 local:<id> 时由本地宿主执行 */
  localAdapter?: string
  /** http-template 执行器的请求/轮询模板 */
  template?: HttpTemplate
  /** 引用自哪个内置预设，用于恢复预设默认值 */
  preset?: string
  /**
   * 追加到适配器默认请求体的字段，支持 {{params.*}} / {{refs.*}} /
   * {{prompt}} / {{model}} 变量。适配器先构造默认 body，再合并这里的内容。
   */
  extraBody?: Record<string, unknown>
  /** 从默认请求体中删除的顶层字段，例如 Seedream 不支持 n */
  omitBody?: string[]
  /**
   * 输出参数契约。缺省时按 capability + params 推断，再退化为原样透传。
   * 显式声明用于官方预设和已知协议，避免从 key 名称猜测导致画幅丢失。
   */
  output?: OutputContract
  /** 用户对预设的局部覆盖；应用顺序为预设 → 覆盖 → 生成计划 */
  profileOverrides?: ModelProfileOverride
  /** 模型级运行策略 */
  runtime?: RuntimePolicy
  /** 模型级附加请求头 */
  headers?: Record<string, string>
}

export interface ModelInferenceInput {
  capability: Capability
  remoteModel?: string
  adapter?: string
  template?: HttpTemplate
  inputs?: MediaInput[]
  operations?: VideoOperationId[]
  modes?: Array<ModelModeId | ModelModeConfig>
}

function templateHasMode(
  template: HttpTemplate | undefined,
  mode: 'text' | 'image' | 'keyframe' | 'reference' | 'video'
): boolean {
  if (!template) return false
  if (template.mode === mode) return true
  if (
    typeof template.submit.path === 'object' &&
    mode in template.submit.path
  ) {
    return true
  }
  return Boolean(
    template.submit.bodyByMode && mode in template.submit.bodyByMode
  )
}

/**
 * 根据能力、模型名和模板推断输入能力。
 * 这里的默认值只用于旧配置和预设；用户可以在设置中覆盖。
 */
export function inferModelInputs(model: ModelInferenceInput): MediaInput[] {
  const explicitModes = normalizeModelModes(model.modes)
  if (explicitModes.length > 0) {
    const kinds = new Set<MediaInput>()
    for (const mode of explicitModes) {
      for (const kind of modeMediaKinds(mode)) kinds.add(kind as MediaInput)
    }
    return [...kinds]
  }

  if (model.capability === 'image.i2i') return ['text', 'image']
  if (model.capability === 'image.t2i') return ['text']

  if (model.capability === 'video.t2v') {
    if (model.adapter === 'http-template' && model.template) {
      const inputs: MediaInput[] = ['text']
      if (
        templateHasMode(model.template, 'image') ||
        templateHasMode(model.template, 'keyframe') ||
        templateHasMode(model.template, 'reference')
      ) {
        inputs.push('image')
      }
      if (templateHasMode(model.template, 'video')) inputs.push('video')
      return inputs
    }

    return ['text', 'image']
  }

  // 自定义 3D 模板同时覆盖文生 3D 与图生 3D；有显式 inputs 时在开头已返回
  if (model.capability === 'model3d.generate') {
    if (model.adapter === 'http-template') return ['text', 'image']
    return ['text']
  }

  return ['text']
}

/**
 * 推断旧配置的模式。
 *
 * 旧字段只有媒体类型，无法精确区分首帧、参考、编辑。这里只推断
 * 「最小可用模式」：宁可少列，也不要错误地声称支持某个模式。
 */
export function inferModelModes(model: ModelInferenceInput): ModelModeConfig[] {
  const explicit = normalizeModelModes(model.modes)
  if (explicit.length > 0) return explicit

  const inputs = model.inputs ?? inferModelInputs(model)
  const operations = model.operations ?? inferModelOperations(model)
  const modes: ModelModeConfig[] = []

  if (model.capability === 'image.i2i') {
    return [{ id: 'i2i' }]
  }

  if (model.capability === 'image.t2i') {
    modes.push({ id: 't2i' })
    if (inputs.includes('image')) modes.push({ id: 'i2i' })
    return modes
  }

  if (model.capability === 'video.t2v') {
    if (inputs.includes('text')) modes.push({ id: 't2v' })
    if (inputs.includes('image')) modes.push({ id: 'first-frame' })
    if (operations.includes('extend')) modes.push({ id: 'video-extend' })
    if (
      operations.includes('shot-retake') ||
      operations.includes('subject-remove') ||
      operations.includes('subject-modify') ||
      operations.includes('subject-replace')
    ) {
      modes.push({ id: 'video-edit' })
    }
    if (inputs.includes('video') && operations.length === 0) {
      modes.push({ id: 'reference' })
    }
    return modes
  }

  if (model.capability === 'model3d.generate') {
    if (inputs.includes('text')) modes.push({ id: 'text-to-3d' })
    if (inputs.includes('image')) modes.push({ id: 'image-to-3d' })
    return modes
  }

  return modes
}

export function modelModeConfigs(model: ModelDef): ModelModeConfig[] {
  return inferModelModes(model)
}

export function modelModeIds(model: ModelDef): ModelModeId[] {
  return modelModeConfigs(model).map((mode) => mode.id)
}

export function modelSupportsMode(model: ModelDef, mode: ModelModeId): boolean {
  return modelModeIds(model).includes(mode)
}

/** 汇总每个操作在模型所有模式里的最高支持级别 */
export function modelOperationSupport(
  model: ModelDef
): Record<VideoOperationId, OperationSupport> {
  const result: Record<VideoOperationId, OperationSupport> = {
    'shot-retake': 'none',
    extend: 'none',
    'subject-remove': 'none',
    'subject-modify': 'none',
    'subject-replace': 'none'
  }

  for (const mode of modelModeConfigs(model)) {
    for (const operation of modeOperationIds(mode)) {
      result[operation] = highestOperationSupport([
        result[operation],
        modeSupportsOperation(mode, operation)
      ])
    }
  }

  // 模型显式声明但模式未默认包含的操作，至少按 prompted 处理。
  for (const operation of model.operations ?? []) {
    result[operation] = highestOperationSupport([result[operation], 'prompted'])
  }

  return result
}

export interface ModeContext {
  kind: 'image' | 'video' | 'model3d' | null
  imageCount: number
  videoCount: number
  hasFirstFrame: boolean
  hasLastFrame: boolean
}

/**
 * 判断模型是否支持当前节点的输入组合。
 *
 * 只做保守判断：只要模型支持任意一种能接住当前素材的模式，就放行。
 * 这样可以避免误伤「一张图既可能是首帧，也可能是参考图」的情况。
 */
export function modelModeCompatibility(
  model: ModelDef,
  context: ModeContext
): { ok: boolean; reason?: string } {
  if (!context.kind) return { ok: true }

  const modes = modelModeIds(model)

  if (context.kind === 'model3d') {
    const mode = context.imageCount > 0 ? 'image-to-3d' : 'text-to-3d'
    return modes.includes(mode)
      ? { ok: true }
      : {
          ok: false,
          reason:
            context.imageCount > 0
              ? sharedT('errors', 'validation.provider.noImageInput')
              : sharedT('errors', 'validation.provider.noTextToImage')
        }
  }

  if (context.kind === 'image') {
    if (context.imageCount === 0) {
      return modes.includes('t2i')
        ? { ok: true }
        : {
            ok: false,
            reason: sharedT('errors', 'validation.provider.noTextToImage')
          }
    }
    return modes.includes('i2i')
      ? { ok: true }
      : {
          ok: false,
          reason: sharedT('errors', 'validation.provider.noImageInput')
        }
  }

  if (context.videoCount > 0) {
    return ['video-edit', 'video-extend', 'reference'].some((mode) =>
      modes.includes(mode as ModelModeId)
    )
      ? { ok: true }
      : {
          ok: false,
          reason: sharedT('errors', 'validation.provider.noVideoInput')
        }
  }

  if (
    context.imageCount >= 2 &&
    context.hasFirstFrame &&
    context.hasLastFrame
  ) {
    return modes.includes('first-last') || modes.includes('reference')
      ? { ok: true }
      : {
          ok: false,
          reason: sharedT('errors', 'validation.provider.noFirstLast')
        }
  }

  if (context.imageCount > 0) {
    return ['first-frame', 'first-last', 'reference'].some((mode) =>
      modes.includes(mode as ModelModeId)
    )
      ? { ok: true }
      : {
          ok: false,
          reason: sharedT('errors', 'validation.provider.noImageInput')
        }
  }

  return modes.includes('t2v') || modes.includes('reference')
    ? { ok: true }
    : {
        ok: false,
        reason: sharedT('errors', 'validation.provider.noTextToVideo')
      }
}

/** 根据当前素材推断默认模式：无素材走文生，有素材走全能参考 */
export function inferActiveMode(
  model: ModelDef,
  context: ModeContext
): ModelModeId | undefined {
  if (!context.kind) return undefined

  const modes = modelModeIds(model)

  if (context.kind === 'model3d') {
    if (context.imageCount > 0) {
      return modes.includes('image-to-3d') ? 'image-to-3d' : undefined
    }
    return modes.includes('text-to-3d') ? 'text-to-3d' : undefined
  }

  if (context.kind === 'image') {
    if (context.imageCount === 0) {
      return modes.includes('t2i') ? 't2i' : undefined
    }
    if (modes.includes('i2i')) return 'i2i'
    return undefined
  }

  if (context.videoCount > 0) {
    if (modes.includes('video-edit')) return 'video-edit'
    if (modes.includes('video-extend')) return 'video-extend'
    return modes.includes('reference') ? 'reference' : undefined
  }

  if (context.imageCount > 0) {
    return modes.includes('reference') ? 'reference' : undefined
  }

  return modes.includes('t2v') ? 't2v' : undefined
}

/** 显式 inputs 优先；否则按模式、适配器和模型名推断 */
export function modelInputs(model: ModelDef): MediaInput[] {
  if (model.inputs && model.inputs.length > 0) return model.inputs
  return inferModelInputs(model)
}

/** 返回模型缺少的必需输入 */
export function missingInputsFor(
  model: ModelDef,
  required: MediaInput[]
): MediaInput[] {
  const available = new Set(modelInputs(model))
  return required.filter((input) => !available.has(input))
}

/**
 * 是否支持视频参考音频。
 *
 * `features` 的语义是输出特性（例如原生音频），不能拿来判断输入能力；
 * 这里优先看显式 `inputs`，未声明时只对已知适配器兜底。
 */
export function supportsReferenceAudio(model: ModelDef): boolean {
  if (model.inputs && model.inputs.length > 0) {
    return model.inputs.includes('audio')
  }
  if (model.adapter === 'agnes-video') return true
  return (
    inferAdapterForModel({
      remoteModel: model.remoteModel,
      capability: model.capability
    }) === 'agnes-video'
  )
}

function templateContains(
  template: HttpTemplate | undefined,
  token: string
): boolean {
  if (!template) return false
  return JSON.stringify(template).includes(token)
}

/** 用户显式声明优先；否则按 http-template 中使用的变量推断 */
export function inferModelOperations(
  model: ModelInferenceInput
): VideoOperationId[] {
  const explicitModes = normalizeModelModes(model.modes)
  if (explicitModes.length > 0) {
    const result: VideoOperationId[] = []
    for (const mode of explicitModes) {
      for (const operation of modeOperationIds(mode)) {
        if (
          modeSupportsOperation(mode, operation) !== 'none' &&
          !result.includes(operation)
        ) {
          result.push(operation)
        }
      }
    }
    return result
  }

  if (model.operations !== undefined) return model.operations
  if (model.capability !== 'video.t2v') return []
  if (model.adapter !== 'http-template' || !model.template) return []

  const result: VideoOperationId[] = []
  const hasRange =
    templateContains(model.template, 'video.start') ||
    templateContains(model.template, 'video.end')
  const hasExtend =
    templateContains(model.template, 'video.duration') ||
    templateContains(model.template, 'video.direction')

  if (hasRange) result.push('shot-retake')
  if (hasExtend) result.push('extend')
  return result
}

export function modelOperations(model: ModelDef): VideoOperationId[] {
  // 用户显式保存过操作声明时以用户为准，允许配置未在模式里声明的能力
  if (model.operations !== undefined) return model.operations

  if (model.modes && model.modes.length > 0) {
    return (
      Object.entries(modelOperationSupport(model)) as Array<
        [VideoOperationId, OperationSupport]
      >
    )
      .filter(([, support]) => support !== 'none')
      .map(([operation]) => operation)
  }

  return inferModelOperations(model)
}

export function modelSupportsOperation(
  model: ModelDef,
  operation: VideoOperationId
): boolean {
  return modelOperations(model).includes(operation)
}


export interface ProviderConfig {
  id: string
  name: string
  type: ProviderType
  baseUrl: string
  headers?: Record<string, string>
  auth?: ProviderAuth
  discovery?: ProviderDiscovery
  probe?: ProviderProbe
  runtime?: RuntimePolicy
  models: ModelDef[]
  hasKey: boolean
  hasSecret: boolean
  createdAt: string
  updatedAt: string
}

export interface ProviderInput {
  id?: string
  type?: ProviderType
  name: string
  baseUrl: string
  /** 附加到该供应商所有请求的自定义请求头；值支持 ${ENV_NAME} */
  headers?: Record<string, string>
  apiKey?: string
  secretKey?: string
  /** 额外密钥字段（如 clientSecret / refreshToken / serviceAccount） */
  secrets?: Record<string, string>
  auth?: ProviderAuth
  discovery?: ProviderDiscovery
  probe?: ProviderProbe
  runtime?: RuntimePolicy
  models: ModelDef[]
}

export interface ConnectionTestInput {
  id?: string
  type?: ProviderType
  baseUrl: string
  headers?: Record<string, string>
  apiKey?: string
  secretKey?: string
  secrets?: Record<string, string>
  auth?: ProviderAuth
  discovery?: ProviderDiscovery
  probe?: ProviderProbe
  runtime?: RuntimePolicy
}

export interface ConnectionTestResult {
  ok: boolean
  message: string
  /** 无可用探针时跳过连接测试（非失败） */
  skipped?: boolean
}

export interface FetchModelsResult {
  ok: boolean
  message: string
  models: string[]
  details?: import('./discovery').DiscoveredModel[]
}

export const CAPABILITY_LABEL: Record<Capability, string> = {
  'image.t2i': '文生图',
  'image.i2i': '图生图',
  'text.chat': '文本对话',
  'video.t2v': '文生视频',
  'audio.tts': '语音合成',
  'audio.music': '音乐生成',
  'audio.scene': '场景音频',
  'model3d.generate': '3D 模型生成'
}

/** 能力显示名的 content key */
export const CAPABILITY_LABEL_KEY: Record<Capability, string> = {
  'image.t2i': 'capability.imageT2i',
  'image.i2i': 'capability.imageI2i',
  'text.chat': 'capability.textChat',
  'video.t2v': 'capability.videoT2v',
  'audio.tts': 'capability.audioTts',
  'audio.music': 'capability.audioMusic',
  'audio.scene': 'capability.audioScene',
  'model3d.generate': 'capability.model3dGenerate'
}

/** 能力显示名；界面优先用翻译，未注册 i18n 时回退中文 */
export function capabilityText(capability: Capability): string {
  return sharedT(
    'content',
    CAPABILITY_LABEL_KEY[capability],
    undefined,
    CAPABILITY_LABEL[capability]
  )
}

export const MODEL_PRESETS: ModelDef[] = Array.from(
  modelPresetsData as unknown as ModelDef[]
)

export function applyModelPresetsOverride(presets: readonly ModelDef[]): void {
  MODEL_PRESETS.splice(0, MODEL_PRESETS.length, ...presets)
}

/** 旧 preset ID → 新 ID；保存过的配置不需要改 preset 字段即可继续解析 */
export const PRESET_ALIASES: Record<string, string> = {
  'gpt-image-1': 'gpt-image-2-6',
  'doubao-seedance': 'doubao-seedance-2-5'
}

export function findModelPreset(id: string | undefined): ModelDef | undefined {
  if (!id) return undefined
  const canonical = PRESET_ALIASES[id] ?? id
  return MODEL_PRESETS.find((model) => model.id === canonical)
}

/** 用户自定义模型通常只有 remoteModel，没有 preset id；按接口模型 ID 回退。 */
export function findModelPresetByRemoteModel(
  remoteModel: string | undefined
): ModelDef | undefined {
  if (!remoteModel) return undefined
  return MODEL_PRESETS.find((model) => model.remoteModel === remoteModel)
}
