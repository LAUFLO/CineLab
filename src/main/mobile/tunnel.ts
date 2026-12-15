import { safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { create, type OpenTunnelConnection, type OpenTunnelStorage } from '@opentunnel/client'
import type {
  OpenTunnelIdentity,
  OpenTunnelPendingIdentity,
  OpenTunnelProvisionStage,
  OpenTunnelStoredTunnel
} from '@opentunnel/client'
import { log } from '../logger'
import type { MobileTunnelState } from '../../shared/mobile-schema'

const PROFILE = 'default'

type StoredRecord = Record<string, unknown>

function reviveDates(record: StoredRecord): StoredRecord {
  const out = { ...record }
  const expiry = out.certificateExpiry
  if (typeof expiry === 'string') out.certificateExpiry = new Date(expiry)
  return out
}

function serializeDates(record: object): StoredRecord {
  return JSON.parse(JSON.stringify(record)) as StoredRecord
}

/**
 * 隧道身份存储：Identity（含私钥与 token）整体经 safeStorage 加密落盘，
 * 拷走 userData 目录到另一台机器无法解密复用（Windows DPAPI）。
 */
class SafeStorageTunnelStore implements OpenTunnelStorage {
  constructor(private readonly filePath: string) {}

  private readAll(): Record<string, StoredRecord> {
    if (!existsSync(this.filePath)) return {}
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      let plain = raw
      if (safeStorage.isEncryptionAvailable()) {
        plain = safeStorage.decryptString(Buffer.from(raw, 'base64'))
      }
      const parsed = JSON.parse(plain) as Record<string, StoredRecord>
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }

  private writeAll(all: Record<string, StoredRecord>): void {
    mkdirSync(dirname(this.filePath), { recursive: true })
    const plain = JSON.stringify(all)
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(plain)
      writeFileSync(this.filePath, encrypted.toString('base64'), 'utf8')
    } else {
      log.warn('mobile tunnel: safeStorage 不可用，隧道凭证以明文落盘')
      writeFileSync(this.filePath, plain, 'utf8')
    }
  }

  async profiles(): Promise<ReadonlyArray<string>> {
    return Object.keys(this.readAll())
  }

  async load(profile: string): Promise<OpenTunnelIdentity | undefined> {
    const record = this.readAll()[profile]
    return record ? (reviveDates(record) as unknown as OpenTunnelIdentity) : undefined
  }

  async save(profile: string, tunnel: OpenTunnelIdentity): Promise<void> {
    const all = this.readAll()
    all[profile] = serializeDates(tunnel)
    this.writeAll(all)
  }

  async loadPending(profile: string): Promise<OpenTunnelPendingIdentity | undefined> {
    const record = this.readAll()[`${profile}:pending`]
    return record
      ? (reviveDates(record) as unknown as OpenTunnelPendingIdentity)
      : undefined
  }

  async savePending(profile: string, pending: OpenTunnelPendingIdentity): Promise<void> {
    const all = this.readAll()
    all[`${profile}:pending`] = serializeDates(pending)
    this.writeAll(all)
  }

  async remove(profile: string): Promise<void> {
    const all = this.readAll()
    delete all[profile]
    delete all[`${profile}:pending`]
    this.writeAll(all)
  }

  async list(): Promise<ReadonlyArray<OpenTunnelStoredTunnel>> {
    const all = this.readAll()
    const result: OpenTunnelStoredTunnel[] = []
    for (const [profile, record] of Object.entries(all)) {
      if (profile.endsWith(':pending')) continue
      const identity = reviveDates(record) as unknown as OpenTunnelIdentity
      result.push({ profile, tunnel: identity })
    }
    return result
  }
}

export interface MobileTunnelCallbacks {
  onState: (state: MobileTunnelState, url: string | null, error: string | null) => void
  onProgress?: (stage: OpenTunnelProvisionStage) => void
}

const RETRY_DELAYS_MS = [2_000, 5_000, 10_000]

function isRateLimited(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /RateLimited|Too many tunnels|try again/i.test(message)
}

export class MobileTunnel {
  private connection: OpenTunnelConnection | null = null
  private stopping = false

  constructor(
    private readonly userDataDir: string,
    private readonly callbacks: MobileTunnelCallbacks
  ) {}

  private storageFile(): string {
    return join(this.userDataDir, 'mobile', 'tunnel-encrypted.json')
  }

  async start(localPort: number): Promise<string> {
    this.stopping = false
    const api = process.env.OPENTUNNEL_API || undefined
    const client = create({
      api,
      store: new SafeStorageTunnelStore(this.storageFile())
    })
    let lastError: unknown = null
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      try {
        this.callbacks.onState(attempt === 0 ? 'creating' : 'connecting', null, null)
        await client.tunnel.ensure({
          onProgress: (stage) => this.callbacks.onProgress?.(stage)
        })
        this.callbacks.onState('connecting', null, null)
        const connection = await client.tunnel.connect({
          routes: { '@': `127.0.0.1:${localPort}` }
        })
        this.connection = connection
        const url = connection.urls['@'] ?? null
        this.callbacks.onState('ready', url, null)
        void connection.closed.catch((error: unknown) => {
          if (this.stopping) return
          const message = error instanceof Error ? error.message : String(error)
          log.warn(`mobile tunnel closed: ${message}`)
          this.callbacks.onState('error', null, message)
        })
        return url ?? ''
      } catch (error) {
        lastError = error
        if (this.stopping || attempt >= RETRY_DELAYS_MS.length) break
        const base = RETRY_DELAYS_MS[attempt]
        const waitMs = isRateLimited(error) ? Math.max(base, 15_000) : base
        log.warn(
          `mobile tunnel attempt ${attempt + 1} failed (${error instanceof Error ? error.message : String(error)}), retry in ${waitMs}ms`
        )
        await new Promise((resolve) => setTimeout(resolve, waitMs))
      }
    }
    const message =
      lastError instanceof Error ? lastError.message : String(lastError ?? '隧道建立失败')
    this.callbacks.onState('error', null, message)
    throw lastError instanceof Error ? lastError : new Error(message)
  }

  get url(): string | null {
    return this.connection?.urls['@'] ?? null
  }

  async stop(): Promise<void> {
    this.stopping = true
    const connection = this.connection
    this.connection = null
    if (connection) {
      try {
        await connection.close()
      } catch {
        // 关闭失败不阻塞总开关_off 流程
      }
    }
    this.callbacks.onState('off', null, null)
  }

  /** 清除隧道身份：下次启动将生成新隧道地址，旧 URL 与已配对会话作废由上层处理 */
  async reset(): Promise<void> {
    await this.stop()
    const file = this.storageFile()
    if (existsSync(file)) rmSync(file, { force: true })
  }
}