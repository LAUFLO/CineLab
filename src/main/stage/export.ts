import { BrowserWindow } from 'electron'
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { availableParallelism } from 'node:os'
import type { Writable } from 'node:stream'
import type {
  StageExportClip,
  StageExportDocument,
  StageExportFrame,
  StageExportInput,
  StageExportItems,
  StageExportProgress,
  StageExportResult,
  StageFrameDensity
} from '@shared/ipc-contract'
import { AppError } from '@shared/errors'
import type { GeneratedAsset } from '@shared/generation'
import {
  previewSizeForShot,
  stagePreviewFrameCount
} from '@shared/stage-preview'
import {
  buildProgramTimeline
} from '@shared/stage-program'
import type { ProgramTimeline } from '@shared/stage-program'
import type { DirectorStageDoc, StageShot } from '@shared/stage-schema'
import {
  buildShotList,
  shotListToCsv,
  shotListToMarkdown,
  type StageShotRow
} from '@shared/stage-shot-list'
import { ingestAsset } from '../assets/ingest'
import { ffmpegBinary, runFfmpeg } from '../media/ffmpeg'
import {
  frameWorkerCount,
  resolveEncoding,
  splitFrameRanges,
  type EncodingPlan
} from '../media/export-encoding'
import { attachRenderWorker, ensureRenderChannel } from '../media/render-workers'
import { loadStageFile } from './storage'
import { translate } from '../i18n'

const CANCELED = '导出已取消'

function throwIfCanceled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new Error(CANCELED)
}

function isCanceledError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('取消')
}

function startFfmpeg(args: string[]): {
  stdin: Writable
  done: Promise<void>
  kill: () => void
} {
  const child = spawn(ffmpegBinary(), args, {
    windowsHide: true,
    stdio: ['pipe', 'ignore', 'pipe']
  })

  let stderr = ''
  child.stderr?.setEncoding('utf8')
  child.stderr?.on('data', (chunk: string) => {
    stderr += chunk
    if (stderr.length > 20000) stderr = stderr.slice(-20000)
  })

  const done = new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg 失败（退出码 ${code}）：${stderr.slice(-800)}`))
    })
  })

  if (!child.stdin) throw new AppError('stage.ffmpegPipeFailed', undefined, '无法创建 ffmpeg 输入管道')
  return {
    stdin: child.stdin,
    done,
    kill: () => {
      child.kill()
    }
  }
}

function quoteConcatPath(path: string): string {
  return `file '${path.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`
}

function stageRenderUrl(): string {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  return devUrl
    ? `${devUrl}/stage-render.html`
    : `file://${join(__dirname, '../renderer/stage-render.html').replace(/\\/g, '/')}`
}

function stagePreloadPath(): string {
  return join(__dirname, '../preload/stage-render.js')
}

function createStageRenderWindow(width: number, height: number): BrowserWindow {
  return new BrowserWindow({
    show: false,
    width,
    height,
    webPreferences: {
      backgroundThrottling: false,
      offscreen: false,
      webgl: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: stagePreloadPath()
    }
  })
}

interface RenderSegmentOptions {
  doc: DirectorStageDoc
  mode: 'shot' | 'program'
  shotId?: string
  width: number
  height: number
  fps: number
  startFrame: number
  endFrame: number
  rangeStartMs: number
  labels?: Record<string, { shotLabel?: string; caption?: string }>
  outputPath: string
  args: string[]
  signal?: AbortSignal
  onProgress: (doneFrames: number) => void
}

