import { app, BrowserWindow } from 'electron'
import { registerIpc } from './ipc'
import { initMobileRuntime, shutdownMobileRuntime } from './mobile/runtime'
import { registerAssetProtocol, registerAssetScheme } from './protocol'
import { createMainWindow, allowAllWindowClose } from './window'
import {
  installTray,
  destroyTray,
  registerTrayWindow,
  restoreMainWindow
} from './tray'
import { decideSecondInstanceAction } from './tray/second-instance-action'
import { installApplicationMenu } from './menu'
import { initMainI18n } from './i18n'
import { ensureLibrary } from './library/config'
import { cleanupThumbCache } from './library/thumbs'
import { cleanupStaleCloudUploads } from './storage/s3'
import { ensureMigrated } from './settings/store'
import { reportCapabilityGaps } from './settings/capability-report'
import { getPreferences, getPreferencesSync } from './settings/preferences'
import { applyRuntimePreferences } from './settings/apply'
import { startModelsWatcher, stopModelsWatcher } from './settings/models-watch'
import { startCatalogService } from './catalog/service'
import {
  startLocalAdapterRegistry,
  stopLocalAdapterRegistry
} from './local-adapters/registry'
import { startMcpServer, stopMcpServer } from './mcp/server'
import { log, setupLogging } from './logger'
import { cancelAllStemTasks } from './media/stem-tasks'
import { cancelAllDepthTasks } from './media/depth-tasks'
import { cancelAllVisionTasks } from './media/vision-tasks'
import { shutdownUpdateService } from './update/service'
import { disposeStemCache } from './media/stems'
import { appendFileSync } from 'node:fs'

// 隔离测试实例：避免窗口被遮挡时 Chromium 暂停 requestAnimationFrame，
// 影响运镜播放与逐帧渲染的自动化验证。
if (process.env.CINELAB_DISABLE_THROTTLE === '1') {
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
}

const diagLogPath = process.env.CINELAB_DIAG_LOG

function diagLog(message: string): void {
  if (!diagLogPath) return
  try {
    appendFileSync(
      diagLogPath,
      `${new Date().toISOString()} ${message}\n`,
      'utf8'
    )
  } catch {
    // diagnostics must never affect startup
  }
}

process.on('uncaughtException', (error) => {
  diagLog(
    `uncaughtException ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`
  )
  log.error('uncaughtException', error)
  throw error
})

process.on('unhandledRejection', (reason) => {
  diagLog(
    `unhandledRejection ${reason instanceof Error ? (reason.stack ?? reason.message) : String(reason)}`
  )
  log.error('unhandledRejection', reason)
})

const isolatedUserData = process.env.CINELAB_USER_DATA
if (isolatedUserData) {
  app.setPath('userData', isolatedUserData)
}

// Windows toast 的应用名和图标由 AppUserModelID 对应的开始菜单快捷方式决定。
// 必须与 electron-builder.yml 的 appId 保持一致，否则通知会显示 Electron。
if (process.platform === 'win32') {
  app.setAppUserModelId('com.cinelab.app')
}

if (process.env.CINELAB_USER_DATA) {
  app.setPath('userData', process.env.CINELAB_USER_DATA)
}

setupLogging()

if (!app.isPackaged || process.env.CINELAB_DEBUG_PORT) {
  app.commandLine.appendSwitch(
    'remote-debugging-port',
    process.env.CINELAB_DEBUG_PORT ?? '9222'
  )
}

registerAssetScheme()

const isIsolatedInstance = process.env.CINELAB_ISOLATED === '1'
const allowMultipleInstances =
  isIsolatedInstance ||
  process.env.CINELAB_ALLOW_MULTIPLE === '1' ||
  getPreferencesSync().project.allowMultipleInstances

const hasLock = isIsolatedInstance
  ? true
  : app.requestSingleInstanceLock()

