import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MobilePairingStore, mobileStateFilePath } from '../pairing'
import { MobileBridge } from '../bridge'
import { MobileServer } from '../server'

describe('mobile server 本机链路冒烟', () => {
  it('本机轻服务：未配对 401，配对兑换后 /api/me 通，WS hello', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cinelab-smoke-'))
    const pairing = new MobilePairingStore(mobileStateFilePath(dir))
    pairing.init()
    const bridge = new MobileBridge(() => null)
    const server = new MobileServer({
      pairing,
      bridge,
      staticDir: join(dir, 'empty-static')
    })
    const port = await server.start()
    const base = `http://127.0.0.1:${port}`
    try {
      const health = await fetch(`${base}/api/health`)
      expect(health.status).toBe(200)
      expect(await health.json()).toEqual({ ok: true, app: 'cinelab' })

      const unauth = await fetch(`${base}/api/me`)
      expect(unauth.status).toBe(401)

      const { code } = pairing.createPairingCode()
      const connectRes = await fetch(`${base}/auth/connect/${code}`, {
        redirect: 'manual'
      })
      expect(connectRes.status).toBe(302)
      const cookie = connectRes.headers.get('set-cookie') ?? ''
      expect(cookie).toContain('cinelab_mobile=')

      const meRes = await fetch(`${base}/api/me`, {
        headers: { cookie: cookie.split(';')[0] }
      })
      expect(meRes.status).toBe(200)

      const { default: WebSocket } = await import('ws')
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
        headers: { cookie: cookie.split(';')[0] }
      })
      const hello = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('WS hello 超时')), 5000)
        ws.on('message', (data) => {
          clearTimeout(timer)
          resolve(String(data))
        })
        ws.on('error', reject)
      })
      expect(hello).toContain('"type":"hello"')
      ws.close()
    } finally {
      await server.stop()
      rmSync(dir, { recursive: true, force: true })
    }
  }, 30000)

})
