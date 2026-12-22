import {
  applyParamRoles,
  findModelPreset,
  findModelPresetByRemoteModel,
  inferModelInputs,
  inferModelOperations,
  type Capability,
  type ConfigSource,
  type MediaInput,
  type ModelDef,
  type ModelFeature,
  type ParamDef,
  type ProviderConfig,
  type ProviderType
} from './provider-schema'
import {
  isModelModeId,
  normalizeModelModes,
  type ModelModeConfig,
  type ModelModeId
} from './model-modes'
import {
  VIDEO_OPERATIONS,
  type VideoOperationId
} from './operation-schema'
import type {
  ModelsFileModel,
  ModelsFileProvider
} from './models-file'
import type { ParamRole } from './output/types'
import { isForbiddenParamPath, parseParamPath } from './param-path'
import type { OutputContract } from './output/types'
import type { ModelProfileOverride } from './output/profile'
import { applyProfileOverrides } from './output/profile'
import {
  applyParamWirePaths,
  migrateParamKeys
} from './param-wire-paths'
import type { HttpTemplate } from './http-template'
import {
  applyProtocolTemplate,
  findProtocolTemplate,
  matchModelRule,
  mergeModeConfigs,
  type ProtocolTemplate
} from './protocol-templates'
import { isBuiltinAdapter, BUILTIN_ADAPTER_IDS } from './adapter-registry'
import { inferAdapterForModel } from './adapter-inference'
import { parseProviderAuth } from './auth-strategy'
import {
  parseProviderDiscovery,
  parseProviderProbe
} from './discovery'
import {
  mergeRuntimePolicy,
  parseRuntimePolicy
} from './runtime-policy'

function protocolSupportsCapability(
  template: ProtocolTemplate,
  capability: Capability
): boolean {
  if (capability === 'text.chat') return false
  if (!capability.startsWith('audio.')) return true
  const text = `${template.id} ${template.adapter ?? ''}`.toLowerCase()
  return /audio|tts|music|speech|elevenlabs|lyria|stability|suno/.test(text)
}

const CAPABILITIES: Capability[] = [
  'image.t2i',
  'image.i2i',
  'text.chat',
  'video.t2v',
  'audio.tts',
  'audio.music',
  'audio.scene',
  'model3d.generate'
]

const MEDIA_INPUTS: MediaInput[] = ['text', 'image', 'video', 'audio']

const PROVIDER_TYPES: ProviderType[] = ['openai-compat', 'kling']

const PARAM_TYPES = ['select', 'number', 'text', 'boolean']

const PARAM_ROLES: ParamRole[] = [
  'ratio',
  'resolution',
  'size',
  'width',
  'height',
  'duration',
  'fps',
  'count',
  'seed',
  'quality',
  'format',
  'voice',
  'speed',
  'pitch'
]

