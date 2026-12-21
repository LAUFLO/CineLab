import { ipcMain } from 'electron'
import type { Writable } from 'node:stream'

export interface WorkerChannel {
  stdin: Writable
  onProgress: (frame: number) => void
}

const channels = new Map<number, WorkerChannel>()
let registered = false

function writeFrame(stdin: Writable, buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (stdin.destroyed || !stdin.writable) {
      reject(new Error('已取消'))
      return
    }
    let settled = false
    const cleanup = (): void => {
      stdin.off('drain', onDrain)
      stdin.off('error', onError)
      stdin.off('close', onClose)
    }
    const finish = (error?: Error): void => {
      if (settled) return
      settled = true
      cleanup()
      if (error) reject(error)
      else resolve()
    }
    const onError = (error: Error): void => finish(error)
    const onDrain = (): void => finish()
    const onClose = (): void => finish(new Error('已取消'))
    stdin.once('error', onError)
    stdin.once('close', onClose)
    try {
      if (stdin.write(buffer)) finish()
      else stdin.once('drain', onDrain)
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)))
    }
  })
}

/** 注册只服务于隐藏导出窗口的帧写入/进度通道（按 sender 绑定 worker） */
export function ensureRenderChannel(): void {
  if (registered) return
  registered = true
  ipcMain.handle('timeline-render:frame', async (event, payload: Uint8Array | ArrayBuffer) => {
    const channel = channels.get(event.sender.id)
    if (!channel) throw new Error('unknown timeline render worker')
    const buffer = Buffer.isBuffer(payload)
      ? payload
      : payload instanceof ArrayBuffer
        ? Buffer.from(payload)
        : Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength)
    await writeFrame(channel.stdin, buffer)
  })
  ipcMain.on('timeline-render:progress', (event, frame: unknown) => {
    const channel = channels.get(event.sender.id)
    if (channel && typeof frame === 'number' && Number.isFinite(frame)) {
      channel.onProgress(frame)
    }
  })
}

export function attachRenderWorker(
  senderId: number,
  channel: WorkerChannel
): () => void {
  channels.set(senderId, channel)
  return () => {
    if (channels.get(senderId) === channel) channels.delete(senderId)
  }
}
