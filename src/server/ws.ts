import { randomUUID } from 'node:crypto'
import { WebSocketServer, type WebSocket } from 'ws'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import type {
  PresenceCursor,
  PresenceViewport
} from '@shared/team-schema'
import { canEdit } from './acl'
import type { ServerContext } from './http'
import { isClientVersionCompatible } from '@shared/team-version'

interface ClientState {
  ws: WebSocket
  connectionId: string
  userId: string
  name: string
  projectId: string
  readOnly: boolean
  canvasId?: string
  nodeId?: string
  viewport?: PresenceViewport
  cursor?: PresenceCursor
  updatedAt: number
  editingNodeId?: string
}

interface PresenceState {
  userId: string
  name: string
  canvasId?: string
  nodeId?: string
  viewport?: PresenceViewport
  cursor?: PresenceCursor
  connectionId?: string
  updatedAt?: number
  editingNodeId?: string
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readViewport(value: unknown): PresenceViewport | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const x = finiteNumber(raw.x)
  const y = finiteNumber(raw.y)
  const zoom = finiteNumber(raw.zoom)
  if (x === null || y === null || zoom === null) return undefined
  return {
    x,
    y,
    zoom: Math.min(8, Math.max(0.05, zoom))
  }
}

function readCursor(value: unknown): PresenceCursor | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const x = finiteNumber(raw.x)
  const y = finiteNumber(raw.y)
  if (x === null || y === null) return undefined
  return { x, y }
}

function send(ws: WebSocket, value: unknown): void {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(value))
  }
}

function reject(socket: Duplex, status: number, message: string): void {
  socket.write(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\n\r\n`)
  socket.destroy()
}

export function attachCollabServer(
  server: import('node:http').Server,
  ctx: ServerContext
): WebSocketServer {
  const rooms = new Map<string, Set<ClientState>>()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 })

  const presence = (projectId: string): PresenceState[] => {
    const room = rooms.get(projectId)
    if (!room) return []
    return [...room].map((client) => ({
      userId: client.userId,
      name: client.name,
      canvasId: client.canvasId,
      nodeId: client.nodeId,
      viewport: client.viewport,
      cursor: client.cursor,
      connectionId: client.connectionId,
      updatedAt: client.updatedAt,
      editingNodeId: client.editingNodeId
    }))
  }

  const broadcast = (
    projectId: string,
    value: unknown,
    except?: WebSocket
  ): void => {
    const room = rooms.get(projectId)
    if (!room) return
    for (const client of room) {
      if (client.ws !== except) send(client.ws, value)
    }
  }

  const broadcastPresence = (projectId: string): void => {
    broadcast(projectId, { type: 'presence', users: presence(projectId) })
  }

  ctx.broadcastProject = (projectId, event) => {
    broadcast(projectId, event)
  }

  const handleUpgrade = (
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer
  ): void => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname !== '/ws') {
      reject(socket, 404, 'Not Found')
      return
    }
    const token = url.searchParams.get('token') ?? ''
    const projectId = url.searchParams.get('projectId') ?? ''
    const apiVersion = Number(url.searchParams.get('apiVersion'))
    const clientVersion =
      url.searchParams.get('clientVersion') ?? undefined
    const readOnly = !isClientVersionCompatible(apiVersion, clientVersion)
    void (async () => {
      const userId = ctx.sessions.resolve(token)
      if (!userId) {
        reject(socket, 401, 'Unauthorized')
        return
      }
      const user = await ctx.users.findById(userId)
      if (!user || user.status !== 'active') {
        reject(socket, 401, 'Unauthorized')
        return
      }
      const visible = await ctx.projects.canViewProject(
        projectId,
        user.id,
        user.role === 'admin'
      )
      if (!visible) {
        reject(socket, 404, 'Project Not Found')
        return
      }
      wss.handleUpgrade(req, socket as never, head, (ws) => {
        const client: ClientState = {
          ws,
          connectionId: randomUUID(),
          userId: user.id,
          name: user.name,
          projectId,
          readOnly,
          updatedAt: Date.now()
        }
        const unsubscribeNotifications = ctx.notifications.subscribe(
          user.id,
          (notification) => send(ws, { type: 'notification', notification })
        )
        let room = rooms.get(projectId)
        if (!room) {
          room = new Set()
          rooms.set(projectId, room)
        }
        room.add(client)

        const announce = (): void => {
          send(ws, {
            type: 'welcome',
            projectId,
            self: { userId: user.id, name: user.name }
          })
          broadcastPresence(projectId)
        }
        if (ws.readyState === 1) announce()
        else ws.once('open', announce)

        ws.on('message', (data) => {
          void (async () => {
            let message: Record<string, unknown>
            try {
              message = JSON.parse(data.toString()) as Record<string, unknown>
            } catch {
              send(ws, { type: 'error', code: 'invalid_message' })
              return
            }

            if (message.type === 'ping') {
              send(ws, { type: 'pong' })
              return
            }

            if (message.type === 'presence') {
              client.canvasId =
                typeof message.canvasId === 'string'
                  ? message.canvasId.slice(0, 120)
                  : undefined
              client.nodeId =
                typeof message.nodeId === 'string'
                  ? message.nodeId.slice(0, 120)
                  : undefined
              client.viewport = readViewport(message.viewport)
              client.cursor = readCursor(message.cursor)
              client.editingNodeId =
                typeof message.editingNodeId === 'string'
                  ? message.editingNodeId.slice(0, 120)
                  : undefined
              client.updatedAt = Date.now()
              broadcastPresence(projectId)
              return
            }

            if (message.type === 'op') {
              if (client.readOnly) {
                send(ws, { type: 'error', code: 'client_outdated' })
                return
              }
              const isAdmin = user.role === 'admin'
              const role = await ctx.projects.roleFor(
                projectId,
                user.id,
                isAdmin
              )
              if (!canEdit(role)) {
                send(ws, { type: 'error', code: 'forbidden' })
                return
              }
              const team = await ctx.projects.getTeam(projectId)
              if (team && !team.concurrentEdit && !isAdmin) {
                const lease = ctx.leases.status(projectId)
                if (!lease || lease.userId !== user.id) {
                  send(ws, { type: 'error', code: 'lease_held' })
                  return
                }
              }
              // 服务端同步应用到存储画布（带 canvasId 的批次），快照立即可见
              const rawOp = message.op as Record<string, unknown> | null
              if (
                rawOp &&
                typeof rawOp.canvasId === 'string' &&
                Array.isArray(rawOp.ops)
              ) {
                await ctx.projects
                  .applyOps(
                    projectId,
                    rawOp.canvasId,
                    rawOp.ops,
                    user.id,
                    isAdmin
                  )
                  .catch(() => undefined)
              }
              broadcast(
                projectId,
                {
                  type: 'op',
                  actorId: user.id,
                  actorName: user.name,
                  op: message.op
                },
                ws
              )
              return
            }

            send(ws, { type: 'error', code: 'unknown_type' })
          })().catch(() => {
            send(ws, { type: 'error', code: 'server_error' })
          })
        })

        ws.on('close', () => {
          unsubscribeNotifications()
          room?.delete(client)
          if (room && room.size === 0) rooms.delete(projectId)
          broadcastPresence(projectId)
        })
      })
    })().catch(() => reject(socket, 500, 'Internal Error'))
  }

  server.on('upgrade', handleUpgrade)

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === 1) client.ping()
    }
  }, 30_000)

  wss.on('close', () => clearInterval(heartbeat))
  return wss
}
