import { app, BrowserWindow } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readRecent } from '../project/manager'
import { requireProjectRoot } from '../agent/session'
import { ffmpegBinary } from '../media/ffmpeg'
import { log } from '../logger'

/**
 * 远程会话在主进程侧的辅助能力：
 * 项目/画布切换（转发给渲染端）、视频封面抽帧。
 * 画布读写与业务操作全部走 RPC 直通，不再需要这里的旧推送桥。
 */
export class MobileBridge {
  constructor(private readonly getWindow: () => BrowserWindow | null) {}

  async listRecentProjects(): Promise<
    Array<{ path: string; name: string; lastOpenedAt: string; canvasCount: number }>
  > {
    try {
      const recents = await readRecent()
      return recents.map((item) => ({
        path: item.path,
        name: item.name,
        lastOpenedAt: item.lastOpenedAt,
        canvasCount: item.canvasCount ?? 0
      }))
    } catch {
      return []
    }
  }

  listCanvases(): string[] {
    try {
      const root = requireProjectRoot()
      const dir = join(root, 'canvases')
      if (!existsSync(dir)) return []
      return readdirSync(dir)
        .filter((name) => name.endsWith('.json'))
        .map((name) => name.slice(0, -'.json'.length))
    } catch {
      return []
    }
  }

  openProject(path: string): boolean {
    const win = this.getWindow()
    if (!win || win.isDestroyed()) return false
    win.webContents.send('mobile:open-project', path)
    return true
  }

  switchCanvas(canvasId: string): boolean {
    const win = this.getWindow()
    if (!win || win.isDestroyed()) return false
    win.webContents.send('mobile:switch-canvas', canvasId)
    return true
  }

  /** 视频封面抽帧：0.5s 处一帧，480px 宽 JPEG */
  spawnThumbnailProcess(filePath: string): ReturnType<typeof spawn> | null {
    try {
      return spawn(
        ffmpegBinary(),
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-ss',
          '0.5',
          '-i',
          filePath,
          '-frames:v',
          '1',
          '-vf',
          'scale=480:-1',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          'pipe:1'
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
      )
    } catch (error) {
      log.warn(`mobile thumbnail spawn failed: ${String(error)}`)
      return null
    }
  }
}

export function mainWindow(): BrowserWindow | null {
  const windows = BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed())
  return windows[0] ?? null
}