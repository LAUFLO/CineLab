import { AppError } from '@shared/errors'
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import type * as NodeHttp from 'node:http'
import type * as NodeHttps from 'node:https'
import type { GenerationRequestLog } from '@shared/generation'
import { installNodeHttpCapture } from './node-http-capture'
import { installSocketCapture } from './socket-capture'

const nodeRequire = createRequire(__filename)
const http = nodeRequire('node:http') as typeof NodeHttp
const https = nodeRequire('node:https') as typeof NodeHttps
import {
  captureResponse,
  describeFetchRequest
} from '../providers/request-capture'
import {
  proxyFetchResponse,
  serializeFetchRequest,
  type ProxyFetchRequest,
  type ProxyFetchResponse
} from './proxy-fetch'

interface HostParentPort {
  on(
    event: 'message',
    listener: (event: { data: HostInboundMessage }) => void
  ): void
  postMessage(message: HostOutboundMessage): void
}

type HostInboundMessage =
  | { type: 'load'; entry: string; customClients?: string[] }
  | { type: 'generate'; id: string; input: unknown; capture?: boolean }
  | { type: 'cancel'; id: string }
  | { type: 'dispose' }
  | {
      type: 'proxy-response'
      id: string
      requestId: string
      response: ProxyFetchResponse
    }
  | { type: 'proxy-error'; id: string; requestId: string; message: string }

type HostOutboundMessage =
  | { type: 'ready' }
  | { type: 'load-error'; message: string }
  | { type: 'progress'; id: string; percent: number; message?: string }
  | {
      type: 'done'
      id: string
      outputs: Array<{
        data: Uint8Array
        mime: string
        text?: string
        layer?: unknown
        textRecognition?: unknown
      }>
    }
  | { type: 'error'; id: string; message: string }
  | { type: 'log'; level: 'info' | 'warn' | 'error'; message: string }
  | {
      type: 'http-log'
      id: string
      record: GenerationRequestLog
      done: boolean
    }
  | {
      type: 'proxy-fetch'
      id: string
      requestId: string
      request: ProxyFetchRequest
    }
  | { type: 'proxy-abort'; id: string; requestId: string }

interface LocalAdapterModule {
  generate: (
    input: unknown,
    context: {
      onProgress: (percent: number, message?: string) => void
      signal: AbortSignal
      fetch: typeof fetch
    }
  ) => Promise<
    Array<{
      data: Uint8Array
      mime: string
      text?: string
      layer?: unknown
      textRecognition?: unknown
    }>
  >
  dispose?: () => void | Promise<void>
}

const parentPort = (
  process as unknown as { parentPort?: HostParentPort }
).parentPort

if (!parentPort) {
  throw new AppError(
    'provider.adapterHostOnlyInUtilityProcess',
    undefined,
    'local adapter host 必须在 utilityProcess 中运行'
  )
}

let adapter: LocalAdapterModule | null = null
let restoreSocketCapture: (() => void) | undefined
const controllers = new Map<string, AbortController>()
const captureContext = new AsyncLocalStorage<{ id: string; capture: boolean }>()

const originalFetch = globalThis.fetch.bind(globalThis)
try {
  globalThis.fetch = (async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const context = captureContext.getStore()
    if (!context?.capture) return originalFetch(input, init)

    const requestId = randomUUID()
    const record = describeFetchRequest(input, init, requestId)
    const startedAt = Date.now()
    post({ type: 'http-log', id: context.id, record, done: false })

    try {
      const response = await originalFetch(input, init)
      await captureResponse(record, response)
      record.durationMs = Date.now() - startedAt
      post({ type: 'http-log', id: context.id, record, done: true })
      return response
    } catch (error) {
      record.error = errorMessage(error)
      record.durationMs = Date.now() - startedAt
      post({ type: 'http-log', id: context.id, record, done: true })
      throw error
    }
  }) as typeof fetch
} catch {
  // 某些受限运行时不允许改写 globalThis.fetch；适配器仍可用，只是没有请求日志
}

interface PendingProxyFetch {
  resolve: (response: Response) => void
  reject: (error: Error) => void
}

const proxyPending = new Map<string, PendingProxyFetch>()

