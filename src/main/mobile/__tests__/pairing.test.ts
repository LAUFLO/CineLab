import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MobilePairingStore, isStrongPassword, mobileStateFilePath } from '../pairing'

describe('MobilePairingStore', () => {
  let dir: string
  let store: MobilePairingStore

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cinelab-mobile-'))
    store = new MobilePairingStore(mobileStateFilePath(dir))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('首次初始化生成密码，再次初始化不重复生成', () => {
    const first = store.init()
    expect(first.initialPassword).toBeTruthy()
    expect(store.verifyPassword(first.initialPassword!)).toBe(true)
    const second = store.init()
    expect(second.initialPassword).toBeNull()
    expect(store.verifyPassword(first.initialPassword!)).toBe(true)
  })

  it('配对码一次性兑换，兑换后失效', () => {
    store.init()
    const { code } = store.createPairingCode()
    const redeemed = store.redeemPairingCode(code, 'iPhone')
    expect(redeemed?.device.name).toBe('iPhone')
    expect(redeemed?.token).toBeTruthy()
    expect(store.redeemPairingCode(code, 'iPhone')).toBeNull()
  })

  it('新配对码使旧码失效', () => {
    store.init()
    const first = store.createPairingCode()
    const second = store.createPairingCode()
    expect(store.redeemPairingCode(first.code, 'A')).toBeNull()
    expect(store.redeemPairingCode(second.code, 'A')).not.toBeNull()
  })

  it('错误配对码不能兑换', () => {
    store.init()
    store.createPairingCode()
    expect(store.redeemPairingCode('wrong-code-value-xxxxxx', 'A')).toBeNull()
  })

  it('会话校验与撤销', () => {
    store.init()
    const { code } = store.createPairingCode()
    const redeemed = store.redeemPairingCode(code, 'Pixel')
    expect(redeemed).not.toBeNull()
    expect(store.validateSession(redeemed!.token)?.name).toBe('Pixel')
    expect(store.validateSession('bad-token')).toBeNull()
    store.revokeDevice(redeemed!.device.id)
    expect(store.validateSession(redeemed!.token)).toBeNull()
  })

  it('设备上限 5 台，超限挤掉最久未活跃', () => {
    store.init()
    const ids: string[] = []
    for (let i = 0; i < 6; i++) {
      const { code } = store.createPairingCode()
      const redeemed = store.redeemPairingCode(code, `device-${i}`)
      ids.push(redeemed!.device.id)
    }
    const devices = store.listDevices()
    expect(devices).toHaveLength(5)
    expect(devices.map((d) => d.id)).not.toContain(ids[0])
  })

  it('改密码须验旧密码且满足强度，改后旧会话失效', () => {
    const { initialPassword } = store.init()
    const { code } = store.createPairingCode()
    const redeemed = store.redeemPairingCode(code, 'Phone')!
    expect(store.changePassword('wrong-old-password', 'NewStrongPass1')).toBe(false)
    expect(store.changePassword(initialPassword!, 'short')).toBe(false)
    expect(store.changePassword(initialPassword!, 'NewStrongPass1')).toBe(true)
    expect(store.verifyPassword('NewStrongPass1')).toBe(true)
    expect(store.validateSession(redeemed.token)).toBeNull()
  })

  it('开关与警告同意状态持久化，重置密码使旧密码失效', () => {
    const { initialPassword } = store.init()
    store.setEnabled(true)
    store.setKeepAwake(true)
    store.agreeWarning()
    const reopened = new MobilePairingStore(mobileStateFilePath(dir))
    reopened.init()
    expect(reopened.isEnabled()).toBe(true)
    expect(reopened.isKeepAwake()).toBe(true)
    expect(reopened.isWarningAgreed()).toBe(true)
    const fresh = reopened.resetPassword()
    expect(reopened.verifyPassword(initialPassword!)).toBe(false)
    expect(reopened.verifyPassword(fresh)).toBe(true)
  })

  it('新设备会话有效期支持 7 天 / 30 天 / 永久并仅影响后续配对', () => {
    store.init()
    expect(store.getSessionTtl()).toBe('30d')
    const first = store.redeemPairingCode(store.createPairingCode().code, 'first')!
    const firstExpiry = first.device.expiresAt
    expect(firstExpiry).not.toBeNull()
    expect(firstExpiry! - first.device.pairedAt).toBe(30 * 24 * 60 * 60_000)

    store.setSessionTtl('7d')
    const week = store.redeemPairingCode(store.createPairingCode().code, 'week')!
    expect(week.device.expiresAt! - week.device.pairedAt).toBe(
      7 * 24 * 60 * 60_000
    )

    store.setSessionTtl('never')
    const forever = store.redeemPairingCode(
      store.createPairingCode().code,
      'forever'
    )!
    expect(forever.device.expiresAt).toBeNull()
    expect(store.validateSession(forever.token)?.name).toBe('forever')

    // 改设置不影响已配对设备原到期时间
    const firstAfter = store.listDevices().find((d) => d.id === first.device.id)
    expect(firstAfter?.expiresAt).toBe(firstExpiry)
  })

  it('会话有效期设置持久化，过期会话校验失败，兼容历史状态', () => {
    store.init()
    store.setSessionTtl('never')
    const reopened = new MobilePairingStore(mobileStateFilePath(dir))
    reopened.init()
    expect(reopened.getSessionTtl()).toBe('never')

    reopened.setSessionTtl('7d')
    const redeemed = reopened.redeemPairingCode(
      reopened.createPairingCode().code,
      'week'
    )!
    const state = JSON.parse(readFileSync(mobileStateFilePath(dir), 'utf8'))
    state.devices[0].sessionExpiresAt = Date.now() - 1000
    writeFileSync(mobileStateFilePath(dir), JSON.stringify(state), 'utf8')
    const expired = new MobilePairingStore(mobileStateFilePath(dir))
    expired.init()
    expect(expired.validateSession(redeemed.token)).toBeNull()

    // 旧版状态无 sessionTtl 字段时默认 30 天
    delete state.sessionTtl
    writeFileSync(mobileStateFilePath(dir), JSON.stringify(state), 'utf8')
    const legacy = new MobilePairingStore(mobileStateFilePath(dir))
    legacy.init()
    expect(legacy.getSessionTtl()).toBe('30d')
  })

  it('每个设备可单独设置有效期，配对码可独立指定时长', () => {
    store.init()
    const weekCode = store.createPairingCode('7d')
    expect(weekCode.sessionTtl).toBe('7d')
    const week = store.redeemPairingCode(weekCode.code, 'week-device')!
    expect(week.device.sessionTtl).toBe('7d')
    expect(week.device.expiresAt! - week.device.pairedAt).toBe(
      7 * 24 * 60 * 60_000
    )

    const neverCode = store.createPairingCode('never')
    const forever = store.redeemPairingCode(neverCode.code, 'forever-device')!
    expect(forever.device.sessionTtl).toBe('never')
    expect(forever.device.expiresAt).toBeNull()

    const updated = store.setDeviceSessionTtl(week.device.id, '30d')
    expect(updated?.sessionTtl).toBe('30d')
    expect(updated?.expiresAt).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60_000)
    // 只影响目标设备，另一台保持永久
    expect(store.listDevices().find((d) => d.id === forever.device.id)?.sessionTtl).toBe(
      'never'
    )
    expect(store.setDeviceSessionTtl('missing-device', '7d')).toBeNull()
  })

  it('旧设备状态缺少 sessionTtl 时按原到期信息迁移', () => {
    store.init()
    const redeemed = store.redeemPairingCode(store.createPairingCode().code, 'legacy')!
    const state = JSON.parse(readFileSync(mobileStateFilePath(dir), 'utf8'))
    state.devices[0].sessionExpiresAt = state.devices[0].pairedAt + 30 * 24 * 60 * 60_000
    delete state.devices[0].sessionTtl
    writeFileSync(mobileStateFilePath(dir), JSON.stringify(state), 'utf8')
    const reopened = new MobilePairingStore(mobileStateFilePath(dir))
    reopened.init()
    const migrated = reopened.listDevices().find((d) => d.id === redeemed.device.id)
    expect(migrated?.sessionTtl).toBe('30d')
  })

  it('密码强度判定', () => {
    expect(isStrongPassword('short')).toBe(false)
    expect(isStrongPassword('onlylowercasexyz')).toBe(false)
    expect(isStrongPassword('onlylowercase12')).toBe(true)
    expect(isStrongPassword('Abcdefgh9876')).toBe(true)
    expect(isStrongPassword('Abcdefghijk1')).toBe(true)
  })
})