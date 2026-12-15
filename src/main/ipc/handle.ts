import { ipcMain } from 'electron'
import {
  toAppErrorPayload,
  type AppErrorPayload,
  type IpcResult
} from '@shared/errors'
import { currentMainLanguage, translateErrorCode } from '../i18n'
import {
  registerRpcHandler,
  registerRpcListener,
  type RpcHandler,
  type RpcListener
} from '../mobile/rpc-registry'

/**
 * `ipcMain.handle` 的统一包装。
 *
 * 成功返回 `{ ok: true, data }`，失败返回 `{ ok: false, error }`；
 * preload 会解包并把失败重新抛成带 `code` / `params` 的错误。
 */
function localize(payload: AppErrorPayload): AppErrorPayload {
  // contextBridge 会丢弃 Error 的自定义属性，因此 message 必须在主进程本地化。
  // 未知错误在中文界面保留原始 message，英文界面换成通用文案。
  if (payload.code === 'common.unknown') {
    if (currentMainLanguage() === 'zh-CN') return payload
    const unknown = translateErrorCode('common.unknown')
    return unknown ? { ...payload, message: unknown } : payload
  }
  const translated = translateErrorCode(payload.code, payload.params)
  return translated ? { ...payload, message: translated } : payload
}

/** ipcMain.on 的统一入口：桌面行为不变，同时登记给远程 RPC 的 fire-and-forget 通道 */
export function on(
  channel: string,
  listener: Parameters<typeof ipcMain.on>[1]
): void {
  registerRpcListener(channel, listener as RpcListener)
  ipcMain.on(channel, listener)
}

export function handle(
  channel: string,
  listener: Parameters<typeof ipcMain.handle>[1]
): void {
  registerRpcHandler(channel, listener as RpcHandler)
  ipcMain.handle(
    channel,
    async (event, ...args): Promise<IpcResult<unknown>> => {
      try {
        const data = await listener(event, ...args)
        return { ok: true, data }
      } catch (error) {
        return { ok: false, error: localize(toAppErrorPayload(error)) }
      }
    }
  )
}
