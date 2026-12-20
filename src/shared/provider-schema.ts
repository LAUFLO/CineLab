import type { HttpTemplate } from './http-template'
import type { OutputContract, ParamRole } from './output/types'
import { applyParamWirePaths } from './param-wire-paths'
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
  /** 最多可接收的参考图片数量；缺省表示未声明，不做数量限制 */
  maxImages?: number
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
  const remote = model.remoteModel ?? ''
  const explicitModes = normalizeModelModes(model.modes)
  if (explicitModes.length > 0) {
    const kinds = new Set<MediaInput>()
    for (const mode of explicitModes) {
      for (const kind of modeMediaKinds(mode)) kinds.add(kind as MediaInput)
    }
    // 可选参考媒体不参与通用推导，已知模型需要补回
    if (/^agnes-video-2\.5-flash/i.test(remote)) {
      kinds.add('audio')
    } else if (/^agnes-video-2\.5/i.test(remote)) {
      kinds.add('audio')
      kinds.add('video')
    }
    return [...kinds]
  }

  if (model.capability === 'image.i2i') return ['text', 'image']
  if (model.capability === 'image.t2i') {
    // Agnes 图像接口在请求体里支持参考图，但预设能力仍是 t2i
    if (/^agnes-image/i.test(remote)) return ['text', 'image']
    return ['text']
  }

  if (model.capability === 'video.t2v') {
    if (/^agnes-video-2\.5-flash/i.test(remote)) {
      return ['text', 'image', 'audio']
    }
    if (/^agnes-video-2\.5/i.test(remote)) {
      return ['text', 'image', 'video', 'audio']
    }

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
  return (
    model.adapter === 'agnes-video' || /^agnes-video/i.test(model.remoteModel)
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
  models: ModelDef[]
}

export interface ConnectionTestInput {
  id?: string
  type?: ProviderType
  baseUrl: string
  headers?: Record<string, string>
  apiKey?: string
  secretKey?: string
}

export interface ConnectionTestResult {
  ok: boolean
  message: string
}

export interface FetchModelsResult {
  ok: boolean
  message: string
  models: string[]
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

const RAW_MODEL_PRESETS: ModelDef[] = [
  {
    id: 'gpt-image-2-6',
    name: 'GPT Image 2.6',
    capability: 'image.t2i',
    remoteModel: 'gpt-image-2.6-sunburst',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'quality',
        label: '画质',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'low', label: '低' },
          { value: 'medium', label: '中' },
          { value: 'high', label: '高' },
          { value: 'xhigh', label: '极高' },
          { value: 'max', label: '最高' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      }
    ]
  },
  {
    id: 'mai-image-2-6',
    name: 'MAI Image 2.6',
    capability: 'image.t2i',
    remoteModel: 'MAI-Image-2.6',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'quality',
        label: '画质',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'low', label: '低' },
          { value: 'medium', label: '中' },
          { value: 'high', label: '高' },
          { value: 'xhigh', label: '极高' },
          { value: 'max', label: '最高' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      }
    ]
  },
  {
    id: 'gpt-image-2-5-sunburst',
    name: 'GPT Image 2.5 Sunburst',
    capability: 'image.t2i',
    remoteModel: 'gpt-image-2.5-sunburst',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'quality',
        label: '质量',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'low', label: '低' },
          { value: 'medium', label: '中' },
          { value: 'high', label: '高' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      }
    ]
  },
  {
    id: 'gpt-image-2-5-flare',
    name: 'GPT Image 2.5 Flare',
    capability: 'image.t2i',
    remoteModel: 'gpt-image-2.5-flare',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'quality',
        label: '质量',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'low', label: '低' },
          { value: 'medium', label: '中' },
          { value: 'high', label: '高' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      }
    ]
  },
  {
    id: 'dall-e-3',
    name: 'DALL·E 3',
    capability: 'image.t2i',
    remoteModel: 'dall-e-3',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1792x1024', label: '16:9' },
          { value: '1024x1792', label: '9:16' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'quality',
        label: '画质',
        type: 'select',
        options: [
          { value: 'standard', label: '标准' },
          { value: 'hd', label: '高清' }
        ],
        defaultValue: 'standard'
      }
    ]
  },
  {
    id: 'qwen-image-3-0',
    name: '通义千问图像 3.0',
    capability: 'image.t2i',
    remoteModel: 'qwen-image-3.0',
    adapter: 'http-template',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        role: 'size',
        type: 'text',
        defaultValue: '1328*1328',
        description: '宽*高，宽高 512–2048，比例 1:8–8:1。',
        descriptionKey: 'param.description.qwenImageSize'
      },
      {
        key: 'n',
        label: '数量',
        role: 'count',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 4
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ],
    output: {
      strategy: 'native-size',
      wire: { size: 'size' },
      sizes: ['1328*1328', '1664*928', '928*1664', '1472*1140', '1140*1472'],
      allowCustomSize: true,
      pixel: {
        minEdge: 512,
        maxEdge: 2048,
        minAspect: 0.125,
        maxAspect: 8
      },
      fallback: 'nearest'
    }
  },
  {
    id: 'krea-3',
    name: 'Krea 3',
    capability: 'image.t2i',
    remoteModel: 'krea/v3',
    adapter: 'http-template',
    protocol: 'fal-krea-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'image_size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: 'square_hd', label: '方形 HD' },
          { value: 'landscape_16_9', label: '横向 16:9' },
          { value: 'portrait_16_9', label: '纵向 16:9' },
          { value: 'landscape_4_3', label: '横向 4:3' },
          { value: 'portrait_4_3', label: '纵向 4:3' }
        ],
        defaultValue: 'square_hd'
      },
      {
        key: 'seed',
        label: '随机种子',
        type: 'number',
        min: 0
      }
    ],
  },
  {
    id: 'qwen-image-3-0-pro',
    name: '通义千问图像 3.0 Pro',
    capability: 'image.t2i',
    remoteModel: 'qwen-image-3.0-pro',
    adapter: 'http-template',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'text',
        role: 'size',
        defaultValue: '1328*1328',
        description: '宽*高，宽高 512–2048，比例 1:8–8:1。',
        descriptionKey: 'param.description.qwenImageSize'
      },
      {
        key: 'n',
        label: '数量',
        role: 'count',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 4
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ],
    output: {
      strategy: 'native-size',
      wire: { size: 'size' },
      sizes: ['1328*1328', '1664*928', '928*1664', '1472*1140', '1140*1472'],
      allowCustomSize: true,
      pixel: {
        minEdge: 512,
        maxEdge: 2048,
        minAspect: 0.125,
        maxAspect: 8
      },
      fallback: 'nearest'
    }
  },
  {
    id: 'qwen-image-2-5',
    name: '通义千问图像 2.5',
    capability: 'image.t2i',
    remoteModel: 'qwen-image-2.5',
    adapter: 'http-template',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'text',
        role: 'size',
        defaultValue: '1328*1328',
        description: '宽*高，宽高 512–1440，比例 1:4–4:1。',
        descriptionKey: 'param.description.qwenImageSize'
      },
      {
        key: 'n',
        label: '数量',
        role: 'count',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 4
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ],
    output: {
      strategy: 'native-size',
      wire: { size: 'size' },
      sizes: ['1328*1328', '1664*928', '928*1664'],
      allowCustomSize: true,
      pixel: {
        minEdge: 512,
        maxEdge: 1440,
        minAspect: 0.25,
        maxAspect: 4
      },
      fallback: 'nearest'
    }
  },
  {
    id: 'glm-image',
    name: 'GLM-Image',
    capability: 'image.t2i',
    remoteModel: 'glm-image',
    adapter: 'http-template',
    protocol: 'zhipu-image-async',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1280x1280', label: '1:1' },
          { value: '1728x960', label: '16:9' },
          { value: '960x1728', label: '9:16' }
        ],
        defaultValue: '1280x1280'
      },
      {
        key: 'quality',
        label: '画质',
        type: 'select',
        role: 'quality',
        options: [{ value: 'hd', label: '高清' }],
        defaultValue: 'hd'
      },
      {
        key: 'watermark_enabled',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'cogview-4',
    name: 'CogView-4',
    capability: 'image.t2i',
    remoteModel: 'cogview-4',
    adapter: 'http-template',
    protocol: 'zhipu-image',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1344x768', label: '16:9' },
          { value: '768x1344', label: '9:16' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'quality',
        label: '质量',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'standard', label: '标准' },
          { value: 'hd', label: '高清' }
        ],
        defaultValue: 'standard'
      }
    ]
  },
  {
    id: 'cogview-3-flash',
    name: 'CogView-3-Flash',
    capability: 'image.t2i',
    remoteModel: 'cogview-3-flash',
    adapter: 'http-template',
    protocol: 'zhipu-image',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1344x768', label: '16:9' },
          { value: '768x1344', label: '9:16' }
        ],
        defaultValue: '1024x1024'
      }
    ]
  },
  {
    id: 'cogvideox-3',
    name: 'CogVideoX-3',
    capability: 'video.t2v',
    remoteModel: 'cogvideox-3',
    adapter: 'http-template',
    protocol: 'zhipu-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 5,
        max: 10
      },
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1920x1080', label: '16:9' },
          { value: '1080x1920', label: '9:16' },
          { value: '1024x1024', label: '1:1' },
          { value: '1344x768', label: '7:4' },
          { value: '768x1344', label: '4:7' },
          { value: '1440x720', label: '2:1' },
          { value: '720x1440', label: '1:2' }
        ],
        defaultValue: '1920x1080'
      },
      {
        key: 'fps',
        label: '帧率',
        type: 'select',
        options: [
          { value: '30', label: '30 fps' },
          { value: '60', label: '60 fps' }
        ],
        defaultValue: '30'
      },
      {
        key: 'with_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o mini',
    capability: 'text.chat',
    remoteModel: 'gpt-4o-mini',
    inputs: ['text'],
    params: [
      {
        key: 'temperature',
        label: '温度',
        type: 'number',
        defaultValue: 0.7,
        min: 0,
        max: 2
      },
      {
        key: 'max_tokens',
        label: '最大输出 token',
        type: 'number',
        defaultValue: 2048,
        min: 64,
        max: 32768
      }
    ]
  },
  {
    id: 'doubao-seedance-2-5',
    name: 'Seedance 2.5 视频',
    capability: 'video.t2v',
    remoteModel: 'doubao-seedance-2-5-260628',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 4,
        max: 30
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'hyper3d-gen2',
    name: 'Hyper3D Gen2（影眸）',
    capability: 'model3d.generate',
    remoteModel: 'hyper3d-gen2-260112',
    adapter: 'volcengine-3d',
    inputs: ['text', 'image'],
    maxImages: 5,
    modes: ['text-to-3d', 'image-to-3d'],
    params: [
      { key: 'subdivisionlevel', label: '面数档位', type: 'select', options: [{ value: 'low', label: '低' }, { value: 'medium', label: '中' }, { value: 'high', label: '高' }], defaultValue: 'low', description: '面数档位随网格形状而定，默认低档' },
      { key: 'fileformat', label: '输出格式', type: 'select', options: [{ value: 'glb', label: 'GLB' }, { value: 'obj', label: 'OBJ' }, { value: 'usdz', label: 'USDZ' }, { value: 'fbx', label: 'FBX' }, { value: 'stl', label: 'STL' }], defaultValue: 'glb' },
      { key: 'material', label: '材质', type: 'select', options: [{ value: 'PBR', label: 'PBR' }, { value: 'Shaded', label: '风格化' }, { value: 'All', label: '全部' }, { value: 'None', label: '白模' }], defaultValue: 'PBR' },
      { key: 'mesh_mode', label: '网格形状', type: 'select', options: [{ value: 'Quad', label: '四边面' }, { value: 'Raw', label: '三角面' }], defaultValue: 'Quad' },
      { key: 'hd_texture', label: '高清纹理', type: 'boolean', defaultValue: false },
      { key: 'addons', label: '纹理增强', type: 'select', options: [{ value: '', label: '默认 2K' }, { value: 'HighPack', label: '4K' }], defaultValue: '' },
      { key: 'TAPose', label: 'T/A 姿势', type: 'boolean', defaultValue: false, description: '类人模型强制标准绑定姿势' },
      { key: 'use_original_alpha', label: '保留透明区域', type: 'boolean', defaultValue: false },
      { key: 'seed', label: '随机种子', type: 'number', min: 0, max: 65535 }
    ]
  },
  {
    id: 'doubao-seed3d-2-0',
    name: 'Seed3D 2.0 图生3D',
    capability: 'model3d.generate',
    remoteModel: 'doubao-seed3d-2-0-260328',
    adapter: 'volcengine-3d',
    inputs: ['image'],
    maxImages: 1,
    modes: ['image-to-3d'],
    params: [
      { key: 'subdivisionlevel', label: '面数档位', type: 'select', options: [{ value: 'low', label: '低（约10万面）' }, { value: 'medium', label: '中（约50万面）' }, { value: 'high', label: '高（约100万面）' }], defaultValue: 'low' },
      { key: 'fileformat', label: '输出格式', type: 'select', options: [{ value: 'glb', label: 'GLB' }, { value: 'obj', label: 'OBJ' }, { value: 'usd', label: 'USD' }, { value: 'usdz', label: 'USDZ' }], defaultValue: 'glb' }
    ]
  },
  {
    id: 'hitem3d-2-0',
    name: 'Hitem3D 2.0（数美）',
    capability: 'model3d.generate',
    remoteModel: 'hitem3d-2-0-251223',
    adapter: 'volcengine-3d',
    inputs: ['image'],
    maxImages: 4,
    modes: ['image-to-3d'],
    params: [
      { key: 'resolution', label: '分辨率', type: 'select', options: [{ value: '1536', label: '标准 1536' }, { value: '1536pro', label: '高精 1536pro' }], defaultValue: '1536' },
      { key: 'request_type', label: '生成类型', type: 'select', options: [{ value: '3', label: '纹理模型' }, { value: '1', label: '白模' }], defaultValue: '3' },
      { key: 'ff', label: '输出格式', type: 'select', options: [{ value: '2', label: 'GLB' }, { value: '1', label: 'OBJ' }, { value: '5', label: 'USDZ' }, { value: '4', label: 'FBX' }, { value: '3', label: 'STL' }], defaultValue: '2' },
      { key: 'face', label: '目标面数', type: 'number', min: 100000, max: 2000000, description: '100000–2000000，不填为默认' }
    ]
  },
  {
    id: 'tripo-h3-5',
    name: 'Tripo H3.5',
    capability: 'model3d.generate',
    remoteModel: 'v3.5-20261108',
    adapter: 'tripo-3d',
    inputs: ['text', 'image'],
    maxImages: 4,
    retexture: true,
    modes: ['text-to-3d', 'image-to-3d'],
    params: [
      { key: 'texture', label: '带纹理', type: 'boolean', defaultValue: true },
      { key: 'pbr', label: 'PBR 材质', type: 'boolean', defaultValue: true },
      { key: 'texture_quality', label: '纹理质量', type: 'select', options: [{ value: 'standard', label: '标准' }, { value: 'detailed', label: '高清' }], defaultValue: 'standard' },
      { key: 'face_limit', label: '面数上限', type: 'number', min: 500, max: 5000000, description: '不填为自适应' },
      { key: 'negative_prompt', label: '反向提示词', type: 'text' }
    ]
  },
  {
    id: 'tripo-h3-1',
    name: 'Tripo H3.1',
    capability: 'model3d.generate',
    remoteModel: 'v3.1-20260211',
    adapter: 'tripo-3d',
    inputs: ['text', 'image'],
    maxImages: 4,
    retexture: true,
    modes: ['text-to-3d', 'image-to-3d'],
    params: [
      { key: 'texture', label: '带纹理', type: 'boolean', defaultValue: true },
      { key: 'pbr', label: 'PBR 材质', type: 'boolean', defaultValue: true },
      { key: 'texture_quality', label: '纹理质量', type: 'select', options: [{ value: 'standard', label: '标准' }, { value: 'detailed', label: '高清' }], defaultValue: 'standard' },
      { key: 'face_limit', label: '面数上限', type: 'number', min: 500, max: 2000000, description: '不填为自适应' },
      { key: 'quad', label: '四边面网格', type: 'boolean', defaultValue: false, description: '开启后输出 FBX' },
      { key: 'smart_low_poly', label: '智能低模', type: 'boolean', defaultValue: false },
      { key: 'negative_prompt', label: '反向提示词', type: 'text' }
    ]
  },
  {
    id: 'meshy-7-5',
    name: 'Meshy 7.5',
    capability: 'model3d.generate',
    remoteModel: 'meshy-7.5',
    adapter: 'meshy-3d',
    inputs: ['text', 'image'],
    maxImages: 4,
    retexture: true,
    modes: ['text-to-3d', 'image-to-3d'],
    params: [
      { key: 'should_texture', label: '带纹理', type: 'boolean', defaultValue: true },
      { key: 'enable_pbr', label: 'PBR 材质', type: 'boolean', defaultValue: true },
      { key: 'target_format', label: '输出格式', type: 'select', options: [{ value: 'glb', label: 'GLB' }, { value: 'fbx', label: 'FBX' }, { value: 'obj', label: 'OBJ' }, { value: 'usdz', label: 'USDZ' }], defaultValue: 'glb' },
      { key: 'geometry_resolution', label: '几何精度', type: 'select', options: [{ value: 'standard', label: '标准' }, { value: '2k', label: '超精 2K' }, { value: '4k', label: '超精 4K' }], defaultValue: 'standard' },
      { key: 'add_low_poly', label: '低多边形', type: 'boolean', defaultValue: false }
    ]
  },
  {
    id: 'meshy-6-lite',
    name: 'Meshy 6 Lite',
    capability: 'model3d.generate',
    remoteModel: 'meshy-6-lite',
    adapter: 'meshy-3d',
    inputs: ['text', 'image'],
    maxImages: 4,
    retexture: true,
    modes: ['text-to-3d', 'image-to-3d'],
    params: [
      { key: 'should_texture', label: '带纹理', type: 'boolean', defaultValue: true },
      { key: 'enable_pbr', label: 'PBR 材质', type: 'boolean', defaultValue: true },
      { key: 'target_format', label: '输出格式', type: 'select', options: [{ value: 'glb', label: 'GLB' }, { value: 'fbx', label: 'FBX' }, { value: 'obj', label: 'OBJ' }, { value: 'usdz', label: 'USDZ' }], defaultValue: 'glb' }
    ]
  },
  {
    id: 'doubao-seedance-2-6',
    name: 'Seedance 2.6',
    capability: 'video.t2v',
    remoteModel: 'doubao-seedance-2-6',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 4,
        max: 30
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'doubao-seedance-2-5-flash',
    name: 'Seedance 2.5 Flash',
    capability: 'video.t2v',
    remoteModel: 'doubao-seedance-2-5-flash-260628',
    inputs: ['text', 'image'],
    maxImages: 4,
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 4,
        max: 12
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'doubao-seedance-2-6-flash',
    name: 'Seedance 2.6 Flash',
    capability: 'video.t2v',
    remoteModel: 'doubao-seedance-2-6-flash',
    inputs: ['text', 'image'],
    maxImages: 4,
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 4,
        max: 12
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'doubao-seedance-2-0',
    name: 'Seedance 2.0',
    capability: 'video.t2v',
    remoteModel: 'doubao-seedance-2-0-260128',
    inputs: ['text', 'image', 'video'],
    maxImages: 9,
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 4,
        max: 15
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'kling-omni',
    name: 'Kling 3.0 Omni 视频编辑',
    capability: 'video.t2v',
    remoteModel: 'kling-v3-omni',
    adapter: 'kling-video',
    providerType: 'kling',
    inputs: ['text', 'image', 'video'],
    modes: [{ id: 'video-edit' }],
    operations: ['subject-remove', 'subject-modify', 'subject-replace'],
    params: [
      {
        key: 'mode',
        label: '模式',
        type: 'select',
        options: [
          { value: 'std', label: '标准' },
          { value: 'pro', label: '高品质' }
        ],
        defaultValue: 'pro',
        description:
          '标准=720P，高品质=1080P；主体编辑需要重绘背景，默认高品质。'
      },
      {
        key: 'keep_original_sound',
        label: '保留原声',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'seedance-2-5-edit',
    name: 'Seedance 2.5 视频编辑',
    capability: 'video.t2v',
    remoteModel: 'doubao-seedance-2-5-260628',
    adapter: 'volcengine-video',
    inputs: ['text', 'image', 'video'],
    modes: [{ id: 'video-edit' }],
    operations: ['subject-remove', 'subject-modify', 'subject-replace'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        options: [
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'doubao-seedream-5',
    name: 'Seedream 5.0 Pro',
    capability: 'image.t2i',
    remoteModel: 'doubao-seedream-5-0-pro-260628',
    inputs: ['text', 'image'],
    // 5.0 pro 不支持组图，不能发送 n
    omitBody: ['n'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1K', label: '1K' },
          { value: '1.5K', label: '1.5K' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '2K'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'background',
        label: '背景',
        type: 'select',
        options: [
          { value: 'opaque', label: '不透明' },
          { value: 'transparent', label: '透明' }
        ],
        defaultValue: 'opaque'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        options: [
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG' }
        ],
        defaultValue: 'jpeg'
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      },
      {
        key: 'layer_decomposition',
        label: '图层拆分',
        type: 'boolean',
        group: '图层',
        appliesTo: ['layer'],
        defaultValue: false
      }
    ]
  },
  {
    id: 'doubao-seedream-5-5',
    name: 'Seedream 5.5',
    capability: 'image.t2i',
    remoteModel: 'doubao-seedream-5-5-261028',
    inputs: ['text', 'image'],
    // 5.5 不支持组图
    omitBody: ['n'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1K', label: '1K' },
          { value: '1.5K', label: '1.5K' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '2K'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'background',
        label: '背景',
        type: 'select',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'opaque', label: '不透明' },
          { value: 'transparent', label: '透明' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPEG' }
        ],
        defaultValue: 'png'
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      },
      {
        key: 'layer_decomposition',
        label: '图层拆分',
        type: 'boolean',
        group: '图层',
        appliesTo: ['layer'],
        defaultValue: false
      },
      {
        key: 'layer_max_images',
        label: '最多图层数',
        type: 'number',
        group: '图层',
        appliesTo: ['layer'],
        defaultValue: 30,
        min: 2,
        max: 100
      },
      {
        key: 'text_recognition',
        label: '识别文字',
        type: 'boolean',
        group: '图层',
        appliesTo: ['layer'],
        defaultValue: true
      }
    ]
  },
  {
    id: 'tts-1',
    name: 'OpenAI TTS',
    capability: 'audio.tts',
    remoteModel: 'tts-1',
    inputs: ['text'],
    params: [
      {
        key: 'voice',
        label: '音色',
        type: 'select',
        options: [
          { value: 'alloy', label: 'Alloy' },
          { value: 'echo', label: 'Echo' },
          { value: 'fable', label: 'Fable' },
          { value: 'onyx', label: 'Onyx' },
          { value: 'nova', label: 'Nova' },
          { value: 'shimmer', label: 'Shimmer' }
        ],
        defaultValue: 'alloy'
      },
      {
        key: 'speed',
        label: '语速',
        type: 'select',
        options: [
          { value: '0.75', label: '0.75x' },
          { value: '1', label: '1.0x' },
          { value: '1.25', label: '1.25x' },
          { value: '1.5', label: '1.5x' }
        ],
        defaultValue: '1'
      },
      {
        key: 'format',
        label: '格式',
        type: 'select',
        options: [
          { value: 'mp3', label: 'MP3' },
          { value: 'opus', label: 'Opus' },
          { value: 'aac', label: 'AAC' },
          { value: 'wav', label: 'WAV' }
        ],
        defaultValue: 'mp3'
      }
    ]
  },
  {
    id: 'suno-music',
    name: 'Suno Music',
    capability: 'audio.music',
    remoteModel: 'suno-music',
    inputs: ['text'],
    params: [
      {
        key: 'mode',
        label: '版本',
        type: 'select',
        options: [
          { value: 'v5_5', label: 'v5.5' },
          { value: 'v4_5', label: 'v4.5' },
          { value: 'v4', label: 'v4' }
        ],
        defaultValue: 'v5_5'
      },
      {
        key: 'instrumental',
        label: '类型',
        type: 'select',
        options: [
          { value: 'false', label: '歌曲' },
          { value: 'true', label: '纯音乐' }
        ],
        defaultValue: 'false'
      }
    ]
  },
  {
    id: 'vidu-q2',
    name: 'Vidu Q2',
    capability: 'video.t2v',
    remoteModel: 'viduq2-pro',
    adapter: 'http-template',
    protocol: 'vidu-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 4,
        max: 16
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '360p', label: '360P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'vidu-q4',
    name: 'Vidu Q4',
    capability: 'video.t2v',
    remoteModel: 'viduq4-preview',
    adapter: 'http-template',
    protocol: 'vidu-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 4,
        max: 16
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '540p', label: '540P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '2K', label: '2K' },
          { value: '4K', label: '4K' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'vidu-i2-5-solis',
    name: 'Vidu i2.5 Solis',
    capability: 'image.t2i',
    remoteModel: 'vidu/vidu-i2.5-solis_reference2image',
    adapter: 'http-template',
    protocol: 'bailian-vidu-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024*1024', label: '1024x1024' },
          { value: '1536*1024', label: '1536x1024' },
          { value: '1024*1536', label: '1024x1536' },
          { value: '2048*2048', label: '2048x2048' }
        ],
        allowCustom: true,
        defaultValue: '1024*1024'
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      },
      {
        key: 'quality',
        label: '质量',
        type: 'text',
        defaultValue: 'Std'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPEG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'png'
      }
    ]
  },
  {
    id: 'vidu-i2-5-fos',
    name: 'Vidu i2.5 FOS',
    capability: 'image.t2i',
    remoteModel: 'vidu/vidu-i2.5-fos_reference2image',
    adapter: 'http-template',
    protocol: 'bailian-vidu-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024*1024', label: '1024x1024' },
          { value: '1536*1024', label: '1536x1024' },
          { value: '1024*1536', label: '1024x1536' },
          { value: '2048*2048', label: '2048x2048' }
        ],
        allowCustom: true,
        defaultValue: '1024*1024'
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      },
      {
        key: 'quality',
        label: '质量',
        type: 'text',
        defaultValue: 'Std'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPEG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'png'
      }
    ]
  },
  {
    id: 'minimax-h3',
    name: 'MiniMax H3',
    capability: 'video.t2v',
    remoteModel: 'MiniMax-H3',
    adapter: 'minimax-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        defaultValue: 6,
        min: 4,
        max: 10
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        options: [
          { value: '768P', label: '768P' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '768P'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'minimax-hailuo-23',
    name: 'MiniMax Hailuo 2.3',
    capability: 'video.t2v',
    remoteModel: 'MiniMax-Hailuo-2.3',
    adapter: 'minimax-legacy',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        defaultValue: 6,
        min: 6,
        max: 10
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        options: [
          { value: '768P', label: '768P' },
          { value: '1080P', label: '1080P' }
        ],
        defaultValue: '768P'
      }
    ]
  },
  {
    id: 'minimax-h3-highspeed',
    name: 'MiniMax H3 Highspeed',
    capability: 'video.t2v',
    remoteModel: 'MiniMax-H3-Highspeed',
    adapter: 'minimax-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 6,
        min: 4,
        max: 10
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '768P', label: '768P' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '768P'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'minimax-h3-lite',
    name: 'MiniMax H3 Lite',
    capability: 'video.t2v',
    remoteModel: 'MiniMax-H3-Lite',
    adapter: 'minimax-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 6,
        min: 4,
        max: 10
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [{ value: '768P', label: '768P' }],
        defaultValue: '768P'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'minimax-h3-image',
    name: 'MiniMax H3-Image',
    capability: 'image.t2i',
    remoteModel: 'MiniMax-H3-Image',
    adapter: 'http-template',
    protocol: 'minimax-image',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '2048x2048', label: '2K 1:1' },
          { value: '2720x1536', label: '2K 16:9' },
          { value: '1536x2720', label: '2K 9:16' },
          { value: '4096x4096', label: '4K 1:1' },
          { value: '5472x3072', label: '4K 16:9' },
          { value: '3072x5472', label: '4K 9:16' }
        ],
        defaultValue: '2048x2048',
        allowCustom: true
      },
      {
        key: 'n',
        label: '数量',
        role: 'count',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 10
      }
    ]
  },
  {
    id: 'kling-v2-5-turbo',
    name: '可灵 2.5 Turbo',
    capability: 'video.t2v',
    remoteModel: 'kling-v2-5-turbo',
    adapter: 'kling-video',
    providerType: 'kling',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'mode',
        label: '模式',
        type: 'select',
        options: [
          { value: 'std', label: '标准' },
          { value: 'pro', label: '高品质' }
        ],
        defaultValue: 'std'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        defaultValue: 5,
        min: 5,
        max: 10
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'cfg_scale',
        label: '相关性',
        type: 'number',
        defaultValue: 0.5,
        min: 0,
        max: 1
      },
      {
        key: 'negative_prompt',
        label: '负向提示词',
        type: 'text',
        defaultValue: ''
      }
    ]
  },
  {
    id: 'kling-v2-6',
    name: '可灵 2.6',
    capability: 'video.t2v',
    remoteModel: 'kling-v2-6',
    adapter: 'kling-video',
    providerType: 'kling',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'mode',
        label: '模式',
        type: 'select',
        options: [
          { value: 'std', label: '标准' },
          { value: 'pro', label: '高品质' }
        ],
        defaultValue: 'std'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        defaultValue: 5,
        min: 3,
        max: 15
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'cfg_scale',
        label: '提示词强度',
        type: 'number',
        defaultValue: 0.5,
        min: 0,
        max: 1
      },
      {
        key: 'negative_prompt',
        label: '负面提示词',
        type: 'text',
        defaultValue: ''
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'kling-v1-6',
    name: '可灵 1.6',
    capability: 'video.t2v',
    remoteModel: 'kling-v1-6',
    adapter: 'kling-video',
    providerType: 'kling',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'mode',
        label: '模式',
        type: 'select',
        options: [
          { value: 'std', label: '标准' },
          { value: 'pro', label: '高品质' }
        ],
        defaultValue: 'std'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        defaultValue: 5,
        min: 5,
        max: 10
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'agnes-image-2.5-flash',
    name: 'Agnes 2.5 Flash 图像',
    capability: 'image.t2i',
    remoteModel: 'agnes-image-2.5-flash',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        options: [
          { value: '1K', label: '1K' },
          { value: '2K', label: '2K' },
          { value: '3K', label: '3K' },
          { value: '4K', label: '4K' }
        ],
        defaultValue: '1K'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      }
    ]
  },
  {
    id: 'agnes-image-2.5',
    name: 'Agnes 2.5 图像',
    capability: 'image.t2i',
    remoteModel: 'agnes-image-2.5',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1K', label: '1K' },
          { value: '2K', label: '2K' },
          { value: '3K', label: '3K' },
          { value: '4K', label: '4K' }
        ],
        defaultValue: '2K'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      }
    ]
  },
  {
    id: 'agnes-video-2.5-flash',
    name: 'Agnes 2.5 Flash 视频',
    capability: 'video.t2v',
    remoteModel: 'agnes-video-2.5-flash',
    inputs: ['text', 'image', 'audio'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        defaultValue: 5,
        min: 4,
        max: 12
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      }
    ]
  },

  {
    id: 'pixverse-v7',
    name: 'PixVerse V7',
    capability: 'video.t2v',
    remoteModel: 'v7',
    adapter: 'pixverse-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 5,
        max: 15
      },
      {
        key: 'quality',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '2k', label: '2K' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'aspect_ratio',
        label: '画面比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'agnes-video-2.5',
    name: 'Agnes 2.5 视频',
    capability: 'video.t2v',
    remoteModel: 'agnes-video-2.5',
    inputs: ['text', 'image', 'audio'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        defaultValue: 5,
        min: 4,
        max: 12
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'doubao-seedream-5-flash',
    name: 'Seedream 5.0 Flash',
    capability: 'image.t2i',
    remoteModel: 'doubao-seedream-5-0-flash-260915',
    inputs: ['text', 'image'],
    omitBody: ['n'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1K', label: '1K' },
          { value: '1.5K', label: '1.5K' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '1.5K'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'background',
        label: '背景',
        type: 'select',
        options: [
          { value: 'opaque', label: '不透明' },
          { value: 'transparent', label: '透明' }
        ],
        defaultValue: 'opaque'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        options: [
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG' }
        ],
        defaultValue: 'jpeg'
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'doubao-seedream-5-lite',
    name: 'Seedream 5.0 Lite',
    capability: 'image.t2i',
    remoteModel: 'doubao-seedream-5-0-lite-260915',
    inputs: ['text', 'image'],
    omitBody: ['n'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1K', label: '1K' },
          { value: '1.5K', label: '1.5K' }
        ],
        defaultValue: '1K'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'background',
        label: '背景',
        type: 'select',
        options: [
          { value: 'opaque', label: '不透明' },
          { value: 'transparent', label: '透明' }
        ],
        defaultValue: 'opaque'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        options: [
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG' }
        ],
        defaultValue: 'jpeg'
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'kling-4-0',
    name: '可灵 4.0',
    capability: 'video.t2v',
    remoteModel: 'kling-4.0',
    adapter: 'kling-video',
    protocol: 'kling-video',
    providerType: 'kling',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 3,
        max: 30
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'kling-long-image',
    name: 'Kling 长图生成',
    capability: 'image.t2i',
    remoteModel: 'kling/kling-v4-long-image-generation',
    adapter: 'http-template',
    protocol: 'bailian-kling-long',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'skill',
        label: '场景',
        type: 'select',
        options: [
          { value: 'ecommerce', label: '电商详情页' },
          { value: 'webpage', label: '网页设计' }
        ],
        defaultValue: 'ecommerce'
      },
      {
        key: 'length',
        label: '长度',
        type: 'select',
        options: [
          { value: 'short', label: '短' },
          { value: 'medium', label: '中' },
          { value: 'long', label: '长' }
        ],
        defaultValue: 'medium'
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '1k', label: '1K' },
          { value: '2k', label: '2K' }
        ],
        defaultValue: '1k'
      }
    ],
    output: {
      strategy: 'tier+prompt',
      wire: { size: 'resolution' },
      resolutions: ['1k', '2k'],
      confidence: 'inferred',
      fallback: 'prompt'
    }
  },
  {
    id: 'kling-4-5-preview',
    name: 'Kling 4.5 Preview',
    capability: 'video.t2v',
    remoteModel: 'kling-4.5-preview',
    adapter: 'http-template',
    protocol: 'kling45-video',
    providerType: 'kling',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 5,
        max: 45
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'aspect_ratio',
        label: '画面比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'kling-4-0-flash',
    name: '可灵 4.0 Flash',
    capability: 'video.t2v',
    remoteModel: 'kling-4.0-flash',
    adapter: 'kling-video',
    protocol: 'kling-video',
    providerType: 'kling',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 3,
        max: 15
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'kling-image-4-0',
    name: '可灵图像 4.0',
    capability: 'image.t2i',
    remoteModel: 'kling-image-4.0',
    adapter: 'kling-image',
    protocol: 'kling-image',
    providerType: 'kling',
    inputs: ['text', 'image'],
    maxImages: 10,
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '2k', label: '2K' },
          { value: '4k', label: '4K' },
          { value: '8k', label: '8K' }
        ],
        defaultValue: '2k'
      },
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自适应' },
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'n',
        label: '数量',
        role: 'count',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 9
      }
    ]
  },
  {
    id: 'wan-2-5-t2v',
    name: 'Wan 2.5 文生视频',
    capability: 'video.t2v',
    remoteModel: 'wan2.5-t2v-preview',
    adapter: 'http-template',
    protocol: 'wan25-video',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '832*480', label: '480P 16:9' },
          { value: '480*832', label: '480P 9:16' },
          { value: '624*624', label: '480P 1:1' },
          { value: '1280*720', label: '720P 16:9' },
          { value: '720*1280', label: '720P 9:16' },
          { value: '960*960', label: '720P 1:1' },
          { value: '1088*832', label: '720P 4:3' },
          { value: '832*1088', label: '720P 3:4' },
          { value: '1920*1080', label: '1080P 16:9' },
          { value: '1080*1920', label: '1080P 9:16' },
          { value: '1440*1440', label: '1080P 1:1' },
          { value: '1632*1248', label: '1080P 4:3' },
          { value: '1248*1632', label: '1080P 3:4' }
        ],
        defaultValue: '1280*720'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'select',
        role: 'duration',
        options: [
          { value: '5', label: '5s' },
          { value: '10', label: '10s' }
        ],
        defaultValue: '5'
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'wan-2-5-i2v',
    name: 'Wan 2.5 图生视频',
    capability: 'video.t2v',
    remoteModel: 'wan2.5-i2v-preview',
    adapter: 'http-template',
    protocol: 'wan25-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480P', label: '480P' },
          { value: '720P', label: '720P' },
          { value: '1080P', label: '1080P' }
        ],
        defaultValue: '1080P'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'select',
        role: 'duration',
        options: [
          { value: '5', label: '5s' },
          { value: '10', label: '10s' }
        ],
        defaultValue: '5'
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'wan-3',
    name: 'Wan 3.0',
    capability: 'video.t2v',
    remoteModel: 'wan3.0-video',
    adapter: 'http-template',
    protocol: 'wan-video',
    inputs: ['text', 'image', 'audio'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480P', label: '480P' },
          { value: '720P', label: '720P' },
          { value: '1080P', label: '1080P' }
        ],
        defaultValue: '1080P'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 2,
        max: 30
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'happywan-prime',
    name: 'HappyWan Prime',
    capability: 'video.t2v',
    remoteModel: 'happywan-prime',
    adapter: 'http-template',
    protocol: 'happywan-video',
    inputs: ['text', 'image', 'audio'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480P', label: '480P' },
          { value: '720P', label: '720P' },
          { value: '1080P', label: '1080P' }
        ],
        defaultValue: '1080P'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 2,
        max: 45
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'happywan',
    name: 'HappyWan',
    capability: 'video.t2v',
    remoteModel: 'happywan',
    adapter: 'http-template',
    protocol: 'happywan-video',
    inputs: ['text', 'image', 'audio'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480P', label: '480P' },
          { value: '720P', label: '720P' },
          { value: '1080P', label: '1080P' }
        ],
        defaultValue: '1080P'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 2,
        max: 45
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'luma-ray2',
    name: 'Luma Ray 2',
    capability: 'video.t2v',
    remoteModel: 'ray-2',
    adapter: 'http-template',
    protocol: 'luma-legacy-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'select',
        role: 'duration',
        options: [
          { value: '5', label: '5s' },
          { value: '9', label: '9s' }
        ],
        defaultValue: '5'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '540p', label: '540P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '720p'
      }
    ]
  },
  {
    id: 'pika-2-5',
    name: 'Pika 2.5',
    capability: 'video.t2v',
    remoteModel: 'pika-2.5',
    adapter: 'http-template',
    protocol: 'pika-video',
    inputs: ['text'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'select',
        role: 'duration',
        options: [
          { value: '5', label: '5s' },
          { value: '10', label: '10s' }
        ],
        defaultValue: '5'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '5:2', label: '5:2' },
          { value: '16:9', label: '16:9' },
          { value: '4:3', label: '4:3' },
          { value: '1:1', label: '1:1' },
          { value: '4:5', label: '4:5' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'pika-h3-flex',
    name: 'Pika H3 Flex',
    capability: 'video.t2v',
    remoteModel: 'pika-h3-flex',
    adapter: 'http-template',
    protocol: 'pika-media-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 3,
        max: 15
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '768p', label: '768P' },
          { value: '1080p', label: '1080P' },
          { value: '2k', label: '2K' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '768p'
      },
      {
        key: 'aspect_ratio',
        label: '画面比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自动' },
          { value: '21:9', label: '21:9' },
          { value: '16:9', label: '16:9' },
          { value: '3:2', label: '3:2' },
          { value: '4:3', label: '4:3' },
          { value: '5:4', label: '5:4' },
          { value: '1:1', label: '1:1' },
          { value: '4:5', label: '4:5' },
          { value: '3:4', label: '3:4' },
          { value: '2:3', label: '2:3' },
          { value: '9:16', label: '9:16' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '16:9'
      }
    ]
  },
  {
    id: 'runway-gen4-5',
    name: 'Runway Gen-4.5',
    capability: 'video.t2v',
    remoteModel: 'gen4.5',
    adapter: 'http-template',
    protocol: 'runway-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1280:720', label: '16:9' },
          { value: '720:1280', label: '9:16' },
          { value: '960:960', label: '1:1' },
          { value: '1104:832', label: '4:3' },
          { value: '832:1104', label: '3:4' },
          { value: '1584:672', label: '21:9' }
        ],
        defaultValue: '1280:720'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 2,
        max: 10
      }
    ]
  },
  {
    id: 'runway-gen4-turbo',
    name: 'Runway Gen-4 Turbo',
    capability: 'video.t2v',
    remoteModel: 'gen4_turbo',
    adapter: 'http-template',
    protocol: 'runway-video',
    inputs: ['image'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1280:720', label: '16:9' },
          { value: '720:1280', label: '9:16' },
          { value: '960:960', label: '1:1' },
          { value: '1104:832', label: '4:3' },
          { value: '832:1104', label: '3:4' },
          { value: '1584:672', label: '21:9' }
        ],
        defaultValue: '1280:720'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 2,
        max: 10
      }
    ]
  },
  {
    id: 'luma-ray3-2',
    name: 'Luma Ray 3.2',
    capability: 'video.t2v',
    remoteModel: 'ray-3.2',
    adapter: 'http-template',
    protocol: 'luma-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '540p', label: '540P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 5,
        max: 10
      }
    ]
  },
  {
    id: 'ideogram-4-6',
    name: 'Ideogram 4.6',
    capability: 'image.t2i',
    remoteModel: 'ideogram-4-6',
    adapter: 'http-template',
    protocol: 'ideogram-image',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: 'auto_2k', label: '自动 2K' },
          { value: 'auto_4k', label: '自动 4K' },
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: 'auto_2k',
        allowCustom: true
      },
      {
        key: 'quality',
        label: '画质',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'very_low', label: '极速' },
          { value: 'low', label: '低' },
          { value: 'medium', label: '中' },
          { value: 'high', label: '高' }
        ],
        defaultValue: 'medium'
      },
      {
        key: 'background',
        label: '背景',
        type: 'select',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'opaque', label: '不透明' },
          { value: 'transparent', label: '透明' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'num_images',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 8
      }
    ]
  },
  {
    id: 'ideogram-4-5',
    name: 'Ideogram 4.5',
    capability: 'image.t2i',
    remoteModel: 'ideogram-4-5',
    adapter: 'http-template',
    protocol: 'ideogram-image-4-5',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: 'auto', label: '自动' },
          { value: '1024x1024', label: '1:1 1K' },
          { value: '2048x2048', label: '1:1 2K' },
          { value: '1440x2880', label: '1:2 2K' },
          { value: '2880x1440', label: '2:1 2K' },
          { value: '1248x832', label: '3:2 1K' },
          { value: '832x1248', label: '2:3 1K' },
          { value: '1664x1248', label: '4:3 2K' },
          { value: '1248x1664', label: '3:4 2K' }
        ],
        defaultValue: 'auto',
        allowCustom: true
      },
      {
        key: 'quality',
        label: '画质',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'low', label: '低' },
          { value: 'medium', label: '中' },
          { value: 'high', label: '高' }
        ],
        defaultValue: 'medium'
      },
      {
        key: 'background',
        label: '背景',
        type: 'select',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'opaque', label: '不透明' },
          { value: 'transparent', label: '透明' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'num_images',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 8
      }
    ]
  },
  {
    id: 'ideogram-4-0',
    name: 'Ideogram 4.0',
    capability: 'image.t2i',
    remoteModel: 'ideogram-4',
    adapter: 'http-template',
    protocol: 'ideogram-image-4-0',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '分辨率',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1440x2880', label: '1:2' },
          { value: '2880x1440', label: '2:1' },
          { value: '1664x2496', label: '2:3' },
          { value: '2496x1664', label: '3:2' },
          { value: '1440x2560', label: '9:16' },
          { value: '2560x1440', label: '16:9' },
          { value: '1280x720', label: '720p 16:9' },
          { value: '720x1280', label: '720p 9:16' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'rendering_speed',
        label: '渲染速度',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'turbo', label: '极速' },
          { value: 'default', label: '标准' },
          { value: 'quality', label: '高质量' }
        ],
        defaultValue: 'default'
      },
      {
        key: 'num_images',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 8
      }
    ]
  },
  {
    id: 'moss-image',
    name: 'MOSS Image',
    capability: 'image.t2i',
    remoteModel: 'moss-image-base-1.0',
    adapter: 'http-template',
    protocol: 'moss-image',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      }
    ]
  },
  {
    id: 'moss-image-sft',
    name: 'MOSS Image SFT',
    capability: 'image.t2i',
    remoteModel: 'moss-image-sft-1.0',
    adapter: 'http-template',
    protocol: 'moss-image',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      }
    ]
  },
  {
    id: 'baidu-air-image',
    name: '百度 Air-Image',
    capability: 'image.t2i',
    remoteModel: 'musesteamer-air-image',
    adapter: 'http-template',
    protocol: 'baidu-image',
    inputs: ['text'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1280x720', label: '16:9' },
          { value: '720x1280', label: '9:16' },
          { value: '1152x864', label: '4:3' },
          { value: '864x1152', label: '3:4' },
          { value: '1328x1328', label: '1:1 大' },
          { value: '1664x928', label: '16:9 大' },
          { value: '928x1664', label: '9:16 大' },
          { value: '1472x1104', label: '4:3 大' },
          { value: '1104x1472', label: '3:4 大' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        type: 'boolean',
        defaultValue: true
      }
    ],
    output: {
      strategy: 'fixed',
      wire: { size: 'size' },
      sizes: [
        '1024x1024',
        '1280x720',
        '720x1280',
        '1152x864',
        '864x1152',
        '1328x1328',
        '1664x928',
        '928x1664',
        '1472x1104',
        '1104x1472'
      ]
    }
  },
  {
    id: 'hy-video-v1-5',
    name: '混元视频 1.5',
    capability: 'video.t2v',
    remoteModel: 'hy-video-v1.5',
    adapter: 'http-template',
    protocol: 'hunyuan-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'select',
        role: 'duration',
        options: [{ value: '5', label: '5s' }],
        defaultValue: '5'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [{ value: '720p', label: '720P' }],
        defaultValue: '720p'
      },
      {
        key: 'revise',
        label: '提示词改写',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'hy-image-3-5-preview',
    name: '混元图像 3.5 Preview',
    capability: 'image.t2i',
    remoteModel: 'hy-image-v3.5-preview',
    adapter: 'http-template',
    protocol: 'hunyuan-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1K 1:1' },
          { value: '1536x1024', label: '1K 3:2' },
          { value: '1024x1536', label: '1K 2:3' },
          { value: '1820x1024', label: '1K 16:9' },
          { value: '1024x1820', label: '1K 9:16' },
          { value: '2048x2048', label: '2K 1:1' },
          { value: '4096x4096', label: '4K 1:1' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      }
    ],
    output: {
      strategy: 'native-size',
      wire: { size: 'size' },
      sizes: [
        '1024x1024',
        '1536x1024',
        '1024x1536',
        '1820x1024',
        '1024x1820',
        '2048x2048',
        '4096x4096'
      ],
      allowCustomSize: true,
      pixel: {
        minEdge: 256,
        maxEdge: 8192,
        minAspect: 1 / 3,
        maxAspect: 3
      },
      fallback: 'nearest'
    }
  },
  {
    id: 'stable-image-3-5',
    name: 'Stable Diffusion 3.5 Large',
    capability: 'image.t2i',
    remoteModel: 'sd3.5-large',
    adapter: 'http-template',
    protocol: 'stability-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '5:4', label: '5:4' },
          { value: '4:5', label: '4:5' },
          { value: '21:9', label: '21:9' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'jpeg'
      },
      {
        key: 'strength',
        label: '参考强度',
        type: 'number',
        defaultValue: 0.65,
        min: 0,
        max: 1,
        appliesTo: ['i2i']
      }
    ]
  },
  {
    id: 'stable-image-3-5-medium',
    name: 'Stable Diffusion 3.5 Medium',
    capability: 'image.t2i',
    remoteModel: 'sd3.5-medium',
    adapter: 'http-template',
    protocol: 'stability-image',
    inputs: ['text'],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '5:4', label: '5:4' },
          { value: '4:5', label: '4:5' },
          { value: '21:9', label: '21:9' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'jpeg'
      }
    ]
  },
  {
    id: 'seed-audio-1-5-scene',
    name: 'Seed Audio 1.5 场景音频',
    capability: 'audio.scene',
    remoteModel: 'doubao-seed-audio-1-5-261128',
    adapter: 'ark-audio',
    inputs: ['text', 'image', 'audio', 'video'],
    params: [
      {
        key: 'task',
        label: '任务',
        type: 'select',
        options: [{ value: 'scene', label: '场景音频' }],
        defaultValue: 'scene'
      },
      {
        key: 'format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'wav', label: 'WAV' },
          { value: 'mp3', label: 'MP3' },
          { value: 'ogg_opus', label: 'OGG Opus' }
        ],
        defaultValue: 'wav'
      },
      {
        key: 'sample_rate',
        label: '采样率',
        type: 'select',
        options: [
          { value: '16000', label: '16 kHz' },
          { value: '24000', label: '24 kHz' },
          { value: '44100', label: '44.1 kHz' },
          { value: '48000', label: '48 kHz' }
        ],
        defaultValue: '44100'
      },
      {
        key: 'speech_rate',
        label: '语速',
        type: 'number',
        defaultValue: 0,
        min: -50,
        max: 100
      },
      {
        key: 'loudness_rate',
        label: '音量',
        type: 'number',
        defaultValue: 0,
        min: -50,
        max: 100
      },
      {
        key: 'pitch_rate',
        label: '音调',
        type: 'number',
        defaultValue: 0,
        min: -12,
        max: 12
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'seed-audio-1-5-dubbing',
    name: 'Seed Audio 1.5 视频翻配',
    capability: 'audio.scene',
    remoteModel: 'doubao-seed-audio-1-5-261128',
    adapter: 'ark-audio',
    inputs: ['video'],
    params: [
      {
        key: 'task',
        label: '任务',
        type: 'select',
        options: [{ value: 'dubbing', label: '视频翻配' }],
        defaultValue: 'dubbing'
      },
      {
        key: 'target_language',
        label: '目标语言',
        type: 'select',
        options: [
          { value: 'zh', label: '中文' },
          { value: 'en', label: '英语' },
          { value: 'ja', label: '日语' },
          { value: 'ko', label: '韩语' },
          { value: 'es', label: '西班牙语' },
          { value: 'fr', label: '法语' },
          { value: 'de', label: '德语' },
          { value: 'pt', label: '葡萄牙语' },
          { value: 'ru', label: '俄语' },
          { value: 'ar', label: '阿拉伯语' },
          { value: 'hi', label: '印地语' },
          { value: 'th', label: '泰语' },
          { value: 'vi', label: '越南语' },
          { value: 'id', label: '印尼语' }
        ],
        defaultValue: 'en'
      },
      {
        key: 'format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'wav', label: 'WAV' },
          { value: 'mp3', label: 'MP3' }
        ],
        defaultValue: 'wav'
      },
      {
        key: 'sample_rate',
        label: '采样率',
        type: 'select',
        options: [
          { value: '24000', label: '24 kHz' },
          { value: '44100', label: '44.1 kHz' },
          { value: '48000', label: '48 kHz' }
        ],
        defaultValue: '44100'
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'seed-audio-1-5-stem',
    name: 'Seed Audio 1.5 音频分轨',
    capability: 'audio.scene',
    remoteModel: 'doubao-seed-audio-1-5-261128',
    adapter: 'ark-audio',
    inputs: ['text', 'audio'],
    params: [
      {
        key: 'task',
        label: '任务',
        type: 'select',
        options: [{ value: 'separate', label: '音频分轨' }],
        defaultValue: 'separate'
      },
      {
        key: 'format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'wav', label: 'WAV' },
          { value: 'mp3', label: 'MP3' },
          { value: 'ogg_opus', label: 'OGG Opus' }
        ],
        defaultValue: 'wav'
      },
      {
        key: 'sample_rate',
        label: '采样率',
        type: 'select',
        options: [
          { value: '24000', label: '24 kHz' },
          { value: '44100', label: '44.1 kHz' },
          { value: '48000', label: '48 kHz' }
        ],
        defaultValue: '44100'
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'seed-tts-3-0',
    name: 'Seed TTS 3.0',
    capability: 'audio.tts',
    remoteModel: 'doubao-seed-tts-3.0',
    adapter: 'volcengine-tts',
    inputs: ['text'],
    params: [
      {
        key: 'voice',
        label: '音色 ID',
        type: 'select',
        role: 'voice',
        options: [
          {
            value: 'multi_female_tuanzi_v3_uranus_bigtts',
            label: 'Tuanzi 3.0'
          }
        ],
        defaultValue: 'multi_female_tuanzi_v3_uranus_bigtts',
        allowCustom: true
      },
      {
        key: 'format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3', label: 'MP3' },
          { value: 'ogg_opus', label: 'OGG Opus' },
          { value: 'pcm', label: 'PCM' }
        ],
        defaultValue: 'mp3'
      },
      {
        key: 'sample_rate',
        label: '采样率',
        type: 'select',
        options: [
          { value: '16000', label: '16 kHz' },
          { value: '24000', label: '24 kHz' },
          { value: '44100', label: '44.1 kHz' },
          { value: '48000', label: '48 kHz' }
        ],
        defaultValue: '24000'
      },
      {
        key: 'speed',
        label: '语速',
        type: 'number',
        role: 'speed',
        defaultValue: 1,
        min: 0.5,
        max: 2
      },
      {
        key: 'pitch',
        label: '音调',
        type: 'number',
        role: 'pitch',
        defaultValue: 0,
        min: -12,
        max: 12
      },
      {
        key: 'volume',
        label: '音量',
        type: 'number',
        defaultValue: 1,
        min: 0.5,
        max: 2
      },
      {
        key: 'language',
        label: '语种',
        type: 'select',
        options: [
          { value: 'zh', label: '中文' },
          { value: 'en', label: '英语' },
          { value: 'ja', label: '日语' },
          { value: 'ko', label: '韩语' }
        ],
        defaultValue: 'zh',
        allowCustom: true
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'gen-song-v5',
    name: '豆包音乐 v5（歌曲）',
    capability: 'audio.music',
    remoteModel: 'gen-song-v5',
    adapter: 'volcengine-music',
    inputs: ['text'],
    params: [
      {
        key: 'mode',
        label: '类型',
        type: 'select',
        options: [{ value: 'song', label: '人声歌曲' }],
        defaultValue: 'song'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 120,
        min: 30,
        max: 240
      },
      {
        key: 'format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'wav', label: 'WAV' },
          { value: 'mp3', label: 'MP3' }
        ],
        defaultValue: 'wav'
      },
      {
        key: 'lyrics',
        label: '歌词',
        type: 'text',
        allowCustom: true
      },
      {
        key: 'language',
        label: '语言',
        type: 'select',
        options: [
          { value: 'Chinese', label: '中文' },
          { value: 'English', label: '英语' },
          { value: 'Japanese', label: '日语' },
          { value: 'Korean', label: '韩语' }
        ],
        defaultValue: 'Chinese'
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'gen-bgm-v5',
    name: '豆包音乐 v5（纯音乐）',
    capability: 'audio.music',
    remoteModel: 'gen-bgm-v5',
    adapter: 'volcengine-music',
    inputs: ['text'],
    params: [
      {
        key: 'mode',
        label: '类型',
        type: 'select',
        options: [{ value: 'bgm', label: '纯音乐' }],
        defaultValue: 'bgm'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 60,
        min: 30,
        max: 120
      },
      {
        key: 'format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'wav', label: 'WAV' },
          { value: 'mp3', label: 'MP3' }
        ],
        defaultValue: 'wav'
      },
      {
        key: 'prompt_extend',
        label: '提示词改写',
        type: 'boolean',
        defaultValue: false
      },
      {
        key: 'watermark',
        label: '水印',
        type: 'boolean',
        defaultValue: false
      }
    ]
  },
  {
    id: 'gemini-nano-banana-2-1',
    name: 'Nano Banana 2.1',
    capability: 'image.t2i',
    remoteModel: 'gemini-nano-banana-2.1',
    adapter: 'gemini-image',
    protocol: 'gemini-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '1:4', label: '1:4' },
          { value: '1:8', label: '1:8' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
          { value: '3:4', label: '3:4' },
          { value: '4:1', label: '4:1' },
          { value: '4:3', label: '4:3' },
          { value: '4:5', label: '4:5' },
          { value: '5:4', label: '5:4' },
          { value: '8:1', label: '8:1' },
          { value: '9:16', label: '9:16' },
          { value: '16:9', label: '16:9' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'image_size',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '1K', label: '1K' },
          { value: '2K', label: '2K' },
          { value: '4K', label: '4K' }
        ],
        defaultValue: '2K'
      }
    ]
  },
  {
    id: 'gemini-nano-banana-3',
    name: 'Nano Banana 3',
    capability: 'image.t2i',
    remoteModel: 'gemini-nano-banana-3',
    adapter: 'gemini-image',
    protocol: 'gemini-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '1:4', label: '1:4' },
          { value: '1:8', label: '1:8' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
          { value: '3:4', label: '3:4' },
          { value: '4:1', label: '4:1' },
          { value: '4:3', label: '4:3' },
          { value: '4:5', label: '4:5' },
          { value: '5:4', label: '5:4' },
          { value: '8:1', label: '8:1' },
          { value: '9:16', label: '9:16' },
          { value: '16:9', label: '16:9' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'image_size',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '1K', label: '1K' },
          { value: '2K', label: '2K' },
          { value: '4K', label: '4K' },
          { value: '8K', label: '8K' }
        ],
        defaultValue: '2K'
      }
    ]
  },
  {
    id: 'gemini-3-pro-image',
    name: 'Gemini 3 Pro Image',
    capability: 'image.t2i',
    remoteModel: 'gemini-3-pro-image',
    adapter: 'gemini-image',
    protocol: 'gemini-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
          { value: '3:4', label: '3:4' },
          { value: '4:3', label: '4:3' },
          { value: '4:5', label: '4:5' },
          { value: '5:4', label: '5:4' },
          { value: '9:16', label: '9:16' },
          { value: '16:9', label: '16:9' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'image_size',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '1K', label: '1K' },
          { value: '2K', label: '2K' },
          { value: '4K', label: '4K' }
        ],
        defaultValue: '1K'
      }
    ]
  },
  {
    id: 'gemini-3-1-flash-image',
    name: 'Gemini 3.1 Flash Image',
    capability: 'image.t2i',
    remoteModel: 'gemini-3.1-flash-image',
    adapter: 'gemini-image',
    protocol: 'gemini-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '1:4', label: '1:4' },
          { value: '1:8', label: '1:8' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
          { value: '3:4', label: '3:4' },
          { value: '4:1', label: '4:1' },
          { value: '4:3', label: '4:3' },
          { value: '4:5', label: '4:5' },
          { value: '5:4', label: '5:4' },
          { value: '8:1', label: '8:1' },
          { value: '9:16', label: '9:16' },
          { value: '16:9', label: '16:9' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'image_size',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '512', label: '512' },
          { value: '1K', label: '1K' },
          { value: '2K', label: '2K' },
          { value: '4K', label: '4K' }
        ],
        defaultValue: '1K'
      }
    ]
  },
  {
    id: 'gemini-3-1-flash-lite-image',
    name: 'Gemini 3.1 Flash Lite Image',
    capability: 'image.t2i',
    remoteModel: 'gemini-3.1-flash-lite-image',
    adapter: 'gemini-image',
    protocol: 'gemini-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '1:4', label: '1:4' },
          { value: '1:8', label: '1:8' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
          { value: '3:4', label: '3:4' },
          { value: '4:1', label: '4:1' },
          { value: '4:3', label: '4:3' },
          { value: '4:5', label: '4:5' },
          { value: '5:4', label: '5:4' },
          { value: '8:1', label: '8:1' },
          { value: '9:16', label: '9:16' },
          { value: '16:9', label: '16:9' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'image_size',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [{ value: '1K', label: '1K' }],
        defaultValue: '1K'
      }
    ]
  },
  {
    id: 'veo-3-1',
    name: 'Veo 3.1',
    capability: 'video.t2v',
    remoteModel: 'veo-3.1-generate-001',
    adapter: 'veo-video',
    protocol: 'veo-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'select',
        role: 'duration',
        options: [
          { value: '4', label: '4s' },
          { value: '6', label: '6s' },
          { value: '8', label: '8s' }
        ],
        defaultValue: '8'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'negative_prompt',
        label: '负面提示词',
        type: 'text'
      }
    ]
  },
  {
    id: 'veo-3-1-fast',
    name: 'Veo 3.1 Fast',
    capability: 'video.t2v',
    remoteModel: 'veo-3.1-fast-generate-001',
    adapter: 'veo-video',
    protocol: 'veo-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'select',
        role: 'duration',
        options: [
          { value: '4', label: '4s' },
          { value: '6', label: '6s' },
          { value: '8', label: '8s' }
        ],
        defaultValue: '8'
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'grok-imagine-image-2-0',
    name: 'Grok Imagine Image 2.0',
    capability: 'image.t2i',
    remoteModel: 'grok-imagine-image-2.0',
    adapter: 'grok-image',
    inputs: ['text'],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自动' },
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '2:1', label: '2:1' },
          { value: '1:2', label: '1:2' },
          { value: '19.5:9', label: '19.5:9' },
          { value: '9:19.5', label: '9:19.5' },
          { value: '20:9', label: '20:9' },
          { value: '9:20', label: '9:20' },
          { value: '21:9', label: '21:9' },
          { value: '5:2', label: '5:2' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '1k', label: '1K' },
          { value: '1.5k', label: '1.5K' },
          { value: '2k', label: '2K' }
        ],
        defaultValue: '1k'
      },
      {
        key: 'quality',
        label: '画质',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'low', label: '低' },
          { value: 'medium', label: '中' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      }
    ]
  },
  {
    id: 'grok-imagine-video-1-5',
    name: 'Grok Imagine Video 1.5',
    capability: 'video.t2v',
    remoteModel: 'grok-imagine-video-1.5',
    adapter: 'grok-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 8,
        min: 1,
        max: 15
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '21:9', label: '21:9' },
          { value: '5:2', label: '5:2' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'grok-imagine-video-1-5-lite',
    name: 'Grok Imagine Video 1.5 Lite',
    capability: 'video.t2v',
    remoteModel: 'grok-imagine-video-1.5-lite',
    adapter: 'grok-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 8,
        min: 1,
        max: 15
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '21:9', label: '21:9' },
          { value: '5:2', label: '5:2' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'recraft-v4-1',
    name: 'Recraft V4.1',
    capability: 'image.t2i',
    remoteModel: 'recraftv4_1',
    adapter: 'recraft-image',
    inputs: ['text'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '2:1', label: '2:1' },
          { value: '1:2', label: '1:2' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '5:4', label: '5:4' },
          { value: '4:5', label: '4:5' },
          { value: '6:10', label: '6:10' },
          { value: '14:10', label: '14:10' },
          { value: '10:14', label: '10:14' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 6
      },
      {
        key: 'image_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'png'
      }
    ]
  },
  {
    id: 'recraft-v4-1-pro',
    name: 'Recraft V4.1 Pro',
    capability: 'image.t2i',
    remoteModel: 'recraftv4_1_pro',
    adapter: 'recraft-image',
    inputs: ['text'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '2:1', label: '2:1' },
          { value: '1:2', label: '1:2' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '5:4', label: '5:4' },
          { value: '4:5', label: '4:5' },
          { value: '6:10', label: '6:10' },
          { value: '14:10', label: '14:10' },
          { value: '10:14', label: '10:14' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 6
      },
      {
        key: 'image_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'png'
      }
    ]
  },
  {
    id: 'recraft-v4-1-vector',
    name: 'Recraft V4.1 Vector',
    capability: 'image.t2i',
    remoteModel: 'recraftv4_1_vector',
    adapter: 'recraft-image',
    inputs: ['text'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '2:1', label: '2:1' },
          { value: '1:2', label: '1:2' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '5:4', label: '5:4' },
          { value: '4:5', label: '4:5' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 6
      }
    ]
  },
  {
    id: 'recraft-v4-1-pro-vector',
    name: 'Recraft V4.1 Pro Vector',
    capability: 'image.t2i',
    remoteModel: 'recraftv4_1_pro_vector',
    adapter: 'recraft-image',
    inputs: ['text'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '2:1', label: '2:1' },
          { value: '1:2', label: '1:2' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '5:4', label: '5:4' },
          { value: '4:5', label: '4:5' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 6
      }
    ]
  },
  {
    id: 'firefly-image-5',
    name: 'Firefly Image 5',
    capability: 'image.t2i',
    remoteModel: 'firefly_image',
    adapter: 'firefly-image',
    protocol: 'firefly-image',
    inputs: ['text'],
    params: [
      {
        key: 'width',
        label: '宽度',
        type: 'number',
        role: 'width',
        defaultValue: 1024,
        min: 512,
        max: 2688
      },
      {
        key: 'height',
        label: '高度',
        type: 'number',
        role: 'height',
        defaultValue: 1024,
        min: 512,
        max: 2688
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 4
      }
    ]
  },
  {
    id: 'leonardo-phoenix',
    name: 'Leonardo Phoenix 1.0',
    capability: 'image.t2i',
    remoteModel: 'phoenix-v1.0',
    adapter: 'http-template',
    protocol: 'leonardo-image',
    inputs: ['text'],
    params: [
      {
        key: 'width',
        label: '宽度',
        type: 'number',
        role: 'width',
        defaultValue: 1024,
        min: 32,
        max: 2048
      },
      {
        key: 'height',
        label: '高度',
        type: 'number',
        role: 'height',
        defaultValue: 1024,
        min: 32,
        max: 2048
      },
      {
        key: 'quantity',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 4
      },
      {
        key: 'mode',
        label: '模式',
        type: 'select',
        options: [
          { value: 'FAST', label: '快速' },
          { value: 'QUALITY', label: '高质量' },
          { value: 'ULTRA', label: '超高质量' }
        ],
        defaultValue: 'FAST'
      },
      {
        key: 'contrast',
        label: '对比度',
        type: 'select',
        options: [
          { value: 'LOW', label: '低' },
          { value: 'MEDIUM', label: '中' },
          { value: 'HIGH', label: '高' }
        ],
        defaultValue: 'MEDIUM'
      }
    ]
  },
  {
    id: 'recraft-v4',
    name: 'Recraft V4',
    capability: 'image.t2i',
    remoteModel: 'recraftv4',
    adapter: 'recraft-image',
    inputs: ['text'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '2:1', label: '2:1' },
          { value: '1:2', label: '1:2' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '5:4', label: '5:4' },
          { value: '4:5', label: '4:5' },
          { value: '6:10', label: '6:10' },
          { value: '14:10', label: '14:10' },
          { value: '10:14', label: '10:14' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'n',
        label: '数量',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 6
      },
      {
        key: 'image_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'png'
      }
    ]
  },
  {
    id: 'flux-2-pro',
    name: 'FLUX.2 Pro',
    capability: 'image.t2i',
    remoteModel: 'flux-2-pro',
    adapter: 'flux-image',
    inputs: ['text', 'image'],
    maxImages: 8,
    params: [
      {
        key: 'width',
        label: '宽度',
        type: 'number',
        role: 'width',
        defaultValue: 1024,
        min: 64,
        max: 2048
      },
      {
        key: 'height',
        label: '高度',
        type: 'number',
        role: 'height',
        defaultValue: 1024,
        min: 64,
        max: 2048
      },
      {
        key: 'seed',
        label: '随机种子',
        type: 'number',
        role: 'seed',
        min: 0,
        max: 2147483647
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'jpeg'
      }
    ],
    output: {
      strategy: 'width-height',
      wire: { width: 'width', height: 'height' },
      pixel: {
        minEdge: 64,
        maxEdge: 2048,
        step: 16,
        maxArea: 4000000
      },
      fallback: 'nearest'
    }
  },
  {
    id: 'flux-3-image',
    name: 'FLUX 3 Image',
    capability: 'image.t2i',
    remoteModel: 'flux-3-image',
    adapter: 'flux-image',
    inputs: ['text', 'image'],
    maxImages: 10,
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自适应' },
          { value: '21:9', label: '21:9' },
          { value: '2:1', label: '2:1' },
          { value: '16:9', label: '16:9' },
          { value: '3:2', label: '3:2' },
          { value: '7:5', label: '7:5' },
          { value: '4:3', label: '4:3' },
          { value: '5:4', label: '5:4' },
          { value: '1:1', label: '1:1' },
          { value: '4:5', label: '4:5' },
          { value: '3:4', label: '3:4' },
          { value: '5:7', label: '5:7' },
          { value: '2:3', label: '2:3' },
          { value: '9:16', label: '9:16' },
          { value: '1:2', label: '1:2' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '768sq', label: '768' },
          { value: '1k', label: '1K' },
          { value: '1.5k', label: '1.5K' },
          { value: '2k', label: '2K' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '1k'
      },
      {
        key: 'grounding',
        label: '联网增强',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'flux-3-image-klein',
    name: 'FLUX 3 Image Klein',
    capability: 'image.t2i',
    remoteModel: 'flux-3-image-klein',
    adapter: 'flux-image',
    inputs: ['text', 'image'],
    maxImages: 10,
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自适应' },
          { value: '21:9', label: '21:9' },
          { value: '2:1', label: '2:1' },
          { value: '16:9', label: '16:9' },
          { value: '3:2', label: '3:2' },
          { value: '7:5', label: '7:5' },
          { value: '4:3', label: '4:3' },
          { value: '5:4', label: '5:4' },
          { value: '1:1', label: '1:1' },
          { value: '4:5', label: '4:5' },
          { value: '3:4', label: '3:4' },
          { value: '5:7', label: '5:7' },
          { value: '2:3', label: '2:3' },
          { value: '9:16', label: '9:16' },
          { value: '1:2', label: '1:2' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '768sq', label: '768' },
          { value: '1k', label: '1K' },
          { value: '1.5k', label: '1.5K' },
          { value: '2k', label: '2K' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '1k'
      },
      {
        key: 'grounding',
        label: '联网增强',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'flux-3-1-image',
    name: 'FLUX 3.1 Image',
    capability: 'image.t2i',
    remoteModel: 'flux-3.1-image',
    adapter: 'flux-image',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自动' },
          { value: '21:9', label: '21:9' },
          { value: '2:1', label: '2:1' },
          { value: '16:9', label: '16:9' },
          { value: '3:2', label: '3:2' },
          { value: '7:5', label: '7:5' },
          { value: '4:3', label: '4:3' },
          { value: '5:4', label: '5:4' },
          { value: '1:1', label: '1:1' },
          { value: '4:5', label: '4:5' },
          { value: '3:4', label: '3:4' },
          { value: '5:7', label: '5:7' },
          { value: '2:3', label: '2:3' },
          { value: '9:16', label: '9:16' },
          { value: '1:2', label: '1:2' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '1k', label: '1K' },
          { value: '2k', label: '2K' },
          { value: '4k', label: '4K' },
          { value: '1MP', label: '1 MP' },
          { value: '2MP', label: '2 MP' },
          { value: '4MP', label: '4 MP' },
          { value: '8MP', label: '8 MP' }
        ],
        defaultValue: '2k'
      },
      {
        key: 'mode',
        label: '模式',
        type: 'select',
        options: [
          { value: 'quality', label: '高质量' },
          { value: 'fast', label: '快速' }
        ],
        defaultValue: 'quality'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG' }
        ],
        defaultValue: 'jpeg'
      },
      {
        key: 'safety_tolerance',
        label: '安全阈值',
        type: 'number',
        defaultValue: 2,
        min: 0,
        max: 7
      }
    ]
  },
  {
    id: 'flux-3-video',
    name: 'FLUX 3 Video',
    capability: 'video.t2v',
    remoteModel: 'flux-3-video',
    adapter: 'flux-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 10,
        min: 5,
        max: 20
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自动' },
          { value: '21:9', label: '21:9' },
          { value: '2:1', label: '2:1' },
          { value: '16:9', label: '16:9' },
          { value: '4:3', label: '4:3' },
          { value: '1:1', label: '1:1' },
          { value: '3:4', label: '3:4' },
          { value: '9:16', label: '9:16' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: 'hd', label: 'HD' },
          { value: 'fhd', label: 'FHD' },
          { value: 'qhd', label: 'QHD' },
          { value: 'uhd', label: 'UHD' }
        ],
        defaultValue: 'hd'
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'safety_tolerance',
        label: '安全阈值',
        type: 'number',
        defaultValue: 2,
        min: 0,
        max: 7
      }
    ]
  },
  {
    id: 'flux-3-1-video',
    name: 'FLUX 3.1 Video',
    capability: 'video.t2v',
    remoteModel: 'flux-3.1-video',
    adapter: 'flux-video',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 10,
        min: 5,
        max: 20
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自动' },
          { value: '21:9', label: '21:9' },
          { value: '2:1', label: '2:1' },
          { value: '16:9', label: '16:9' },
          { value: '4:3', label: '4:3' },
          { value: '1:1', label: '1:1' },
          { value: '3:4', label: '3:4' },
          { value: '9:16', label: '9:16' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: 'hd', label: 'HD' },
          { value: 'fhd', label: 'FHD' },
          { value: 'qhd', label: 'QHD' },
          { value: 'uhd', label: 'UHD' }
        ],
        defaultValue: 'hd'
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'safety_tolerance',
        label: '安全阈值',
        type: 'number',
        defaultValue: 2,
        min: 0,
        max: 7
      }
    ]
  },
  {
    id: 'gemini-omni-1-2-flash',
    name: 'Gemini Omni 1.2 Flash',
    capability: 'video.t2v',
    remoteModel: 'gemini-omni-1.2-flash',
    adapter: 'gemini-omni',
    inputs: ['text', 'image'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 10,
        min: 3,
        max: 15
      },
      {
        key: 'ratio',
        label: '比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '360p', label: '360P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '720p'
      }
    ]
  },
  {
    id: 'elevenlabs-tts',
    name: 'ElevenLabs TTS',
    capability: 'audio.tts',
    remoteModel: 'eleven_v4',
    adapter: 'elevenlabs',
    inputs: ['text'],
    params: [
      {
        key: 'kind',
        label: '类型',
        type: 'select',
        options: [{ value: 'tts', label: '语音合成' }],
        defaultValue: 'tts'
      },
      {
        key: 'voice_id',
        label: '音色 ID',
        type: 'select',
        role: 'voice',
        options: [
          { value: 'JBFqnCBsd6RMkjVDRZzb', label: 'George' },
          { value: 'EXAVITQu4vr4xnSDxMaL', label: 'Sarah' },
          { value: 'onwK4e9ZLuTAKqWW03F9', label: 'Daniel' }
        ],
        defaultValue: 'JBFqnCBsd6RMkjVDRZzb',
        allowCustom: true
      },
      {
        key: 'model_id',
        label: '模型',
        type: 'select',
        options: [
          { value: 'eleven_v4', label: 'Eleven v4' },
          { value: 'eleven_v4_turbo', label: 'Eleven v4 Turbo' },
          { value: 'eleven_v3', label: 'Eleven v3' },
          { value: 'eleven_multilingual_v2', label: 'Multilingual v2' },
          { value: 'eleven_flash_v2_5', label: 'Flash v2.5' }
        ],
        defaultValue: 'eleven_v4'
      },
      {
        key: 'output_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3_44100_128', label: 'MP3 128k' },
          { value: 'mp3_44100_192', label: 'MP3 192k' },
          { value: 'wav_44100', label: 'WAV 44.1k' },
          { value: 'opus_48000_128', label: 'Opus 128k' }
        ],
        defaultValue: 'mp3_44100_128'
      },
      {
        key: 'stability',
        label: '稳定度',
        type: 'number',
        defaultValue: 0.5,
        min: 0,
        max: 1
      },
      {
        key: 'similarity_boost',
        label: '相似度',
        type: 'number',
        defaultValue: 0.75,
        min: 0,
        max: 1
      },
      {
        key: 'speed',
        label: '语速',
        type: 'number',
        role: 'speed',
        defaultValue: 1,
        min: 0.7,
        max: 1.2
      },
      {
        key: 'language',
        label: '语言',
        type: 'text'
      }
    ]
  },
  {
    id: 'elevenlabs-music',
    name: 'ElevenLabs Music',
    capability: 'audio.music',
    remoteModel: 'music_v2_5',
    adapter: 'elevenlabs',
    inputs: ['text'],
    params: [
      {
        key: 'kind',
        label: '类型',
        type: 'select',
        options: [{ value: 'music', label: '音乐' }],
        defaultValue: 'music'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 60,
        min: 3,
        max: 600
      },
      {
        key: 'instrumental',
        label: '纯音乐',
        type: 'boolean',
        defaultValue: false
      },
      {
        key: 'output_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3_44100_128', label: 'MP3 128k' },
          { value: 'mp3_48000_192', label: 'MP3 192k' },
          { value: 'wav_44100', label: 'WAV 44.1k' }
        ],
        defaultValue: 'mp3_44100_128'
      }
    ]
  },
  {
    id: 'elevenlabs-sfx',
    name: 'ElevenLabs SFX',
    capability: 'audio.scene',
    remoteModel: 'eleven_text_to_sound_v3',
    adapter: 'elevenlabs',
    inputs: ['text'],
    params: [
      {
        key: 'kind',
        label: '类型',
        type: 'select',
        options: [{ value: 'sfx', label: '音效' }],
        defaultValue: 'sfx'
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 0.5,
        max: 30
      },
      {
        key: 'prompt_influence',
        label: '提示词强度',
        type: 'number',
        defaultValue: 0.3,
        min: 0,
        max: 1
      },
      {
        key: 'output_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3_44100_128', label: 'MP3 128k' },
          { value: 'mp3_22050_32', label: 'MP3 32k' },
          { value: 'wav_44100', label: 'WAV 44.1k' }
        ],
        defaultValue: 'mp3_44100_128'
      }
    ]
  },
  {
    id: 'elevenlabs-dubbing',
    name: 'ElevenLabs Dubbing',
    capability: 'audio.scene',
    remoteModel: 'dubbing_v2',
    adapter: 'elevenlabs',
    inputs: ['video'],
    params: [
      {
        key: 'kind',
        label: '类型',
        type: 'select',
        options: [{ value: 'dubbing', label: '视频翻配' }],
        defaultValue: 'dubbing'
      },
      {
        key: 'target_language',
        label: '目标语言',
        type: 'select',
        options: [
          { value: 'en', label: '英语' },
          { value: 'zh', label: '中文' },
          { value: 'es', label: '西班牙语' },
          { value: 'fr', label: '法语' },
          { value: 'de', label: '德语' },
          { value: 'it', label: '意大利语' },
          { value: 'pt', label: '葡萄牙语' },
          { value: 'ja', label: '日语' },
          { value: 'ko', label: '韩语' },
          { value: 'hi', label: '印地语' },
          { value: 'ar', label: '阿拉伯语' }
        ],
        defaultValue: 'en'
      },
      {
        key: 'source_language',
        label: '源语言',
        type: 'text'
      }
    ]
  },
  {
    id: 'gemini-3-8-flash-tts',
    name: 'Gemini 3.8 Flash TTS',
    capability: 'audio.tts',
    remoteModel: 'gemini-3.8-flash-tts',
    adapter: 'gemini-tts',
    inputs: ['text'],
    params: [
      {
        key: 'voice',
        label: '音色',
        type: 'select',
        role: 'voice',
        options: [
          { value: 'Kore', label: 'Kore（坚定）' },
          { value: 'Puck', label: 'Puck（活力）' },
          { value: 'Charon', label: 'Charon（信息型）' },
          { value: 'Fenrir', label: 'Fenrir（兴奋）' },
          { value: 'Aoede', label: 'Aoede（轻快）' },
          { value: 'Leda', label: 'Leda（年轻）' },
          { value: 'Orus', label: 'Orus（坚定）' },
          { value: 'Zephyr', label: 'Zephyr（明亮）' },
          { value: 'Sulafat', label: 'Sulafat（温暖）' },
          { value: 'Achernar', label: 'Achernar（柔和）' }
        ],
        defaultValue: 'Kore'
      },
      {
        key: 'style',
        label: '风格',
        type: 'text'
      },
      {
        key: 'language',
        label: '语言',
        type: 'text'
      }
    ]
  },
  {
    id: 'gemini-3-8-flash-lite-tts',
    name: 'Gemini 3.8 Flash-Lite TTS',
    capability: 'audio.tts',
    remoteModel: 'gemini-3.8-flash-lite-tts',
    adapter: 'gemini-tts',
    inputs: ['text'],
    params: [
      {
        key: 'voice',
        label: '音色',
        type: 'select',
        role: 'voice',
        options: [
          { value: 'Kore', label: 'Kore（坚定）' },
          { value: 'Puck', label: 'Puck（活力）' },
          { value: 'Charon', label: 'Charon（信息型）' },
          { value: 'Fenrir', label: 'Fenrir（兴奋）' },
          { value: 'Aoede', label: 'Aoede（轻快）' },
          { value: 'Leda', label: 'Leda（年轻）' },
          { value: 'Orus', label: 'Orus（坚定）' },
          { value: 'Zephyr', label: 'Zephyr（明亮）' },
          { value: 'Sulafat', label: 'Sulafat（温暖）' },
          { value: 'Achernar', label: 'Achernar（柔和）' }
        ],
        defaultValue: 'Kore'
      },
      {
        key: 'style',
        label: '风格',
        type: 'text'
      },
      {
        key: 'language',
        label: '语言',
        type: 'text'
      }
    ]
  },
  {
    id: 'lyria-3-clip',
    name: 'Lyria 3 Clip',
    capability: 'audio.music',
    remoteModel: 'lyria-3-clip-preview',
    adapter: 'lyria',
    inputs: ['text'],
    params: [
      {
        key: 'lyrics',
        label: '歌词',
        type: 'text'
      }
    ]
  },
  {
    id: 'lyria-3-pro',
    name: 'Lyria 3 Pro',
    capability: 'audio.music',
    remoteModel: 'lyria-3-pro-preview',
    adapter: 'lyria',
    inputs: ['text'],
    params: [
      {
        key: 'lyrics',
        label: '歌词',
        type: 'text'
      }
    ]
  },
  {
    id: 'cartesia-sonic-3-6',
    name: 'Cartesia Sonic 3.6',
    capability: 'audio.tts',
    remoteModel: 'sonic-3.6',
    adapter: 'cartesia',
    inputs: ['text'],
    params: [
      {
        key: 'model_id',
        label: '模型',
        type: 'select',
        options: [
          { value: 'sonic-3.6', label: 'Sonic 3.6' },
          { value: 'sonic-3.5', label: 'Sonic 3.5' },
          { value: 'sonic-3', label: 'Sonic 3' }
        ],
        defaultValue: 'sonic-3.6'
      },
      {
        key: 'voice_id',
        label: '音色 ID',
        type: 'select',
        role: 'voice',
        options: [
          {
            value: 'db6b0ed5-d5d3-463d-ae85-518a07d3c2b4',
            label: 'Skylar'
          },
          {
            value: '47c38ca4-5f35-497b-b1a3-415245fb35e1',
            label: 'Daniel'
          },
          {
            value: '9626c31c-bec5-4cca-baa8-f8ba9e84c8bc',
            label: 'Jacqueline'
          },
          {
            value: '62ae83ad-4f6a-430b-af41-a9bede9286ca',
            label: 'Gemma'
          },
          {
            value: 'ef191366-f52f-447a-a398-ed8c0f2943a1',
            label: 'Archie'
          }
        ],
        defaultValue: 'db6b0ed5-d5d3-463d-ae85-518a07d3c2b4',
        allowCustom: true
      },
      {
        key: 'container',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3', label: 'MP3' },
          { value: 'wav', label: 'WAV' }
        ],
        defaultValue: 'mp3'
      },
      {
        key: 'sample_rate',
        label: '采样率',
        type: 'select',
        options: [
          { value: '24000', label: '24 kHz' },
          { value: '44100', label: '44.1 kHz' },
          { value: '48000', label: '48 kHz' }
        ],
        defaultValue: '44100'
      },
      {
        key: 'speed',
        label: '语速',
        type: 'number',
        role: 'speed',
        defaultValue: 1,
        min: 0.6,
        max: 1.5
      },
      {
        key: 'volume',
        label: '音量',
        type: 'number',
        defaultValue: 1,
        min: 0.5,
        max: 2
      },
      {
        key: 'language',
        label: '语言',
        type: 'text'
      }
    ]
  },
  {
    id: 'fish-s3-pro',
    name: 'Fish Audio S3 Pro',
    capability: 'audio.tts',
    remoteModel: 's3-pro',
    adapter: 'fish-audio',
    inputs: ['text'],
    params: [
      {
        key: 'model_id',
        label: '模型',
        type: 'select',
        options: [
          { value: 's3-pro', label: 'S3 Pro' },
          { value: 'drama-3', label: 'Drama 3' },
          { value: 's2.1-pro', label: 'S2.1 Pro' }
        ],
        defaultValue: 's3-pro'
      },
      {
        key: 'reference_id',
        label: '音色 ID',
        type: 'select',
        role: 'voice',
        options: [
          {
            value: 'ca3007f96ae7499ab87d27ea3599956a',
            label: 'E-Girl'
          },
          {
            value: '9a9cf47702da476aa4629e2506d4a857',
            label: 'Energetic Male'
          }
        ],
        allowCustom: true
      },
      {
        key: 'format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3', label: 'MP3' },
          { value: 'wav', label: 'WAV' }
        ],
        defaultValue: 'mp3'
      },
      {
        key: 'sample_rate',
        label: '采样率',
        type: 'select',
        options: [
          { value: '24000', label: '24 kHz' },
          { value: '44100', label: '44.1 kHz' }
        ],
        defaultValue: '44100'
      },
      {
        key: 'speed',
        label: '语速',
        type: 'number',
        role: 'speed',
        defaultValue: 1,
        min: 0.5,
        max: 2
      },
      {
        key: 'volume',
        label: '音量',
        type: 'number',
        defaultValue: 0,
        min: -20,
        max: 20
      }
    ]
  },
  {
    id: 'stable-audio-3',
    name: 'Stable Audio 3',
    capability: 'audio.music',
    remoteModel: 'stable-audio-3',
    adapter: 'stability-audio',
    inputs: ['text'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 60,
        min: 1,
        max: 380
      },
      {
        key: 'steps',
        label: '步数',
        type: 'number',
        defaultValue: 8,
        min: 4,
        max: 8
      },
      {
        key: 'cfg_scale',
        label: '提示词强度',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 25
      },
      {
        key: 'output_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3', label: 'MP3' },
          { value: 'wav', label: 'WAV' }
        ],
        defaultValue: 'mp3'
      },
      {
        key: 'seed',
        label: '随机种子',
        type: 'number',
        role: 'seed',
        defaultValue: 0,
        min: 0,
        max: 4294967294
      }
    ]
  },
  {
    id: 'stable-audio-3-sfx',
    name: 'Stable Audio 3（音效）',
    capability: 'audio.scene',
    remoteModel: 'stable-audio-3',
    adapter: 'stability-audio',
    inputs: ['text'],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 15,
        min: 1,
        max: 30
      },
      {
        key: 'steps',
        label: '步数',
        type: 'number',
        defaultValue: 8,
        min: 4,
        max: 8
      },
      {
        key: 'cfg_scale',
        label: '提示词强度',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 25
      },
      {
        key: 'output_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3', label: 'MP3' },
          { value: 'wav', label: 'WAV' }
        ],
        defaultValue: 'mp3'
      }
    ]
  },
  {
    id: 'suno-experimental',
    name: 'Suno（第三方实验）',
    capability: 'audio.music',
    remoteModel: 'chirp-v6',
    adapter: 'suno-experimental',
    inputs: ['text'],
    source: {
      kind: 'preset',
      url: 'https://docs.ttapi.io/api/en/suno/suno_music',
      retrievedAt: '2026-12-06',
      confidence: 'low',
      notes: 'TTAPI 第三方契约；Suno 官方只有 partner beta，无公开 API 文档'
    },
    params: [
      {
        key: 'mv',
        label: '模型',
        type: 'select',
        options: [
          { value: 'chirp-v6', label: 'chirp-v6' },
          { value: 'chirp-v6-wild', label: 'chirp-v6-wild' },
          { value: 'chirp-v6-mini', label: 'chirp-v6-mini' }
        ],
        defaultValue: 'chirp-v6'
      },
      {
        key: 'title',
        label: '标题',
        type: 'text',
        defaultValue: 'CineLab Track'
      },
      {
        key: 'style',
        label: '风格',
        type: 'text',
        defaultValue: 'cinematic'
      },
      {
        key: 'instrumental',
        label: '纯音乐',
        type: 'boolean',
        defaultValue: false
      },
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 120,
        min: 10,
        max: 360
      },
      {
        key: 'audio_format',
        label: '格式',
        type: 'select',
        role: 'format',
        options: [
          { value: 'mp3', label: 'MP3' },
          { value: 'm4a', label: 'M4A' },
          { value: 'wav', label: 'WAV' }
        ],
        defaultValue: 'mp3'
      },
      {
        key: 'negative_tags',
        label: '负面风格',
        type: 'text'
      },
      {
        key: 'vocal_gender',
        label: '人声性别',
        type: 'select',
        options: [
          { value: 'm', label: '男声' },
          { value: 'f', label: '女声' }
        ]
      },
      {
        key: 'auto_lyrics',
        label: '自动歌词',
        type: 'boolean',
        defaultValue: false
      }
    ]
  }
]

