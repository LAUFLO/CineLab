/**
 * 统一错误载荷。
 *
 * 主进程抛错时带稳定 `code` 与 `params`，渲染进程按 `errors` namespace 翻译。
 * `message` 只作为兜底与日志，不保证是用户界面语言。
 */
export interface AppErrorPayload {
  code: string
  params?: Record<string, string | number>
  /** 兜底文案；未知错误时仅供日志与「复制错误详情」 */
  message: string
  /** 原始错误摘要，仅日志用 */
  cause?: string
}

export class AppError extends Error {
  readonly code: string
  readonly params?: Record<string, string | number>

  constructor(
    code: string,
    params?: Record<string, string | number>,
    message?: string
  ) {
    super(message ?? code)
    this.name = 'AppError'
    this.code = code
    this.params = params
  }
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AppErrorPayload }

export function toAppErrorPayload(error: unknown): AppErrorPayload {
  if (error instanceof AppError) {
    return {
      code: error.code,
      params: error.params,
      message: error.message
    }
  }

  if (error instanceof Error) {
    return {
      code: 'common.unknown',
      message: error.message,
      cause: error.stack
    }
  }

  return {
    code: 'common.unknown',
    message: String(error)
  }
}
