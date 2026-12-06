import type { Capability, ModelDef } from '@shared/provider-schema'

export type PaidTestPromptKey =
  | 'modelConfig.testPromptImage'
  | 'modelConfig.testPromptVideo'
  | 'modelConfig.testPromptMusic'
  | 'modelConfig.testPromptSpeech'
  | 'modelConfig.testPromptText'

/**
 * 付费测试的示例提示词 key。配置页按能力选择短样本，避免每次生成长内容。
 */
export function paidTestPromptKey(capability: Capability): PaidTestPromptKey {
  if (capability.startsWith('image.')) return 'modelConfig.testPromptImage'
  if (capability === 'video.t2v') return 'modelConfig.testPromptVideo'
  if (capability === 'audio.music') return 'modelConfig.testPromptMusic'
  if (capability.startsWith('audio.')) return 'modelConfig.testPromptSpeech'
  return 'modelConfig.testPromptText'
}

function numericOptions(values: unknown[] | undefined): number[] {
  return (values ?? [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
}

/**
 * 付费测试只生成最小样本：数量固定 1，视频/音频时长取可选下限。
 * 不修改原参数对象。
 */
export function buildPaidTestParams(
  model: ModelDef,
  params: Record<string, unknown>
): Record<string, unknown> {
  const next = { ...params }
  const count = model.params.find((param) => param.role === 'count')
  if (count) next[count.key] = 1

  const duration = model.params.find((param) => param.role === 'duration')
  if (duration) {
    const options = numericOptions(duration.options?.map((option) => option.value))
    const min =
      duration.min ??
      (options.length > 0 ? Math.min(...options) : undefined)
    if (min !== undefined) next[duration.key] = min
  }

  return next
}