/**
 * 预设的 v2 能力元数据。只写差异，避免在每个预设对象里重复。
 * 未列出的预设继续按 capability / inputs 推断。
 */
const PRESET_MODE_OVERRIDES: Record<
  string,
  Partial<Pick<ModelDef, 'modes' | 'features' | 'family' | 'protocol'>>
> = {
  'gpt-image-2-6': {
    modes: ['t2i', 'i2i'],
    features: ['mask'],
    family: 'gpt-image',
    protocol: 'openai-image'
  },
  'gpt-image-2-5-sunburst': {
    modes: ['t2i', 'i2i'],
    features: ['mask'],
    family: 'gpt-image',
    protocol: 'openai-image'
  },
  'gpt-image-2-5-flare': {
    modes: ['t2i', 'i2i'],
    features: ['mask'],
    family: 'gpt-image',
    protocol: 'openai-image'
  },
  'qwen-image-3-0': {
    modes: ['t2i'],
    family: 'qwen-image',
    protocol: 'dashscope-image'
  },
  'qwen-image-3-0-pro': {
    modes: ['t2i'],
    family: 'qwen-image',
    protocol: 'dashscope-image'
  },
  'qwen-image-2-5': {
    modes: ['t2i'],
    family: 'qwen-image',
    protocol: 'dashscope-image'
  },
  'glm-image': {
    modes: ['t2i'],
    family: 'zhipu',
    protocol: 'zhipu-image-async'
  },
  'cogview-4': {
    modes: ['t2i'],
    family: 'zhipu',
    protocol: 'zhipu-image'
  },
  'cogview-3-flash': {
    modes: ['t2i'],
    family: 'zhipu',
    protocol: 'zhipu-image'
  },
  'cogvideox-3': {
    modes: ['t2v', 'first-frame', 'first-last'],
    family: 'zhipu',
    protocol: 'zhipu-video'
  },
  'dall-e-3': {
    modes: ['t2i'],
    family: 'dall-e',
    protocol: 'openai-image'
  },
  'doubao-seedance-2-5': {
    modes: [
      't2v',
      'first-frame',
      'first-last',
      'reference',
      'video-edit',
      'video-extend'
    ],
    features: ['audio', 'last-frame'],
    family: 'seedance',
    protocol: 'ark-video'
  },
  'doubao-seedance-2-5-flash': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    features: ['audio', 'last-frame'],
    family: 'seedance',
    protocol: 'ark-video'
  },
  'doubao-seedance-2-0': {
    modes: [
      't2v',
      'first-frame',
      'first-last',
      'reference',
      'video-edit',
      'video-extend'
    ],
    features: ['audio', 'last-frame'],
    family: 'seedance',
    protocol: 'ark-video'
  },
  'doubao-seedream-5': {
    modes: ['t2i', 'i2i', 'layer'],
    features: ['layer', 'rgba'],
    family: 'seedream',
    protocol: 'ark-image'
  },
  'doubao-seedream-5-5': {
    modes: ['t2i', 'i2i', 'layer'],
    features: ['layer', 'ocr', 'rgba'],
    family: 'seedream',
    protocol: 'ark-image'
  },
  'doubao-seedream-5-lite': {
    modes: ['t2i', 'i2i'],
    features: ['rgba'],
    family: 'seedream',
    protocol: 'ark-image'
  },
  'vidu-q2': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    family: 'vidu',
    protocol: 'vidu-video'
  },
  'minimax-h3': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    features: ['audio'],
    family: 'minimax-h3',
    protocol: 'minimax-video'
  },
  'minimax-h3-highspeed': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    family: 'minimax-h3',
    protocol: 'minimax-video'
  },
  'minimax-h3-lite': {
    modes: ['t2v', 'first-frame'],
    family: 'minimax-h3',
    protocol: 'minimax-video'
  },
  'minimax-h3-image': {
    modes: ['t2i'],
    family: 'minimax-image',
    protocol: 'minimax-image'
  },
  'minimax-hailuo-23': {
    modes: ['t2v', 'first-frame', 'first-last'],
    family: 'hailuo',
    protocol: 'minimax-video'
  },
  'kling-v2-5-turbo': {
    modes: ['t2v', 'first-frame', 'first-last'],
    family: 'kling',
    protocol: 'kling-video'
  },
  'kling-v2-6': {
    modes: ['t2v', 'first-frame', 'first-last'],
    features: ['audio'],
    family: 'kling',
    protocol: 'kling-video'
  },
  'kling-v1-6': {
    modes: ['t2v', 'first-frame', 'first-last'],
    family: 'kling',
    protocol: 'kling-video'
  },
  'agnes-image-2.5-flash': {
    modes: ['t2i', 'i2i'],
    family: 'agnes-image',
    protocol: 'openai-image'
  },
  'agnes-image-2.5': {
    modes: ['t2i', 'i2i'],
    family: 'agnes-image',
    protocol: 'openai-image'
  },
  'agnes-video-2.5-flash': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    features: ['audio'],
    family: 'agnes-video',
    protocol: 'agnes-video'
  },
  'agnes-video-2.5': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    features: ['audio'],
    family: 'agnes-video',
    protocol: 'agnes-video'
  },
  'doubao-seedream-5-flash': {
    modes: ['t2i', 'i2i'],
    features: ['rgba'],
    family: 'seedream',
    protocol: 'ark-image'
  },
  'kling-4-0': {
    modes: ['t2v', 'first-frame', 'first-last'],
    features: ['audio'],
    family: 'kling',
    protocol: 'kling-video'
  },
  'kling-4-0-flash': {
    modes: ['t2v', 'first-frame', 'first-last'],
    family: 'kling',
    protocol: 'kling-video'
  },
  'kling-image-4-0': {
    modes: ['t2i', 'i2i'],
    family: 'kling-image',
    protocol: 'kling-image'
  },
  'wan-3': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    features: ['audio'],
    family: 'wan',
    protocol: 'wan-video'
  },
  'wan-2-5-t2v': {
    modes: ['t2v'],
    features: ['audio'],
    family: 'wan',
    protocol: 'wan25-video'
  },
  'wan-2-5-i2v': {
    modes: ['first-frame'],
    features: ['audio'],
    family: 'wan',
    protocol: 'wan25-video'
  },
  'pika-2-5': {
    modes: ['t2v'],
    family: 'pika',
    protocol: 'pika-video'
  },
  'runway-gen4-5': {
    modes: ['t2v', 'first-frame'],
    family: 'runway',
    protocol: 'runway-video'
  },
  'runway-gen4-turbo': {
    modes: ['first-frame'],
    family: 'runway',
    protocol: 'runway-video'
  },
  'luma-ray3-2': {
    modes: ['t2v', 'first-frame'],
    features: ['audio'],
    family: 'luma',
    protocol: 'luma-video'
  },
  'luma-ray2': {
    modes: ['t2v', 'first-frame'],
    family: 'luma',
    protocol: 'luma-legacy-video'
  },
  'ideogram-4-6': {
    modes: ['t2i'],
    family: 'ideogram',
    protocol: 'ideogram-image'
  },
  'ideogram-4-5': {
    modes: ['t2i'],
    family: 'ideogram',
    protocol: 'ideogram-image-4-5'
  },
  'ideogram-4-0': {
    modes: ['t2i'],
    family: 'ideogram',
    protocol: 'ideogram-image-4-0'
  },
  'moss-image': {
    modes: ['t2i'],
    family: 'moss-image',
    protocol: 'moss-image'
  },
  'moss-image-sft': {
    modes: ['t2i'],
    family: 'moss-image',
    protocol: 'moss-image'
  },
  'baidu-air-image': {
    modes: ['t2i'],
    family: 'baidu-image',
    protocol: 'baidu-image'
  },
  'hy-image-3-5-preview': {
    modes: ['t2i', 'i2i'],
    family: 'hunyuan-image',
    protocol: 'hunyuan-image'
  },
  'hy-video-v1-5': {
    modes: ['t2v', 'first-frame'],
    family: 'hunyuan-video',
    protocol: 'hunyuan-video'
  },
  'stable-image-3-5': {
    modes: ['t2i', 'i2i'],
    family: 'stability-image',
    protocol: 'stability-image'
  },
  'stable-image-3-5-medium': {
    modes: ['t2i'],
    family: 'stability-image',
    protocol: 'stability-image'
  },
  'gemini-nano-banana-2-1': {
    modes: ['t2i', 'i2i'],
    family: 'gemini-image',
    protocol: 'gemini-image'
  },
  'gemini-3-pro-image': {
    modes: ['t2i', 'i2i'],
    family: 'gemini-image',
    protocol: 'gemini-image'
  },
  'gemini-3-1-flash-image': {
    modes: ['t2i', 'i2i'],
    family: 'gemini-image',
    protocol: 'gemini-image'
  },
  'gemini-3-1-flash-lite-image': {
    modes: ['t2i', 'i2i'],
    family: 'gemini-image',
    protocol: 'gemini-image'
  },
  'veo-3-1': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    features: ['audio'],
    family: 'veo',
    protocol: 'veo-video'
  },
  'veo-3-1-fast': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    features: ['audio'],
    family: 'veo',
    protocol: 'veo-video'
  },
  'grok-imagine-image-2-0': {
    modes: ['t2i'],
    family: 'grok-image'
  },
  'grok-imagine-video-1-5': {
    modes: ['t2v', 'first-frame', 'first-last', 'reference'],
    features: ['audio'],
    family: 'grok-video'
  },
  'grok-imagine-video-1-5-lite': {
    modes: ['t2v', 'first-frame'],
    features: ['audio'],
    family: 'grok-video'
  },
  'recraft-v4-1': {
    modes: ['t2i'],
    family: 'recraft'
  },
  'firefly-image-5': {
    modes: ['t2i'],
    family: 'firefly',
    protocol: 'firefly-image'
  },
  'leonardo-phoenix': {
    modes: ['t2i'],
    family: 'leonardo',
    protocol: 'leonardo-image'
  },
  'recraft-v4': {
    modes: ['t2i'],
    family: 'recraft'
  },
  'recraft-v4-1-pro': {
    modes: ['t2i'],
    family: 'recraft'
  },
  'recraft-v4-1-vector': {
    modes: ['t2i'],
    family: 'recraft'
  },
  'recraft-v4-1-pro-vector': {
    modes: ['t2i'],
    family: 'recraft'
  },
  'flux-3-1-image': {
    modes: ['t2i', 'i2i'],
    family: 'flux'
  },
  'flux-3-image': {
    modes: ['t2i', 'i2i'],
    family: 'flux'
  },
  'flux-2-pro': {
    modes: ['t2i', 'i2i'],
    family: 'flux'
  },
  'flux-3-video': {
    modes: ['t2v', 'first-frame', 'first-last'],
    features: ['audio'],
    family: 'flux'
  },
  'gemini-omni-1-2-flash': {
    modes: ['t2v', 'first-frame', 'reference'],
    features: ['audio'],
    family: 'gemini-omni'
  },
  'elevenlabs-tts': {
    family: 'elevenlabs'
  },
  'elevenlabs-music': {
    family: 'elevenlabs'
  },
  'elevenlabs-sfx': {
    family: 'elevenlabs'
  },
  'elevenlabs-dubbing': {
    family: 'elevenlabs'
  },
  'gemini-3-8-flash-tts': {
    family: 'gemini-tts'
  },
  'gemini-3-8-flash-lite-tts': {
    family: 'gemini-tts'
  },
  'lyria-3-clip': {
    family: 'lyria'
  },
  'lyria-3-pro': {
    family: 'lyria'
  },
  'cartesia-sonic-3-6': {
    family: 'cartesia'
  },
  'fish-s3-pro': {
    family: 'fish-audio'
  },
  'stable-audio-3': {
    family: 'stability'
  },
  'stable-audio-3-sfx': {
    family: 'stability'
  },
  'suno-experimental': {
    family: 'suno-experimental'
  }
}

const DEFAULT_PRESET_SOURCE: ConfigSource = {
  kind: 'preset',
  retrievedAt: '2026-12-06'
}

export const MODEL_PRESETS: ModelDef[] = RAW_MODEL_PRESETS.map((model) => {
  const resolved = applyParamWirePaths({
    ...model,
    params: applyParamRoles(model.params),
    source: model.source ?? { ...DEFAULT_PRESET_SOURCE },
    ...(PRESET_MODE_OVERRIDES[model.id] ?? {})
  })
  return {
    ...resolved,
    params: resolved.params.map((param) => ({
      ...param,
      origin: param.origin ?? 'preset'
    }))
  }
})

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
