import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'

export type RpcHandler = (
  event: IpcMainInvokeEvent,
  ...args: unknown[]
) => unknown

export type RpcListener = (event: IpcMainEvent, ...args: unknown[]) => void

const handlers = new Map<string, RpcHandler>()
const listeners = new Map<string, Set<RpcListener>>()

/** handle() 注册时同步登记，供远程 RPC 直接调用 */
export function registerRpcHandler(channel: string, listener: RpcHandler): void {
  handlers.set(channel, listener)
}

/** ipcMain.on 注册时同步登记，供远程 fire-and-forget 调用 */
export function registerRpcListener(channel: string, listener: RpcListener): void {
  const set = listeners.get(channel) ?? new Set<RpcListener>()
  set.add(listener)
  listeners.set(channel, set)
}

export function getRpcHandler(channel: string): RpcHandler | undefined {
  return handlers.get(channel)
}

export function getRpcListeners(channel: string): RpcListener[] {
  return [...(listeners.get(channel) ?? [])]
}

export function listRpcChannels(): string[] {
  return [...new Set([...handlers.keys(), ...listeners.keys()])].sort()
}
