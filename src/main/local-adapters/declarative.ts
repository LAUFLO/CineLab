export interface DeclarativeAdapterInput {
  type: 'config' | 'template'
  baseUrl: string
  modelCount: number
}

export interface DeclarativeAdapterDecision {
  ok: boolean
  error?: string
}

/** config/template 是纯声明式插件：只需要 provider.baseUrl 与至少一个模型 */
export function declarativeAdapterDecision(
  input: DeclarativeAdapterInput
): DeclarativeAdapterDecision {
  if (!input.baseUrl.trim()) {
    return { ok: false, error: '声明式适配器需要 provider.baseUrl' }
  }
  if (input.modelCount === 0) {
    return { ok: false, error: '声明式适配器至少需要一个模型' }
  }
  return { ok: true }
}
