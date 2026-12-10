import type { ModelDef } from '@shared/provider-schema'
import {
  applyDeclaredParams,
  applyDeclaredParamsForm
} from '@shared/param-path'

export interface ModelBodyRef {
  dataUrl: string
  role: string
  /** 统一载荷中的纯 base64；省略时从 dataUrl 兼容提取 */
  base64?: string
  /** 统一载荷中的 MIME */
  mime?: string
  /** 省略时按图片处理，兼容旧调用 */
  media?: 'image' | 'audio'
}

export interface ModelBodyContext {
  prompt?: string
  params?: Record<string, unknown>
  refs?: ModelBodyRef[]
  /** PNG data URL，透明区域表示需要编辑 */
  mask?: string
  /** 当前协议已消费的参数 key；这些参数不再做用户直传 */
  consumed?: string[]
}

const PROTECTED_KEYS = ['model', 'prompt', 'content', 'messages']

/**
 * JSON 请求体：适配器构造默认结构后，把参数按 wirePath 补进去。
 * 只补缺失字段，不覆盖适配器已经转换好的值。
 */
export function applyModelRequestBody<T extends Record<string, unknown>>(
  body: T,
  model: ModelDef,
  context: ModelBodyContext = {}
): T {
  // 先删适配器默认字段，再应用用户参数；用户显式配置的字段要能写回。
  for (const key of model.omitBody ?? []) {
    delete body[key]
  }

  applyDeclaredParams(body, model, context.params ?? {}, {
    protect: PROTECTED_KEYS,
    consumed: context.consumed
  })

  return body
}

/**
 * multipart 请求体：把参数按 wirePath append 成表单字段。
 * 表单不支持嵌套结构，含点号/方括号的路径由适配器内部处理。
 */
export function applyModelRequestForm(
  form: FormData,
  model: ModelDef,
  context: ModelBodyContext = {}
): FormData {
  for (const key of model.omitBody ?? []) {
    form.delete(key)
  }
  applyDeclaredParamsForm(form, model, context.params ?? {}, {
    protect: PROTECTED_KEYS,
    consumed: context.consumed
  })
  return form
}
