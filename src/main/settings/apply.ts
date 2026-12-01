import { app, BrowserWindow, session } from 'electron'
import { resolveLanguage } from '@shared/i18n'
import type { Preferences } from '@shared/preferences'
import { currentMainLanguage, setMainLanguage } from '../i18n'
import { installApplicationMenu } from '../menu'
import { rebuildTrayMenu } from '../tray'
import { generationQueue } from '../engine/queue'
import { mcpStatus, startMcpServer, stopMcpServer } from '../mcp/server'

async function applyProxy(preferences: Preferences): Promise<void> {
  const ses = session.defaultSession
  const network = preferences.network

  if (network.proxyMode === 'system') {
    await ses.setProxy({ mode: 'system' })
    return
  }

  if (network.proxyMode === 'manual' && network.proxyUrl.trim()) {
    await ses.setProxy({
      mode: 'fixed_servers',
      proxyRules: network.proxyUrl.trim()
    })
    return
  }

  await ses.setProxy({ mode: 'direct' })
}

export async function applyRuntimePreferences(
  preferences: Preferences
): Promise<void> {
  generationQueue.setConcurrency(preferences.generation.concurrency)

  try {
    if (preferences.mcp.enabled) {
      if (!mcpStatus().running) await startMcpServer()
    } else if (mcpStatus().running) {
      await stopMcpServer()
    }
  } catch (error) {
    console.warn('[settings] failed to apply mcp preferences', error)
  }

  try {
    await applyProxy(preferences)
  } catch (error) {
    console.warn('[settings] failed to apply proxy preferences', error)
  }

  const nextLanguage = resolveLanguage(
    preferences.ui.language,
    app.getLocale(),
    process.env.CINELAB_LANGUAGE
  )
  if (nextLanguage !== currentMainLanguage()) {
    await setMainLanguage(nextLanguage)
    installApplicationMenu()
    rebuildTrayMenu()
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('settings:language-changed', nextLanguage)
      }
    }
  }
}
