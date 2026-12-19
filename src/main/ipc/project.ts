import { dialogText } from './dialog'
import { AppError } from '@shared/errors'
import { translate } from '../i18n'
import { handle } from './handle'
import type { CanvasChangedPayload } from '@shared/project-schema'
import {
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  type OpenDialogOptions,
  type SaveDialogOptions
} from 'electron'
import { promises as fs } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import type { CanvasData } from '@shared/project-schema'
import type {
  AnnotationsChangedPayload,
  LocalAnnotationsFile
} from '@shared/annotation-schema'
import type { ProjectTemplateId } from '@shared/project-templates'
import { ingestAssetFile } from '../assets/ingest'
import { ASSET_FILTERS } from './library'
import {
  bootstrapOnce,
  createCanvas,
  createProject,
  defaultProjectsDir,
  closeProject,
  deleteCanvas,
  deleteProject,
  getCurrentProjectRoot,
  openProject,
  readProjectCover,
  listProjectCoverCandidates,
  readRecent,
  readLocalAnnotations,
  writeLocalAnnotations,
  removeProjectCover,
  renameCanvas,
  renameProject,
  readCanvasSnapshot,
  saveCanvas,
  saveCanvasCopy,
  switchCanvas,
  writeProjectCover,
  writeProjectCoverFromAsset
} from '../project/manager'
import { clearActiveRemote } from '../team/active'
import { disconnectRealtime } from '../team/realtime'

