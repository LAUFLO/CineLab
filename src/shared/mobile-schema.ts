export interface MobileDeviceInfo {
  id: string
  name: string
  pairedAt: number
  lastActiveAt: number
}

export interface MobilePairingCodeResult {
  /** 完整配对链接：隧道公网 URL + /auth/connect/<一次性token> */
  url: string
  /** 一次性配对码原文（仅当次弹窗复制链接时使用） */
  code: string
  expiresAt: number
}

export type MobileTunnelState = 'off' | 'creating' | 'connecting' | 'ready' | 'error'

export interface MobileRemoteStatus {
  enabled: boolean
  tunnelState: MobileTunnelState
  tunnelUrl: string | null
  tunnelError: string | null
  keepAwake: boolean
  warningAgreed: boolean
  deviceCount: number
  port: number | null
}

export interface MobilePasswordChangeInput {
  oldPassword: string
  newPassword: string
}
