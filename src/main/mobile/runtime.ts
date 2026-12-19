import { app, BrowserWindow, powerSaveBlocker } from 'electron'
import { join } from 'node:path'
import { log } from '../logger'
import { AppError } from '../../shared/errors'
import type {
  MobilePairingCodeResult,
  MobileRemoteStatus,
  MobileSessionTtl,
  MobileTunnelState
} from '../../shared/mobile-schema'
import { MobilePairingStore, mobileStateFilePath, isStrongPassword } from './pairing'
import { MobileBridge, mainWindow } from './bridge'
import { MobileServer } from './server'
import { MobileTunnel } from './tunnel'
import { installEventTap } from './event-tap'

const STATUS_CHANNEL = 'mobile:status-changed'

export class MobileRuntime {
  readonly pairing: MobilePairingStore
  readonly bridge: MobileBridge
  readonly server: MobileServer
  readonly tunnel: MobileTunnel

  private tunnelState: MobileTunnelState = 'off'
  private tunnelUrl: string | null = null
  private tunnelError: string | null = null
  private awakeBlockerId: number | null = null
  private pendingInitialPassword: string | null = null
  private starting: Promise<void> | null = null

  constructor(userDataDir: string) {
    this.pairing = new MobilePairingStore(mobileStateFilePath(userDataDir))
    this.bridge = new MobileBridge(mainWindow)
    this.server = new MobileServer({
      pairing: this.pairing,
      bridge: this.bridge,
      staticDir: join(app.getAppPath(), 'out', 'mobile-web')
    })
    this.tunnel = new MobileTunnel(userDataDir, {
      onState: (state, url, error) => {
        this.tunnelState = state
        this.tunnelUrl = url
        this.tunnelError = error
        this.pushStatus()
      }
    })
  }

