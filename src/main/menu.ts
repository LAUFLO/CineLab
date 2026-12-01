import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron'
import { t, translate } from './i18n'

export function installApplicationMenu(): void {
  if (process.platform !== 'darwin') return

  app.setAboutPanelOptions({
    applicationName: t('app.name'),
    applicationVersion: app.getVersion()
  })

  const template: MenuItemConstructorOptions[] = [
    {
      label: t('app.name'),
      submenu: [
        { role: 'about', label: translate('menu', 'app.about') },
        { type: 'separator' },
        { role: 'hide', label: translate('menu', 'app.hide') },
        { role: 'hideOthers', label: translate('menu', 'app.hideOthers') },
        { role: 'unhide', label: translate('menu', 'app.showAll') },
        { type: 'separator' },
        {
          label: translate('menu', 'app.quit'),
          click: () => {
            const win = BrowserWindow.getAllWindows()[0]
            if (!win || win.isDestroyed()) {
              app.quit()
              return
            }
            win.setSkipTaskbar(false)
            win.show()
            win.focus()
            win.webContents.send('app:quit-requested')
          }
        }
      ]
    },
    {
      label: translate('menu', 'edit.title'),
      submenu: [
        { role: 'undo', label: translate('menu', 'edit.undo') },
        { role: 'redo', label: translate('menu', 'edit.redo') },
        { type: 'separator' },
        { role: 'cut', label: translate('menu', 'edit.cut') },
        { role: 'copy', label: translate('menu', 'edit.copy') },
        { role: 'paste', label: translate('menu', 'edit.paste') },
        { role: 'selectAll', label: translate('menu', 'edit.selectAll') }
      ]
    },
    {
      label: translate('menu', 'window.title'),
      submenu: [
        { role: 'minimize', label: translate('menu', 'window.minimize') },
        { role: 'zoom', label: translate('menu', 'window.zoom') },
        { type: 'separator' },
        { role: 'front', label: translate('menu', 'window.front') }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
