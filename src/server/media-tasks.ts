import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import type {
  MediaTask,
  MediaTaskKind,
  MediaTaskStatus
} from '@shared/team-schema'
import type { TimelineDoc } from '@shared/timeline-schema'
import {
  extractFramePng,
  MediaCancelledError,
  transcodeToMp4
} from './media'
import { renderTimeline, type TimelineBranding } from './timeline-render'
import { transcribeToSrt } from './transcribe'
import { matteImage, matteVideo } from './matting'

export interface MediaTaskInput {
  projectId: string
  userId: string
  kind: MediaTaskKind
  target: string
  sourceName: string
  time?: number
  start?: number
  duration?: number
  timeline?: TimelineDoc
  matteKind?: 'image' | 'video'
  branding?: TimelineBranding
}

interface InternalTask extends MediaTask {
  target: string
  output: string
  sourceName: string
  time?: number
  start?: number
  duration?: number
  timeline?: TimelineDoc
  matteKind?: 'image' | 'video'
  branding?: TimelineBranding
  controller?: AbortController
}

export class MediaTaskNotFoundError extends Error {
  constructor() {
    super('media_task_not_found')
  }
}

const KEEP_MS = 10 * 60 * 1000

function publicTask(task: InternalTask): MediaTask {
  return {
    id: task.id,
    projectId: task.projectId,
    userId: task.userId,
    kind: task.kind,
    status: task.status,
    progress: task.progress,
    message: task.message,
    error: task.error,
    mime: task.mime,
    fileName: task.fileName,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  }
}

/** 单并发媒体任务队列，支持进度、取消和结果下载。 */
export class MediaTaskQueue {
  private readonly tasks = new Map<string, InternalTask>()
  private readonly pending: string[] = []
  private running: string | null = null

  create(input: MediaTaskInput): MediaTask {
    const id = `media_${randomUUID()}`
    const now = new Date().toISOString()
    const extension =
      input.kind === 'frame'
        ? 'png'
        : input.kind === 'transcribe'
          ? 'srt'
          : input.kind === 'matte'
            ? input.matteKind === 'image'
              ? 'png'
              : 'webm'
            : 'mp4'
    const task: InternalTask = {
      id,
      projectId: input.projectId,
      userId: input.userId,
      kind: input.kind,
      status: 'queued',
      progress: 0,
      message:
        input.kind === 'frame'
          ? '等待抽帧'
          : input.kind === 'render'
            ? '等待渲染'
            : input.kind === 'matte'
              ? '等待抠像'
              : input.kind === 'transcribe'
                ? '等待转写'
                : '等待转码',
      createdAt: now,
      updatedAt: now,
      target: input.target,
      output: join(tmpdir(), `cinelab-media-${id}.${extension}`),
      sourceName: input.sourceName,
      time: input.time,
      start: input.start,
      duration: input.duration,
      timeline: input.timeline,
      matteKind: input.matteKind,
      branding: input.branding
    }
    this.tasks.set(id, task)
    this.pending.push(id)
    queueMicrotask(() => void this.runNext())
    return publicTask(task)
  }

  get(taskId: string): MediaTask {
    const task = this.tasks.get(taskId)
    if (!task) throw new MediaTaskNotFoundError()
    return publicTask(task)
  }

  cancel(taskId: string, userId: string, isAdmin: boolean): MediaTask {
    const task = this.tasks.get(taskId)
    if (!task) throw new MediaTaskNotFoundError()
    if (task.userId !== userId && !isAdmin) {
      throw new MediaTaskNotFoundError()
    }
    if (task.status === 'queued') {
      this.pending.splice(this.pending.indexOf(task.id), 1)
      this.finish(task, 'cancelled', '已取消')
    } else if (task.status === 'running') {
      task.controller?.abort()
      task.status = 'cancelled'
      task.message = '已取消'
      task.updatedAt = new Date().toISOString()
    }
    return publicTask(task)
  }

  fileFor(
    taskId: string,
    userId: string,
    isAdmin: boolean
  ): { task: MediaTask; file: string } {
    const task = this.tasks.get(taskId)
    if (!task) throw new MediaTaskNotFoundError()
    if (task.userId !== userId && !isAdmin) {
      throw new MediaTaskNotFoundError()
    }
    if (task.status !== 'done') throw new MediaTaskNotFoundError()
    return { task: publicTask(task), file: task.output }
  }