/** 隐藏窗口分段渲染：二进制帧经 preload 通道直写 ffmpeg，不再走 base64 dataURL */
async function renderStageSegment(options: RenderSegmentOptions): Promise<void> {
  const win = createStageRenderWindow(options.width, options.height)
  let ffmpeg: ReturnType<typeof startFfmpeg> | null = null
  let detach: () => void = () => undefined
  const abortWindow = (): void => {
    if (!win.isDestroyed()) win.destroy()
  }

  try {
    await win.loadURL(stageRenderUrl())
    throwIfCanceled(options.signal)
    ffmpeg = startFfmpeg([
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      String(options.fps),
      '-i',
      '-',
      ...options.args,
      '-an',
      '-movflags',
      '+faststart',
      options.outputPath
    ])
    void ffmpeg.done.catch(() => undefined)
    detach = attachRenderWorker(win.webContents.id, {
      stdin: ffmpeg.stdin,
      onProgress: (frame) => options.onProgress(frame)
    })

    if (options.mode === 'program') {
      await win.webContents.executeJavaScript(
        `window.__setStageProgram(${JSON.stringify({
          doc: options.doc,
          width: options.width,
          height: options.height,
          fps: options.fps
        })})`
      )
    } else {
      await win.webContents.executeJavaScript(
        `window.__setStagePreview(${JSON.stringify({
          doc: options.doc,
          shotId: options.shotId,
          width: options.width,
          height: options.height
        })})`
      )
    }
    throwIfCanceled(options.signal)

    options.signal?.addEventListener('abort', abortWindow, { once: true })
    try {
      await win.webContents.executeJavaScript(
        `window.__renderStageRange(${JSON.stringify({
          startFrame: options.startFrame,
          endFrame: options.endFrame,
          fps: options.fps,
          mode: options.mode,
          ...(options.shotId ? { shotId: options.shotId } : {}),
          rangeStartMs: options.rangeStartMs,
          ...(options.labels ? { labels: options.labels } : {})
        })})`
      )
    } finally {
      options.signal?.removeEventListener('abort', abortWindow)
    }

    throwIfCanceled(options.signal)
    ffmpeg.stdin.end()
    await ffmpeg.done
  } catch (error) {
    if (ffmpeg) {
      ffmpeg.kill()
      try {
        ffmpeg.stdin.destroy()
      } catch {
        // 忽略
      }
      await ffmpeg.done.catch(() => undefined)
    }
    if (options.signal?.aborted || isCanceledError(error)) {
      throw new Error(CANCELED)
    }
    throw error
  } finally {
    detach()
    if (!win.isDestroyed()) win.destroy()
  }
}

interface ProgramVideoOptions {
  doc: DirectorStageDoc
  width: number
  height: number
  fps: number
  totalFrames: number
  rangeStartMs: number
  labels: Record<string, { shotLabel?: string; caption?: string }>
  output: string
  tempDir: string
  encoding: EncodingPlan
  forceSingle: boolean
  signal?: AbortSignal
  onProgress: (frame: number) => void
}

async function renderProgramVideo(options: ProgramVideoOptions): Promise<void> {
  const cpuCount = availableParallelism?.() ?? 4
  const workers = options.forceSingle
    ? 1
    : frameWorkerCount(options.totalFrames, cpuCount, options.encoding.hardware)
  const ranges = splitFrameRanges(options.totalFrames, workers)
  await fs.mkdir(options.tempDir, { recursive: true })

  const progressByWorker = ranges.map(() => 0)
  const reportEvery = Math.max(1, Math.floor(options.totalFrames / 200))
  let lastReported = -1
  const reportProgress = (): void => {
    const done = progressByWorker.reduce((sum, value) => sum + value, 0)
    if (done === options.totalFrames || done - lastReported >= reportEvery) {
      lastReported = done
      options.onProgress(done)
    }
  }

  const localAbort = new AbortController()
  const onParentAbort = (): void => localAbort.abort()
  if (options.signal?.aborted) localAbort.abort()
  else options.signal?.addEventListener('abort', onParentAbort, { once: true })

  try {
    throwIfCanceled(options.signal)
    let firstError: unknown = null
    await Promise.allSettled(
      ranges.map((range, index) =>
        renderStageSegment({
          doc: options.doc,
          mode: 'program',
          width: options.width,
          height: options.height,
          fps: options.fps,
          startFrame: range.startFrame,
          endFrame: range.endFrame,
          rangeStartMs: options.rangeStartMs,
          labels: options.labels,
          outputPath: join(options.tempDir, `segment-${index}.mp4`),
          args: options.encoding.args,
          signal: localAbort.signal,
          onProgress: (done) => {
            progressByWorker[index] = Math.min(
              done,
              range.endFrame - range.startFrame
            )
            reportProgress()
          }
        }).catch((error: unknown) => {
          if (!firstError) {
            firstError = error
            localAbort.abort()
          }
          throw error
        })
      )
    )
    if (firstError) throw firstError
    throwIfCanceled(options.signal)

    const segments = ranges.map((_, index) =>
      join(options.tempDir, `segment-${index}.mp4`)
    )
    for (const segment of segments) {
      await fs.access(segment)
    }
    if (segments.length === 1) {
      await fs.copyFile(segments[0]!, options.output)
    } else {
      const listPath = join(options.tempDir, 'concat.ffconcat')
      await fs.writeFile(
        listPath,
        segments.map(quoteConcatPath).join('\n'),
        'utf8'
      )
      await runFfmpeg(
        [
          '-y',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          listPath,
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          options.output
        ],
        { signal: options.signal }
      )
    }
  } finally {
    options.signal?.removeEventListener('abort', onParentAbort)
    if (!localAbort.signal.aborted) localAbort.abort()
    await fs.rm(options.tempDir, { recursive: true, force: true }).catch(() => undefined)
  }
}

