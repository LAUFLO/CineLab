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
import { autoFilmStudy, cancelAutoFilmStudy } from '../film-study/auto'
import {
  analyzeFilmStudy,
  buildFilmStudyMarkdown,
  cancelFilmStudy,
  createFilmStudyContactSheet,
  exportFilmStudyAnalysisPackage,
  exportFilmStudyBundle,
  extractFilmStudy,
  extractFilmStudySubtitles,
  extractStudyAudio,
  importFilmStudyAnalysis,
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
  const root = getCurrentProjectRoot()
  if (!root) throw new AppError('project.notOpen')
  return root
}

export function registerFilmStudyIpc(): void {
  handle(
    'film-study:extract',
    async (event, input: FilmStudyExtractRequest) => {
      return extractFilmStudy(requireProjectRoot(), input, (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('film-study:progress', progress)
        }
      })
    }
  )

  handle(
    'film-study:auto',
    async (event, input: FilmStudyAutoRequest) => {
      return autoFilmStudy(requireProjectRoot(), input, (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('film-study:progress', progress)
        }
      })
    }
  )

  handle('film-study:cancel', (_event, nodeId: string) => {
    cancelAutoFilmStudy(nodeId)
    cancelFilmStudy(nodeId)
  })

  handle('film-study:load', (_event, studyId: string) =>
    loadFilmStudy(requireProjectRoot(), studyId)
  )

  handle(
    'film-study:save',
    (_event, study: FilmStudy) =>
      saveFilmStudy(requireProjectRoot(), study)
  )

  handle(
    'film-study:export-markdown',
    async (event, studyId: string) => {
      const study = await loadFilmStudy(requireProjectRoot(), studyId)
      const win = BrowserWindow.fromWebContents(event.sender)
      const options = {
        title: dialogText('exportFilmStudyNotes'),
        defaultPath: join(
          app.getPath('documents'),
          `${safeName(study.sourceName)}-拉片.md`
        ),
        filters: [{ name: 'Markdown', extensions: ['md'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)

      if (result.canceled || !result.filePath) return { canceled: true }

      await fs.writeFile(
        result.filePath,
        buildFilmStudyMarkdown(study),
        'utf8'
      )
      return { path: result.filePath }
    }
  )

  handle(
    'film-study:export-analysis-package',
    async (event, studyId: string) => {
      const study = await loadFilmStudy(requireProjectRoot(), studyId)
      const win = BrowserWindow.fromWebContents(event.sender)
      const options = {
        title: dialogText('exportFilmStudyPackage'),
        defaultPath: join(
          app.getPath('documents'),
          `${safeName(study.sourceName)}-AI分析包.zip`
        ),
        filters: [{ name: 'ZIP', extensions: ['zip'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)

      if (result.canceled || !result.filePath) return { canceled: true }

      await exportFilmStudyAnalysisPackage(
        requireProjectRoot(),
        studyId,
        result.filePath
      )
      return { path: result.filePath }
    }
  )

  handle(
    'film-study:export-bundle',
    async (event, studyId: string) => {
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

  handle(
    'film-study:import-analysis',
    async (event, studyId: string) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const options = {
        title: dialogText('importFilmStudyResult'),
        properties: ['openFile' as const],
        filters: [{ name: 'JSON', extensions: ['json'] }]
      }
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)

      if (result.canceled || result.filePaths.length === 0) return null

      const text = await fs.readFile(result.filePaths[0], 'utf8')
      const cleaned = text
        .replace(/^\uFEFF/, '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
      const raw = JSON.parse(cleaned) as unknown
      return importFilmStudyAnalysis(
        requireProjectRoot(),
        studyId,
        raw
      )
    }
  )

  handle(
    'film-study:extract-subtitles',
    (_event, studyId: string) =>
      extractFilmStudySubtitles(requireProjectRoot(), studyId)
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
      return importFilmStudySubtitles(
        requireProjectRoot(),
        studyId,
        text
      )
    }
  )

  handle(
    'film-study:analyze',
    (_event, studyId: string, modelKey: string) =>
      analyzeFilmStudy(requireProjectRoot(), studyId, modelKey)
  )

  handle(
    'film-study:rerun-shot',
    (_event, studyId: string, index: number, modelKey?: string) =>
      rerunFilmStudyShot(requireProjectRoot(), studyId, index, modelKey)
  )

  handle(
    'film-study:split-scenes',
    (_event, studyId: string, modelKey?: string) =>
      resplitFilmStudyScenes(requireProjectRoot(), studyId, modelKey)
  )

  handle(
    'film-study:extract-audio',
    (_event, studyId: string, mode: FilmStudyAudioMode) =>
      extractStudyAudio(requireProjectRoot(), studyId, mode)
  )

  handle(
    'film-study:contact-sheet',
    (_event, studyId: string) =>
      createFilmStudyContactSheet(requireProjectRoot(), studyId)
  )
}
