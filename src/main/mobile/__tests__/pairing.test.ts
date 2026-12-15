import { mkdtempSync, rmSync } from 'node:fs'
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

  it('密码强度判定', () => {
    expect(isStrongPassword('short')).toBe(false)
    expect(isStrongPassword('onlylowercasexyz')).toBe(false)
    expect(isStrongPassword('onlylowercase12')).toBe(true)
    expect(isStrongPassword('Abcdefgh9876')).toBe(true)
    expect(isStrongPassword('Abcdefghijk1')).toBe(true)
  })
})