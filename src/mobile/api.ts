import type { CanvasCommand } from '@shared/canvas-commands'
import type { MobileCanvasPush } from '@shared/mobile-schema'

export type MobileEvent =
  | { type: 'connection'; connected: boolean }
  | { type: 'canvas.state'; state: MobileCanvasPush }
  | { type: 'agent.event'; event: unknown }
  | { type: 'agent.toolCall'; call: unknown }
  | { type: 'hello'; device: unknown }
  | { type: string; [key: string]: unknown }

type Listener = (event: MobileEvent) => void

const RECONNECT_BASE_MS = 1000
const RECONNECT_MAX_MS = 30_000

export class MobileApi {
  private socket: WebSocket | null = null
  private listeners = new Set<Listener>()
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempt = 0
  private closedByUser = false

  on(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(event: MobileEvent): void {
    for (const listener of this.listeners) listener(event)
  }

  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN
  }

  connect(): void {
    this.closedByUser = false
    this.openSocket()
  }

  close(): void {
    this.closedByUser = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.socket?.close()
    this.socket = null
  }

  private openSocket(): void {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${protocol}//${window.location.host}/ws`
    let socket: WebSocket
    try {
      socket = new WebSocket(url)
    } catch {
      this.scheduleReconnect()
      return
    }
    this.socket = socket
    socket.onopen = () => {
      this.reconnectAttempt = 0
      this.emit({ type: 'connection', connected: true })
    }
    socket.onmessage = (message) => {
      try {
        const payload = JSON.parse(String(message.data)) as MobileEvent
        this.emit(payload)
      } catch {
        // 非 JSON 帧忽略
      }
    }
    socket.onclose = () => {
      if (this.socket === socket) this.socket = null
      this.emit({ type: 'connection', connected: false })
      if (!this.closedByUser) this.scheduleReconnect()
    }
    socket.onerror = () => {
      try {
        socket.close()
      } catch {
        // 已关闭
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.closedByUser || this.reconnectTimer) return
    const delay = Math.min(
      RECONNECT_BASE_MS * 2 ** this.reconnectAttempt,
      RECONNECT_MAX_MS
    )
    this.reconnectAttempt += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.openSocket()
    }, delay)
  }

  async fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {})
      }
    })
    const text = await response.text()
    const data = text ? (JSON.parse(text) as T) : (null as T)
    if (!response.ok) {
      const message =
        data && typeof data === 'object' && 'error' in (data as object)
          ? String((data as { error?: unknown }).error)
          : `请求失败（${response.status}）`
      throw new Error(message)
    }
    return data
  }

  async getMe(): Promise<unknown> {
    return this.fetchJson('/api/me')
  }

  async getCanvas(): Promise<MobileCanvasPush | null> {
    return this.fetchJson('/api/canvas')
  }

  /**
   * 下发画布命令：断开时直接抛错（离线命令丢弃、不补发）；
   * 画布状态以服务端回推为准，不做本地乐观更新。
   */
  async sendCanvasCommand(commands: CanvasCommand[]): Promise<void> {
    if (!this.connected) throw new Error('连接已断开，命令未发送')
    await this.fetchJson('/api/canvas/command', {
      method: 'POST',
      body: JSON.stringify({ commands })
    })
  }

  async runOperation(nodeId: string, operationId?: string): Promise<void> {
    if (!this.connected) throw new Error('连接已断开，命令未发送')
    await this.fetchJson('/api/canvas/run', {
      method: 'POST',
      body: JSON.stringify({ nodeId, operationId })
    })
  }

  async selectNodes(nodeIds: string[]): Promise<void> {
    if (!this.connected) throw new Error('连接已断开，命令未发送')
    await this.fetchJson('/api/canvas/select', {
      method: 'POST',
      body: JSON.stringify({ nodeIds })
    })
  }
}

export const mobileApi = new MobileApi()