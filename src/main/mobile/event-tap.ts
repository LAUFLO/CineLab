import { app } from 'electron'
import { log } from '../logger'

export type RpcEventBroadcast = (channel: string, args: unknown[]) => void

/** 窗口级事件在浏览器里无意义，不转发 */
const SKIP_EVENT_PREFIXES = ['mobile:', 'app:close-requested', 'app:quit-requested']
const SKIP_EVENT_CHANNELS = new Set([
  'app:close-requested',
  'app:quit-requested',
  'mcp:command'
])

let installed = false

function shouldForward(channel: string): boolean {
  if (SKIP_EVENT_CHANNELS.has(channel)) return false
  return !SKIP_EVENT_PREFIXES.some((prefix) => channel.startsWith(prefix))
}

/**
 * 事件转发：包装一次 WebContents.prototype.send，把主进程推给桌面界面的
 * 事件同时转给远程会话。原调用行为完全不变。
 */
type Sendable = {
  send: (channel: string, ...args: unknown[]) => void
}

function wrap(contents: Sendable): void {
  const original = contents.send.bind(contents)
  contents.send = (channel: string, ...args: unknown[]): void => {
    original(channel, ...args)
    try {
      if (shouldForward(channel)) broadcastRef?.(channel, args)
    } catch (error) {
      log.warn(`[mobile-event] forward ${channel} failed: ${String(error)}`)
    }
  }
}

let broadcastRef: RpcEventBroadcast | null = null

/** 供主进程主动向远端会话推送事件（不经过任何桌面窗口） */
export function forwardToRemotes(channel: string, args: unknown[]): void {
  try {
    broadcastRef?.(channel, args)
  } catch (error) {
    log.warn(`[mobile-event] forward ${channel} failed: ${String(error)}`)
  }
}

export function installEventTap(broadcast: RpcEventBroadcast): void {
  if (installed) return
  installed = true
  broadcastRef = broadcast
  app.on('web-contents-created', (_event, contents) => {
    wrap(contents as unknown as Sendable)
  })
  log.info('[mobile-event] event tap installed')
}