import { randomBytes, scryptSync, createHash, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { MobileDeviceInfo, MobileSessionTtl } from '../../shared/mobile-schema'

const PAIRING_CODE_TTL_MS = 5 * 60_000
const DAY_MS = 24 * 60 * 60_000
const SESSION_TTL_MS_BY_OPTION: Record<Exclude<MobileSessionTtl, 'never'>, number> = {
  '7d': 7 * DAY_MS,
  '30d': 30 * DAY_MS
}
const MAX_DEVICES = 5

function normalizeSessionTtl(value: unknown): MobileSessionTtl {
  return value === '7d' || value === '30d' || value === 'never' ? value : '30d'
}

function sessionExpiryFor(ttl: MobileSessionTtl, now: number): number | null {
  return ttl === 'never' ? null : now + SESSION_TTL_MS_BY_OPTION[ttl]
}

interface StoredDevice {
  id: string
  name: string
  pairedAt: number
  lastActiveAt: number
  sessionTokenHash: string
  /** null 表示永久有效；<= 0 表示已失效 */
  sessionExpiresAt: number | null
  sessionTtl: MobileSessionTtl
}

interface StoredState {
  devices: StoredDevice[]
  passwordSalt: string
  passwordHash: string
  enabled: boolean
  keepAwake: boolean
  warningAgreedAt: number | null
  sessionTtl: MobileSessionTtl
}

interface ActivePairingCode {
  code: string
  expiresAt: number
  sessionTtl: MobileSessionTtl
}

export interface PairingInitResult {
  /** 仅首次启动生成密码时返回明文，用于分区一次性展示；之后不再返回 */
  initialPassword: string | null
}

export interface RedeemResult {
  token: string
  device: MobileDeviceInfo
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 32).toString('hex')
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex')
  const bb = Buffer.from(b, 'hex')
  return ba.length === bb.length && timingSafeEqual(ba, bb)
}

export function isStrongPassword(password: string): boolean {
  if (password.length < 12) return false
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) =>
    re.test(password)
  ).length
  return classes >= 2
}

export class MobilePairingStore {
  /** 配对兑换成功回调（由 runtime 注入，用于通知桌面端关闭弹窗） */
  onPaired: ((device: MobileDeviceInfo) => void) | null = null
  private state: StoredState | null = null
  private activeCode: ActivePairingCode | null = null

  constructor(private readonly stateFilePath: string) {}

  init(): PairingInitResult {
    let initialPassword: string | null = null
    if (existsSync(this.stateFilePath)) {
      try {
        const raw = JSON.parse(readFileSync(this.stateFilePath, 'utf8')) as StoredState & {
          sessionTtl?: unknown
        }
        this.state = {
          devices: (Array.isArray(raw.devices) ? raw.devices : []).map(
            (device) => {
              const record = device as unknown as Record<string, unknown>
              const rawExpiry = record.sessionExpiresAt
              const sessionExpiresAt =
                rawExpiry === null ||
                (typeof rawExpiry === 'number' && rawExpiry > 0)
                  ? (rawExpiry as number | null)
                  : 0
              const rawTtl = record.sessionTtl
              const pairedAt = typeof record.pairedAt === 'number' ? record.pairedAt : 0
              let sessionTtl: MobileSessionTtl
              if (rawTtl === '7d' || rawTtl === '30d' || rawTtl === 'never') {
                sessionTtl = rawTtl
              } else if (sessionExpiresAt === null) {
                sessionTtl = 'never'
              } else if (sessionExpiresAt > pairedAt) {
                const days = (sessionExpiresAt - pairedAt) / DAY_MS
                sessionTtl = days <= 10 ? '7d' : '30d'
              } else {
                sessionTtl = '30d'
              }
              return {
                ...(device as unknown as StoredDevice),
                sessionExpiresAt,
                sessionTtl
              }
            }
          ),
          passwordSalt: typeof raw.passwordSalt === 'string' ? raw.passwordSalt : '',
          passwordHash: typeof raw.passwordHash === 'string' ? raw.passwordHash : '',
          enabled: raw.enabled === true,
          keepAwake: raw.keepAwake === true,
          warningAgreedAt:
            typeof raw.warningAgreedAt === 'number' ? raw.warningAgreedAt : null,
          sessionTtl: normalizeSessionTtl(raw.sessionTtl)
        }
      } catch {
        this.state = null
      }
    }
    if (!this.state || !this.state.passwordHash) {
      const password = randomBytes(18).toString('base64url')
      initialPassword = password
      const salt = randomBytes(16).toString('hex')
      this.state = {
        devices: [],
        passwordSalt: salt,
        passwordHash: hashPassword(password, salt),
        enabled: false,
        keepAwake: false,
        warningAgreedAt: null,
        sessionTtl: '30d'
      }
      this.persist()
    }
    return { initialPassword }
  }

  private ensure(): StoredState {
    if (!this.state) this.init()
    return this.state!
  }

  private persist(): void {
    if (!this.state) return
    mkdirSync(dirname(this.stateFilePath), { recursive: true })
    writeFileSync(this.stateFilePath, JSON.stringify(this.state, null, 2), 'utf8')
  }

  // ---- 配对码（单活，5 分钟，用后即焚） ----

  createPairingCode(sessionTtl?: MobileSessionTtl): {
    code: string
    expiresAt: number
    sessionTtl: MobileSessionTtl
  } {
    const state = this.ensure()
    const code = randomBytes(24).toString('base64url')
    const resolvedTtl = normalizeSessionTtl(sessionTtl ?? state.sessionTtl)
    this.activeCode = {
      code,
      expiresAt: Date.now() + PAIRING_CODE_TTL_MS,
      sessionTtl: resolvedTtl
    }
    return { code, expiresAt: this.activeCode.expiresAt, sessionTtl: resolvedTtl }
  }

