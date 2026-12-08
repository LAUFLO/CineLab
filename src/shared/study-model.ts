import {
  modelInputs,
  type ModelDef,
  type ProviderConfig
} from './provider-schema'

export type StudyModelReason = 'required' | 'unavailable'

export interface StudyModelOption {
  value: string
  label: string
}

export interface StudyModelCheck {
  ok: boolean
  modelKey?: string
  reason?: StudyModelReason
}

type StudyProvider = Pick<ProviderConfig, 'id' | 'name' | 'hasKey' | 'models'>

/** 拉片模型：文本对话能力 + 声明图片输入（首/中/尾帧）。 */
export function isStudyVisionModel(model: ModelDef): boolean {
  return model.capability === 'text.chat' && modelInputs(model).includes('image')
}

/** 本地适配器 / sidecar 不需要 API Key。 */
export function providerHasStudyKey(
  provider: Pick<ProviderConfig, 'id' | 'hasKey'>
): boolean {
  return (
    provider.hasKey ||
    provider.id.startsWith('local:') ||
    provider.id.startsWith('sidecar:') ||
    provider.id.startsWith('declarative:')
  )
}

export function listStudyModels(
  providers: StudyProvider[]
): StudyModelOption[] {
  return providers.flatMap((provider) =>
    providerHasStudyKey(provider)
      ? provider.models.filter(isStudyVisionModel).map((model) => ({
          value: `${provider.id}/${model.id}`,
          label: `${provider.name} · ${model.name}`
        }))
      : []
  )
}

export function findStudyModel(
  providers: StudyProvider[],
  modelKey: string
): StudyModelOption | undefined {
  return listStudyModels(providers).find((option) => option.value === modelKey)
}

/**
 * 校验拉片模型。空值或旧值 none 视为自动选择；
 * 指定模型失效时返回 unavailable，不回退到其他模型。
 */
export function validateStudyModel(
  providers: StudyProvider[],
  modelKey?: string | null
): StudyModelCheck {
  const requested =
    typeof modelKey === 'string' && modelKey && modelKey !== 'none'
      ? modelKey
      : undefined

  if (requested) {
    return findStudyModel(providers, requested)
      ? { ok: true, modelKey: requested }
      : { ok: false, reason: 'unavailable' }
  }

  const auto = listStudyModels(providers)[0]
  return auto
    ? { ok: true, modelKey: auto.value }
    : { ok: false, reason: 'required' }
}