if (!hasLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const action = decideSecondInstanceAction({
      allowMultipleInstances,
      windowCount: BrowserWindow.getAllWindows().length
    })
    if (action === 'create') {
      const win = createMainWindow()
      registerTrayWindow(win)
      win.focus()
      return
    }
    if (action === 'restore') restoreMainWindow()
  })

  app
    .whenReady()
    .then(async () => {
      diagLog('whenReady')
      log.info('app ready')

      let startupPreferences: Awaited<
        ReturnType<typeof getPreferences>
      > | null = null

      try {
        startupPreferences = await getPreferences()
        diagLog('preferences loaded')
      } catch (error) {
        console.warn('[settings] failed to load preferences', error)
        diagLog(`load preferences failed ${String(error)}`)
      }

      await initMainI18n(startupPreferences?.ui.language ?? 'system')
      diagLog('main i18n ready')

      installApplicationMenu()

      try {
        await ensureLibrary()
        diagLog('ensureLibrary done')
      } catch (error) {
        console.warn('[library] failed to initialize global library', error)
        diagLog(`ensureLibrary failed ${String(error)}`)
      }

      try {
        await ensureMigrated()
        diagLog('migrate settings done')
      } catch (error) {
        console.warn('[settings] failed to migrate legacy settings', error)
        diagLog(`migrate settings failed ${String(error)}`)
      }

      void reportCapabilityGaps()

      if (
        startupPreferences &&
        startupPreferences.storage.autoCleanCacheDays > 0
      ) {
        const days = startupPreferences.storage.autoCleanCacheDays
        void cleanupThumbCache(days)
          .then((result) => {
            if (result.removed > 0) {
              diagLog(`thumb cache cleaned files=${result.removed}`)
            }
          })
          .catch((error) => {
            diagLog(`thumb cache cleanup failed ${String(error)}`)
          })
      }

      // 进程异常退出会留下已上传的源视频；超过 24 小时的对象在启动时清理。
      void cleanupStaleCloudUploads(24 * 60 * 60 * 1000)
        .then((result) => {
          if (result.deleted > 0) {
            diagLog(
              `cloud uploads cleaned files=${result.deleted} skipped=${result.skipped}`
            )
          }
        })
        .catch((error) => {
          diagLog(`cloud uploads cleanup failed ${String(error)}`)
        })

      try {
        await startCatalogService()
        diagLog('catalog ready')
      } catch (error) {
        log.warn('catalog service failed to start', error)
      }

      startModelsWatcher()
      void startLocalAdapterRegistry()
      if (startupPreferences?.mcp.enabled !== false) {
        void startMcpServer().catch((error) => {
          log.warn('mcp server failed to start', error)
        })
      }

      registerAssetProtocol()
      diagLog('registerAssetProtocol done')
      registerIpc()
      diagLog('registerIpc done')
      initMobileRuntime()
      diagLog('mobile runtime ready')

      if (startupPreferences) {
        await applyRuntimePreferences(startupPreferences)
        diagLog('runtime preferences applied')
      }

      const mainWindow = createMainWindow()
      if (startupPreferences) {
        mainWindow.webContents.setZoomFactor(startupPreferences.ui.scale / 100)
      }
      diagLog('createMainWindow done')
      installTray(mainWindow)

      app.on('activate', () => {
        restoreMainWindow()
      })
    })
    .catch((error) => {
      diagLog(
        `whenReady rejected ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`
      )
    })

  app.on('before-quit', () => {
    allowAllWindowClose()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('render-process-gone', (_event, webContents, details) => {
    log.error('render-process-gone', {
      url: webContents.getURL(),
      reason: details.reason,
      exitCode: details.exitCode
    })
  })

  app.on('child-process-gone', (_event, details) => {
    log.error('child-process-gone', details)
  })

  app.on('before-quit', () => {
    destroyTray()
    cancelAllStemTasks()
    cancelAllDepthTasks()
    cancelAllVisionTasks()
    void disposeStemCache()
    stopLocalAdapterRegistry()
    void stopMcpServer()
    void shutdownMobileRuntime().catch(() => {})
    stopModelsWatcher()
    shutdownUpdateService()
    log.info('app quitting')
  })
}
