import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import type { GenerationRequestLog } from '@shared/generation'

const nodeRequire = createRequire(__filename)

type CaptureId = () => string | undefined
type OnRecord = (id: string, record: GenerationRequestLog) => void

interface NetLike {
  connect: (...args: unknown[]) => unknown
  createConnection: (...args: unknown[]) => unknown
}

interface TlsLike {
  connect: (...args: unknown[]) => unknown
}

interface DgramSocketLike {
  send: (...args: unknown[]) => unknown
}

interface DgramLike {
  createSocket: (...args: unknown[]) => unknown
}

const SOCKET_CLIENTS = new Set([
  'node:net',
  'node:tls',
  'ws',
  'undici',
  'grpc',
  'node:http2'
])

function socketTarget(
  args: unknown[]
): { host: string; port: string } | undefined {
  const first = args[0]
  if (typeof first === 'number' || typeof first === 'string') {
    const port = String(first)
    const options = args[1]
    const host =
      options && typeof options === 'object'
        ? String(
            (options as Record<string, unknown>).host ??
              (options as Record<string, unknown>).hostname ??
              'localhost'
          )
        : 'localhost'
    return { host, port }
  }
  if (!first || typeof first !== 'object') return undefined
  const options = first as Record<string, unknown>
  if (typeof options.path === 'string' && options.port === undefined) {
    return undefined
  }
  const port = options.port ? String(options.port) : ''
  if (!port) return undefined
  return {
    host: String(options.host ?? options.hostname ?? 'localhost'),
    port
  }
}

function recordSocket(
  protocol: 'tcp' | 'tls' | 'udp',
  host: string,
  port: string,
  captureId: CaptureId,
  onRecord: OnRecord
): void {
  const id = captureId()
  if (!id) return
  onRecord(id, {
    requestId: randomUUID(),
    method: 'CONNECT',
    url: `${protocol}://${host}:${port}`,
    headers: {},
    durationMs: 0
  })
}

function patchSocketMethod(
  target: Record<string, unknown>,
  key: string,
  protocol: 'tcp' | 'tls',
  captureId: CaptureId,
  onRecord: OnRecord
): (() => void) | undefined {
  const original = target[key]
  if (typeof original !== 'function') return undefined
  target[key] = (...args: unknown[]) => {
    const socket = socketTarget(args)
    if (socket) {
      recordSocket(protocol, socket.host, socket.port, captureId, onRecord)
    }
    return (original as (...input: unknown[]) => unknown).apply(target, args)
  }
  return () => {
    target[key] = original
  }
}

function patchDgram(
  dgram: DgramLike,
  captureId: CaptureId,
  onRecord: OnRecord
): () => void {
  const originalCreate = dgram.createSocket
  dgram.createSocket = (...args: unknown[]) => {
    const socket = originalCreate.apply(dgram, args) as DgramSocketLike
    const originalSend = socket.send
    socket.send = (...sendArgs: unknown[]) => {
      const portIndex =
        typeof sendArgs[1] === 'number' &&
        typeof sendArgs[2] === 'number' &&
        typeof sendArgs[3] === 'number'
          ? 3
          : typeof sendArgs[1] === 'number'
            ? 1
            : -1
      if (portIndex >= 0) {
        const port = String(sendArgs[portIndex])
        const address =
          typeof sendArgs[portIndex + 1] === 'string'
            ? String(sendArgs[portIndex + 1])
            : 'localhost'
        recordSocket('udp', address, port, captureId, onRecord)
      }
      return originalSend.apply(socket, sendArgs)
    }
    return socket
  }
  return () => {
    dgram.createSocket = originalCreate
  }
}

/**
 * 自定义 socket 客户端只做连接级捕获：记录 host/port 与连接时机，不读取
 * 加密流量或自定义协议帧。标准 HTTP 栈仍由 fetch/http/https 捕获完整请求。
 */
export function installSocketCapture(
  clients: string[],
  captureId: CaptureId,
  onRecord: OnRecord,
  modules?: { net?: NetLike; tls?: TlsLike; dgram?: DgramLike }
): () => void {
  if (clients.length === 0) return () => undefined

  const restores: Array<() => void> = []
  const wantsSocket = clients.some((client) => SOCKET_CLIENTS.has(client))
  if (wantsSocket) {
    const net = modules?.net ?? (nodeRequire('node:net') as NetLike)
    const tls = modules?.tls ?? (nodeRequire('node:tls') as TlsLike)
    const restoreConnect = patchSocketMethod(
      net as unknown as Record<string, unknown>,
      'connect',
      'tcp',
      captureId,
      onRecord
    )
    const restoreCreate = patchSocketMethod(
      net as unknown as Record<string, unknown>,
      'createConnection',
      'tcp',
      captureId,
      onRecord
    )
    const restoreTls = patchSocketMethod(
      tls as unknown as Record<string, unknown>,
      'connect',
      'tls',
      captureId,
      onRecord
    )
    if (restoreConnect) restores.push(restoreConnect)
    if (restoreCreate) restores.push(restoreCreate)
    if (restoreTls) restores.push(restoreTls)
  }

  if (clients.includes('node:dgram')) {
    const dgram = modules?.dgram ?? (nodeRequire('node:dgram') as DgramLike)
    restores.push(patchDgram(dgram, captureId, onRecord))
  }

  return () => {
    for (const restore of restores) restore()
  }
}
