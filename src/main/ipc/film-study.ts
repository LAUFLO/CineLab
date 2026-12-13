import { dialogText } from './dialog'
import { AppError } from '@shared/errors'
import { handle } from './handle'
import { BrowserWindow, app, dialog } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type {
  FilmStudy,
  FilmStudyAudioMode,
  FilmStudyAutoRequest,
  FilmStudyExtractRequest
} from '@shared/film-study'
import { getCurrentProjectRoot } from '../project/manager'
import { getActiveRemote } from '../team/active'
import * as teamClient from '../team/client'
import { maybeEnqueueUpload } from '../team/asset-sync'
import { materializeDoc, pushDoc } from '../team/doc-projection'
import { autoFilmStudy, cancelAutoFilmStudy } from '../film-study/auto'
import {
  analyzeFilmStudy,
  cancelFilmStudy,
  createFilmStudyContactSheet,
  exportFilmStudyBundle,
  extractFilmStudy,
  extractFilmStudySubtitles,
  extractStudyAudio,
  importFilmStudySubtitles,
  loadFilmStudy,
  rerunFilmStudyShot,
  resplitFilmStudyScenes,
  saveFilmStudy
} from '../film-study/service'

function safeName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, '_').trim() || '拉片'
}

function requireProjectRoot(): string {
  // 远程项目时当前根是本地投影工作区；文档经 doc-projection 与服务器双向同步
  const root = getCurrentProjectRoot()
  if (!root) throw new AppError('project.notOpen')
  return root
}

async function listStudyIds(root: string): Promise<string[]> {
  try {
    const names = await fs.readdir(join(root, 'study'))
    return names
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -'.json'.length))
  } catch {
    return []
  }
}

/** 拉片帧/音频等产物可能直写投影目录（不经 ingest），完成后统一登记回传。 */
async function enqueueStudyAssets(root: string, studyId: string): Promise<void> {
  const dir = join(root, 'assets', 'study', studyId)
  let files: string[]
  try {
    files = await fs.readdir(dir, { recursive: true })
  } catch {
    return
  }
  for (const entry of files) {
    const rel = entry.split('\\').join('/')
    if (/\.(png|jpe?g|webp|m4a|mp3|wav)$/i.test(rel)) {
      await maybeEnqueueUpload(root, `assets/study/${studyId}/${rel}`)
    }
  }
}

async function pushNewStudies(
  root: string,
  before: string[]
): Promise<void> {
  if (!getActiveRemote()) return
  const after = await listStudyIds(root)
  for (const id of after.filter((candidate) => !before.includes(candidate))) {
    await pushDoc(root, 'study', id).catch(() => undefined)
    await enqueueStudyAssets(root, id)
  }
}

async function withMaterializedStudy<T>(
  root: string,
  studyId: string,
  run: () => Promise<T>
): Promise<T> {
  await materializeDoc(root, 'study', studyId)
  try {
    return await run()
  } finally {
    await pushDoc(root, 'study', studyId).catch(() => undefined)
    await enqueueStudyAssets(root, studyId)
  }
}

export function registerFilmStudyIpc(): void {
  handle(
    'film-study:extract',
    async (event, input: FilmStudyExtractRequest) => {
      const root = requireProjectRoot()
      const before = await listStudyIds(root)
      try {
        return await extractFilmStudy(root, input, (progress) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('film-study:progress', progress)
          }
        })
      } finally {
        await pushNewStudies(root, before)
      }
    }
  )

  handle(
    'film-study:auto',
    async (event, input: FilmStudyAutoRequest) => {
      const root = requireProjectRoot()
      const before = await listStudyIds(root)
      try {
        return await autoFilmStudy(root, input, (progress) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('film-study:progress', progress)
          }
        })
      } finally {
        await pushNewStudies(root, before)
      }
    }
  )

  handle('film-study:cancel', (_event, nodeId: string) => {
    cancelAutoFilmStudy(nodeId)
    cancelFilmStudy(nodeId)
  })

  handle('film-study:load', async (_event, studyId: string) => {
    const remote = getActiveRemote()
    const root = requireProjectRoot()
    if (remote) {
      await materializeDoc(root, 'study', studyId)
      return loadFilmStudy(root, studyId).catch(() => null)
    }
    return loadFilmStudy(root, studyId)
  })

  handle('film-study:save', async (_event, study: FilmStudy) => {
    const remote = getActiveRemote()
    if (remote) {
      await teamClient.saveDoc(
        remote.baseUrl,
        remote.token,
        remote.projectId,
        'study',
        study.id,
        study
      )
      // 同步写投影，保持后续本地操作读到最新文档
      await saveFilmStudy(requireProjectRoot(), study).catch(() => undefined)
      return study
    }
    return saveFilmStudy(requireProjectRoot(), study)
  })

  handle(
    'film-study:export-bundle',
    async (event, studyId: string) => {
      await materializeDoc(requireProjectRoot(), 'study', studyId)
      const study = await loadFilmStudy(requireProjectRoot(), studyId)
      const win = BrowserWindow.fromWebContents(event.sender)
      const options = {
        title: dialogText('exportFilmStudyBundle'),
        defaultPath: join(
          app.getPath('documents'),
          `${safeName(study.sourceName)}-拉片包.zip`
        ),
        filters: [{ name: 'ZIP', extensions: ['zip'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)

      if (result.canceled || !result.filePath) return { canceled: true }

      await exportFilmStudyBundle(
        requireProjectRoot(),
        studyId,
        result.filePath
      )
      return { path: result.filePath }
    }
  )

  handle('film-study:extract-subtitles', (_event, studyId: string) =>
    withMaterializedStudy(requireProjectRoot(), studyId, () =>
      extractFilmStudySubtitles(requireProjectRoot(), studyId)
    )
  )

  handle(
    'film-study:import-subtitles',
    async (event, studyId: string) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const options = {
        title: dialogText('importSrt'),
        properties: ['openFile' as const],
        filters: [{ name: dialogText('filters.subtitleShort'), extensions: ['srt'] }]
      }
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)

      if (result.canceled || result.filePaths.length === 0) return null

      const text = await fs.readFile(result.filePaths[0], 'utf8')
      return withMaterializedStudy(requireProjectRoot(), studyId, () =>
        importFilmStudySubtitles(requireProjectRoot(), studyId, text)
      )
    }
  )

  handle(
    'film-study:analyze',
    (_event, studyId: string, modelKey: string) =>
      withMaterializedStudy(requireProjectRoot(), studyId, () =>
        analyzeFilmStudy(requireProjectRoot(), studyId, modelKey)
      )
  )

  handle(
    'film-study:rerun-shot',
    (_event, studyId: string, index: number, modelKey?: string) =>
      withMaterializedStudy(requireProjectRoot(), studyId, () =>
        rerunFilmStudyShot(requireProjectRoot(), studyId, index, modelKey)
      )
  )

  handle(
    'film-study:split-scenes',
    (_event, studyId: string, modelKey?: string) =>
      withMaterializedStudy(requireProjectRoot(), studyId, () =>
        resplitFilmStudyScenes(requireProjectRoot(), studyId, modelKey)
      )
  )

  handle(
    'film-study:extract-audio',
    (_event, studyId: string, mode: FilmStudyAudioMode) =>
      withMaterializedStudy(requireProjectRoot(), studyId, () =>
        extractStudyAudio(requireProjectRoot(), studyId, mode)
      )
  )

  handle(
    'film-study:contact-sheet',
    (_event, studyId: string) =>
      withMaterializedStudy(requireProjectRoot(), studyId, () =>
        createFilmStudyContactSheet(requireProjectRoot(), studyId)
      )
  )
}
