import type { OutputRef } from '@shared/canvas-schema'
import type { ModelDef } from '@shared/provider-schema'
import { defaultParams } from './inline-generation'

/**
 * 参考图驱动的生成参数：比例取最接近的支持项，尺寸优先原图，
 * 数量固定 1；其余参数沿用模型默认值。
 */
export function paramsForReference(
  model: ModelDef,
  current: OutputRef
): Record<string, unknown> {
  const params = defaultParams(model)
  const width = Math.max(1, Math.round(current.width ?? 0))
  const height = Math.max(1, Math.round(current.height ?? 0))
  if (width <= 1 || height <= 1) return params

  const sourceRatio = width / height
  for (const param of model.params) {
    if (param.key === 'ratio' || param.key === 'aspect_ratio') {
      const best = (param.options ?? [])
        .flatMap((option) => {
          const [w, h] = option.label.split(':').map(Number)
          return w && h ? [{ option, ratio: w / h }] : []
        })
        .sort(
          (a, b) =>
            Math.abs(a.ratio - sourceRatio) -
            Math.abs(b.ratio - sourceRatio)
        )[0]
      if (best) params[param.key] = best.option.value
    } else if (param.key === 'size') {
      const size = `${width}x${height}`
      const match = (param.options ?? []).find(
        (option) => String(option.value).toLowerCase() === size
      )
      if (match) params[param.key] = match.value
      else if (param.allowCustom) params[param.key] = size
    } else if (param.key === 'count' || param.key === 'n') {
      params[param.key] = 1
    }
  }
  return params
}
