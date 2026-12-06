import { AsyncLocalStorage } from 'node:async_hooks'
import type { GenerationRequestLog } from '@shared/generation'
import { redactSecrets } from '../local-adapters/log'

export interface RequestCaptureSink {
  requests: GenerationRequestLog[]
}

const storage = new AsyncLocalStorage<RequestCaptureSink>()

const MAX_TEXT = 20_000

export function withRequestCapture<T>(
  sink: RequestCaptureSink,
  task: () => Promise<T>
): Promise<T> {
  return storage.run(sink, task)
}

export function currentRequestCapture(): RequestCaptureSink | undefined {
  return storage.getStore()
}

export function redactHeaders(
  headers: Record<string, string>
): Record<string, string> {
  const next: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    next[key] = /authorization|api[-_]?key|secret|token|cookie/i.test(key)
      ? '***'
      : redactSecrets(value)
  }
  return next
}

export function serializeRequestBody(body: BodyInit | null | undefined): unknown {  if (body === undefined || body === null) return undefined
  if (typeof body === 'string') return redactSecrets(body).slice(0, MAX_TEXT)
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof FormData) {
    const fields: Record<string, unknown> = {}
    for (const [key, value] of body.entries()) {
      fields[key] =
        typeof value === 'string'
          ? redactSecrets(value).slice(0, MAX_TEXT)
          : `<file ${value.name} ${value.type} ${value.size}B>`
    }
    return fields
  }
  if (body instanceof ArrayBuffer) return `<binary ${body.byteLength}B>`
  if (ArrayBuffer.isView(body)) return `<binary ${body.byteLength}B>`
  return `<${typeof body}>`
}

function responseHeaders(headers: Headers): Record<string, string> {
  return Object.fromEntries([...headers.entries()])
}

/** 从 fetch 入参生成脱敏请求记录；主进程 httpFetch 与本地适配器共用 */
export function describeFetchRequest(
  input: RequestInfo | URL,
  init?: RequestInit,
  requestId?: string
): GenerationRequestLog {
  const request = input instanceof Request ? input : null
  const headers = new Headers(init?.headers ?? request?.headers)
  return {
    ...(requestId ? { requestId } : {}),
    method: init?.method ?? request?.method ?? 'GET',
    url: request?.url ?? String(input),
    headers: redactHeaders(Object.fromEntries(headers.entries())),
    body: serializeRequestBody(init?.body),
    durationMs: 0
  }
}

/**
 * 合并本地适配器上报的开始/完成日志。
 * 有 requestId 时完成消息原地更新，保持请求顺序。
 */
export function recordRequestLog(
  sink: RequestCaptureSink,
  record: GenerationRequestLog,
  done: boolean
): void {
  const existing = record.requestId
    ? sink.requests.find((entry) => entry.requestId === record.requestId)
    : undefined
  if (existing && done) {
    Object.assign(existing, record)
  } else {
    sink.requests.push(record)
  }
}

export async function captureResponse(
  record: GenerationRequestLog,
  response: Response
): Promise<void> {
  record.status = response.status
  record.responseHeaders = responseHeaders(response.headers)
  const contentType = response.headers.get('content-type') ?? ''
  if (
    /json|text|xml|javascript|form-urlencoded|graphql/i.test(contentType) &&
    !/audio|video|image|octet-stream/i.test(contentType)
  ) {
    try {
      const text = await response.clone().text()
      record.responseBody =
        text.length > MAX_TEXT
          ? `${redactSecrets(text.slice(0, MAX_TEXT))}\n…（已截断）`
          : redactSecrets(text)
    } catch {
      record.responseBody = '<响应体读取失败>'
    }
  } else {
    record.responseBody = `<${contentType || 'binary'}>`
  }
}
