import type { ModelProfileOverride } from '@shared/output/profile'
import {
  modelInputs,
  modelModeIds,
  modelOperations,
  type ModelDef,
  type ModelFeature,
  type ParamDef
} from '@shared/provider-schema'
import type { VideoOperationId } from '@shared/operation-schema'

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
