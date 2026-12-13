import type { ModelsFileProvider } from './models-file'

const SENSITIVE_HEADER = /authorization|api[-_]?key|token|secret|cookie/i

/** 只保留可共享的模型配置，剔除 API Key 与鉴权类请求头。 */
export function sanitizeProviderForShare(
  provider: ModelsFileProvider
): ModelsFileProvider {
  const headers = provider.headers
    ? Object.fromEntries(
        Object.entries(provider.headers).filter(
          ([key]) => !SENSITIVE_HEADER.test(key)
        )
      )
    : undefined
  return {
    id: provider.id,
    name: provider.name,
    ...(provider.type ? { type: provider.type } : {}),
    ...(provider.adapter ? { adapter: provider.adapter } : {}),
    ...(provider.protocol ? { protocol: provider.protocol } : {}),
    baseUrl: provider.baseUrl,
    ...(headers && Object.keys(headers).length > 0 ? { headers } : {}),
    ...(provider.apiKeyEnv ? { apiKeyEnv: provider.apiKeyEnv } : {}),
    models: provider.models
  }
}

/** 将共享预设合并进本地 models.json，保留本地已有 API Key 与鉴权头。 */
export function mergeModelPreset(
  existing: ModelsFileProvider[],
  incoming: ModelsFileProvider[]
): ModelsFileProvider[] {
  const result = existing.map((provider) => ({ ...provider }))
  for (const provider of incoming) {
    const index = result.findIndex((item) => item.id === provider.id)
    const shared = sanitizeProviderForShare(provider)
    if (index < 0) {
      result.push(shared)
      continue
    }
    const local = result[index]
    const models = [...local.models]
    for (const model of shared.models) {
      const modelIndex = models.findIndex((item) => item.id === model.id)
      if (modelIndex < 0) models.push(model)
      else models[modelIndex] = model
    }
    result[index] = {
      ...shared,
      ...(local.apiKey ? { apiKey: local.apiKey } : {}),
      ...(local.headers ? { headers: local.headers } : {}),
      models
    }
  }
  return result
}
