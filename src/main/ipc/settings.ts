import { currentMainLanguage } from '../i18n'
import { dialogText } from './dialog'
import { handle } from './handle'
import { app, BrowserWindow, clipboard, dialog, shell } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type {
  ConnectionTestInput,
  ProviderInput
} from '@shared/provider-schema'
import {
  normalizePreferences,
  type Preferences
} from '@shared/preferences'
import {
  deleteProvider,
  fetchModels,
  getOperationBindings,
  listProviders,
  saveOperationBindings,
  saveProvider,
  testConnection
} from '../settings/store'
import {
  getPreferences,
  resetPreferences,
  savePreferences
} from '../settings/preferences'
import { applyRuntimePreferences } from '../settings/apply'
import type { OperationBindings } from '@shared/operation-schema'
import {
  applyPendingModels,
  discardPendingModels,
  ensureModelsFile,
  loadPendingModels,
  modelsConfigStatus
} from '../settings/models-config'
import { readModelSkill } from '../settings/model-skill'
import { currentCatalogSnapshot } from '@shared/catalog/runtime'

export function registerSettingsIpc(): void {
  handle('catalog:get', () => currentCatalogSnapshot())
  handle('settings:list-providers', () => listProviders())
  handle('settings:save-provider', (_event, input: ProviderInput) =>
    saveProvider(input)
  )
  handle('settings:delete-provider', (_event, id: string) =>
    deleteProvider(id)
  )
  handle('settings:test-connection', (_event, input: ConnectionTestInput) =>
    testConnection(input)
  )
  handle('settings:fetch-models', (_event, input: ConnectionTestInput) =>
    fetchModels(input)
  )
  handle('settings:models-config', () => modelsConfigStatus())
  handle('settings:pending-models', () => loadPendingModels())
  handle('settings:apply-pending-models', () => applyPendingModels())
  handle('settings:discard-pending-models', () => discardPendingModels())
  handle('settings:operation-bindings', () => getOperationBindings())
  handle(
    'settings:save-operation-bindings',
    (_event, bindings: OperationBindings) => saveOperationBindings(bindings)
  )
  handle('settings:open-models-file', async () => {
    const file = await ensureModelsFile()
    await shell.openPath(file)
    return file
  })
  handle('settings:copy-text', (_event, text: string) => {
    clipboard.writeText(String(text ?? ''))
  })
  handle('settings:download-model-skill', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: dialogText('saveModelSkill'),
      defaultPath: join(app.getPath('documents'), 'SKILL.md'),
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    }
    const result = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)

    if (result.canceled || !result.filePath) return { canceled: true }

    const content = await readModelSkill()
    await fs.writeFile(result.filePath, content, 'utf8')
    return { path: result.filePath }
  })
  handle('settings:get-preferences', () => getPreferences())
  handle('settings:resolved-language', () => currentMainLanguage())
  handle(
    'settings:save-preferences',
    async (_event, input: Preferences) => {
      const next = await savePreferences(input)
      await applyRuntimePreferences(next)
      return next
    }
  )
  handle('settings:reset-preferences', async () => {
    const next = await resetPreferences()
    await applyRuntimePreferences(next)
    return next
  })
  handle('settings:export-preferences', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: dialogText('exportPreferences'),
      defaultPath: join(app.getPath('documents'), 'cinelab-preferences.json'),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    }
    const result = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)

    if (result.canceled || !result.filePath) return { canceled: true }

    const preferences = await getPreferences()
    await fs.writeFile(
      result.filePath,
      `${JSON.stringify(preferences, null, 2)}\n`,
      'utf8'
    )
    return { path: result.filePath }
  })
  handle('settings:import-preferences', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: dialogText('importPreferences'),
      properties: ['openFile' as const],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return null

    const raw = JSON.parse(await fs.readFile(result.filePaths[0], 'utf8')) as unknown
    const next = await savePreferences(normalizePreferences(raw))
    await applyRuntimePreferences(next)
    return next
  })
  handle('settings:choose-project-dir', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: dialogText('chooseProjectDir'),
      properties: ['openDirectory' as const, 'createDirectory' as const]
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })
  handle('settings:open-data-dir', async () => {
    await shell.openPath(app.getPath('userData'))
  })
}