  redeemPairingCode(
    code: string,
    deviceName: string
  ): RedeemResult | null {
    const state = this.ensure()
    const active = this.activeCode
    if (!active) return null
    if (Date.now() > active.expiresAt) {
      this.activeCode = null
      return null
    }
    const given = Buffer.from(code)
    const expected = Buffer.from(active.code)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return null
    }
    this.activeCode = null
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    const device: StoredDevice = {
      id: randomBytes(8).toString('hex'),
      name: deviceName.trim() || '移动设备',
      pairedAt: now,
      lastActiveAt: now,
      sessionTokenHash: sha256(token),
      sessionExpiresAt: sessionExpiryFor(active.sessionTtl, now),
      sessionTtl: active.sessionTtl
    }
    state.devices.push(device)
    while (state.devices.length > MAX_DEVICES) {
      let oldest = state.devices[0]
      for (const item of state.devices) {
        if (item.lastActiveAt < oldest.lastActiveAt) oldest = item
      }
      state.devices = state.devices.filter((item) => item.id !== oldest.id)
    }
    this.persist()
    try {
      this.onPaired?.(toDeviceInfo(device))
    } catch {
      // 通知失败不阻塞兑换结果
    }
    return { token, device: toDeviceInfo(device) }
  }

  // ---- 会话 ----

  validateSession(token: string): MobileDeviceInfo | null {
    if (!token) return null
    const state = this.ensure()
    const hash = sha256(token)
    const now = Date.now()
    for (const device of state.devices) {
      if (typeof device.sessionExpiresAt === 'number' && now > device.sessionExpiresAt) {
        continue
      }
      if (timingSafeEqualHex(device.sessionTokenHash, hash)) {
        device.lastActiveAt = now
        this.persist()
        return toDeviceInfo(device)
      }
    }
    return null
  }

  revokeDevice(deviceId: string): boolean {
    const state = this.ensure()
    const before = state.devices.length
    state.devices = state.devices.filter((item) => item.id !== deviceId)
    if (state.devices.length === before) return false
    this.persist()
    return true
  }

  listDevices(): MobileDeviceInfo[] {
    return this.ensure().devices.map(toDeviceInfo)
  }

  /** 为单个已配对设备单独设置会话有效期（从当前时刻重新计算到期时间） */
  setDeviceSessionTtl(
    deviceId: string,
    sessionTtl: MobileSessionTtl
  ): MobileDeviceInfo | null {
    const state = this.ensure()
    const device = state.devices.find((item) => item.id === deviceId)
    if (!device) return null
    const normalized = normalizeSessionTtl(sessionTtl)
    device.sessionTtl = normalized
    device.sessionExpiresAt = sessionExpiryFor(normalized, Date.now())
    this.persist()
    return toDeviceInfo(device)
  }

  /** 改密/重置后使全部会话失效：清掉所有设备的会话哈希 */
  invalidateAllSessions(): void {
    const state = this.ensure()
    for (const device of state.devices) {
      device.sessionTokenHash = ''
      device.sessionExpiresAt = 0
    }
    this.activeCode = null
    this.persist()
  }

  // ---- 服务器密码 ----

  verifyPassword(password: string): boolean {
    const state = this.ensure()
    if (!state.passwordSalt || !state.passwordHash) return false
    return timingSafeEqualHex(
      hashPassword(password, state.passwordSalt),
      state.passwordHash
    )
  }

  changePassword(oldPassword: string, newPassword: string): boolean {
    if (!this.verifyPassword(oldPassword)) return false
    if (!isStrongPassword(newPassword)) return false
    const state = this.ensure()
    const salt = randomBytes(16).toString('hex')
    state.passwordSalt = salt
    state.passwordHash = hashPassword(newPassword, salt)
    this.persist()
    this.invalidateAllSessions()
    return true
  }

  /** 忘记密码重置：桌面端物理操作确认后调用，生成新随机密码并返回明文供分区展示 */
  resetPassword(): string {
    const password = randomBytes(18).toString('base64url')
    const state = this.ensure()
    const salt = randomBytes(16).toString('hex')
    state.passwordSalt = salt
    state.passwordHash = hashPassword(password, salt)
    this.persist()
    this.invalidateAllSessions()
    return password
  }

  // ---- 开关与偏好 ----

  isEnabled(): boolean {
    return this.ensure().enabled
  }

  setEnabled(enabled: boolean): void {
    const state = this.ensure()
    state.enabled = enabled
    this.persist()
  }

  isKeepAwake(): boolean {
    return this.ensure().keepAwake
  }

  setKeepAwake(keepAwake: boolean): void {
    const state = this.ensure()
    state.keepAwake = keepAwake
    this.persist()
  }

  getSessionTtl(): MobileSessionTtl {
    return this.ensure().sessionTtl
  }

  setSessionTtl(sessionTtl: MobileSessionTtl): void {
    const state = this.ensure()
    state.sessionTtl = normalizeSessionTtl(sessionTtl)
    this.persist()
  }

  isWarningAgreed(): boolean {
    return this.ensure().warningAgreedAt !== null
  }

  agreeWarning(): void {
    const state = this.ensure()
    state.warningAgreedAt = Date.now()
    this.persist()
  }
}

function toDeviceInfo(device: StoredDevice): MobileDeviceInfo {
  return {
    id: device.id,
    name: device.name,
    pairedAt: device.pairedAt,
    lastActiveAt: device.lastActiveAt,
    expiresAt: device.sessionExpiresAt ?? null,
    sessionTtl: normalizeSessionTtl(device.sessionTtl)
  }
}

export function mobileStateFilePath(userDataDir: string): string {
  return join(userDataDir, 'mobile', 'state.json')
}