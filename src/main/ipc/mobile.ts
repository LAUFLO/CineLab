import { handle } from './handle'
import { AppError } from '@shared/errors'
import { getMobileRuntime } from '../mobile/runtime'
import type {
  MobilePasswordChangeInput,
  MobileSessionTtl
} from '../../shared/mobile-schema'

function isSessionTtl(value: unknown): value is MobileSessionTtl {
  return value === '7d' || value === '30d' || value === 'never'
}

export function registerMobileIpc(): void {
  handle('mobile:get-status', () => getMobileRuntime().getStatus())
  handle('mobile:create-pairing-code', (_event, sessionTtl: unknown) => {
    if (sessionTtl !== undefined && !isSessionTtl(sessionTtl)) {
      throw new AppError('mobile.sessionTtlInvalid')
    }
    return getMobileRuntime().createPairingCode(
      sessionTtl as MobileSessionTtl | undefined
    )
  })
  handle('mobile:list-devices', () => getMobileRuntime().listDevices())
  handle(
    'mobile:revoke-device',
    (_event, deviceId: unknown) => {
      if (typeof deviceId !== 'string' || !deviceId) {
        throw new AppError('mobile.deviceIdInvalid')
      }
      return getMobileRuntime().revokeDevice(deviceId)
    }
  )
  handle(
    'mobile:set-enabled',
    async (_event, enabled: unknown, agreedWarning: unknown) =>
      getMobileRuntime().setEnabled(enabled === true, agreedWarning === true)
  )
  handle(
    'mobile:set-keep-awake',
    (_event, keepAwake: unknown) =>
      getMobileRuntime().setKeepAwake(keepAwake === true)
  )
  handle('mobile:set-session-ttl', (_event, sessionTtl: unknown) => {
    if (!isSessionTtl(sessionTtl)) {
      throw new AppError('mobile.sessionTtlInvalid')
    }
    return getMobileRuntime().setSessionTtl(sessionTtl)
  })
  handle(
    'mobile:set-device-session-ttl',
    (_event, deviceId: unknown, sessionTtl: unknown) => {
      if (typeof deviceId !== 'string' || !deviceId) {
        throw new AppError('mobile.deviceIdInvalid')
      }
      if (!isSessionTtl(sessionTtl)) {
        throw new AppError('mobile.sessionTtlInvalid')
      }
      return getMobileRuntime().setDeviceSessionTtl(deviceId, sessionTtl)
    }
  )
  handle('mobile:agree-warning', () => {
    getMobileRuntime().pairing.agreeWarning()
    return true
  })
  handle('mobile:change-password', (_event, input: unknown) => {
    const value = input as Partial<MobilePasswordChangeInput> | null
    if (
      !value ||
      typeof value.oldPassword !== 'string' ||
      typeof value.newPassword !== 'string'
    ) {
      throw new AppError('mobile.passwordMismatch')
    }
    return getMobileRuntime().changePassword(value.oldPassword, value.newPassword)
  })
  handle('mobile:reset-remote', async () => getMobileRuntime().resetRemote())

  handle('mobile:check-connection-url', async (_event, rawUrl: unknown) => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return { ok: false }
    let base: string
    try {
      const parsed = new URL(rawUrl.trim())
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false }
      }
      base = rawUrl.trim().replace(/\/+$/, '')
    } catch {
      return { ok: false }
    }
    try {
      const response = await fetch(`${base}/api/health`, {
        signal: AbortSignal.timeout(5000),
        redirect: 'follow'
      })
      if (!response.ok) return { ok: false }
      const payload = (await response.json().catch(() => null)) as {
        ok?: unknown
        app?: unknown
      } | null
      return { ok: payload?.ok === true && payload?.app === 'cinelab' }
    } catch {
      return { ok: false }
    }
  })
}