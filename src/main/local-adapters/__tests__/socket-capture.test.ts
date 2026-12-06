import { describe, expect, it, vi } from 'vitest'
import type { GenerationRequestLog } from '@shared/generation'
import { installSocketCapture } from '../socket-capture'

function setup() {
  const records: GenerationRequestLog[] = []
  const net = {
    connect: vi.fn((..._args: unknown[]) => ({ ok: true })),
    createConnection: vi.fn((..._args: unknown[]) => ({ ok: true }))
  }
  const tls = {
    connect: vi.fn((..._args: unknown[]) => ({ ok: true }))
  }
  const dgram = {
    createSocket: vi.fn((..._args: unknown[]) => ({
      send: vi.fn((..._input: unknown[]) => undefined)
    }))
  }
  return { records, net, tls, dgram }
}

describe('installSocketCapture', () => {
  it('records custom socket connections without reading payloads', () => {
    const { records, net, tls, dgram } = setup()
    const restore = installSocketCapture(
      ['node:net', 'node:tls'],
      () => 'test',
      (_id, record) => records.push(record),
      { net, tls, dgram }
    )

    net.connect({ host: 'api.example.com', port: 443 })
    tls.connect({ host: 'tls.example.com', port: 8443 })

    expect(records).toEqual([
      expect.objectContaining({
        method: 'CONNECT',
        url: 'tcp://api.example.com:443',
        headers: {}
      }),
      expect.objectContaining({
        method: 'CONNECT',
        url: 'tls://tls.example.com:8443',
        headers: {}
      })
    ])
    expect(records[0]?.body).toBeUndefined()
    restore()
  })

  it('records UDP sends and skips when capture is inactive', () => {
    const { records, net, tls, dgram } = setup()
    const restore = installSocketCapture(
      ['node:dgram'],
      () => undefined,
      (_id, record) => records.push(record),
      { net, tls, dgram }
    )

    const socket = dgram.createSocket() as { send: (...args: unknown[]) => void }
    socket.send(Buffer.from('x'), 9000, 'udp.example.com')
    expect(records).toEqual([])
    restore()
  })

  it('records active UDP sends with address and port', () => {
    const { records, net, tls, dgram } = setup()
    const restore = installSocketCapture(
      ['node:dgram'],
      () => 'test',
      (_id, record) => records.push(record),
      { net, tls, dgram }
    )

    const socket = dgram.createSocket() as { send: (...args: unknown[]) => void }
    socket.send(Buffer.from('x'), 0, 1, 9000, 'udp.example.com')
    expect(records[0]).toMatchObject({
      method: 'CONNECT',
      url: 'udp://udp.example.com:9000'
    })
    restore()
  })

  it('restores patched module methods', () => {
    const { net, tls, dgram } = setup()
    const originalConnect = net.connect
    const originalTlsConnect = tls.connect
    const originalCreateSocket = dgram.createSocket
    const restore = installSocketCapture(
      ['node:net', 'node:tls', 'node:dgram'],
      () => 'test',
      () => undefined,
      { net, tls, dgram }
    )

    expect(net.connect).not.toBe(originalConnect)
    expect(tls.connect).not.toBe(originalTlsConnect)
    expect(dgram.createSocket).not.toBe(originalCreateSocket)
    restore()
    expect(net.connect).toBe(originalConnect)
    expect(tls.connect).toBe(originalTlsConnect)
    expect(dgram.createSocket).toBe(originalCreateSocket)
  })
})
