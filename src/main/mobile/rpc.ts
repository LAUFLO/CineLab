import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { log } from '../logger'
import { AppError, toAppErrorPayload, type IpcResult } from '../../shared/errors'
import { mainWindow } from './bridge'
import { channelKind } from './rpc-policy'
import { getRpcHandler, getRpcListeners } from './rpc-registry'

export interface RpcCallContext {
  deviceId: string
  deviceName: string
}

function syntheticInvokeEvent(): IpcMainInvokeEvent | null {
  const win = mainWindow()
  if (!win) return null
  return {
    sender: win.webContents,
    senderFrame: win.webContents.mainFrame,
    frameId: 0,
    processId: process.pid,
    returnValue: undefined,
    reply: () => undefined
  } as unknown as IpcMainInvokeEvent
}

function syntheticMainEvent(): IpcMainEvent | null {
  const win = mainWindow()
  if (!win) return null
  return {
    sender: win.webContents,
    senderFrame: win.webContents.mainFrame,
    frameId: 0,
    processId: process.pid,
    returnValue: undefined,
    reply: () => undefined
  } as unknown as IpcMainEvent
}

/**
 * 远程 RPC 分发：全量放行（用户已确认），仅 web-adapter / noop 两类做特殊处理。
 * 返回值与桌面 IPC 相同的 IpcResult 封装，前端垫片按 preload 语义解包。
 */
export async function dispatchRpc(
  channel: string,
  args: unknown[],
  context: RpcCallContext
): Promise<IpcResult<unknown>> {
  const started = Date.now()
  const kind = channelKind(channel)
  const audit = (ok: boolean, detail?: string): void => {
    log.info(
      `[mobile-rpc] ${context.deviceName}(${context.deviceId}) ${channel} ${kind} ${ok ? 'ok' : 'fail'} ${Date.now() - started}ms${detail ? ` ${detail}` : ''}`
    )
  }

  if (kind === 'noop') {
    audit(true, 'noop')
    return { ok: true, data: null }
  }
  if (kind === 'web-adapter') {
    audit(false, 'web-adapter')
    return {
      ok: false,
      error: toAppErrorPayload(
        new AppError(
          'mobile.webAdapterOnly',
          undefined,
          '该能力由浏览器端适配层实现，不应走主进程 RPC'
        )
      )
    }
  }

  const handler = getRpcHandler(channel)
  if (!handler) {
    audit(false, 'channel-not-found')
    return {
      ok: false,
      error: toAppErrorPayload(
        new AppError('mobile.rpcChannelMissing', { channel }, `未知通道 ${channel}`)
      )
    }
  }
  const event = syntheticInvokeEvent()
  if (event) {
    ;(event as unknown as Record<string, unknown>).__cinelabRemote = true
    ;(event as unknown as Record<string, unknown>).__cinelabDeviceId = context.deviceId
  }
  if (!event) {
    audit(false, 'window-missing')
    return {
      ok: false,
      error: toAppErrorPayload(
        new AppError('mobile.windowMissing', undefined, '桌面窗口不可用，请先打开 CineLab')
      )
    }
  }
  try {
    const data = await handler(event, ...args)
    audit(true)
    return { ok: true, data: data ?? null }
  } catch (error) {
    audit(false, error instanceof Error ? error.message : String(error))
    return { ok: false, error: toAppErrorPayload(error) }
  }
}

/** fire-and-forget 通道（ipcRenderer.send）分发 */
export function dispatchRpcSend(
  channel: string,
  args: unknown[],
  context: RpcCallContext
): { ok: boolean } {
  const kind = channelKind(channel)
  if (kind === 'web-adapter' || kind === 'noop') {
    log.info(`[mobile-rpc] send ${context.deviceId} ${channel} ${kind} skipped`)
    return { ok: true }
  }
  const listeners = getRpcListeners(channel)
  if (listeners.length === 0) {
    log.warn(`[mobile-rpc] send ${context.deviceId} ${channel} no-listener`)
    return { ok: false }
  }
  const event = syntheticMainEvent()
  if (!event) return { ok: false }
  ;(event as unknown as Record<string, unknown>).__cinelabRemote = true
  for (const listener of listeners) {
    try {
      listener(event, ...args)
    } catch (error) {
      log.warn(`[mobile-rpc] send ${channel} failed: ${String(error)}`)
    }
  }
  return { ok: true }
}