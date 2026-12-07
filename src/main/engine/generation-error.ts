import { AppError } from '@shared/errors'

const TRUNCATE = 160

function truncate(message: string): string {
  return message.length > TRUNCATE ? `${message.slice(0, TRUNCATE)}…` : message
}

/**
 * 把生成错误映射成稳定错误码。
 *
 * 匹配逻辑保留供应商返回的中英文原文（配额类可能以 402 或 403 返回），
 * 只把最终展示文案交给 i18n。
 */
export function toGenerationAppError(error: unknown): AppError {
  const message = error instanceof Error ? error.message : String(error)

  if (
    /insufficient_user_quota|insufficient_quota|quota exceeded|余额不足|额度不足|欠费/i.test(
      message
    )
  ) {
    return new AppError('generation.quotaExceeded', undefined, message)
  }
  if (/HTTP 402/i.test(message)) {
    return new AppError('generation.quotaExceeded', undefined, message)
  }
  if (/HTTP (400|422)/i.test(message)) {
    return new AppError('generation.invalidRequest', undefined, message)
  }
  if (/HTTP 401/i.test(message)) {
    return new AppError('generation.invalidApiKey', undefined, message)
  }
  if (/HTTP 403/i.test(message)) {
    return new AppError('generation.forbidden', undefined, message)
  }
  if (/HTTP 429/i.test(message)) {
    return new AppError('generation.rateLimited', undefined, message)
  }
  if (/HTTP 404/i.test(message)) {
    return new AppError('generation.modelNotFound', undefined, message)
  }
  if (/HTTP 5\d\d/i.test(message)) {
    return new AppError('generation.serviceUnavailable', undefined, message)
  }
  if (
    /ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|socket hang up|连接超时/i.test(
      message
    )
  ) {
    return new AppError('generation.networkFailed', undefined, message)
  }
  if (/aborted|已取消/i.test(message)) {
    return new AppError('generation.cancelled', undefined, message)
  }

  // 适配器已经给出稳定错误码时，保留错误码交给 i18n 翻译
  if (error instanceof AppError) return error

  return new AppError(
    'common.unknown',
    undefined,
    truncate(message.replace(/^Error:\s*/, '').trim())
  )
}
