import { effectiveCapabilities } from '@shared/capabilities'
import { inferOutputContract } from '@shared/output'
import type { ModelProfileOverride } from '@shared/output/profile'
import {
  capabilityText,
  mediaInputText,
  modelInputs,
  modelModeIds,
  modelOperations,
  type MediaInput,
  type ModelDef,
  type ModelFeature,
  type ParamDef
} from '@shared/provider-schema'
import type { VideoOperationId } from '@shared/operation-schema'
import { modelModeLabel } from '@shared/model-modes'

export interface ProfileSummary {
  capability: string
  inputs: string[]
  modes: string[]
  features: string[]
  strategy: string
  ratios: string[]
  resolutions: string[]
  durations: number[]
  confidence?: 'high' | 'medium' | 'low'
}

export function profileSummary(model: ModelDef): ProfileSummary {
  const capabilities = effectiveCapabilities(model)
  const contract = inferOutputContract(model)
  const ratios = 'ratios' in contract ? (contract.ratios ?? []) : []
  const resolutions = 'resolutions' in contract ? (contract.resolutions ?? []) : []
  const durations =
    'duration' in contract && contract.duration?.values
      ? contract.duration.values
      : []

  return {
    capability: capabilityText(model.capability),
    inputs: capabilities.media.map(mediaInputText),
    modes: modelModeIds(model).map(modelModeLabel),
    features: model.features ?? [],
    strategy: contract.strategy,
    ratios,
    resolutions,
    durations,
    confidence: model.source?.confidence
  }
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

const DISPLAY_PARAM_KEYS = new Set([
  'label',
  'labelKey',
  'group',
  'groupKey',
  'description',
  'descriptionKey'
])

function paramPatch(base: ParamDef, current: ParamDef): Partial<ParamDef> {
  const patch: Record<string, unknown> = {}
  const keys = new Set([...Object.keys(base), ...Object.keys(current)])
  for (const key of keys) {
    if (DISPLAY_PARAM_KEYS.has(key) || key === 'disabled') continue
    if (key === 'options') {
      const before = (base.options ?? []).map((option) => option.value)
      const after = (current.options ?? []).map((option) => option.value)
      if (!same(before, after)) patch.options = current.options
      continue
    }
    const before = (base as unknown as Record<string, unknown>)[key]
    const after = (current as unknown as Record<string, unknown>)[key]
    if (!same(before, after)) patch[key] = after
  }
  return patch as Partial<ParamDef>
}

function paramsOverride(
  current: ParamDef[],
  preset: ParamDef[],
  existing?: ModelProfileOverride['params']
): ModelProfileOverride['params'] | undefined {
  const presetByKey = new Map(preset.map((param) => [param.key, param]))
  const currentByKey = new Map(current.map((param) => [param.key, param]))
  const add: ParamDef[] = []
  const remove: string[] = []
  const disable = [...(existing?.disable ?? [])]
  const set: Record<string, Partial<ParamDef>> = {}

  for (const [key, param] of currentByKey) {
    const base = presetByKey.get(key)
    if (!base) {
      add.push(param)
      continue
    }
    const patch = paramPatch(base, param)
    if (Object.keys(patch).length > 0) set[key] = patch
  }

  for (const key of presetByKey.keys()) {
    if (currentByKey.has(key) || disable.includes(key)) continue
    remove.push(key)
  }

  if (
    add.length === 0 &&
    remove.length === 0 &&
    disable.length === 0 &&
    Object.keys(set).length === 0
  ) {
    return undefined
  }
  return {
    ...(add.length > 0 ? { add } : {}),
    ...(remove.length > 0 ? { remove } : {}),
    ...(disable.length > 0 ? { disable } : {}),
    ...(Object.keys(set).length > 0 ? { set } : {})
  }
}

/**
 * 从当前表单值自动推导和预设的差异，保存时不需要用户手写 JSON。
 */
export function deriveProfileOverride(
  preset: ModelDef,
  current: ModelDef,
  existing?: ModelProfileOverride
): ModelProfileOverride | undefined {
  const override: ModelProfileOverride = {}

  if (current.capability !== preset.capability) {
    override.capability = current.capability
  }

  const inputs = current.inputs ?? modelInputs(current)
  if (!same(inputs, modelInputs(preset))) {
    override.inputs = [...inputs]
  }

  const complexModes = (current.modes ?? []).some(
    (mode) => typeof mode !== 'string' && Boolean(mode.operations)
  )
  const modes = modelModeIds(current)
  if (!complexModes && !same(modes, modelModeIds(preset))) {
    override.modes = modes
  }

  const operations = modelOperations(current)
  if (!same(operations, modelOperations(preset))) {
    override.operations = operations as VideoOperationId[]
  }

  const features = current.features ?? []
  if (!same(features, preset.features ?? [])) {
    override.features = [...features] as ModelFeature[]
  }

  const params = paramsOverride(
    current.params,
    preset.params,
    existing?.params
  )
  if (params) override.params = params

  if (existing?.output) override.output = existing.output

  return Object.keys(override).length > 0 ? override : undefined
}

const ALLOWED_KEYS = new Set([
  'capability',
  'inputs',
  'modes',
  'operations',
  'features',
  'params',
  'output'
])

/**
 * 解析配置页里的 profileOverrides JSON。
 * 只做结构校验，不做能力合法性判断；能力错误在生成前由 output/resolver 兜底。
 */
export function parseProfileOverrides(text: string): ModelProfileOverride | undefined {
  const trimmed = text.trim()
  if (!trimmed) return undefined

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (error) {
    throw new Error(
      `profileOverrides 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`
    )
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('profileOverrides 必须是对象')
  }

  const record = parsed as Record<string, unknown>
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new Error(`profileOverrides 不支持字段：${key}`)
    }
  }

  if (record.params !== undefined) {
    if (
      !record.params ||
      typeof record.params !== 'object' ||
      Array.isArray(record.params)
    ) {
      throw new Error('profileOverrides.params 必须是对象')
    }
    const params = record.params as Record<string, unknown>
    for (const key of ['add', 'remove', 'set', 'disable']) {
      const value = params[key]
      if (value === undefined) continue
      if (key === 'set') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          throw new Error('profileOverrides.params.set 必须是对象')
        }
      } else if (!Array.isArray(value)) {
        throw new Error(`profileOverrides.params.${key} 必须是数组`)
      }
    }
  }

  if (record.output !== undefined) {
    if (
      !record.output ||
      typeof record.output !== 'object' ||
      Array.isArray(record.output)
    ) {
      throw new Error('profileOverrides.output 必须是对象')
    }
  }

  return record as ModelProfileOverride
}

/**
 * 能力纠错：切换一项输入能力并写回 profileOverrides.inputs。
 * 首次切换会把当前生效输入显式展开，之后只改这一项。
 */
export function toggleProfileInput(
  text: string,
  model: ModelDef,
  input: MediaInput
): string {
  const parsed = parseProfileOverrides(text) ?? {}
  const next = new Set(parsed.inputs ?? modelInputs(model))
  if (next.has(input)) {
    next.delete(input)
  } else {
    next.add(input)
  }
  return JSON.stringify({ ...parsed, inputs: [...next] }, null, 2)
}
