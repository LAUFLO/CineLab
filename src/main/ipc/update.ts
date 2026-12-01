import { handle } from './handle'

import {
  checkForUpdates,
  downloadUpdate,
  getUpdateStatus,
  initUpdateService,
  installUpdate,
  openFallbackDownload
} from '../update/service'

export function registerUpdateIpc(): void {
  initUpdateService()

  handle('update:get-state', () => getUpdateStatus())
  handle('update:check', () => checkForUpdates())
  handle('update:download', () => downloadUpdate())
  handle('update:install', () => {
    installUpdate()
  })
  handle('update:open-fallback', () => openFallbackDownload())
}
