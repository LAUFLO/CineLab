import { dialogText } from './dialog'
import { handle } from './handle'
import { dialog } from 'electron'
import { promises as fs } from 'node:fs'
import { basename } from 'node:path'
import type {
  TimelineAnalysisRequest,
  TimelineExportResult,
  TimelineExportSettings,
  TimelineSubtitleImportResult,
  TimelineTranscribeProgress,
  TimelineTranscribeRequest
} from '@shared/ipc-contract'
import { AppError } from '@shared/errors'
import { parseSubtitle } from '@shared/subtitles'
import type { TimelineDoc } from '@shared/timeline-schema'
import { analyzeMedia } from '../timeline/analysis'
import { getLibraryRoot } from '../library/config'
import { resolveInside } from '../media/paths'
import { getCurrentProjectRoot } from '../project/manager'
import { getActiveRemote } from '../team/active'
import * as teamClient from '../team/client'
import { ensureAssetsLocal } from '../team/asset-sync'
import {
  deleteRemoteDoc,
  materializeDoc,
  pushCreatedDoc
} from '../team/doc-projection'
import { exportTimeline, type TimelineExportProgress } from '../timeline/export'
import {
  loadTimelineFile,
  saveTimelineFile,
  duplicateTimelineFile
} from '../timeline/storage'
import { exportVtt } from '../timeline/vtt'
import { transcribe } from '../timeline/transcribe'

let activeExport: AbortController | null = null
let activeTranscribe: AbortController | null = null

export function registerTimelineIpc(): void {
  handle('timeline:load', async (_event, timelineId: string) => {
    const remote = getActiveRemote()
    if (remote) {
      return (await teamClient.loadDoc(
        remote.baseUrl,
        remote.token,
        remote.projectId,
        'timelines',
        timelineId
      )) as TimelineDoc | null
    }
    const root = getCurrentProjectRoot()
    if (!root) throw new AppError('timeline.projectNotOpen', undefined, '没有打开的项目')
    return loadTimelineFile(root, timelineId)
  })

  handle(
    'timeline:save',
    async (event, timelineId: string, doc: TimelineDoc) => {
      const remote = getActiveRemote()
      if (remote) {
        await teamClient.saveDoc(
          remote.baseUrl,
          remote.token,
          remote.projectId,
          'timelines',
          timelineId,
          doc
        )
      } else {
        const root = getCurrentProjectRoot()
        if (!root) throw new AppError('timeline.projectNotOpen', undefined, '没有打开的项目')
        await saveTimelineFile(root, timelineId, doc)
      }
      if (!event.sender.isDestroyed()) {
        event.sender.send('timeline:changed', {
          timelineId,
          at: Date.now()
        })
      }
    }
  )

  handle('timeline:duplicate', async (_event, sourceId: string) => {
    const root = getCurrentProjectRoot()
    if (!root) throw new AppError('timeline.projectNotOpen', undefined, '没有打开的项目')
    await materializeDoc(root, 'timelines', sourceId)
    const newId = await duplicateTimelineFile(root, sourceId)
    const copy = await loadTimelineFile(root, newId)
    if (copy) await pushCreatedDoc('timelines', newId, copy)
    return newId
  })

  handle('timeline:delete', async (_event, timelineId: string) => {
    const root = getCurrentProjectRoot()
    if (!root) throw new AppError('timeline.projectNotOpen', undefined, '没有打开的项目')
    await deleteRemoteDoc(root, 'timelines', timelineId)
  })

  handle('timeline:export-vtt', async (_event, doc: TimelineDoc) => {
    const root = getCurrentProjectRoot()
    if (!root) throw new AppError('timeline.projectNotOpen', undefined, '没有打开的项目')
    await ensureAssetsLocal(doc)
    return exportVtt(root, doc)
  })

  handle(
    'timeline:transcribe',
    async (event, input: TimelineTranscribeRequest) => {
      if (activeTranscribe) throw new AppError('timeline.transcribeBusy', undefined, '已有转写任务正在进行')
      const controller = new AbortController()
      activeTranscribe = controller

      try {
        await ensureAssetsLocal(input)
        return await transcribe(
          input,
          (progress: TimelineTranscribeProgress) => {
            if (!event.sender.isDestroyed()) {
              event.sender.send('timeline:transcribe-progress', progress)
            }
          },
          controller.signal
        )
      } finally {
        if (activeTranscribe === controller) activeTranscribe = null
      }
    }
  )

  handle('timeline:transcribe-cancel', () => {
    activeTranscribe?.abort()
  })

  handle(
    'timeline:analyze',
    async (_event, input: TimelineAnalysisRequest) => {
      const root =
        input.scope === 'global'
          ? await getLibraryRoot()
          : getCurrentProjectRoot()
      if (!root) throw new AppError('timeline.projectNotOpen', undefined, '没有打开的项目')
      await ensureAssetsLocal(input.path)
      const absolute = resolveInside(root, input.path)
      const markers = await analyzeMedia(
        input.kind,
        absolute,
        input.sourceStartMs,
        input.durationMs,
        input.speed
      )
      return { markers }
    }
  )

  handle(
    'timeline:import-subtitles',
    async (_event, requestedPath?: string): Promise<TimelineSubtitleImportResult | null> => {
      let file = requestedPath
      if (!file) {
        const picked = await dialog.showOpenDialog({
          title: dialogText('importSubtitle'),
          filters: [{ name: dialogText('filters.subtitle'), extensions: ['srt', 'vtt'] }],
          properties: ['openFile']
        })
        file = picked.filePaths[0]
        if (picked.canceled || !file) return null
      }

      const content = await fs.readFile(file, 'utf8')
      return { name: basename(file), cues: parseSubtitle(content) }
    }
  )

  handle(
    'timeline:export',
    async (
      event,
      doc: TimelineDoc,
      settings?: TimelineExportSettings
    ): Promise<TimelineExportResult> => {
      const root = getCurrentProjectRoot()
      if (!root) throw new AppError('timeline.projectNotOpen', undefined, '没有打开的项目')
      await ensureAssetsLocal(doc)
      if (activeExport) throw new AppError('timeline.exportBusy', undefined, '已有导出任务正在进行')

      const controller = new AbortController()
      activeExport = controller

      try {
        const path = await exportTimeline(
          root,
          doc,
          (progress: TimelineExportProgress) => {
            if (!event.sender.isDestroyed()) {
              event.sender.send('timeline:export-progress', progress)
            }
          },
          { signal: controller.signal, settings }
        )
        return { ok: true, path }
      } catch (error) {
        if (controller.signal.aborted) return { ok: false, canceled: true }
        throw error
      } finally {
        if (activeExport === controller) activeExport = null
      }
    }
  )

  handle('timeline:export-cancel', () => {
    activeExport?.abort()
  })
}
