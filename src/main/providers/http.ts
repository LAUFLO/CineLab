import { net } from 'electron'
import type { GenerationRequestLog } from '@shared/generation'
import { getPreferences } from '../settings/preferences'
import {
  captureResponse,
  currentRequestCapture,
  redactHeaders,
  serializeRequestBody
} from './request-capture'
import { currentRequestPolicy } from './request-policy'

type FetchInit = NonNullable<Parameters<typeof net.fetch>[1]>

/**
 * 统一模型请求出口：
 * - 使用 Electron 网络栈（继承会话代理）
 * - 受偏好设置请求超时限制；可按请求策略覆盖总超时 / 首包超时
 * - 自动按供应商解析请求头与查询参数
 * - 捕获并脱敏请求/响应写入 capture sink
 */
export async function httpFetch(
  input: string | URL,
  init?: FetchInit
): Promise<Response> {
  const preferences = await getPreferences()
  const policy = currentRequestPolicy()
  const timeoutMs = policy?.timeoutMs ?? preferences.network.requestTimeout
  const timeout = AbortSignal.timeout(timeoutMs)
  const signals: AbortSignal[] = [timeout]
  if (init?.signal) signals.push(init.signal)

  let headerTimer: NodeJS.Timeout | undefined
  let headerController: AbortController | undefined
  if (policy?.headerTimeoutMs && Number.isFinite(policy.headerTimeoutMs)) {
    headerController = new AbortController()
    headerTimer = setTimeout(() => {
      headerController?.abort(new DOMException('Headers timeout', 'TimeoutError'))
    }, policy.headerTimeoutMs)
    signals.push(headerController.signal)
  }

  const signal =
    signals.length > 1 ? AbortSignal.any(signals) : signals[0]
  const url = input instanceof URL ? input.toString() : input

  const capture = currentRequestCapture()
  const record: GenerationRequestLog | undefined = capture
    ? {
        method: init?.method ?? 'GET',
        url,
        headers: redactHeaders(
          Object.fromEntries(new Headers(init?.headers).entries())
        ),
        body: serializeRequestBody(init?.body),
        durationMs: 0
      }
    : undefined
  const startedAt = Date.now()
  if (capture && record) capture.requests.push(record)

  try {
    const response = await net.fetch(url, {
      ...init,
      signal
    })
    if (headerTimer) clearTimeout(headerTimer)
    if (record) {
      await captureResponse(record, response)
      record.durationMs = Date.now() - startedAt
    }
    return response
  } catch (error) {
    if (headerTimer) clearTimeout(headerTimer)
    if (record) {
      record.error = error instanceof Error ? error.message : String(error)
      record.durationMs = Date.now() - startedAt
    }
    throw error
  }
}