  private finish(
    task: InternalTask,
    status: MediaTaskStatus,
    message: string,
    error?: string
  ): void {
    if (task.status === 'cancelled' && status !== 'cancelled') return
    task.status = status
    task.progress = status === 'done' ? 100 : task.progress
    task.message = message
    task.error = error
    task.updatedAt = new Date().toISOString()
    setTimeout(() => {
      this.tasks.delete(task.id)
      void fs.rm(task.output, { force: true }).catch(() => undefined)
    }, KEEP_MS).unref?.()
  }

  private runNext(): void {
    if (this.running) return
    const taskId = this.pending.shift()
    if (!taskId) return
    const task = this.tasks.get(taskId)
    if (!task || task.status !== 'queued') {
      this.runNext()
      return
    }
    this.running = task.id
    task.status = 'running'
    task.progress = 1
    task.message =
      task.kind === 'frame'
        ? '正在抽帧'
        : task.kind === 'transcribe'
          ? '正在转写'
          : task.kind === 'render'
            ? '正在渲染'
            : task.kind === 'matte'
              ? '正在抠像'
              : '正在转码'
    task.updatedAt = new Date().toISOString()
    task.controller = new AbortController()
    void this.execute(task)
      .catch((error) => {
        if (error instanceof MediaCancelledError || task.status === 'cancelled') {
          this.finish(task, 'cancelled', '已取消')
          return
        }
        this.finish(
          task,
          'failed',
          '处理失败',
          error instanceof Error ? error.message : String(error)
        )
      })
      .finally(() => {
        this.running = null
        this.runNext()
      })
  }

  private async execute(task: InternalTask): Promise<void> {
    if (task.kind === 'frame') {
      const png = await extractFramePng(task.target, task.time ?? 0, {
        signal: task.controller?.signal
      })
      await fs.writeFile(task.output, png)
      task.mime = 'image/png'
      task.fileName = `${task.sourceName.replace(/\.[^.]+$/, '')}-${(
        task.time ?? 0
      ).toFixed(3)}s.png`
      this.finish(task, 'done', '已完成')
      return
    }
    if (task.kind === 'matte') {
      const onProgress = (percent: number): void => {
        task.progress = percent
        task.updatedAt = new Date().toISOString()
      }
      if (task.matteKind === 'image') {
        await matteImage(task.target, task.output, {
          signal: task.controller?.signal,
          onProgress
        })
        task.mime = 'image/png'
        task.fileName = `${task.sourceName.replace(/\.[^.]+$/, '')}-matte.png`
      } else {
        await matteVideo(task.target, task.output, {
          signal: task.controller?.signal,
          onProgress
        })
        task.mime = 'video/webm'
        task.fileName = `${task.sourceName.replace(/\.[^.]+$/, '')}-matte.webm`
      }
      this.finish(task, 'done', '已完成')
      return
    }
    if (task.kind === 'transcribe') {
      await transcribeToSrt(task.target, task.output, {
        signal: task.controller?.signal,
        onProgress: (percent) => {
          task.progress = percent
          task.updatedAt = new Date().toISOString()
        }
      })
      task.mime = 'application/x-subrip'
      task.fileName = `${task.sourceName.replace(/\.[^.]+$/, '')}.srt`
      this.finish(task, 'done', '已完成')
      return
    }
    if (task.kind === 'render') {
      if (!task.timeline) throw new Error('timeline_missing')
      await renderTimeline(task.target, task.timeline, task.output, {
        signal: task.controller?.signal,
        branding: task.branding,
        onProgress: (percent) => {
          task.progress = percent
          task.updatedAt = new Date().toISOString()
        }
      })
      task.mime = 'video/mp4'
      task.fileName = `${task.sourceName.replace(/[\\/:*?"<>|]/g, '-')}.mp4`
      this.finish(task, 'done', '已完成')
      return
    }
    await fs.mkdir(tmpdir(), { recursive: true })
    await transcodeToMp4(task.target, task.output, {
      start: task.start,
      duration: task.duration,
      signal: task.controller?.signal,
      onProgress: (percent) => {
        task.progress = percent
        task.updatedAt = new Date().toISOString()
      }
    })
    task.mime = 'video/mp4'
    task.fileName = `${task.sourceName.replace(/\.[^.]+$/, '')}-transcoded.mp4`
    this.finish(task, 'done', '已完成')
  }
}