export function registerProjectIpc(): void {
  handle('project:bootstrap', async () => {
    const snapshot = await bootstrapOnce()
    disconnectRealtime()
    clearActiveRemote()
    return snapshot
  })

  handle(
    'project:create',
    async (_event, name: string, parentDir?: string, templateId?: ProjectTemplateId) => {
      const snapshot = await createProject(name, parentDir, templateId)
      clearActiveRemote()
      return snapshot
    }
  )

  handle('project:open', async (_event, path: string) => {
    const snapshot = await openProject(path)
    disconnectRealtime()
    clearActiveRemote()
    return snapshot
  })

  handle(
    'project:save-canvas',
    async (event, path: string, canvas: CanvasData, baseHash?: string) => {
      const result = await saveCanvas(path, canvas, baseHash)
      const payload: CanvasChangedPayload = {
        path,
        canvasId: canvas.id,
        ...(result.hash ? { hash: result.hash } : {}),
        at: Date.now(),
        ...((event as unknown as { __cinelabDeviceId?: string }).__cinelabDeviceId
          ? {
              sourceDeviceId: (event as unknown as { __cinelabDeviceId?: string })
                .__cinelabDeviceId
            }
          : {})
      }
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send('project:canvas-changed', payload)
      }
      return result
    }
  )

  handle(
    'project:read-canvas',
    (_event, path: string, canvasId: string) =>
      readCanvasSnapshot(path, canvasId)
  )

  handle('project:save-canvas-copy', (_event, path: string, canvas: CanvasData) =>
    saveCanvasCopy(path, canvas)
  )

  handle('project:import-assets', async (event) => {
    const projectRoot = getCurrentProjectRoot()
    if (!projectRoot) throw new AppError('project.notOpen')

    const options: OpenDialogOptions = {
      title: dialogText('importAssets'),
      properties: ['openFile', 'multiSelections'],
      filters: [
        ...ASSET_FILTERS,
        {
          name: dialogText('filters.model3d'),
          extensions: ['glb', 'gltf', 'obj']
        }
      ]
    }
    const win = BrowserWindow.fromWebContents(event.sender)
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return []

    const imported = []
    for (const sourcePath of result.filePaths) {
      const asset = await ingestAssetFile({
        projectPath: projectRoot,
        sourcePath,
        model: '本地上传'
      })
      imported.push({
        asset,
        name: basename(sourcePath, extname(sourcePath))
      })
    }
    return imported
  })

  handle('project:recent', () => readRecent())

  handle('project:cover-read', (_event, path: string) =>
    readProjectCover(path)
  )

  handle('project:cover-candidates', (_event, path: string) =>
    listProjectCoverCandidates(path)
  )

  handle(
    'project:cover-set-local',
    async (event, path: string, filePath?: string) => {
      // 移动 Web 适配层先在浏览器选图并上传为临时文件，再带绝对路径写入封面
      if (typeof filePath === 'string' && filePath.trim()) {
        try {
          await writeProjectCover(path, await fs.readFile(filePath))
        } finally {
          await fs.unlink(filePath).catch(() => undefined)
        }
        return { ok: true }
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const options: OpenDialogOptions = {
        title: dialogText('chooseProjectCover'),
        properties: ['openFile'],
        filters: [
          { name: dialogText('filters.image'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }
        ]
      }
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)

      if (result.canceled || result.filePaths.length === 0) {
        return { ok: false, canceled: true }
      }

      await writeProjectCover(path, await fs.readFile(result.filePaths[0]))
      return { ok: true }
    }
  )

  handle(
    'project:cover-set-asset',
    async (_event, path: string, assetPath: string) => {
      await writeProjectCoverFromAsset(path, assetPath)
      return { ok: true }
    }
  )

  handle('project:cover-remove', (_event, path: string) =>
    removeProjectCover(path)
  )



  handle('project:pick-create', async (event, templateId?: ProjectTemplateId) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: SaveDialogOptions = {
      title: dialogText('createProject'),
      defaultPath: join(
        await defaultProjectsDir(),
        `${translate('common', 'project.untitled')}.cinelab`
      ),
      buttonLabel: '创建',
      filters: [{ name: dialogText('filters.cinelabProject'), extensions: ['cinelab'] }]
    }

    const result = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)

    if (result.canceled || !result.filePath) return null

    const name = basename(result.filePath).replace(/\.cinelab$/i, '')
    const snapshot = await createProject(name, dirname(result.filePath), templateId)
    clearActiveRemote()
    return snapshot
  })

  handle('project:pick-open', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: OpenDialogOptions = {
      title: dialogText('openProject'),
      defaultPath: await defaultProjectsDir(),
      properties: ['openDirectory']
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) return null
    const snapshot = await openProject(result.filePaths[0])
    clearActiveRemote()
    return snapshot
  })

  handle('project:reveal', async (_event, path: string) => {
    await shell.openPath(path)
  })

  handle('project:rename', (_event, path: string, name: string) =>
    renameProject(path, name)
  )

  handle('project:create-canvas', (_event, path: string, name?: string) =>
    createCanvas(path, name)
  )

  handle(
    'project:switch-canvas',
    (_event, path: string, canvasId: string) => switchCanvas(path, canvasId)
  )

  handle(
    'project:rename-canvas',
    (_event, path: string, canvasId: string, name: string) =>
      renameCanvas(path, canvasId, name)
  )

  handle(
    'project:delete-canvas',
    (_event, path: string, canvasId: string) => deleteCanvas(path, canvasId)
  )

  handle('project:delete', async () => {
    const root = getCurrentProjectRoot()
    if (!root) throw new AppError('project.notOpen')
    await deleteProject(root)
    return true
  })

  handle('project:read-annotations', (_event, path: string) =>
    readLocalAnnotations(path)
  )

  handle(
    'project:write-annotations',
    async (event, path: string, data: LocalAnnotationsFile) => {
      await writeLocalAnnotations(path, data)
      const payload: AnnotationsChangedPayload = {
        path,
        items: data.items,
        at: Date.now(),
        ...((event as unknown as { __cinelabDeviceId?: string })
          .__cinelabDeviceId
          ? {
              sourceDeviceId: (event as unknown as { __cinelabDeviceId?: string })
                .__cinelabDeviceId
            }
          : {})
      }
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('project:annotations-changed', payload)
        }
      }
    }
  )

  handle('project:close', () => {
    disconnectRealtime()
    clearActiveRemote()
    closeProject()
  })
}
