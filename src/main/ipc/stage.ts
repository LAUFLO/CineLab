import { handle } from './handle'
import { BrowserWindow } from 'electron'
import { AppError } from '@shared/errors'
import type {
  StageExportInput,
  StageExportProgress
} from '@shared/ipc-contract'
import type { DirectorStageDoc } from '@shared/stage-schema'
import { ingestAsset } from '../assets/ingest'
import { getCurrentProjectRoot } from '../project/manager'
import { getActiveRemote } from '../team/active'
import * as teamClient from '../team/client'
import {
  deleteRemoteDoc,
  materializeDoc,
  pushCreatedDoc
} from '../team/doc-projection'
import { exportStagePreview, exportStageProgram } from '../stage/export'
import {
  createStageFile,
  duplicateStageFile,
  loadStageFile,
  saveStageFile
} from '../stage/storage'

function requireProjectRoot(): string {
  // 远程项目时当前根是本地投影工作区，本地文件操作可直接在该目录进行，
  // 文档类内容再回传服务器（见 doc-projection）。
  const root = getCurrentProjectRoot()
  if (!root) throw new AppError('stage.projectNotOpen', undefined, '当前没有打开的项目')
  return root
}

function readStageId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError('stage.idMissing', undefined, '缺少场景 ID')
  }
  return value.trim()
}

const activeExports = new Map<string, AbortController>()

export function registerStageIpc(): void {
  handle('stage:create', async (_event, name: unknown) => {
    const root = requireProjectRoot()
    const title =
      typeof name === 'string' ? name.trim().slice(0, 200) : ''
    const doc = await createStageFile(root, title || undefined)
    await pushCreatedDoc('stages', doc.stageId, doc)
    return doc
  })
  handle('stage:load', async (_event, stageId: unknown) => {
    const id = readStageId(stageId)
    const remote = getActiveRemote()
    if (remote) {
      return (await teamClient.loadDoc(
        remote.baseUrl,
        remote.token,
        remote.projectId,
        'stages',
        id
      )) as DirectorStageDoc | null
    }
    const root = requireProjectRoot()
    return loadStageFile(root, id)
  })

  handle('stage:save', async (_event, doc: unknown) => {
    if (!doc || typeof doc !== 'object') {
      throw new AppError('stage.docInvalid', undefined, '场景文档无效')
    }
    const remote = getActiveRemote()
    if (remote) {
      const value = doc as DirectorStageDoc
      await teamClient.saveDoc(
        remote.baseUrl,
        remote.token,
        remote.projectId,
        'stages',
        String(value.stageId),
        value
      )
      return
    }
    const root = requireProjectRoot()
    await saveStageFile(root, doc as DirectorStageDoc)
  })

  handle('stage:delete', async (_event, stageId: unknown) => {
    const root = requireProjectRoot()
    await deleteRemoteDoc(root, 'stages', readStageId(stageId))
  })

  handle('stage:duplicate', async (_event, stageId: unknown) => {
    const root = requireProjectRoot()
    const sourceId = readStageId(stageId)
    await materializeDoc(root, 'stages', sourceId)
    const doc = await duplicateStageFile(root, sourceId)
    await pushCreatedDoc('stages', doc.stageId, doc)
    return doc
  })

  handle('stage:export-preview', async (event, input: unknown) => {
    if (!input || typeof input !== 'object') {
      throw new AppError('stage.exportInputInvalid', undefined, '导出参数无效')
    }
    const value = input as Partial<StageExportInput>
    if (typeof value.stageId !== 'string') {
      throw new AppError('stage.idMissing', undefined, '缺少场景 ID')
    }
    const scope = value.scope === 'program' ? 'program' : 'shot'
    if (scope === 'shot' && typeof value.shotId !== 'string') {
      throw new AppError('stage.shotIdMissing', undefined, '缺少镜头 ID')
    }

    const win = BrowserWindow.fromWebContents(event.sender)
    const send = (progress: StageExportProgress): void => {
      if (!win || win.isDestroyed()) return
      win.webContents.send('stage:export-progress', progress)
    }

    const request: StageExportInput = {
      stageId: value.stageId,
      scope,
      shotId: scope === 'shot' ? value.shotId : undefined,
      resolution: value.resolution === '1080p' ? '1080p' : '720p',
      fps: value.fps === 30 ? 30 : 24,
      ...(typeof value.startMs === 'number' ? { startMs: value.startMs } : {}),
      ...(typeof value.endMs === 'number' ? { endMs: value.endMs } : {}),
      ...(value.items ? { items: value.items } : {}),
      ...(value.frameDensity
        ? { frameDensity: value.frameDensity }
        : {}),
      ...(value.quality === 'high' ||
      value.quality === 'balanced' ||
      value.quality === 'compact'
        ? { quality: value.quality }
        : {}),
      ...(typeof value.hardware === 'boolean'
        ? { hardware: value.hardware }
        : {})
    }

    const controller = new AbortController()
    activeExports.set(value.stageId, controller)
    try {
      const root = await materializeDoc(
        requireProjectRoot(),
        'stages',
        value.stageId
      )
      return scope === 'program'
        ? await exportStageProgram(root, request, send, controller.signal)
        : await exportStagePreview(root, request, send, controller.signal)
    } finally {
      activeExports.delete(value.stageId)
    }
  })

  handle('stage:export-cancel', async (_event, stageId: unknown) => {
    const id = readStageId(stageId)
    activeExports.get(id)?.abort()
  })

  handle('stage:capture', async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') {
      throw new AppError('stage.captureInputInvalid', undefined, '截图参数无效')
    }
    const { stageId, dataUrl } = input as {
      stageId?: unknown
      dataUrl?: unknown
    }
    const id = readStageId(stageId)
    if (typeof dataUrl !== 'string') throw new AppError('stage.captureDataInvalid', undefined, '截图数据无效')

    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
    if (!match) throw new AppError('stage.capturePngOnly', undefined, '只支持 PNG 截图')
    const data = Buffer.from(match[1], 'base64')
    if (data.length > 20 * 1024 * 1024) {
      throw new AppError('stage.captureTooLarge', undefined, '截图不能超过 20MB')
    }

    const root = await materializeDoc(requireProjectRoot(), 'stages', id)
    const doc = await loadStageFile(root, id)
    if (!doc) throw new AppError('stage.docNotFound', undefined, '场景文件不存在')

    return ingestAsset({
      projectPath: root,
      data,
      kind: 'image',
      mime: 'image/png',
      model: '导演台'
    })
  })
}
