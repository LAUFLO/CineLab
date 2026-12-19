import { app, BrowserWindow, nativeTheme, screen, shell } from 'electron'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { isAllowedExternalUrl } from './security/external-url'
import { isAllowedNavigation } from './security/navigation'

function logWindowError(message: string): void {
  try {
    appendFileSync(
      join(app.getPath('userData'), 'window-error.log'),
      `${new Date().toISOString()} ${message}\n`,
      'utf8'
    )
  } catch {
    // diagnostics must never break window creation
  }

  const diagPath = process.env.CINELAB_DIAG_LOG
  if (!diagPath) return

  try {
    appendFileSync(diagPath, `${new Date().toISOString()} [window] ${message}\n`, 'utf8')
  } catch {
    // ignore
  }
}

const closeAllowed = new WeakSet<BrowserWindow>()

/**
 * 打包后图标由 extraResources 放到 resources/ 下；开发环境直接读项目 resources/。
 * Windows 窗口图标用 ico 以获得多尺寸清晰度，通知等跨平台场景用 png。
 */
export function brandIconPath(kind: 'window' | 'notification' = 'window'): string {
  const file =
    kind === 'window' && process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  return app.isPackaged
    ? join(process.resourcesPath, file)
    : join(app.getAppPath(), 'resources', file)
}

export function allowWindowClose(win: BrowserWindow): void {
  closeAllowed.add(win)
  win.close()
}

export function allowAllWindowClose(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    closeAllowed.add(win)
  }
}

/** 窗口底色跟随主题，与启动页 --canvas-bg 对齐，避免浅色启动时先闪深色 */
export function themeWindowBackground(
  theme?: 'light' | 'dark' | 'system'
): string {
  const dark =
    theme === 'dark' ||
    (theme !== 'light' && nativeTheme.shouldUseDarkColors)
  return dark ? '#0a0a0a' : '#f7f7f8'
}

export function createMainWindow(): BrowserWindow {
  const workArea = screen.getPrimaryDisplay().workAreaSize
  const width = Math.min(1440, Math.max(1100, Math.round(workArea.width * 0.86)))
  const height = Math.min(900, Math.max(700, Math.round(workArea.height * 0.86)))

  const win = new BrowserWindow({
    width,
    height,
    minWidth: 1100,
    minHeight: 700,
    center: true,
    show: false,
    autoHideMenuBar: true,
    frame: process.platform === 'darwin',
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const }
      : {}),
    backgroundColor: themeWindowBackground(),
    icon: brandIconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webgl: true,
      // 导演台运镜预览与时间线播放不应因窗口失焦而暂停
      backgroundThrottling: false
    }
  })

  win.on('ready-to-show', () => {
    win.show()
  })

  win.on('close', (event) => {
    if (closeAllowed.has(win) || win.webContents.isLoading()) return
    event.preventDefault()
    win.webContents.send('app:close-requested')
  })

  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    logWindowError(`did-fail-load ${code} ${description} ${url}`)
  })

  win.webContents.on('preload-error', (_event, preloadPath, error) => {
    logWindowError(`preload-error ${preloadPath} ${error.message}`)
  })

  win.webContents.on('render-process-gone', (_event, details) => {
    logWindowError(`render-process-gone ${JSON.stringify(details)}`)
  })

  win.webContents.on('console-message', (_event, level, message) => {
    if (level >= 2) logWindowError(`console-${level} ${message}`)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (
      isAllowedNavigation(
        win.webContents.getURL(),
        url,
        process.env.ELECTRON_RENDERER_URL
      )
    ) {
      return
    }

    event.preventDefault()
    if (isAllowedExternalUrl(url)) void shell.openExternal(url)
  })

  win.webContents.session.setPermissionRequestHandler(
    (_webContents, _permission, callback) => {
      callback(false)
    }
  )

  logWindowError(
    `create window packaged=${String(app.isPackaged)} appPath=${app.getAppPath()} dirname=${__dirname}`
  )

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    const file = join(__dirname, '../renderer/index.html')
    logWindowError(`load-file ${file}`)
    void win.loadFile(file).catch((error) => {
      logWindowError(
        `load-file-error ${error instanceof Error ? error.message : String(error)}`
      )
    })
  }

  return win
}
