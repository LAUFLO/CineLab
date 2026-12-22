import { dialogText } from './dialog'
import { AppError } from '@shared/errors'
import { handle } from './handle'
import {
  BrowserWindow,
  dialog,
  ipcMain,
  type OpenDialogOptions
} from 'electron'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import type { SceneAnalyzeInput } from '@shared/scene-analyze'
import { getCurrentProjectRoot } from '../project/manager'
import { analyzeScene } from '../scene/analyze'
import { ingestAsset, saveModelThumbnail } from '../assets/ingest'
import { inlineGltfResources } from '../assets/gltf-package'

export function registerSceneIpc(): void {
  handle(
    'scene:analyze',
    async (_event, input: SceneAnalyzeInput) => {
      const root = getCurrentProjectRoot()
      if (!root) throw new AppError('project.notOpenCurrent')
      return analyzeScene(root, input)
    }
  )

  handle(
    'scene:upload-image',
    async (
      _event,
      input: { name: string; mime: string; data: ArrayBuffer }
    ) => {
      const root = getCurrentProjectRoot()
      if (!root) throw new AppError('project.notOpenCurrent')
      return ingestAsset({
        projectPath: root,
        data: Buffer.from(input.data),
        kind: 'image',
        mime: input.mime || 'image/png',
        model: '拖入'
      })
    }
  )

  handle(
    'scene:pick-image',
    async () => {
      const root = getCurrentProjectRoot()
      if (!root) throw new AppError('project.notOpenCurrent')
      const options: OpenDialogOptions = {
        properties: ['openFile'],
        filters: [
          {
            name: dialogText('filters.image'),
            extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']
          }
        ]
      }
      const win = BrowserWindow.getFocusedWindow()
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      if (picked.canceled || picked.filePaths.length === 0) return null
      const file = picked.filePaths[0]
      const ext = extname(file).toLowerCase()
      const mime =
        ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.gif'
              ? 'image/gif'
              : ext === '.bmp'
                ? 'image/bmp'
                : 'image/png'
      const data = await readFile(file)
      return ingestAsset({
        projectPath: root,
        data,
        kind: 'image',
        mime,
        model: '导入'
      })
    }
  )

  handle(
    'scene:upload-asset',
    async (
      _event,
      input: {
        kind: 'image' | 'video' | 'audio' | 'model'
        mime: string
        data: ArrayBuffer
      }
    ) => {
      const root = getCurrentProjectRoot()
      if (!root) throw new AppError('project.notOpenCurrent')
      return ingestAsset({
        projectPath: root,
        data: Buffer.from(input.data),
        kind: input.kind,
        mime:
          input.mime ||
          (input.kind === 'image'
            ? 'image/png'
            : input.kind === 'video'
              ? 'video/mp4'
              : input.kind === 'audio'
                ? 'audio/mpeg'
                : 'model/gltf-binary'),
        model: '本地上传'
      })
    }
  )

  handle(
    'scene:save-model-thumb',
    async (_event, input: { path: string; data: ArrayBuffer }) => {
      const root = getCurrentProjectRoot()
      if (!root) throw new AppError('project.notOpenCurrent')
      if (!input || typeof input.path !== 'string' || !input.data) {
        throw new AppError('library.unsupportedAssetKind')
      }
      return saveModelThumbnail(root, input.path, Buffer.from(input.data))
    }
  )

  handle('scene:pick-model', async () => {
    const root = getCurrentProjectRoot()
    if (!root) throw new AppError('project.notOpenCurrent')
    const options: OpenDialogOptions = {
      properties: ['openFile'],
      filters: [{ name: dialogText('filters.model3d'), extensions: ['glb', 'gltf'] }]
    }
    const win = BrowserWindow.getFocusedWindow()
    const picked = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return null
    const file = picked.filePaths[0]
    const ext = extname(file).toLowerCase()
    if (ext === '.gltf') {
      try {
        const packaged = await inlineGltfResources(file)
        if (packaged.missing.length > 0) {
          console.warn('[scene] glTF 外部资源缺失，保留原引用：', packaged.missing)
        }
        return ingestAsset({
          projectPath: root,
          data: packaged.data,
          kind: 'model',
          mime: 'model/gltf+json',
          model: '导入',
          filename: file
        })
      } catch (error) {
        console.warn('[scene] glTF 外部资源内嵌失败，按原文件导入：', error)
      }
    }
    const data = await readFile(file)
    return ingestAsset({
      projectPath: root,
      data,
      kind: 'model',
      mime: ext === '.gltf' ? 'model/gltf+json' : 'model/gltf-binary',
      model: '导入'
    })
  })

}