interface ParsedModels {
  providers: ModelsFileProvider[]
  errors: string[]
  warnings: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function validateInputs(
  inputs: unknown,
  path: string,
  errors: string[]
): MediaInput[] | undefined {
  if (inputs === undefined) return undefined
  if (!Array.isArray(inputs)) {
    errors.push(`${path}.inputs 必须是数组`)
    return undefined
  }

  const result: MediaInput[] = []
  for (const item of inputs) {
    if (
      typeof item !== 'string' ||
      !MEDIA_INPUTS.includes(item as MediaInput)
    ) {
      errors.push(`${path}.inputs 只能是 ${MEDIA_INPUTS.join(' / ')}`)
      continue
    }
    if (!result.includes(item as MediaInput)) {
      result.push(item as MediaInput)
    }
  }

  if (result.length === 0) {
    errors.push(`${path}.inputs 至少需要一项`)
    return undefined
  }

  return result
}

const VIDEO_OPERATION_IDS: VideoOperationId[] = VIDEO_OPERATIONS.map(
  (operation) => operation.id
)

function validateOperations(
  operations: unknown,
  path: string,
  errors: string[]
): VideoOperationId[] | undefined {
  if (operations === undefined) return undefined
  if (!Array.isArray(operations)) {
    errors.push(`${path}.operations 必须是数组`)
    return undefined
  }

  const result: VideoOperationId[] = []
  for (const item of operations) {
    if (item === 'element-replace') {
      console.warn(
        `[models] ${path}.operations 中的 element-replace 已废弃，已忽略`
      )
      continue
    }
    if (
      typeof item !== 'string' ||
      !VIDEO_OPERATION_IDS.includes(item as VideoOperationId)
    ) {
      errors.push(
        `${path}.operations 只能是 ${VIDEO_OPERATION_IDS.join(' / ')}`
      )
      continue
    }
    if (!result.includes(item as VideoOperationId)) {
      result.push(item as VideoOperationId)
    }
  }

  return result
}

const MODEL_FEATURES: ModelFeature[] = [
  'sequential',
  'layer',
  'ocr',
  'rgba',
  'audio',
  'last-frame',
  'multi-shot',
  'mask'
]

function validateModes(
  value: unknown,
  path: string,
  errors: string[]
): Array<ModelModeId | ModelModeConfig> | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    errors.push(`${path}.modes 必须是数组`)
    return undefined
  }

  const normalized = normalizeModelModes(value)
  if (normalized.length !== value.length) {
    errors.push(`${path}.modes 包含未知模式或重复项`)
  }
  return normalized.length > 0 ? normalized : undefined
}

function validateFeatures(
  value: unknown,
  path: string,
  errors: string[]
): ModelFeature[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    errors.push(`${path}.features 必须是数组`)
    return undefined
  }

  const result: ModelFeature[] = []
  for (const item of value) {
    if (
      typeof item !== 'string' ||
      !MODEL_FEATURES.includes(item as ModelFeature)
    ) {
      errors.push(`${path}.features 包含未知特性：${String(item)}`)
      continue
    }
    if (!result.includes(item as ModelFeature)) {
      result.push(item as ModelFeature)
    }
  }
  return result.length > 0 ? result : undefined
}

function validateSource(
  value: unknown,
  path: string,
  errors: string[]
): ConfigSource | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    errors.push(`${path}.source 必须是对象`)
    return undefined
  }

  const kind = readString(value.kind)
  if (!kind || !['preset', 'template', 'manual', 'agent'].includes(kind)) {
    errors.push(`${path}.source.kind 必须是 preset / template / manual / agent`)
    return undefined
  }

  const confidence = readString(value.confidence)
  if (confidence && !['high', 'medium', 'low'].includes(confidence)) {
    errors.push(`${path}.source.confidence 必须是 high / medium / low`)
  }

  return {
    kind: kind as ConfigSource['kind'],
    ...(readString(value.url) ? { url: readString(value.url) } : {}),
    ...(readString(value.retrievedAt)
      ? { retrievedAt: readString(value.retrievedAt) }
      : {}),
    ...(confidence && ['high', 'medium', 'low'].includes(confidence)
      ? { confidence: confidence as ConfigSource['confidence'] }
      : {}),
    ...(readString(value.notes) ? { notes: readString(value.notes) } : {})
  }
}

function validateExtraBody(
  value: unknown,
  path: string,
  errors: string[]
): Record<string, unknown> | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    errors.push(`${path}.extraBody 必须是对象`)
    return undefined
  }
  return value
}

function validateOmitBody(
  value: unknown,
  path: string,
  errors: string[]
): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    errors.push(`${path}.omitBody 必须是字符串数组`)
    return undefined
  }

  const result: string[] = []
  for (const item of value) {
    const key = readString(item)
    if (!key) {
      errors.push(`${path}.omitBody 只能包含非空字符串`)
      continue
    }
    if (!result.includes(key)) result.push(key)
  }
  return result
}

