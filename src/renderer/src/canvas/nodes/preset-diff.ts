import {
  modelInputs,
  modelModeIds,
  modelOperations,
  type MediaInput,
  type ModelDef,
  type ModelFeature,
  type ParamDef
} from '@shared/provider-schema'
import type { ModelModeId } from '@shared/model-modes'
import type { ModelProfileOverride } from '@shared/output/profile'
import { simulatePresetUpgrade } from '@shared/output/profile'

export interface PresetDiff {
  hasChanges: boolean
  params: {
    added: string[]
    removed: string[]
    changed: string[]
  }
  inputs: {
    added: MediaInput[]
    removed: MediaInput[]
  }
  modes: {
    added: ModelModeId[]
    removed: ModelModeId[]
  }
  features: {
    added: ModelFeature[]
    removed: ModelFeature[]
  }
  operations: {
    added: string[]
    removed: string[]
  }
}

function paramMap(model: ModelDef): Map<string, ParamDef> {
  return new Map(
    model.params.filter((param) => !param.disabled).map((param) => [param.key, param])
  )
}

function setDiff<T>(current: T[], next: T[]): { added: T[]; removed: T[] } {
  const currentSet = new Set(current)
  const nextSet = new Set(next)
  return {
    added: next.filter((item) => !currentSet.has(item)),
    removed: current.filter((item) => !nextSet.has(item))
  }
}

function paramSignature(param: ParamDef): string {
  return JSON.stringify(param)
}

/**
 * 对比当前配置与新预设（应用当前 override 后）。
 *
 * 用于配置页的「预设对照」：用户能看到预设新增/删除/改值，以及
 * 自己的覆盖造成的差异；恢复预设会丢弃覆盖，脱离预设会保留当前值。
 */
export function diffPresetUpgrade(
  current: ModelDef,
  preset: ModelDef,
  override: ModelProfileOverride | undefined
): PresetDiff {
  const next = simulatePresetUpgrade(preset, override)
  const currentParams = paramMap(current)
  const nextParams = paramMap(next)

  const added: string[] = []
  const removed: string[] = []
  const changed: string[] = []

  for (const key of nextParams.keys()) {
    if (!currentParams.has(key)) added.push(key)
  }
  for (const key of currentParams.keys()) {
    if (!nextParams.has(key)) {
      removed.push(key)
      continue
    }
    if (
      paramSignature(currentParams.get(key)!) !==
      paramSignature(nextParams.get(key)!)
    ) {
      changed.push(key)
    }
  }

  const inputDiff = setDiff(modelInputs(current), modelInputs(next))
  const modeDiff = setDiff(modelModeIds(current), modelModeIds(next))
  const featureDiff = setDiff(current.features ?? [], next.features ?? [])
  const operationDiff = setDiff(
    modelOperations(current),
    modelOperations(next)
  )

  return {
    hasChanges:
      added.length > 0 ||
      removed.length > 0 ||
      changed.length > 0 ||
      inputDiff.added.length > 0 ||
      inputDiff.removed.length > 0 ||
      modeDiff.added.length > 0 ||
      modeDiff.removed.length > 0 ||
      featureDiff.added.length > 0 ||
      featureDiff.removed.length > 0 ||
      operationDiff.added.length > 0 ||
      operationDiff.removed.length > 0,
    params: { added, removed, changed },
    inputs: inputDiff,
    modes: modeDiff,
    features: featureDiff,
    operations: operationDiff
  }
}
