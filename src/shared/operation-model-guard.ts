import type { ProviderConfig } from './provider-schema'
import { sharedT } from './i18n'
import { OPERATION_MODEL_PRESETS } from './operation-model-presets'

/**
 * 功能模型闸门：默认按 image.i2i 能力判定（用户自配的任意图生图模型都可用）。
 * 若模型配置里写了 operationAllowlist[operationId]，则按名单严格匹配。
 * UI 与 Agent / MCP 共用本函数，保证置灰理由一致。
 */
export function isModelAllowed(
  operationId: string,
  modelKey: string | undefined,
  providers: ProviderConfig[]
): boolean {
  // 节点尚未选过模型时放行；编辑器内会再校验所选模型能力
  if (!modelKey) return true
  if (providers.length === 0) return true
  const slash = modelKey.indexOf('/')
  const providerId = modelKey.slice(0, slash)
  const modelId = modelKey.slice(slash + 1)
  const provider = providers.find((item) => item.id === providerId)
  const model = provider?.models.find((item) => item.id === modelId)
  if (!model) return false

  const preset = OPERATION_MODEL_PRESETS[operationId]
  if (!preset) return true

  const extra = model as unknown as Record<string, unknown>
  const allowlist = extra.operationAllowlist as
    | Record<string, string[]>
    | undefined
  const list = allowlist?.[operationId]
  if (Array.isArray(list) && list.length > 0) return list.includes(modelKey)

  // capability 可能是 image.t2i，但实际 modes 声明了 i2i（如 Agnes Flash）；两者都认。
  const modes = (model as unknown as { modes?: Array<{ id: string }> }).modes
  return model.capability === 'image.i2i' ||
    (Array.isArray(modes) && modes.some((mode) => mode.id === 'i2i'))
}

export function modelNotAllowedReason(operationId: string): string {
  const preset = OPERATION_MODEL_PRESETS[operationId]
  return preset
    ? sharedT(
        'node-operations',
        'modelGuard.needI2i',
        undefined,
        '当前模型不支持图生图，请在模型配置中改用支持图片编辑的模型'
      )
    : sharedT(
        'node-operations',
        'modelGuard.unsupported',
        undefined,
        '当前模型不支持该操作'
      )
}
