import { net } from 'electron'
import type { GenerationRequestLog } from '@shared/generation'
import { getPreferences } from '../settings/preferences'
import {
  captureResponse,
  currentRequestCapture,
  redactHeaders,
  serializeRequestBody
} from './request-capture'

type FetchInit = NonNullable<Parameters<typeof net.fetch>[1]>

/**
 * 统一模型请求入口：
 * - 使用 Electron 网络栈，遵循会话代理设置
 * - 按偏好附加请求超时
 * - 保留调用方传入的取消信号
 * - 付费测试时把脱敏后的请求/响应写入 capture sink
 */
export async function httpFetch(
  input: string | URL,
  init?: FetchInit
): Promise<Response> {
  const preferences = await getPreferences()
  const timeout = AbortSignal.timeout(preferences.network.requestTimeout)
  const signal = init?.signal
    ? AbortSignal.any([init.signal, timeout])
    : timeout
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
    if (record) {
      await captureResponse(record, response)
      record.durationMs = Date.now() - startedAt
    }
    return response
  } catch (error) {
    if (record) {
      record.error = error instanceof Error ? error.message : String(error)
      record.durationMs = Date.now() - startedAt
    }
    throw error
  }
}

