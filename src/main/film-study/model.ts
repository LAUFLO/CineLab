import { AppError } from '@shared/errors'
import type { ModelDef } from '@shared/provider-schema'
import { isStudyVisionModel } from '@shared/study-model'
import {
  listProviders,
  resolveProvider,
  type ResolvedProvider
} from '../settings/store'

export interface ResolvedStudyModel {
  modelKey: string
  provider: ResolvedProvider
  model: ModelDef
}

function isLocalProvider(id: string): boolean {
  return (
    id.startsWith('local:') ||
    id.startsWith('sidecar:') ||
    id.startsWith('declarative:')
  )
}

function unavailable(modelKey?: string): AppError {
  return new AppError(
    'filmStudy.modelUnavailable',
    modelKey ? { model: modelKey } : undefined,
    modelKey ? `所选分析模型不可用：${modelKey}` : '所选分析模型不可用'
  )
}

/**
 * 解析拉片所需的视觉模型。modelKey 为空或 none 时自动选择第一个可用模型。
 * 没有可用模型或指定模型失效时抛错，不再回退到「只切镜」的基础模式。
 */
export async function resolveStudyModel(
  modelKey?: string | null
): Promise<ResolvedStudyModel> {
  const requested =
    typeof modelKey === 'string' && modelKey && modelKey !== 'none'
      ? modelKey
      : undefined

  if (requested) {
    const slash = requested.indexOf('/')
    if (slash <= 0) throw unavailable(requested)

    const provider = await resolveProvider(requested.slice(0, slash))
    if (!provider) throw unavailable(requested)
    if (provider.authRequired !== false && !provider.apiKey) {
      throw unavailable(requested)
    }

    const model = provider.models.find(
      (item) => item.id === requested.slice(slash + 1)
    )
    if (!model || !isStudyVisionModel(model)) throw unavailable(requested)
    return { modelKey: requested, provider, model }
  }

  const providers = await listProviders()
  for (const candidate of providers) {
    if (!candidate.hasKey && !isLocalProvider(candidate.id)) continue
    const model = candidate.models.find(isStudyVisionModel)
    if (!model) continue

    const provider = await resolveProvider(candidate.id)
    if (!provider) continue
    if (provider.authRequired !== false && !provider.apiKey) continue

    return {
      modelKey: `${candidate.id}/${model.id}`,
      provider,
      model: provider.models.find((item) => item.id === model.id) ?? model
    }
  }

  throw new AppError(
    'filmStudy.modelRequired',
    undefined,
    '逐帧拉片需要视觉模型，请先在设置中配置支持图片输入的文本模型'
  )
}