export async function exportStagePreview(
  projectRoot: string,
  input: StageExportInput,
  onProgress: (progress: StageExportProgress) => void,
  signal?: AbortSignal
): Promise<StageExportResult> {
  const doc = await loadStageFile(projectRoot, input.stageId)
  if (!doc) throw new AppError('stage.docNotFound', undefined, '场景文件不存在')

  const shot = doc.shots.find((item) => item.id === input.shotId)
  if (!shot) throw new AppError('stage.shotNotFound', undefined, '镜头不存在')
  if (!doc.cameras.some((camera) => camera.id === shot.cameraId)) {
    throw new AppError('stage.shotCameraMissing', undefined, '镜头引用的机位不存在')
  }

  const size = previewSizeForShot(shot, input.resolution)
  const fps = input.fps === 30 ? 30 : 24
  const rangeStart = Math.max(
    0,
    Math.min(input.startMs ?? 0, shot.durationMs)
  )
  const rangeEnd = Math.max(
    rangeStart,
    Math.min(input.endMs ?? shot.durationMs, shot.durationMs)
  )
  const rangeDuration = rangeEnd - rangeStart
  const total = stagePreviewFrameCount(rangeDuration, fps)

  const exportsDir = join(projectRoot, 'exports')
  const fileName = `白模预演-${Date.now()}.mp4`
  const output = join(exportsDir, fileName)

  await fs.mkdir(exportsDir, { recursive: true })
  ensureRenderChannel('stage')
  const encoding = await resolveEncoding({
    codec: 'h264',
    quality: input.quality,
    hardware: input.hardware
  })

  let lastReported = -1
  const report = (frame: number): void => {
    if (frame === lastReported) return
    lastReported = frame
    onProgress({
      stageId: input.stageId,
      shotId: input.shotId,
      frame,
      total,
      stage: 'rendering'
    })
  }

  try {
    await renderStageSegment({
      doc,
      mode: 'shot',
      shotId: shot.id,
      width: size.width,
      height: size.height,
      fps,
      startFrame: 0,
      endFrame: total,
      rangeStartMs: rangeStart,
      outputPath: output,
      args: encoding.args,
      signal,
      onProgress: report
    })
    throwIfCanceled(signal)
    onProgress({
      stageId: input.stageId,
      shotId: input.shotId,
      frame: total,
      total,
      stage: 'encoding'
    })

    const data = await fs.readFile(output)
    if (data.length === 0) throw new AppError('stage.exportedVideoEmpty', undefined, '导出的视频为空')

    const asset = await ingestAsset({
      projectPath: projectRoot,
      data,
      kind: 'video',
      mime: 'video/mp4',
      model: '导演台白模',
      width: size.width,
      height: size.height
    })

    onProgress({
      stageId: input.stageId,
      shotId: input.shotId,
      frame: total,
      total,
      stage: 'done'
    })

    return { asset, path: `exports/${fileName}` }
  } catch (error) {
    await fs.rm(output, { force: true }).catch(() => undefined)
    if (signal?.aborted || isCanceledError(error)) throw new Error(CANCELED)
    throw error
  }
}

