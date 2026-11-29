import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { promises as fs } from 'node:fs'
import { extname } from 'node:path'
import type {
  AddToLibraryInput,
  SaveAssetInput,
  TemplateInput
} from '@shared/library-schema'
import type { StyleSaveInput } from '@shared/style-schema'
import {
  defaultLibraryRoot,
  getLibraryRoot,
  resetLibraryRoot,
  setLibraryRoot
} from '../library/config'
import {
  cancelMigration,
  migrateLibraryRoot,
  migrateLibraryRootToDefault
} from '../library/migrate-root'
import {
  addAsset,
  createFolder,
  deleteAsset,
  deleteFolder,
  importFiles,
  listAllAssets,
  listAssets,
  listCharacters,
  listTree,
  moveAsset,
  renameAsset,
  renameFolder,
  revealPath
} from '../library/store'
import {
  deleteTemplate,
  listTemplates,
  saveTemplate
} from '../library/templates'
import { setAssetTags } from '../library/tags'
import { clearThumbCache, getThumbCacheInfo } from '../library/thumbs'
import { deleteStyle, listStyles, saveStyle } from '../library/styles'

const ASSET_FILTERS = [
  {
    name: '素材',
    extensions: [
      'png',
      'jpg',
      'jpeg',
      'webp',
      'gif',
      'bmp',
      'mp4',
      'webm',
      'mov',
      'mkv',
      'mp3',
      'wav',
      'm4a',
      'ogg',
      'flac'
    ]
  }
]

async function rootInfo(): Promise<{ root: string; isDefault: boolean }> {
  const root = await getLibraryRoot()
  return { root, isDefault: root === defaultLibraryRoot() }
}

function windowFromEvent(event: Electron.IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

export function registerLibraryIpc(): void {
  ipcMain.handle('library:root', () => rootInfo())

  ipcMain.handle('library:choose-root', async (event) => {
    const current = await getLibraryRoot()
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: '选择全局资产库文件夹',
      defaultPath: current,
      properties: ['openDirectory', 'createDirectory']
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return null

    const next = await setLibraryRoot(result.filePaths[0])
    return { root: next, isDefault: next === defaultLibraryRoot() }
  })

  ipcMain.handle('library:pick-root', async (event) => {
    const current = await getLibraryRoot()
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: '选择全局资产库文件夹',
      defaultPath: current,
      properties: ['openDirectory', 'createDirectory']
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('library:set-root', async (_event, path: string) => {
    const next = await setLibraryRoot(path)
    return { root: next, isDefault: next === defaultLibraryRoot() }
  })

  ipcMain.handle('library:migrate-root', async (event, target: string) => {
    return migrateLibraryRoot(target, (progress) => {
      event.sender.send('library:migrate-progress', progress)
    })
  })

  ipcMain.handle('library:migrate-default', async (event) => {
    return migrateLibraryRootToDefault((progress) => {
      event.sender.send('library:migrate-progress', progress)
    })
  })

  ipcMain.handle('library:migrate-cancel', () => {
    cancelMigration()
  })

  ipcMain.handle('library:reset-root', async () => {
    const next = await resetLibraryRoot()
    return { root: next, isDefault: next === defaultLibraryRoot() }
  })

  ipcMain.handle('library:reveal-root', async () => {
    const root = await getLibraryRoot()
    await shell.openPath(root)
  })

  ipcMain.handle('library:tree', () => listTree())
  ipcMain.handle('library:list-assets', (_event, folder: string) =>
    listAssets(folder)  )

  ipcMain.handle('library:list-all-assets', () => listAllAssets())

  ipcMain.handle(
    'library:save-assets',
    async (_event, inputs: SaveAssetInput[], folder?: string) => {
      const target = folder ?? '场景'
      const saved = []

      for (const input of inputs) {
        saved.push(
          await addAsset({
            sourcePath: input.path,
            scope: input.scope ?? 'project',
            folder: target,
            name: input.name ?? '素材'
          })
        )
      }

      return saved
    }
  )

  ipcMain.handle('library:create-folder', (_event, parent: string, name: string) =>
    createFolder(parent, name)
  )

  ipcMain.handle('library:rename-folder', (_event, path: string, name: string) =>
    renameFolder(path, name)
  )

  ipcMain.handle('library:delete-folder', (_event, path: string) =>
    deleteFolder(path)
  )

  ipcMain.handle('library:import-assets', async (event, folder: string) => {
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: '导入素材到资产库',
      properties: ['openFile', 'multiSelections'],
      filters: ASSET_FILTERS
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return []
    return importFiles(folder, result.filePaths)
  })

  ipcMain.handle('library:add-asset', (_event, input: AddToLibraryInput) =>
    addAsset(input)
  )

  ipcMain.handle('library:rename-asset', (_event, path: string, name: string) =>
    renameAsset(path, name)
  )

  ipcMain.handle('library:move-asset', (_event, path: string, folder: string) =>
    moveAsset(path, folder)
  )

  ipcMain.handle('library:delete-asset', (_event, path: string) =>
    deleteAsset(path)
  )

  ipcMain.handle(
    'library:set-asset-tags',
    (_event, path: string, tags: string[]) => setAssetTags(path, tags)
  )

  ipcMain.handle('library:reveal', (_event, path: string) => revealPath(path))

  ipcMain.handle('library:list-characters', () => listCharacters())
  ipcMain.handle('library:list-styles', () => listStyles())
  ipcMain.handle('library:save-style', (_event, input: StyleSaveInput) =>
    saveStyle(input)
  )
  ipcMain.handle('library:delete-style', (_event, id: string) =>
    deleteStyle(id)
  )
  ipcMain.handle('library:pick-style-cover', async (event) => {
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: '选择风格封面',
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return null

    const filePath = result.filePaths[0]
    const data = await fs.readFile(filePath)
    const extension = extname(filePath).toLowerCase()
    const mime =
      extension === '.png'
        ? 'image/png'
        : extension === '.webp'
          ? 'image/webp'
          : extension === '.gif'
            ? 'image/gif'
            : extension === '.bmp'
              ? 'image/bmp'
              : 'image/jpeg'

    return {
      path: filePath,
      dataUrl: `data:${mime};base64,${data.toString('base64')}`
    }
  })
  ipcMain.handle('library:pick-image-data-url', async (event) => {
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: '选择替换参考图',
      properties: ['openFile'],
      filters: [
        {
          name: '图片',
          extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']
        }
      ]
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return null

    const filePath = result.filePaths[0]
    const data = await fs.readFile(filePath)
    const extension = extname(filePath).toLowerCase()
    const mime =
      extension === '.png'
        ? 'image/png'
        : extension === '.webp'
          ? 'image/webp'
          : extension === '.gif'
            ? 'image/gif'
            : extension === '.bmp'
              ? 'image/bmp'
              : 'image/jpeg'

    return {
      path: filePath,
      dataUrl: `data:${mime};base64,${data.toString('base64')}`
    }
  })

  ipcMain.handle('library:list-templates', () => listTemplates())

  ipcMain.handle('library:save-template', (_event, input: TemplateInput) =>
    saveTemplate(input)
  )

  ipcMain.handle('library:delete-template', (_event, id: string) =>
    deleteTemplate(id)
  )

  ipcMain.handle('library:thumb-cache-info', () => getThumbCacheInfo())
  ipcMain.handle('library:clear-thumb-cache', () => clearThumbCache())
}
