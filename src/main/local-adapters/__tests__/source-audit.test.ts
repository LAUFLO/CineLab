import { describe, expect, it } from 'vitest'
import { auditAdapterSource } from '../source-audit'

describe('auditAdapterSource', () => {
  it('accepts fetch, ctx.fetch and standard http/https', () => {
    expect(
      auditAdapterSource(`
        import http from 'node:http'
        await fetch('https://x')
        await ctx.fetch('https://y')
        http.request({ path: '/' })
      `)
    ).toMatchObject({
      ready: true,
      usesCtxFetch: true,
      directClients: [],
      captureMode: 'full'
    })
  })

  it('flags custom socket clients', () => {
    expect(
      auditAdapterSource(`
        import net from 'node:net'
        import WebSocket from 'ws'
        import { request } from 'undici'
      `)
    ).toEqual({
      ready: false,
      usesCtxFetch: false,
      directClients: ['node:net', 'ws', 'undici'],
      captureMode: 'connection'
    })
  })

  it('detects ctx.fetch even when other clients exist', () => {
    expect(
      auditAdapterSource(`
        import tls from 'node:tls'
        await ctx.fetch('https://x')
      `)
    ).toMatchObject({
      ready: false,
      usesCtxFetch: true,
      directClients: ['node:tls'],
      captureMode: 'connection'
    })
  })
})