function validateParams(
  params: unknown,
  path: string,
  errors: string[]
): ParamDef[] | undefined {
  if (params === undefined) return undefined
  if (!Array.isArray(params)) {
    errors.push(`${path}.params 必须是数组`)
    return undefined
  }

  const result: ParamDef[] = []
  params.forEach((item, index) => {
    const itemPath = `${path}.params[${index}]`
    if (!isRecord(item)) {
      errors.push(`${itemPath} 必须是对象`)
      return
    }

    const key = readString(item.key)
    const label = readString(item.label)
    const type = readString(item.type)

    if (!key) errors.push(`${itemPath}.key 不能为空`)
    if (!label) errors.push(`${itemPath}.label 不能为空`)
    if (!type || !PARAM_TYPES.includes(type)) {
      errors.push(`${itemPath}.type 必须是 ${PARAM_TYPES.join(' / ')}`)
    }
    if (!key || !label || !type) return

    const param: ParamDef = {
      key,
      label,
      type: type as ParamDef['type']
    }

    const wirePath = readString(item.wirePath)
    if (wirePath) {
      if (!parseParamPath(wirePath) || isForbiddenParamPath(wirePath)) {
        errors.push(`${itemPath}.wirePath 不是合法字段路径：${wirePath}`)
      } else {
        param.wirePath = wirePath
      }
    }

    const transport = readString(item.transport)
    if (transport) {
      if (
        !['body', 'url', 'query', 'header', 'control'].includes(transport)
      ) {
        errors.push(`${itemPath}.transport 不支持：${transport}`)
      } else {
        param.transport = transport as ParamDef['transport']
      }
    }

    if (item.defaultValue !== undefined) {
      param.defaultValue = item.defaultValue as ParamDef['defaultValue']
    }
    if (readString(item.role)) {
      const role = readString(item.role)
      if (role && PARAM_ROLES.includes(role as ParamRole)) {
        param.role = role as ParamRole
      } else {
        errors.push(`${itemPath}.role 不支持：${role}`)
      }
    }
    if (readString(item.group)) param.group = readString(item.group)
    if (item.min !== undefined) param.min = Number(item.min)
    if (item.max !== undefined) param.max = Number(item.max)
    if (item.allowCustom !== undefined) {
      param.allowCustom = item.allowCustom === true
    }
    if (readString(item.description)) {
      param.description = readString(item.description)
    }
    if (Array.isArray(item.appliesTo)) {
      const appliesTo = item.appliesTo.filter(isModelModeId)
      if (appliesTo.length !== item.appliesTo.length) {
        errors.push(`${itemPath}.appliesTo 包含未知模式`)
      }
      if (appliesTo.length > 0) param.appliesTo = appliesTo
    }
    if (isRecord(item.when)) {
      param.when = item.when as ParamDef['when']
    }
    if (Array.isArray(item.force) || isRecord(item.force)) {
      param.force = item.force as unknown as ParamDef['force']
    }
    if (Array.isArray(item.forbid)) {
      param.forbid = item.forbid
        .map((key) => readString(key))
        .filter((key): key is string => Boolean(key))
    }
    if (Array.isArray(item.deny) || isRecord(item.deny)) {
      param.deny = item.deny as unknown as ParamDef['deny']
    }

    if (type === 'select') {
      if (!Array.isArray(item.options) || item.options.length === 0) {
        errors.push(`${itemPath}.options 不能为空`)
        return
      }

      const options = item.options
        .map((option, optionIndex) => {
          if (!isRecord(option)) {
            errors.push(`${itemPath}.options[${optionIndex}] 必须是对象`)
            return null
          }
          const value = readString(option.value) ?? String(option.value ?? '')
          const optionLabel = readString(option.label) ?? value
          if (!value) {
            errors.push(`${itemPath}.options[${optionIndex}].value 不能为空`)
            return null
          }
          return { value, label: optionLabel }
        })
        .filter((option): option is { value: string; label: string } =>
          Boolean(option)
        )

      if (options.length === 0) return
      param.options = options
    }

    result.push(param)
  })

  return result
}

