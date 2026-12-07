import type {
  Capability,
  MediaInput,
  ModelDef,
  ModelFeature,
  ParamDef
} from '../provider-schema'
import type { VideoOperationId } from '../operation-schema'
import type { ModelModeId } from '../model-modes'
import { inferOutputContract } from './inference'
import type { OutputContract } from './types'

/**
 * 用户对预设的局部覆盖。
 *
 * 只记录「和预设不一样」的字段；预设升级时先应用预设，再应用这里，
 * 所以用户改过的项不会被覆盖，未改过的项能继续跟随预设更新。
 */
export interface ModelProfileOverride {
  capability?: Capability
  inputs?: MediaInput[]
  modes?: ModelModeId[]
  operations?: VideoOperationId[]
  features?: ModelFeature[]
  params?: {
    add?: ParamDef[]
    /** 删除预设参数；用户明确不想要这个字段 */
    remove?: string[]
    /** 覆盖已有参数的字段；不存在时退化为 add */
    set?: Record<string, Partial<ParamDef>>
    /** 保留字段但不在界面显示/不发送 */
    disable?: string[]
  }
  /** 只覆盖输出契约的差异字段 */
  output?: Partial<OutputContract>
}

function mergeParams(
  base: ParamDef[],
  override: NonNullable<ModelProfileOverride['params']>
): ParamDef[] {
  const removed = new Set(override.remove ?? [])
  const disabled = new Set(override.disable ?? [])
  const byKey = new Map<string, ParamDef>()

  for (const param of base) {
    if (removed.has(param.key)) continue
    byKey.set(param.key, {
      ...param,
      ...(disabled.has(param.key) ? { disabled: true } : {})
    })
  }

  for (const [key, patch] of Object.entries(override.set ?? {})) {
    const existing = byKey.get(key)
    const explicitWireConfig =
      patch.origin === 'user' ||
      Object.prototype.hasOwnProperty.call(patch, 'wirePath') ||
      Object.prototype.hasOwnProperty.call(patch, 'transport')
    byKey.set(
      key,
      existing
        ? {
            ...existing,
            ...patch,
            ...(explicitWireConfig ? { origin: 'user' } : {})
          }
        : ({ key, label: key, type: 'text', ...patch, origin: 'user' } as ParamDef)
    )
  }

  for (const param of override.add ?? []) {
    byKey.set(param.key, { ...param, origin: 'user' })
  }

  return [...byKey.values()]
}

export function applyProfileOverrides(
  model: ModelDef,
  override: ModelProfileOverride | undefined
): ModelDef {
  if (!override) return model

  const next: ModelDef = {
    ...model,
    ...(override.capability ? { capability: override.capability } : {}),
    ...(override.inputs ? { inputs: [...override.inputs] } : {}),
    ...(override.modes ? { modes: [...override.modes] } : {}),
    ...(override.operations ? { operations: [...override.operations] } : {}),
    ...(override.features ? { features: [...override.features] } : {})
  }

  if (override.params) {
    next.params = mergeParams(model.params, override.params)
  }

  if (override.output) {
    next.output = {
      ...inferOutputContract(model),
      ...override.output
    } as OutputContract
  }

  return next
}

/**
 * 模拟预设升级：把现有 override 应用到新预设，验证用户改动保留、新增字段补齐。
 * 不写入磁盘，只用于测试与配置页预览。
 */
export function simulatePresetUpgrade(
  preset: ModelDef,
  override: ModelProfileOverride | undefined
): ModelDef {
  return applyProfileOverrides(preset, override)
}

/**
 * 把一条新补丁合并进已有覆盖。
 *
 * 用于「应用建议」和 Agent 增量修改：数组型覆盖由补丁整体替换，
 * 参数禁用/删除取并集，参数 set 按 key 浅合并。
 */
export function mergeProfileOverride(
  base: ModelProfileOverride | undefined,
  patch: ModelProfileOverride
): ModelProfileOverride {
  if (!base) return patch

  const merged: ModelProfileOverride = { ...base, ...patch }

  if (base.params || patch.params) {
    const params: NonNullable<ModelProfileOverride['params']> = {}
    const disable = [
      ...new Set([...(base.params?.disable ?? []), ...(patch.params?.disable ?? [])])
    ]
    const remove = [
      ...new Set([...(base.params?.remove ?? []), ...(patch.params?.remove ?? [])])
    ]
    if (disable.length > 0) params.disable = disable
    if (remove.length > 0) params.remove = remove

    if (base.params?.set || patch.params?.set) {
      const set: NonNullable<NonNullable<ModelProfileOverride['params']>['set']> = {
        ...(base.params?.set ?? {})
      }
      for (const [key, value] of Object.entries(patch.params?.set ?? {})) {
        set[key] = { ...(set[key] ?? {}), ...value }
      }
      params.set = set
    }

    if (base.params?.add || patch.params?.add) {
      const byKey = new Map<string, ParamDef>()
      for (const param of base.params?.add ?? []) byKey.set(param.key, param)
      for (const param of patch.params?.add ?? []) byKey.set(param.key, param)
      params.add = [...byKey.values()]
    }

    if (Object.keys(params).length > 0) merged.params = params
  }

  if (base.output || patch.output) {
    merged.output = { ...(base.output ?? {}), ...(patch.output ?? {}) }
  }

  return merged
}
