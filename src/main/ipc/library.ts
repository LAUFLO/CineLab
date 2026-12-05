import { SCENE_FOLDER } from '@shared/library-schema'
import { dialogText } from './dialog'
import { handle } from './handle'
import { BrowserWindow, dialog, shell } from 'electron'
import { promises as fs } from 'node:fs'
import { extname } from 'node:path'
import type {
  AddToLibraryInput,
  SaveAssetInput,
  TemplateInput
} from '@shared/library-schema'
import type { StyleSaveInput } from '@shared/style-schema'
import type { PoseSaveInput, PoseRef } from '@shared/pose-schema'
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
import {
  checkPoseRefs,
  deletePose,
  deletePoseCategory,
  listPoseCategories,
  listPoses,
  renamePoseCategory,
  savePose,
  savePoseCategory
} from '../library/poses'

export const ASSET_FILTERS = [
  {
    name: dialogText('filters.asset'),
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
  handle('library:root', () => rootInfo())

  handle('library:choose-root', async (event) => {
    const current = await getLibraryRoot()
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: dialogText('chooseGlobalLibrary'),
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

  handle('library:pick-root', async (event) => {
    const current = await getLibraryRoot()
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: dialogText('chooseGlobalLibrary'),
      defaultPath: current,
      properties: ['openDirectory', 'createDirectory']
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  handle('library:set-root', async (_event, path: string) => {
    const next = await setLibraryRoot(path)
    return { root: next, isDefault: next === defaultLibraryRoot() }
  })

  handle('library:migrate-root', async (event, target: string) => {
    return migrateLibraryRoot(target, (progress) => {
      event.sender.send('library:migrate-progress', progress)
    })
  })

  handle('library:migrate-default', async (event) => {
    return migrateLibraryRootToDefault((progress) => {
      event.sender.send('library:migrate-progress', progress)
    })
  })

  handle('library:migrate-cancel', () => {
    cancelMigration()
  })

  handle('library:reset-root', async () => {
    const next = await resetLibraryRoot()
    return { root: next, isDefault: next === defaultLibraryRoot() }
  })

  handle('library:reveal-root', async () => {
    const root = await getLibraryRoot()
    await shell.openPath(root)
  })

  handle('library:tree', () => listTree())
  handle('library:list-assets', (_event, folder: string) =>
    listAssets(folder)  )

  handle('library:list-all-assets', () => listAllAssets())

  handle(
    'library:save-assets',
    async (_event, inputs: SaveAssetInput[], folder?: string) => {
      const target = folder ?? SCENE_FOLDER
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

  handle('library:create-folder', (_event, parent: string, name: string) =>
    createFolder(parent, name)
  )

  handle('library:rename-folder', (_event, path: string, name: string) =>
    renameFolder(path, name)
  )

  handle('library:delete-folder', (_event, path: string) =>
    deleteFolder(path)
  )

  handle('library:import-assets', async (event, folder: string) => {
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: dialogText('importAssets'),
      properties: ['openFile', 'multiSelections'],
      filters: ASSET_FILTERS
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return []
    return importFiles(folder, result.filePaths)
  })

  handle('library:add-asset', (_event, input: AddToLibraryInput) =>
    addAsset(input)
  )

  handle('library:rename-asset', (_event, path: string, name: string) =>
    renameAsset(path, name)
  )

  handle('library:move-asset', (_event, path: string, folder: string) =>
    moveAsset(path, folder)
  )

  handle('library:delete-asset', (_event, path: string) =>
    deleteAsset(path)
  )

  handle(
    'library:set-asset-tags',
    (_event, path: string, tags: string[]) => setAssetTags(path, tags)
  )

  handle('library:reveal', (_event, path: string) => revealPath(path))

  handle('library:list-characters', () => listCharacters())
  handle('library:list-styles', () => listStyles())
  handle('library:save-style', (_event, input: StyleSaveInput) =>
    saveStyle(input)
  )
  handle('library:delete-style', (_event, id: string) =>
    deleteStyle(id)
  )
  handle('library:pick-style-cover', async (event) => {
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: dialogText('chooseStyleCover'),
      properties: ['openFile'],
      filters: [{ name: dialogText('filters.image'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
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
  handle('library:list-poses', () => listPoses())
  handle('library:save-pose', (_event, input: PoseSaveInput) =>
    savePose(input)
  )
  handle('library:delete-pose', (_event, id: string) => deletePose(id))
  handle('library:list-pose-categories', () => listPoseCategories())
  handle('library:save-pose-category', (_event, name: string) =>
    savePoseCategory(name)
  )
  handle(
    'library:rename-pose-category',
    (_event, oldName: string, newName: string) =>
      renamePoseCategory(oldName, newName)
  )
  handle('library:delete-pose-category', (_event, name: string) =>
    deletePoseCategory(name)
  )
  handle('library:check-pose-refs', (_event, refs: PoseRef[]) =>
    checkPoseRefs(refs)
  )
  handle('library:pick-pose-image', async (event) => {
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: dialogText('choosePoseImage'),
      properties: ['openFile'],
      filters: [{ name: dialogText('filters.image'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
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
          : 'image/jpeg'

    return {
      path: filePath,
      dataUrl: `data:${mime};base64,${data.toString('base64')}`
    }
  })
  handle('library:pick-image-data-url', async (event) => {
    const win = windowFromEvent(event)
    const options: Electron.OpenDialogOptions = {
      title: dialogText('chooseReferenceImage'),
      properties: ['openFile'],
      filters: [
        {
          name: dialogText('filters.image'),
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

  handle('library:list-templates', () => listTemplates())

  handle('library:save-template', (_event, input: TemplateInput) =>
    saveTemplate(input)
  )

  handle('library:delete-template', (_event, id: string) =>
    deleteTemplate(id)
  )

  handle('library:thumb-cache-info', () => getThumbCacheInfo())
  handle('library:clear-thumb-cache', () => clearThumbCache())
}