function validateModel(
  item: unknown,
  path: string,
  errors: string[]
): ModelsFileModel | null {
  if (!isRecord(item)) {
    errors.push(`${path} 必须是对象`)
    return null
  }

  const id = readString(item.id)
  if (!id) {
    errors.push(`${path}.id 不能为空`)
    return null
  }

  const preset = readString(item.preset)
  if (preset && !findModelPreset(preset)) {
    errors.push(`${path}.preset 不存在：${preset}`)
    return null
  }

  if (!preset) {
    if (!readString(item.name)) errors.push(`${path}.name 不能为空`)
    if (!readString(item.remoteModel))
      errors.push(`${path}.remoteModel 不能为空`)

    const capability = readString(item.capability)
    if (!capability || !CAPABILITIES.includes(capability as Capability)) {
      errors.push(`${path}.capability 必须是 ${CAPABILITIES.join(' / ')}`)
    }
  }

  const adapter = readString(item.adapter)
  if (adapter && !isBuiltinAdapter(adapter)) {
    errors.push(
      `${path}.adapter 不支持：${adapter}，可用值 ${BUILTIN_ADAPTER_IDS.join(' / ')}`
    )
  }

  const providerType = readString(item.providerType) as ProviderType | undefined
  if (providerType && !PROVIDER_TYPES.includes(providerType)) {
    errors.push(`${path}.providerType 必须是 ${PROVIDER_TYPES.join(' / ')}`)
  }

  const template = item.template
  if (template !== undefined) {
    if (!isRecord(template)) {
      errors.push(`${path}.template 必须是对象`)
    } else {
      if (!isRecord(template.submit)) {
        errors.push(`${path}.template.submit 必须是对象`)
      }
      if (!isRecord(template.poll)) {
        errors.push(`${path}.template.poll 必须是对象`)
      } else {
        if (!readString(template.poll.taskIdPath)) {
          errors.push(`${path}.template.poll.taskIdPath 不能为空`)
        }
        if (!readString(template.poll.resultPath)) {
          errors.push(`${path}.template.poll.resultPath 不能为空`)
        }
      }
    }
  }

  const params = validateParams(item.params, path, errors)
  const inputs = validateInputs(item.inputs, path, errors)
  const operations = validateOperations(item.operations, path, errors)
  const modes = validateModes(item.modes, path, errors)
  const features = validateFeatures(item.features, path, errors)
  const source = validateSource(item.source, path, errors)
  const extraBody = validateExtraBody(item.extraBody, path, errors)
  const omitBody = validateOmitBody(item.omitBody, path, errors)
  const output = item.output
  if (output !== undefined && !isRecord(output)) {
    errors.push(`${path}.output 必须是对象`)
  }
  const profileOverrides = item.profileOverrides
  if (profileOverrides !== undefined && !isRecord(profileOverrides)) {
    errors.push(`${path}.profileOverrides 必须是对象`)
  }
  const runtime = parseRuntimePolicy(item.runtime, `${path}.runtime`, errors)
  const modelHeaders = validateHeaders(item.headers, `${path}.headers`, errors)
  for (const field of ['maxImages', 'maxAudios', 'maxVideos'] as const) {
    const limit = item[field]
    if (
      limit !== undefined &&
      (typeof limit !== 'number' ||
        !Number.isFinite(limit) ||
        !Number.isInteger(limit) ||
        limit < 0)
    ) {
      errors.push(`${path}.${field} 必须是非负整数（0 表示不限制）`)
    }
  }

  return {
    id,
    ...(preset ? { preset } : {}),
    ...(readString(item.name) ? { name: readString(item.name) } : {}),
    ...(readString(item.capability)
      ? { capability: readString(item.capability) as Capability }
      : {}),
    ...(readString(item.remoteModel)
      ? { remoteModel: readString(item.remoteModel) }
      : {}),
    ...(inputs ? { inputs } : {}),
    ...(typeof item.maxImages === 'number' && item.maxImages >= 0
      ? { maxImages: Math.floor(item.maxImages) }
      : {}),
    ...(typeof item.maxAudios === 'number' && item.maxAudios >= 0
      ? { maxAudios: Math.floor(item.maxAudios) }
      : {}),
    ...(typeof item.maxVideos === 'number' && item.maxVideos >= 0
      ? { maxVideos: Math.floor(item.maxVideos) }
      : {}),
    ...(typeof item.retexture === 'boolean' ? { retexture: item.retexture } : {}),
    ...(operations ? { operations } : {}),
    ...(modes ? { modes } : {}),
    ...(features ? { features } : {}),
    ...(readString(item.family) ? { family: readString(item.family) } : {}),
    ...(readString(item.protocol)
      ? { protocol: readString(item.protocol) }
      : {}),
    ...(source ? { source } : {}),
    ...(adapter ? { adapter } : {}),
    ...(providerType ? { providerType } : {}),
    ...(isRecord(template)
      ? { template: template as unknown as HttpTemplate }
      : {}),
    ...(extraBody ? { extraBody } : {}),
    ...(omitBody ? { omitBody } : {}),
    ...(isRecord(output) ? { output: output as unknown as OutputContract } : {}),
    ...(isRecord(profileOverrides)
      ? { profileOverrides: profileOverrides as unknown as ModelProfileOverride }
      : {}),
    ...(runtime ? { runtime } : {}),
    ...(modelHeaders && Object.keys(modelHeaders).length > 0
      ? { headers: modelHeaders }
      : {}),
    ...(params ? { params } : {})
  }
}

