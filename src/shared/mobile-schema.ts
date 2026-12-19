export type MobileSessionTtl = '7d' | '30d' | 'never'

export interface MobileDeviceInfo {
  id: string
  name: string
  pairedAt: number
  lastActiveAt: number
  /** 会话到期时间；null 表示永久有效，<= 0 表示已失效 */
  expiresAt: number | null
  /** 该设备独立设置的会话有效期 */
  sessionTtl: MobileSessionTtl
}

export interface MobilePairingCodeResult {
  /** 完整配对链接：隧道公网 URL + /auth/connect/<一次性token> */
  url: string
  /** 一次性配对码原文（仅当次弹窗复制链接时使用） */
  code: string
  expiresAt: number
  /** 本次配对生成设备使用的会话有效期 */
  sessionTtl: MobileSessionTtl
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
  /** 新配对设备的会话有效期（仅影响之后新配对设备） */
  sessionTtl: MobileSessionTtl
  port: number | null
}

export interface MobilePasswordChangeInput {
  oldPassword: string
  newPassword: string
}
