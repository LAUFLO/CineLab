import {
  BrowserWindow,
  Menu,
  Tray,
  app,
  ipcMain,
  nativeImage
} from 'electron'
import { brandIconPath, createMainWindow } from '../window'

let tray: Tray | null = null
let mainWindowRef: BrowserWindow | null = null

function mainWindow(): BrowserWindow | null {
  if (mainWindowRef && !mainWindowRef.isDestroyed()) return mainWindowRef
  return null
}

/** 从托盘恢复主窗口，并交给渲染进程走应用内退出确认。 */
export function requestQuitFromTray(): void {
  const win = mainWindow()
  if (!win) {
    app.quit()
    return
  }
  win.setSkipTaskbar(false)
  win.show()
  win.focus()
  win.webContents.send('app:quit-requested')
}

export function restoreMainWindow(): void {
  let win = mainWindow()
  if (!win) {
    win = createMainWindow()
    mainWindowRef = win
  }
  if (win.isMinimized()) win.restore()
  win.setSkipTaskbar(false)
  win.show()
  win.focus()
}

function buildTrayMenu(): Menu {
  return Menu.buildFromTemplate([
    {
      label: '显示主窗口',
      click: () => restoreMainWindow()
    },
    { type: 'separator' },
    {
      label: '退出 CineLab',
      click: () => requestQuitFromTray()
    }
  ])
}

/** 创建托盘图标（复用品牌 logo）；左键恢复窗口，右键使用系统原生菜单。 */
export function installTray(window: BrowserWindow): void {
  mainWindowRef = window
  if (tray) return
  const source = nativeImage.createFromPath(brandIconPath('window'))
  const icon =
    process.platform === 'darwin'
      ? source.resize({ width: 16, height: 16 })
      : source
  if (process.platform === 'darwin') icon.setTemplateImage(true)
  tray = new Tray(icon)
  tray.setToolTip('CineLab')
  tray.on('click', restoreMainWindow)
  tray.on('double-click', restoreMainWindow)

  const menu = buildTrayMenu()
  if (process.platform === 'darwin') {
    tray.on('right-click', () => tray?.popUpContextMenu(menu))
  } else {
    tray.setContextMenu(menu)
  }

  ipcMain.on('app:tray-restore', restoreMainWindow)
  ipcMain.on('app:tray-quit', requestQuitFromTray)
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
  mainWindowRef = null
}