function validateHeaders(
  value: unknown,
  path: string,
  errors: string[]
): Record<string, string> | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    errors.push(`${path} 必须是对象`)
    return undefined
  }

  const headers: Record<string, string> = {}
  for (const [rawKey, entry] of Object.entries(value)) {
    const key = rawKey.trim()
    if (!key) {
      errors.push(`${path} 存在空 header 名称`)
      continue
    }
    if (typeof entry !== 'string') {
      errors.push(`${path}.${key} 必须是字符串`)
      continue
    }
    headers[key] = entry
  }

  return headers
}

export function parseModelsFile(input: unknown, file: string): ParsedModels {
  const errors: string[] = []
  const warnings: string[] = []
  const providers: ModelsFileProvider[] = []

  if (!isRecord(input)) {
    return { providers, errors: [`${file}: 根节点必须是对象`], warnings }
  }

  const version = Number(input.version ?? 1)
  if (version !== 1) {
    errors.push(`${file}: version 只支持 1`)
  }

  if (!Array.isArray(input.providers)) {
    errors.push(`${file}: providers 必须是数组`)
    return { providers, errors, warnings }
  }

  const providerIds = new Set<string>()

  input.providers.forEach((item, providerIndex) => {
    const path = `${file}: providers[${providerIndex}]`
    if (!isRecord(item)) {
      errors.push(`${path} 必须是对象`)
      return
    }

    const id = readString(item.id)
    const name = readString(item.name)
    const baseUrl = readString(item.baseUrl)

    if (!id) errors.push(`${path}.id 不能为空`)
    if (!name) errors.push(`${path}.name 不能为空`)
    if (!baseUrl) errors.push(`${path}.baseUrl 不能为空`)
    if (!id || !name || !baseUrl) return

    if (providerIds.has(id)) {
      errors.push(`${path}.id 重复：${id}`)
      return
    }
    providerIds.add(id)

    const type = readString(item.type) as ProviderType | undefined
    if (type && !PROVIDER_TYPES.includes(type)) {
      errors.push(`${path}.type 必须是 ${PROVIDER_TYPES.join(' / ')}`)
      return
    }

    const adapter = readString(item.adapter)
    if (adapter && !isBuiltinAdapter(adapter)) {
      errors.push(`${path}.adapter 不支持：${adapter}`)
      return
    }

    const headers = validateHeaders(item.headers, `${path}.headers`, errors)

    if (!Array.isArray(item.models) || item.models.length === 0) {
      errors.push(`${path}.models 不能为空`)
      return
    }

    const modelIds = new Set<string>()
    const models: ModelsFileModel[] = []

    item.models.forEach((modelItem, modelIndex) => {
      const model = validateModel(
        modelItem,
        `${path}.models[${modelIndex}]`,
        errors
      )
      if (!model) return
      if (modelIds.has(model.id)) {
        errors.push(`${path}.models[${modelIndex}].id 重复：${model.id}`)
        return
      }
      modelIds.add(model.id)
      models.push(model)
    })

    if (models.length === 0) return

    const apiKeyEnv = readString(item.apiKeyEnv)
    const protocol = readString(item.protocol)
    const auth = parseProviderAuth(item.auth, `${path}.auth`, errors)
    const discovery = parseProviderDiscovery(
      item.discovery,
      `${path}.discovery`,
      errors
    )
    const probe = parseProviderProbe(item.probe, `${path}.probe`, errors)
    const runtime = parseRuntimePolicy(item.runtime, `${path}.runtime`, errors)
    const apiKey = readString(item.apiKey)
    if (apiKey) {
      warnings.push(
        `${path}.apiKey 是明文 Key，已忽略；请在设置页填写 Key，或改用 apiKeyEnv`
      )
    }

    providers.push({
      id,
      name,
      ...(type ? { type } : {}),
      ...(adapter ? { adapter } : {}),
      ...(protocol ? { protocol } : {}),
      baseUrl,
      ...(headers && Object.keys(headers).length > 0 ? { headers } : {}),
      ...(apiKeyEnv ? { apiKeyEnv } : {}),
      ...(auth ? { auth } : {}),
      ...(discovery ? { discovery } : {}),
      ...(probe ? { probe } : {}),
      ...(runtime ? { runtime } : {}),
      models
    })
  })

  return { providers, errors, warnings }
}