  init(): void {
    try {
      const { initialPassword } = this.pairing.init()
      this.pendingInitialPassword = initialPassword
      installEventTap((channel, args) => {
        this.server.broadcast({ type: 'rpc-event', channel, args })
      })
      this.pairing.onPaired = (device) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) win.webContents.send('mobile:paired', device)
        }
        this.pushStatus()
      }
      if (this.pairing.isEnabled()) {
        void this.startRemote().catch((error) => {
          log.warn(`mobile remote auto-start failed: ${String(error)}`)
        })
      }
    } catch (error) {
      log.warn(`mobile runtime init failed: ${String(error)}`)
    }
  }

  getStatus(): MobileRemoteStatus & { initialPassword: string | null } {
    const initialPassword = this.pendingInitialPassword
    this.pendingInitialPassword = null
    return {
      enabled: this.pairing.isEnabled(),
      tunnelState: this.tunnelState,
      tunnelUrl: this.tunnelUrl,
      tunnelError: this.tunnelError,
      keepAwake: this.pairing.isKeepAwake(),
      warningAgreed: this.pairing.isWarningAgreed(),
      deviceCount: this.pairing.listDevices().length,
      sessionTtl: this.pairing.getSessionTtl(),
      port: this.server.port,
      initialPassword
    }
  }

  async setEnabled(enabled: boolean, agreedWarning = false): Promise<MobileRemoteStatus> {
    if (enabled && !this.pairing.isWarningAgreed() && !agreedWarning) {
      throw new AppError('mobile.warningRequired')
    }
    if (agreedWarning) this.pairing.agreeWarning()
    this.pairing.setEnabled(enabled)
    if (enabled) {
      await this.startRemote()
    } else {
      await this.stopRemote()
    }
    this.pushStatus()
    return this.getStatus()
  }

  private async startRemote(): Promise<void> {
    if (this.server.running) return
    if (this.starting) return this.starting
    this.starting = (async () => {
      const port = await this.server.start()
      this.tunnelState = 'creating'
      this.pushStatus()
      try {
        await this.tunnel.start(port)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        log.warn(`mobile tunnel failed: ${message}`)
      }
      this.applyKeepAwake()
    })()
    try {
      await this.starting
    } finally {
      this.starting = null
    }
  }

  private async stopRemote(): Promise<void> {
    this.stopKeepAwake()
    await this.tunnel.stop()
    await this.server.stop()
    this.tunnelState = 'off'
    this.tunnelUrl = null
    this.tunnelError = null
  }

  async shutdown(): Promise<void> {
    await this.stopRemote()
  }

  private applyKeepAwake(): void {
    const want = this.pairing.isEnabled() && this.pairing.isKeepAwake()
    if (want && this.awakeBlockerId === null) {
      this.awakeBlockerId = powerSaveBlocker.start('prevent-display-sleep')
    } else if (!want && this.awakeBlockerId !== null) {
      this.stopKeepAwake()
    }
  }

  private stopKeepAwake(): void {
    if (this.awakeBlockerId !== null) {
      try {
        powerSaveBlocker.stop(this.awakeBlockerId)
      } catch {
        // 已停止
      }
      this.awakeBlockerId = null
    }
  }

  setKeepAwake(keepAwake: boolean): MobileRemoteStatus {
    this.pairing.setKeepAwake(keepAwake)
    this.applyKeepAwake()
    this.pushStatus()
    return this.getStatus()
  }

  setSessionTtl(sessionTtl: MobileSessionTtl): MobileRemoteStatus {
    this.pairing.setSessionTtl(sessionTtl)
    this.pushStatus()
    return this.getStatus()
  }

  createPairingCode(sessionTtl?: MobileSessionTtl): MobilePairingCodeResult {
    if (!this.pairing.isEnabled() || !this.tunnelUrl) {
      throw new AppError('mobile.tunnelNotReady')
    }
    const { code, expiresAt, sessionTtl: resolvedTtl } =
      this.pairing.createPairingCode(sessionTtl)
    return {
      url: `${this.tunnelUrl.replace(/\/$/, '')}/auth/connect/${encodeURIComponent(code)}`,
      code,
      expiresAt,
      sessionTtl: resolvedTtl
    }
  }

  listDevices() {
    return this.pairing.listDevices()
  }

  revokeDevice(deviceId: string): boolean {
    const revoked = this.pairing.revokeDevice(deviceId)
    if (revoked) this.server.disconnectDevice(deviceId)
    return revoked
  }

  setDeviceSessionTtl(deviceId: string, sessionTtl: MobileSessionTtl) {
    return this.pairing.setDeviceSessionTtl(deviceId, sessionTtl)
  }

  changePassword(oldPassword: string, newPassword: string): boolean {
    if (!isStrongPassword(newPassword)) {
      throw new AppError('mobile.passwordWeak')
    }
    const changed = this.pairing.changePassword(oldPassword, newPassword)
    if (!changed) throw new AppError('mobile.passwordMismatch')
    return true
  }

  /** 忘记密码/重置通道：新密码 + 清设备会话 + 重建隧道 */
  async resetRemote(): Promise<{ newPassword: string }> {
    const wasEnabled = this.pairing.isEnabled()
    await this.stopRemote()
    const newPassword = this.pairing.resetPassword()
    await this.tunnel.reset()
    if (wasEnabled) {
      this.pairing.setEnabled(true)
      await this.startRemote()
    }
    this.pushStatus()
    return { newPassword }
  }

  private pushStatus(): void {
    const status = this.getStatus()
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send(STATUS_CHANNEL, status)
    }
  }
}

let runtime: MobileRuntime | null = null

export function initMobileRuntime(): MobileRuntime {
  if (!runtime) {
    runtime = new MobileRuntime(app.getPath('userData'))
  }
  runtime.init()
  return runtime
}

export async function shutdownMobileRuntime(): Promise<void> {
  if (runtime) await runtime.shutdown()
}

export function getMobileRuntime(): MobileRuntime {
  if (!runtime) throw new AppError('mobile.runtimeNotReady')
  return runtime
}