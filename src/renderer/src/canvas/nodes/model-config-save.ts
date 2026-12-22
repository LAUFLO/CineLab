import type {
  MediaInput,
  ModelDef,
  ModelFeature,
  ParamDef
} from '@shared/provider-schema'
import type { ModelModeConfig } from '@shared/model-modes'
import type { VideoOperationId } from '@shared/operation-schema'
import type { HttpTemplate } from '@shared/http-template'
import type { ModelProfileOverride } from '@shared/output/profile'

export interface ModelConfigValue {
  params: ParamDef[]
  inputs: MediaInput[]
  operations: VideoOperationId[]
  modes: ModelModeConfig[]
  features: ModelFeature[]
  /** 0 或省略表示不做本地数量限制 */
  maxImages?: number
  maxAudios?: number
  maxVideos?: number
  extraBody?: Record<string, unknown>
  omitBody?: string[]
  template?: HttpTemplate
  profileOverrides?: ModelProfileOverride
  /** 保存时清除 preset，成为独立模型 */
  detachPreset?: boolean
}

/**
 * 把配置页结果写回模型。
 *
 * `detachPreset` 只在这里消费，不会写进 models.json；脱离预设时保留当前
 * 参数/能力，删掉 preset 引用并把来源改为手动。
 */
export function applyModelConfigValue(
  model: ModelDef,
  value: ModelConfigValue
): ModelDef {
  const {
    detachPreset,
    profileOverrides,
    modes,
    ...patch
  } = value
  const next: ModelDef = { ...model, ...patch, modes }
  for (const field of ['maxImages', 'maxAudios', 'maxVideos'] as const) {
    const limit = value[field]
    if (limit === undefined) delete next[field]
    else next[field] = limit
  }
  if (profileOverrides) next.profileOverrides = profileOverrides
  else delete next.profileOverrides

  if (detachPreset) {
    delete next.preset
    next.source = { kind: 'manual' }
    return next
  }

  // 预设模型只保存差异，未改字段继续跟随预设升级。
  if (next.preset) {
    const mutable = next as Partial<ModelDef>
    delete mutable.params
    delete mutable.inputs
    delete mutable.operations
    delete mutable.features
    delete mutable.output
    if (!modes.some((mode) => mode.operations)) delete mutable.modes
  }
  return next
}