// ---------- 整片导出 ----------

/** 片段编号只覆盖成片里出现过的镜头；素材库里未加入成片的镜头不导片段。 */
function buildShotOrder(
  timeline: ProgramTimeline,
  doc: DirectorStageDoc
): Array<{ shotId: string; index: number; shot: StageShot }> {
  const seen = new Set<string>()
  const order: Array<{ shotId: string; index: number; shot: StageShot }> = []
  for (const segment of [...timeline.segments].sort(
    (a, b) => a.startMs - b.startMs
  )) {
    if (seen.has(segment.shotId)) continue
    const shot = doc.shots.find((item) => item.id === segment.shotId)
    if (!shot) continue
    seen.add(segment.shotId)
    order.push({ shotId: shot.id, index: order.length + 1, shot })
  }
  return order
}

export async function exportStageProgram(
  projectRoot: string,
  input: StageExportInput,
  onProgress: (progress: StageExportProgress) => void,
  signal?: AbortSignal
): Promise<StageExportResult> {
  const doc = await loadStageFile(projectRoot, input.stageId)
  if (!doc) throw new AppError('stage.docNotFound', undefined, '场景文件不存在')

  const timeline = buildProgramTimeline(doc)
  if (timeline.segments.length === 0) throw new AppError('stage.programNoShots', undefined, '成片还没有镜头')

  const fps = input.fps === 30 ? 30 : 24
  const sliced = input.startMs !== undefined || input.endMs !== undefined
  const items: StageExportItems = {
    previs: true,
    clips: false,
    frames: false,
    overview: false,
    shotList: false,
    script: false,
    ...input.items,
    ...(sliced
      ? {
          clips: false,
          frames: false,
          overview: false,
          shotList: false,
          script: false
        }
      : {})
  }
  const frameDensity: StageFrameDensity =
    input.frameDensity === 'first-only' ? 'first-only' : 'three'
  const firstShot = doc.shots.find(
    (item) => item.id === timeline.segments[0]!.shotId
  )
  if (!firstShot) throw new AppError('stage.programShotMissing', undefined, '成片镜头不存在')

  const size = previewSizeForShot(firstShot, input.resolution)
  const rangeStart = Math.max(
    0,
    Math.min(input.startMs ?? 0, timeline.durationMs)
  )
  const rangeEnd = Math.max(
    rangeStart,
    Math.min(input.endMs ?? timeline.durationMs, timeline.durationMs)
  )
  const rangeDuration = rangeEnd - rangeStart
  const total = stagePreviewFrameCount(rangeDuration, fps)

  const stamp = Date.now()
  const relativeDir = `exports/previs/${stamp}`
  const dir = join(projectRoot, relativeDir)
  const output = join(dir, '整片.mp4')
  await fs.mkdir(dir, { recursive: true })

  const shotOrder = buildShotOrder(timeline, doc)
  const orderById = new Map(shotOrder.map((item) => [item.shotId, item]))
  const labels: Record<string, { shotLabel?: string; caption?: string }> = {}
  for (const order of shotOrder) {
    labels[order.shotId] = {
      shotLabel: translate('stage', 'render.shotLabel', {
        number: order.index,
        total: shotOrder.length
      }),
      ...(order.shot.caption ? { caption: order.shot.caption } : {})
    }
  }

  ensureRenderChannel('stage')
  const encoding = await resolveEncoding({
    codec: 'h264',
    quality: input.quality,
    hardware: input.hardware
  })

  const reportVideoProgress = (frame: number): void => {
    onProgress({
      stageId: input.stageId,
      frame,
      total,
      stage: 'rendering'
    })
  }

  try {
    try {
      await renderProgramVideo({
        doc,
        width: size.width,
        height: size.height,
        fps,
        totalFrames: total,
        rangeStartMs: rangeStart,
        labels,
        output,
        tempDir: join(dir, '.segments'),
        encoding,
        forceSingle: false,
        signal,
        onProgress: reportVideoProgress
      })
    } catch (error) {
      if (signal?.aborted || isCanceledError(error)) throw error
      if (!encoding.hardware) throw error
      // 硬件编码运行时失败：自动回退软件编码 + 单 worker
      const software = await resolveEncoding({
        codec: 'h264',
        quality: input.quality,
        hardware: false
      })
      await fs.rm(output, { force: true }).catch(() => undefined)
      await renderProgramVideo({
        doc,
        width: size.width,
        height: size.height,
        fps,
        totalFrames: total,
        rangeStartMs: rangeStart,
        labels,
        output,
        tempDir: join(dir, '.segments'),
        encoding: software,
        forceSingle: true,
        signal,
        onProgress: reportVideoProgress
      })
    }
    throwIfCanceled(signal)
    onProgress({
      stageId: input.stageId,
      frame: total,
      total,
      stage: 'encoding'
    })

    // 每镜片段：独立渲染 clean 帧，不再从整片循环里拆分
    const finished: StageExportClip[] = []
    if (items.clips && shotOrder.length > 0) {
      const cpuCount = availableParallelism?.() ?? 4
      const concurrency = Math.max(
        1,
        Math.min(
          frameWorkerCount(shotOrder.length * 60, cpuCount, encoding.hardware),
          Math.min(2, shotOrder.length)
        )
      )
      let cursor = 0
      const renderClip = async (): Promise<void> => {
        while (cursor < shotOrder.length) {
          const order = shotOrder[cursor]!
          cursor += 1
          throwIfCanceled(signal)
          const fileName = `第${String(order.index).padStart(2, '0')}镜.mp4`
          const clipPath = join(dir, fileName)
          const frames = stagePreviewFrameCount(order.shot.durationMs, fps)
          await renderStageSegment({
            doc,
            mode: 'shot',
            shotId: order.shotId,
            width: size.width,
            height: size.height,
            fps,
            startFrame: 0,
            endFrame: frames,
            rangeStartMs: 0,
            outputPath: clipPath,
            args: encoding.args,
            signal,
            onProgress: () => undefined
          })
          const data = await fs.readFile(clipPath)
          if (data.length === 0) {
            throw new AppError('stage.exportedClipEmpty', undefined, '导出的镜头片段为空')
          }
          const asset = await ingestAsset({
            projectPath: projectRoot,
            data,
            kind: 'video',
            mime: 'video/mp4',
            model: '导演台白模',
            width: size.width,
            height: size.height
          })
          finished.push({
            shotId: order.shotId,
            index: order.index,
            asset,
            path: asset.path
          })
          onProgress({
            stageId: input.stageId,
            frame: finished.length,
            total: shotOrder.length,
            stage: 'clips',
            clipIndex: finished.length,
            clipTotal: shotOrder.length
          })
        }
      }
      await Promise.all(
        Array.from({ length: concurrency }, () => renderClip())
      )
    }
    throwIfCanceled(signal)

    // 分镜图 / 鸟瞰：静态帧数量少，使用单个隐藏窗口串行渲染
    const frameAssets: StageExportFrame[] = []
    const frameBuffers = new Map<string, Buffer[]>()
    let overview: { asset: GeneratedAsset; path: string } | undefined
    if (items.frames || items.overview) {
      const stillWin = createStageRenderWindow(size.width, size.height)
      try {
        await stillWin.loadURL(stageRenderUrl())
        await stillWin.webContents.executeJavaScript(
          `window.__setStageProgram(${JSON.stringify({
            doc,
            width: size.width,
            height: size.height,
            fps
          })})`
        )
        if (items.frames) {
          const labelsByDensity =
            frameDensity === 'first-only' ? ['首'] : ['首', '中', '尾']
          const framesDir = join(dir, 'frames')
          await fs.mkdir(framesDir, { recursive: true })
          const totalFrames = shotOrder.length * labelsByDensity.length
          let doneFrames = 0

          for (const order of shotOrder) {
            const times =
              frameDensity === 'first-only'
                ? [0]
                : [
                    0,
                    order.shot.durationMs / 2,
                    Math.max(0, order.shot.durationMs - 1000 / fps)
                  ]
            const buffers: Buffer[] = []
            for (const [labelIndex, label] of labelsByDensity.entries()) {
              throwIfCanceled(signal)
              const dataUrl = (await stillWin.webContents.executeJavaScript(
                `window.__renderShotFrame(${JSON.stringify(order.shotId)}, ${JSON.stringify(times[labelIndex])})`
              )) as string
              const buffer = Buffer.from(dataUrl.split(',')[1] ?? '', 'base64')
              if (buffer.length === 0) {
                throw new AppError('stage.storyboardFrameEmpty', undefined, '分镜图为空')
              }
              buffers.push(buffer)

              const fileName = `第${String(order.index).padStart(2, '0')}镜-${label}.jpg`
              await fs.writeFile(join(framesDir, fileName), buffer)
              const asset = await ingestAsset({
                projectPath: projectRoot,
                data: buffer,
                kind: 'image',
                mime: 'image/jpeg',
                model: '导演台分镜图',
                width: size.width,
                height: size.height
              })
              frameAssets.push({
                shotId: order.shotId,
                label: `第${String(order.index).padStart(2, '0')}镜 · ${label}`,
                asset,
                path: asset.path
              })
              doneFrames += 1
              onProgress({
                stageId: input.stageId,
                frame: doneFrames,
                total: totalFrames,
                stage: 'frames'
              })
            }
            frameBuffers.set(order.shotId, buffers)
          }
        }
        if (items.overview) {
          throwIfCanceled(signal)
          const dataUrl = (await stillWin.webContents.executeJavaScript(
            `window.__renderOverview(${size.width}, ${size.height})`
          )) as string
          const buffer = Buffer.from(dataUrl.split(',')[1] ?? '', 'base64')
          if (buffer.length === 0) {
            throw new AppError('stage.overviewEmpty', undefined, '场景鸟瞰为空')
          }
          await fs.writeFile(join(dir, '鸟瞰.jpg'), buffer)
          const asset = await ingestAsset({
            projectPath: projectRoot,
            data: buffer,
            kind: 'image',
            mime: 'image/jpeg',
            model: '导演台鸟瞰',
            width: size.width,
            height: size.height
          })
          overview = { asset, path: asset.path }
        }
      } finally {
        if (!stillWin.isDestroyed()) stillWin.destroy()
      }
    }

    const documents: StageExportDocument[] = []
    if (items.shotList || items.script) {
      const rows = buildShotList(doc, timeline)
      if (items.shotList) {
        const csv = shotListToCsv(rows)
        const markdown = shotListToMarkdown(rows)
        const html = buildShotListHtml(rows, frameBuffers)
        await fs.writeFile(join(dir, '镜头表.csv'), csv, 'utf8')
        await fs.writeFile(join(dir, '镜头表.md'), markdown, 'utf8')
        await fs.writeFile(join(dir, '镜头表.html'), html, 'utf8')
        documents.push({ label: '白模镜头表.csv', text: csv })
        documents.push({ label: '白模镜头表', text: markdown })
      }
      if (items.script) {
        const script = buildShotScript(rows)
        await fs.writeFile(join(dir, '分镜脚本.md'), script, 'utf8')
        documents.push({ label: '分镜脚本', text: script })
      }
      onProgress({
        stageId: input.stageId,
        frame: 1,
        total: 1,
        stage: 'shot-list'
      })
    }

    const data = await fs.readFile(output)
    if (data.length === 0) throw new AppError('stage.exportedVideoEmpty', undefined, '导出的视频为空')
    const asset = await ingestAsset({
      projectPath: projectRoot,
      data,
      kind: 'video',
      mime: 'video/mp4',
      model: '导演台白模',
      width: size.width,
      height: size.height
    })

    onProgress({
      stageId: input.stageId,
      frame: total,
      total,
      stage: 'done'
    })

    // 分镜图和片段已 ingest，删除重复文件；保留整片、镜头表、脚本和鸟瞰源文件
    await fs.rm(join(dir, 'frames'), {
      recursive: true,
      force: true
    }).catch(() => undefined)
    for (const order of shotOrder) {
      await fs
        .rm(join(dir, `第${String(order.index).padStart(2, '0')}镜.mp4`), {
          force: true
        })
        .catch(() => undefined)
    }

    return {
      asset,
      path: asset.path,
      ...(finished.length
        ? { clips: finished.sort((a, b) => a.index - b.index) }
        : {}),
      ...(frameAssets.length ? { frames: frameAssets } : {}),
      ...(overview ? { overview } : {}),
      ...(documents.length ? { documents } : {})
    }
  } catch (error) {
    const aborted = signal?.aborted === true || isCanceledError(error)
    if (aborted) {
      // 取消时清理本次导出的中间目录
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
      throw new Error(CANCELED)
    }
    // 失败时保留 exports/previs/<时间戳>/ 便于排查
    throw error
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function buildShotListHtml(
  rows: StageShotRow[],
  frames: Map<string, Buffer[]>
): string {
  const body = rows
    .map((row) => {
      const buffers = frames.get(row.shotId) ?? []
      const images = buffers
        .map(
          (buffer) =>
            `<img src="data:image/jpeg;base64,${buffer.toString('base64')}" alt="${escapeHtml(row.shotId)}">`
        )
        .join('')
      return `<tr>
  <td>${row.programNumber || '—'}</td>
  <td>${row.number}</td>
  <td>${(row.durationMs / 1000).toFixed(1)}s</td>
  <td>${escapeHtml(row.cameraName)}</td>
  <td>${escapeHtml(row.framing)}</td>
  <td>${escapeHtml(row.shotSize)}</td>
  <td>${escapeHtml(row.angle)}</td>
  <td>${escapeHtml(row.movement)}</td>
  <td>${escapeHtml(row.subjects.join('、') || '—')}</td>
  <td>${escapeHtml(row.caption || '—')}</td>
  <td>${escapeHtml(row.note || '—')}</td>
  <td class="frames">${images || '—'}</td>
</tr>`
    })
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>白模镜头表</title>
<style>
body{font-family:system-ui,"Microsoft YaHei",sans-serif;margin:24px;color:#111}
h1{font-size:20px}
table{border-collapse:collapse;width:100%;font-size:12px}
th,td{border:1px solid #ccc;padding:6px;vertical-align:top;text-align:left}
th{background:#f4f4f4;position:sticky;top:0}
.frames img{width:160px;margin:0 4px 4px 0;border:1px solid #ddd}
</style>
</head>
<body>
<h1>白模镜头表</h1>
<table>
<thead><tr><th>成片镜号</th><th>素材镜号</th><th>时长</th><th>机位</th><th>构图</th><th>景别</th><th>角度</th><th>运镜</th><th>主体</th><th>台词</th><th>备注</th><th>分镜图</th></tr></thead>
<tbody>
${body}
</tbody>
</table>
</body>
</html>`
}

function buildShotScript(rows: StageShotRow[]): string {
  return [
    '# 白模分镜脚本',
    '',
    ...rows.flatMap((row) => [
      `## ${row.programNumber ? `第${row.programNumber}镜` : '未播'} · 素材第${row.number}镜`,
      '',
      `- 时间：${(row.startMs / 1000).toFixed(1)}s – ${(row.endMs / 1000).toFixed(1)}s`,
      `- 机位：${row.cameraName} · ${row.shotSize} · ${row.angle} · ${row.movement}`,
      `- 主体：${row.subjects.join('、') || '—'}`,
      ...(row.caption ? [`- 台词：${row.caption}`] : []),
      ...(row.note ? [`- 备注：${row.note}`] : []),
      ''
    ])
  ].join('\n')
}
