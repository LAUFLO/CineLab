import { BrowserWindow } from 'electron'
import { app } from 'electron'
import { WebSocket } from 'ws'
import { getSession } from './store'
import { TEAM_API_VERSION } from '@shared/team-version'
import type {
  PresenceCursor,
  PresenceUser,
  PresenceViewport,
  TeamRealtimeEvent
} from '@shared/team-schema'

interface RealtimeInput {
  baseUrl: string
  token: string
  projectId: string
  serverId: string
}

class RealtimeConnection {
  private ws: WebSocket | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private attempt = 0
  private manual = false
  private readonly input: RealtimeInput
  private presence: {
    nodeId?: string
    canvasId?: string
    viewport?: PresenceViewport
    cursor?: PresenceCursor
    editingNodeId?: string
  } = {}

  constructor(input: RealtimeInput) {
    this.input = input
    this.open()
  }

  isOpen(): boolean {
    return !this.manual && this.ws?.readyState === WebSocket.OPEN
  }

  matches(input: RealtimeInput): boolean {
    return (
      this.input.baseUrl === input.baseUrl &&
      this.input.projectId === input.projectId &&
      this.input.serverId === input.serverId &&
      this.input.token === input.token &&
      !this.manual
    )
  }

  private url(token: string): string {
    const url = new URL('/ws', this.input.baseUrl)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('token', token)
    url.searchParams.set('projectId', this.input.projectId)
    url.searchParams.set('apiVersion', String(TEAM_API_VERSION))
    url.searchParams.set('clientVersion', app.getVersion())
    return url.toString()
  }

  private emit(event: TeamRealtimeEvent): void {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('team:realtime', event)
    }
  }

  private open(): void {
    void this.openWithFreshToken()
  }

  /** 每次连接/重连时从会话存储读取最新 token（服务端重启或重新登录后旧 token 已失效）。 */
  private async openWithFreshToken(): Promise<void> {
    let token = this.input.token
    try {
      const session = await getSession(this.input.serverId)
      if (session?.token) token = session.token
    } catch {
      // 读取失败时沿用构造时 token
    }
    try {
      this.ws = new WebSocket(this.url(token))
    } catch {
      this.scheduleReconnect()
      return
    }
    this.ws.on('open', () => {
      this.attempt = 0
      this.emit({ type: 'connected' })
      this.send({ type: 'presence', ...this.presence })
    })
    this.ws.on('message', (data) => {
      try {
        const event = JSON.parse(data.toString()) as TeamRealtimeEvent
        this.emit(event)
      } catch {
        // ignore malformed
      }
    })
    this.ws.on('close', () => {
      // 主动关闭（切换项目/被新连接替换）不通知断开，避免渲染层只读状态闪动
      if (!this.manual) this.emit({ type: 'disconnected' })
      this.scheduleReconnect()
    })
    this.ws.on('error', () => {
      // close 事件会继续处理重连
    })
  }

  private scheduleReconnect(): void {
    if (this.manual) return
    if (this.timer) clearTimeout(this.timer)
    const delay = Math.min(30_000, 1000 * 2 ** this.attempt)
    this.attempt += 1
    this.timer = setTimeout(() => this.open(), delay)
  }

  send(value: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(value))
    }
  }

  setPresence(
    nodeId?: string,
    canvasId?: string,
    viewport?: PresenceViewport,
    cursor?: PresenceCursor,
    editingNodeId?: string
  ): void {
    this.presence = { nodeId, canvasId, viewport, cursor, editingNodeId }
    this.send({ type: 'presence', ...this.presence })
  }

  sendOp(op: unknown): void {
    this.send({ type: 'op', op })
  }

  close(): void {
    this.manual = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.ws?.close()
    this.ws = null
  }
}

let active: RealtimeConnection | null = null

export function connectRealtime(input: RealtimeInput): void {
  active?.close()
  active = new RealtimeConnection(input)
}

/** 已连到同一服务器/项目/凭据时复用现有连接，避免拉快照等操作无谓重连。 */
export function ensureRealtime(input: RealtimeInput): void {
  if (active && active.matches(input) && active.isOpen()) {
    return
  }
  connectRealtime(input)
}

export function disconnectRealtime(): void {
  active?.close()
  active = null
}

export function sendRealtimePresence(
  nodeId?: string,
  canvasId?: string,
  viewport?: PresenceViewport,
  cursor?: PresenceCursor,
  editingNodeId?: string
): void {
  active?.setPresence(nodeId, canvasId, viewport, cursor, editingNodeId)
}

export function sendRealtimeOp(op: unknown): void {
  active?.sendOp(op)
}

export function presenceSnapshot(): PresenceUser[] {
  return []
}
