import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../bridge', () => ({
  mainWindow: () => ({
    webContents: { id: 1, mainFrame: {}, isDestroyed: () => false }
  })
}))

import { dispatchRpc, dispatchRpcSend } from '../rpc'
import { registerRpcHandler, registerRpcListener } from '../rpc-registry'

const ctx = { deviceId: 'dev1', deviceName: '测试手机' }

describe('mobile rpc dispatch', () => {
  beforeEach(() => {
    registerRpcHandler('demo:echo', (_event, value) => ({ echoed: value }))
    registerRpcHandler('demo:fail', () => {
      throw new Error('boom')
    })
  })

  it('直通通道调用原 handler 并返回 IpcResult', async () => {
    const result = await dispatchRpc('demo:echo', [42], ctx)
    expect(result).toEqual({ ok: true, data: { echoed: 42 } })
  })

  it('handler 抛错转成错误封装', async () => {
    const result = await dispatchRpc('demo:fail', [], ctx)
    expect(result.ok).toBe(false)
  })

  it('未知通道返回明确错误', async () => {
    const result = await dispatchRpc('demo:missing', [], ctx)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('mobile.rpcChannelMissing')
  })

  it('Web 适配通道拒绝直通', async () => {
    const result = await dispatchRpc('project:import-assets', [], ctx)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('mobile.webAdapterOnly')
  })

  it('no-op 通道返回成功', async () => {
    const result = await dispatchRpc('app:set-zoom', [1.2], ctx)
    expect(result).toEqual({ ok: true, data: null })
  })

  it('fire-and-forget 通道调用监听器', () => {
    let received: unknown = null
    registerRpcListener('demo:notify', (_event, payload) => {
      received = payload
    })
    const ok = dispatchRpcSend('demo:notify', ['hi'], ctx)
    expect(ok.ok).toBe(true)
    expect(received).toBe('hi')
  })
})