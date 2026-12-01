import type { TFunction } from 'i18next'
import i18n from './index'

type LooseT = (key: string, options?: Record<string, unknown>) => string

const ERROR_NAMESPACES = [
  { ns: 'errors', t: i18n.getFixedT(null, 'errors') as unknown as LooseT },
  { ns: 'errors-app', t: i18n.getFixedT(null, 'errors-app') as unknown as LooseT }
]
const errorsExist = i18n.exists as unknown as (
  key: string,
  options?: { ns: string }
) => boolean

interface ErrorLike {
  code?: unknown
  params?: unknown
  message?: unknown
}

/**
 * 把错误翻译成当前语言的文案。
 *
 * - 带 `code`：按 `errors.<code>` 翻译
 * - 无 `code` 且当前是中文：显示原始 message（P0–P4 迁移期的过渡行为）
 * - 无 `code` 且当前是英文：显示 `error.unknown`，原始内容只进日志
 *   （避免英文界面混入中文；P5 全部错误码化后此分支不再触发）
 */
export function translateError(error: unknown, t: TFunction): string {
  if (error && typeof error === 'object') {
    const candidate = error as ErrorLike
    if (typeof candidate.code === 'string' && candidate.code.length > 0) {
      const params =
        candidate.params && typeof candidate.params === 'object'
          ? (candidate.params as Record<string, string | number>)
          : undefined
      for (const entry of ERROR_NAMESPACES) {
        if (errorsExist(candidate.code, { ns: entry.ns })) {
          return entry.t(candidate.code, params ?? {})
        }
      }
    }
  }

  console.error('[i18n] unhandled error', error)

  // contextBridge 丢弃 code 时，主进程已经把 message 本地化，直接显示
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string' && error) return error
  return t('error.unknown')
}

