import { resolveModels } from '@shared/models-file-parse'
import {
  findModelPreset,
  type ModelDef,
  type ProviderInput
} from '@shared/provider-schema'

/**
 * 按与主进程落盘加载相同的规则补全供应商草稿里的模型。
 *
 * 从「获取模型列表」或手动输入加入的模型只有 minimal 字段，若不补全，
 * 配置弹窗只能用 capability 猜输入/模式（例如 Agnes 2.5 Flash 会被猜成
 * 仅文本 + 文生图）。
 */
export function resolveDraftModel(
  provider: ProviderInput,
  model: ModelDef
): ModelDef {
  const resolved = resolveModels({
    id: provider.id ?? 'draft',
    name: provider.name || 'draft',
    baseUrl: provider.baseUrl,
    ...(provider.type ? { type: provider.type } : {}),
    models: [model]
  })
  return resolved[0] ?? model
}

/**
 * 配置弹窗打开时，若模型只引用了 preset 且输入/模式等字段缺失，
 * 用预设补齐；已显式声明的字段（包括空 params）保持不变。
 */
export function hydrateModelFromPreset(model: ModelDef): ModelDef {
  const preset = findModelPreset(model.preset)
  if (!preset) return model
  return {
    ...preset,
    ...model,
    params: model.params ?? preset.params,
    inputs: model.inputs ?? preset.inputs,
    operations: model.operations ?? preset.operations,
    modes: model.modes ?? preset.modes,
    features: model.features ?? preset.features,
    maxImages: model.maxImages ?? preset.maxImages,
    maxAudios: model.maxAudios ?? preset.maxAudios,
    maxVideos: model.maxVideos ?? preset.maxVideos
  }
}