/** 配置页付费测试专用：经主进程代理，确保 http/https 之外的客户端也能被统一捕获 */
async function proxyFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const context = captureContext.getStore()
  if (!context?.capture) return originalFetch(input, init)

  const requestId = randomUUID()
  const request = await serializeFetchRequest(input, init)
  const signal = init?.signal
  if (signal?.aborted) throw new Error('已取消')

  return new Promise<Response>((resolve, reject) => {
    const onAbort = (): void => {
      post({ type: 'proxy-abort', id: context.id, requestId })
    }
    const cleanup = (): void => {
      proxyPending.delete(requestId)
      signal?.removeEventListener('abort', onAbort)
    }
    proxyPending.set(requestId, {
      resolve: (response) => {
        cleanup()
        resolve(response)
      },
      reject: (error) => {
        cleanup()
        reject(error)
      }
    })
    signal?.addEventListener('abort', onAbort, { once: true })
    post({ type: 'proxy-fetch', id: context.id, requestId, request })
  })
}

function post(message: HostOutboundMessage): void {
  parentPort?.postMessage(message)
}

installNodeHttpCapture(
  http,
  'http:',
  () => captureContext.getStore()?.id,
  (id, record) => post({ type: 'http-log', id, record, done: true })
)
installNodeHttpCapture(
  https,
  'https:',
  () => captureContext.getStore()?.id,
  (id, record) => post({ type: 'http-log', id, record, done: true })
)

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function load(entry: string, customClients: string[] = []): void {
  restoreSocketCapture?.()
  restoreSocketCapture = installSocketCapture(
    customClients,
    () => {
      const context = captureContext.getStore()
      return context?.capture ? context.id : undefined
    },
    (id, record) => post({ type: 'http-log', id, record, done: true })
  )
  try {
    const resolved = require.resolve(entry)
    delete require.cache[resolved]
    const loaded = require(resolved) as
      | LocalAdapterModule
      | { default?: LocalAdapterModule }
    const candidate =
      (loaded as { default?: LocalAdapterModule }).default ??
      (loaded as LocalAdapterModule)

    if (!candidate || typeof candidate.generate !== 'function') {
      throw new AppError(
        'provider.adapterMissingGenerate',
        undefined,
        '适配器必须导出 generate(input, ctx)'
      )
    }

    adapter = candidate
    post({ type: 'ready' })
  } catch (error) {
    adapter = null
    post({ type: 'load-error', message: errorMessage(error) })
  }
}

async function generate(
  id: string,
  input: unknown,
  capture: boolean
): Promise<void> {
  if (!adapter) {
    post({ type: 'error', id, message: '适配器尚未加载' })
    return
  }

  const controller = new AbortController()
  controllers.set(id, controller)

  try {
    const outputs = await captureContext.run({ id, capture }, () =>
      adapter!.generate(input, {
        onProgress: (percent, message) =>
          post({ type: 'progress', id, percent, message }),
        signal: controller.signal,
        fetch: proxyFetch
      })
    )

    if (!Array.isArray(outputs) || outputs.length === 0) {
      throw new AppError('provider.emptyResponse', undefined, '适配器没有返回结果')
    }

    post({
      type: 'done',
      id,
      outputs: outputs.map((output) => ({
        data:
          output.data instanceof Uint8Array
            ? output.data
            : new Uint8Array(output.data ?? []),
        mime: output.mime || 'application/octet-stream',
        ...(output.text ? { text: output.text } : {}),
        ...(output.layer ? { layer: output.layer } : {}),
        ...(output.textRecognition
          ? { textRecognition: output.textRecognition }
          : {})
      }))
    })
  } catch (error) {
    post({ type: 'error', id, message: errorMessage(error) })
  } finally {
    controllers.delete(id)
  }
}

parentPort.on('message', (event) => {
  const message = event.data

  if (message.type === 'load') {
    load(message.entry, message.customClients)
    return
  }
  if (message.type === 'generate') {
    void generate(message.id, message.input, Boolean(message.capture))
    return
  }
  if (message.type === 'cancel') {
    controllers.get(message.id)?.abort()
    return
  }
  if (message.type === 'proxy-response') {
    proxyPending
      .get(message.requestId)
      ?.resolve(proxyFetchResponse(message.response))
    return
  }
  if (message.type === 'proxy-error') {
    proxyPending.get(message.requestId)?.reject(new Error(message.message))
    return
  }
  if (message.type === 'dispose') {
    void Promise.resolve(adapter?.dispose?.()).finally(() => process.exit(0))
  }
})

process.on('uncaughtException', (error) => {
  post({ type: 'log', level: 'error', message: errorMessage(error) })
  process.exit(1)
})

process.on('unhandledRejection', (error) => {
  post({ type: 'log', level: 'error', message: errorMessage(error) })
  process.exit(1)
})
