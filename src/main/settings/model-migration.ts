import type {
  MediaInput,
  ModelDef,
  ModelFeature,
  ParamDef
} from '@shared/provider-schema'
import {
  findModelPreset,
  modelInputs,
  modelModeIds,
  modelOperations
} from '@shared/provider-schema'
import type { ModelModeId } from '@shared/model-modes'
import type { VideoOperationId } from '@shared/operation-schema'
import type { ModelsFileModel, ModelsFileProvider } from '@shared/models-file'
import type { ModelProfileOverride } from '@shared/output/profile'
import { mergeProfileOverride } from '@shared/output/profile'

export interface ModelMigrationResult {
  providers: ModelsFileProvider[]
  changed: boolean
  migratedModels: number
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function simpleModeIds(
  modes: ModelsFileModel['modes']
): ModelModeId[] | null {
  if (!modes) return null
  if (modes.some((mode) => typeof mode !== 'string')) return null
  return modes as ModelModeId[]
}

function paramPatch(base: ParamDef, current: ParamDef): Partial<ParamDef> {
  const patch: Record<string, unknown> = {}
  const keys = new Set([...Object.keys(base), ...Object.keys(current)])
  for (const key of keys) {
    if (key === 'disabled') continue
    const before = (base as unknown as Record<string, unknown>)[key]
    const after = (current as unknown as Record<string, unknown>)[key]
    if (!same(before, after)) patch[key] = after
  }
  return patch as Partial<ParamDef>
}

function paramsOverride(
  current: ParamDef[],
  preset: ParamDef[]
): ModelProfileOverride['params'] | undefined {
  const presetByKey = new Map(preset.map((param) => [param.key, param]))
  const currentByKey = new Map(current.map((param) => [param.key, param]))
  const add: ParamDef[] = []
  const disable: string[] = []
  const set: Record<string, Partial<ParamDef>> = {}

  for (const [key, param] of currentByKey) {
    const base = presetByKey.get(key)
    if (!base) {
      add.push(param)
      continue
    }
    if (param.disabled && !base.disabled) disable.push(key)
    const patch = paramPatch(base, param)
    if (Object.keys(patch).length > 0) set[key] = patch
  }

  if (
    add.length === 0 &&
    disable.length === 0 &&
    Object.keys(set).length === 0
  ) {
    return undefined
  }
  return {
    ...(add.length > 0 ? { add } : {}),
    ...(disable.length > 0 ? { disable } : {}),
    ...(Object.keys(set).length > 0 ? { set } : {})
  }
}

function derivedOverride(
  model: ModelsFileModel,
  preset: ModelDef
): ModelProfileOverride | undefined {
  const override: ModelProfileOverride = {}

  const modes = simpleModeIds(model.modes)
  if (modes && !same(modes, modelModeIds(preset))) {
    override.modes = modes
  }

  if (model.inputs && !same(model.inputs, modelInputs(preset))) {
    override.inputs = [...model.inputs] as MediaInput[]
  }

  if (model.features && !same(model.features, preset.features ?? [])) {
    override.features = [...model.features] as ModelFeature[]
  }

  if (model.operations && !same(model.operations, modelOperations(preset))) {
    override.operations = [...model.operations] as VideoOperationId[]
  }

  if (model.params) {
    const params = paramsOverride(model.params, preset.params)
    if (params) override.params = params
  }

  if (model.output && !same(model.output, preset.output)) {
    override.output = model.output
  }

  return Object.keys(override).length > 0 ? override : undefined
}

function migrateModel(model: ModelsFileModel): {
  model: ModelsFileModel
  changed: boolean
} {
  if (!model.preset) return { model, changed: false }
  const preset = findModelPreset(model.preset)
  if (!preset) return { model, changed: false }
  const aliasChanged = model.preset !== preset.id
  if (
    model.params === undefined &&
    model.modes === undefined &&
    model.inputs === undefined &&
    model.operations === undefined &&
    model.features === undefined &&
    model.output === undefined
  ) {
    return aliasChanged
      ? { model: { ...model, preset: preset.id }, changed: true }
      : { model, changed: false }
  }

  const override = derivedOverride(model, preset)
  const next: ModelsFileModel = { ...model, preset: preset.id }
  delete next.params
  delete next.operations
  delete next.features
  delete next.output
  // 带槽位/操作对象的 modes 无法无损转成 override，保留旧字段。
  if (next.modes && simpleModeIds(next.modes)) delete next.modes
  if (next.inputs) delete next.inputs

  const existing = model.profileOverrides
  const merged = override
    ? existing
      ? mergeProfileOverride(override, existing)
      : override
    : existing
  if (merged && Object.keys(merged).length > 0) {
    next.profileOverrides = merged
  }

  return { model: next, changed: true }
}

/**
 * 把旧模型字段转成 profileOverrides，使预设升级不再被旧快照覆盖。
 * 有 preset 的模型才迁移；输出 golden 由 resolveModels 迁移前后对比保证。
 */
export function migrateModelsToProfileOverrides(
  providers: ModelsFileProvider[]
): ModelMigrationResult {
  let changed = false
  let migratedModels = 0
  const nextProviders = providers.map((provider) => ({
    ...provider,
    models: provider.models.map((model) => {
      const result = migrateModel(model)
      if (result.changed) {
        changed = true
        migratedModels += 1
      }
      return result.model
    })
  }))
  return { providers: nextProviders, changed, migratedModels }
}