/** 唯一的模型配置文件：用户数据目录下的 models.json */

function mergeParams(
  base: ParamDef[] | undefined,
  override: ParamDef[] | undefined
): ParamDef[] {
  if (!base || base.length === 0) return override ?? []
  if (!override || override.length === 0) return base

  const merged = new Map<string, ParamDef>()
  for (const param of base) merged.set(param.key, param)
  for (const param of override) merged.set(param.key, param)
  return [...merged.values()]
}

export function resolveModels(provider: ModelsFileProvider): ModelDef[] {
  return provider.models.map((item) => {
    const preset =
      findModelPreset(item.preset) ??
      findModelPresetByRemoteModel(item.remoteModel)

    const remoteModel = item.remoteModel ?? preset?.remoteModel ?? item.id
    const capability = item.capability ?? preset?.capability ?? 'image.t2i'
    const protocolRule = matchModelRule(remoteModel)
    const providerProtocol = provider.protocol
    const providerTemplate = findProtocolTemplate(providerProtocol)
    const providerProtocolApplies =
      !providerTemplate || protocolSupportsCapability(providerTemplate, capability)
    const protocol =
      item.protocol ??
      preset?.protocol ??
      protocolRule?.template ??
      (providerProtocolApplies ? providerProtocol : undefined)
    const protocolTemplate = findProtocolTemplate(protocol)
    const protocolDefaults = protocolTemplate
      ? applyProtocolTemplate(protocolTemplate, protocolRule)
      : undefined
    const adapter =
      item.adapter ??
      provider.adapter ??
      preset?.adapter ??
      protocolTemplate?.adapter ??
      inferAdapterForModel({ remoteModel, capability })
    const template =
      item.template ?? preset?.template ?? protocolDefaults?.template
    const overrideModes = item.modes ?? preset?.modes
    const modes =
      overrideModes && protocolDefaults?.modes
        ? mergeModeConfigs(
            protocolDefaults.modes,
            normalizeModelModes(overrideModes)
          )
        : (overrideModes ?? protocolDefaults?.modes)
    const features =
      item.features ?? preset?.features ?? protocolDefaults?.features
    const family = item.family ?? preset?.family
    const source = item.source ?? preset?.source
    const inputs =
      item.inputs ??
      (modes
        ? inferModelInputs({
            capability,
            remoteModel,
            adapter,
            template,
            modes
          })
        : (preset?.inputs ??
          inferModelInputs({ capability, remoteModel, adapter, template })))
    const operations =
      item.operations ??
      (modes
        ? inferModelOperations({
            capability,
            remoteModel,
            adapter,
            template,
            modes
          })
        : (preset?.operations ??
          inferModelOperations({ capability, remoteModel, adapter, template })))
    const keyPreset = preset
      ? applyParamWirePaths({
          ...preset,
          params: applyParamRoles(preset.params)
        })
      : undefined
    const itemParams = (item.params ?? []).map((param) => ({
      ...param,
      origin: 'user' as const
    }))
    const migratedItemParams = keyPreset
      ? migrateParamKeys(keyPreset, itemParams)
      : itemParams
    const mergedParams = applyParamRoles(
      mergeParams(keyPreset?.params ?? preset?.params, migratedItemParams)
    )
    const params =
      mergedParams.length > 0
        ? mergedParams
        : applyParamRoles(protocolDefaults?.params ?? []).map((param) => ({
            ...param,
            origin: 'preset' as const
          }))
    const extraBody =
      item.extraBody ?? preset?.extraBody ?? protocolDefaults?.extraBody
    const omitBody =
      item.omitBody ?? preset?.omitBody ?? protocolDefaults?.omitBody

    const resolved: ModelDef = {
      id: item.id,
      ...(item.preset ? { preset: item.preset } : {}),
      name: item.name ?? preset?.name ?? item.id,
      capability,
      remoteModel,
      inputs,
      ...((item.maxImages ?? preset?.maxImages) !== undefined
        ? { maxImages: item.maxImages ?? preset?.maxImages }
        : {}),
      ...((item.maxAudios ?? preset?.maxAudios) !== undefined
        ? { maxAudios: item.maxAudios ?? preset?.maxAudios }
        : {}),
      ...((item.maxVideos ?? preset?.maxVideos) !== undefined
        ? { maxVideos: item.maxVideos ?? preset?.maxVideos }
        : {}),
      ...((item.retexture ?? preset?.retexture) !== undefined
        ? { retexture: item.retexture ?? preset?.retexture }
        : {}),
      operations,
      ...(modes ? { modes } : {}),
      ...(features ? { features } : {}),
      ...(family ? { family } : {}),
      ...(protocol ? { protocol } : {}),
      ...(source ? { source } : {}),
      params,
      adapter,
      ...((item.providerType ?? preset?.providerType)
        ? { providerType: item.providerType ?? preset?.providerType }
        : {}),
      ...(template ? { template } : {}),
      ...(extraBody ? { extraBody } : {}),
      ...(omitBody ? { omitBody } : {}),
      ...(item.output ?? preset?.output
        ? { output: item.output ?? preset?.output }
        : {}),
      ...((provider.runtime || item.runtime || preset?.runtime)
        ? {
            runtime: mergeRuntimePolicy(
              provider.runtime,
              mergeRuntimePolicy(preset?.runtime, item.runtime)
            )
          }
        : {}),
      ...((item.headers ?? preset?.headers)
        ? { headers: { ...(preset?.headers ?? {}), ...(item.headers ?? {}) } }
        : {})
    }

    const resolvedWithOverrides = applyParamWirePaths(
      applyProfileOverrides(
        resolved,
        item.profileOverrides ?? preset?.profileOverrides
      )
    )
    return {
      ...resolvedWithOverrides,
      params: resolvedWithOverrides.params.filter((param) => !param.disabled)
    }
  })
}

export function toModelsProvider(
  provider: ModelsFileProvider,
  stored?: { encryptedKey?: string; encryptedSecret?: string }
): ProviderConfig {
  const envKey = provider.apiKeyEnv
    ? process.env[provider.apiKeyEnv]
    : undefined

  return {
    id: provider.id,
    name: provider.name,
    type: provider.type ?? 'openai-compat',
    baseUrl: provider.baseUrl,
    ...(provider.headers ? { headers: provider.headers } : {}),
    ...(provider.auth ? { auth: provider.auth } : {}),
    ...(provider.discovery ? { discovery: provider.discovery } : {}),
    ...(provider.probe ? { probe: provider.probe } : {}),
    ...(provider.runtime ? { runtime: provider.runtime } : {}),
    models: resolveModels(provider),
    hasKey: Boolean(stored?.encryptedKey) || Boolean(envKey),
    hasSecret: Boolean(stored?.encryptedSecret),
    createdAt: '',
    updatedAt: ''
  }
}
