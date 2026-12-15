import { handle } from './handle'
import { AppError } from '@shared/errors'
import { getMobileRuntime } from '../mobile/runtime'
import type { MobilePasswordChangeInput } from '../../shared/mobile-schema'

export function registerMobileIpc(): void {
  handle('mobile:get-status', () => getMobileRuntime().getStatus())
  handle('mobile:create-pairing-code', () =>
    getMobileRuntime().createPairingCode()
  )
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
}