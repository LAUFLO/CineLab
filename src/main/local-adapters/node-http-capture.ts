import type {
  IncomingMessage,
  RequestOptions
} from 'node:http'
import { randomUUID } from 'node:crypto'
import type { GenerationRequestLog } from '@shared/generation'
import { redactHeaders } from '../providers/request-capture'
import { redactSecrets } from './log'

interface WritableHttpModule {
  request: typeof import('node:http').request
  get: typeof import('node:http').get
}

const MAX_BODY = 20_000

function headerRecord(headers: RequestOptions['headers']): Record<string, string> {
  if (!headers) return {}
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue
    result[key] = Array.isArray(value)
      ? value.join(', ')
      : typeof value === 'number'
        ? String(value)
        : value
  }
  return result
}

export function normalizeHttpRequest(
  protocol: 'http:' | 'https:',
  input: string | URL | RequestOptions,
  options?: RequestOptions
): { method: string; url: string; headers: Record<string, string> } {
  if (input instanceof URL) {
    return {
      method: options?.method ?? 'GET',
      url: input.toString(),
      headers: headerRecord(options?.headers)
    }
  }
  if (typeof input === 'string') {
    if (/^https?:\/\//i.test(input)) {
      return {
        method: options?.method ?? 'GET',
        url: input,
        headers: headerRecord(options?.headers)
      }
    }
    const host = input
    const path = options?.path ?? '/'
    const port = options?.port ? `:${options.port}` : ''
    return {
      method: options?.method ?? 'GET',
      url: `${protocol}//${host}${port}${path.startsWith('/') ? path : `/${path}`}`,
      headers: headerRecord(options?.headers)
    }
  }
  const host = input.hostname ?? input.host ?? 'localhost'
  const port = input.port ? `:${input.port}` : ''
  const path = input.path ?? '/'
  return {
    method: input.method ?? 'GET',
    url: `${protocol}//${host}${port}${path.startsWith('/') ? path : `/${path}`}`,
    headers: headerRecord(input.headers)
  }
}

function pushChunk(chunks: Buffer[], chunk: unknown): void {
  if (chunk === undefined || chunk === null) return
  const buffer = Buffer.isBuffer(chunk)
    ? chunk
    : typeof chunk === 'string'
      ? Buffer.from(chunk)
      : null
  if (!buffer) return
  const size = chunks.reduce((total, item) => total + item.length, 0)
  if (size >= MAX_BODY) return
  chunks.push(buffer.subarray(0, MAX_BODY - size))
}

function bodyText(chunks: Buffer[]): string | undefined {
  if (chunks.length === 0) return undefined
  const text = Buffer.concat(chunks).toString('utf8')
  return text.length > MAX_BODY
    ? `${redactSecrets(text.slice(0, MAX_BODY))}\n…（已截断）`
    : redactSecrets(text)
}

function isTextual(contentType: string): boolean {
  return (
    /json|text|xml|javascript|form-urlencoded|graphql/i.test(contentType) &&
    !/audio|video|image|octet-stream/i.test(contentType)
  )
}

/**
 * 拦截 node:http / node:https 的 request/get，在付费测试期间收集脱敏请求/响应。
 * 返回 restore 函数，测试和热重载可恢复原实现。
 */
export function installNodeHttpCapture(
  module: WritableHttpModule,
  protocol: 'http:' | 'https:',
  captureId: () => string | undefined,
  onRecord: (id: string, record: GenerationRequestLog) => void
): () => void {
  const originalRequest = module.request.bind(module)
  const originalGet = module.get.bind(module)

  const request = ((...args: Parameters<typeof module.request>) => {
    const req = originalRequest(...args)
    const id = captureId()
    if (!id) return req

    const input = args[0] as string | URL | RequestOptions
    const options = (args[1] as RequestOptions | undefined) ?? undefined
    const normalized = normalizeHttpRequest(protocol, input, options)
    const record: GenerationRequestLog = {
      requestId: randomUUID(),
      method: normalized.method,
      url: normalized.url,
      headers: redactHeaders(normalized.headers),
      durationMs: 0
    }
    const startedAt = Date.now()
    const requestChunks: Buffer[] = []
    let settled = false
    let responseBody: string | undefined

    const finish = (error?: unknown): void => {
      if (settled) return
      settled = true
      record.durationMs = Date.now() - startedAt
      const body = bodyText(requestChunks)
      if (body) record.body = body
      if (error) {
        record.error = error instanceof Error ? error.message : String(error)
      }
      if (responseBody) record.responseBody = responseBody
      onRecord(id, record)
    }

    const originalWrite = req.write.bind(req)
    req.write = ((chunk: unknown, encoding?: unknown, callback?: unknown) => {
      pushChunk(requestChunks, chunk)
      return originalWrite(
        chunk as never,
        encoding as never,
        callback as never
      )
    }) as typeof req.write

    const originalEnd = req.end.bind(req)
    req.end = ((chunk?: unknown, encoding?: unknown, callback?: unknown) => {
      pushChunk(requestChunks, chunk)
      return originalEnd(
        chunk as never,
        encoding as never,
        callback as never
      )
    }) as typeof req.end

    req.on('response', (response: IncomingMessage) => {
      record.status = response.statusCode
      record.responseHeaders = redactHeaders(
        headerRecord(response.headers)
      )
      const contentType = String(response.headers['content-type'] ?? '')
      const chunks: Buffer[] = []
      if (isTextual(contentType)) {
        const originalPush = response.push.bind(response)
        response.push = ((chunk: unknown, encoding?: unknown) => {
          pushChunk(chunks, chunk)
          return originalPush(chunk as never, encoding as never)
        }) as typeof response.push
        response.on('end', () => {
          responseBody = bodyText(chunks)
          finish()
        })
      } else {
        record.responseBody = `<${contentType || 'binary'}>`
        response.on('end', () => finish())
      }
      response.on('close', () => finish())
      response.on('error', (error) => finish(error))
    })
    req.on('error', (error) => finish(error))
    req.on('aborted', () => finish())
    return req
  }) as typeof module.request

  const get = ((...args: Parameters<typeof module.get>) => {
    const req = (request as typeof module.request)(...args)
    req.end()
    return req
  }) as typeof module.get

  module.request = request
  module.get = get
  return () => {
    module.request = originalRequest as typeof module.request
    module.get = originalGet as typeof module.get
  }
}
