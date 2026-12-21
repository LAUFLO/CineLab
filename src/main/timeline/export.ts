import { BrowserWindow } from 'electron'
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { availableParallelism } from 'node:os'
import type { Writable } from 'node:stream'
import type {
  TimelineExportProgress,
  TimelineExportSettings,
  TimelineVideoCodec
} from '@shared/ipc-contract'
import { AppError } from '@shared/errors'
import { docDurationMs } from '@shared/timeline-layout'
import type { TimelineClip, TimelineDoc } from '@shared/timeline-schema'
import { ffmpegBinary, probeMedia, runFfmpeg } from '../media/ffmpeg'
import { resolveMediaPath } from '../media/paths'
import { buildAudioFilters, collectAudioInputs } from './audio-mix'
import { canUseSimpleConcat } from './fast-path'
import { tryExportStreamCopy } from './stream-copy'
import {
  frameWorkerCount,
  hardwareEncoderArgs,
  resolveExportCrf,
  softwareEncoderArgs,
  splitFrameRanges
} from './export-plan'
import { attachRenderWorker, ensureRenderChannel } from './render-workers'

export type { TimelineExportProgress }

export interface TimelineExportOptions {
  signal?: AbortSignal
  settings?: TimelineExportSettings
}

const CANCELED = '已取消'

interface EncodingPlan {
  codec: TimelineVideoCodec
  crf: number
  hardware: boolean
  hardwareName: string | null
  args: string[]
}

let encoderListCache: Promise<Set<string>> | null = null
const encoderTestCache = new Map<string, Promise<boolean>>()

function captureFfmpeg(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(ffmpegBinary(), args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), 15_000)
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk
    })
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk
    })
    child.on('error', () => {
      clearTimeout(timer)
      resolve({ code: -1, stdout, stderr })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? -1, stdout, stderr })
    })
  })
}

async function listAvailableEncoders(): Promise<Set<string>> {
  if (!encoderListCache) {
    encoderListCache = captureFfmpeg(['-hide_banner', '-encoders']).then(({ stdout }) => {
      const names = new Set<string>()
      for (const line of stdout.split(/\r?\n/)) {
        const match = /^\s*V\S*\s+(\S+)/.exec(line)
        if (match) names.add(match[1])
      }
      return names
    })
  }
  return encoderListCache
}

function canUseEncoder(name: string): Promise<boolean> {
  const cached = encoderTestCache.get(name)
  if (cached) return cached
  const task = (async (): Promise<boolean> => {
    const available = await listAvailableEncoders()
    if (!available.has(name)) return false
    const result = await captureFfmpeg([
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=black:s=256x144:r=10:d=0.2',
      '-frames:v',
      '2',
      '-c:v',
      name,
      '-f',
      'null',
      '-'
    ])
    return result.code === 0
  })()
  encoderTestCache.set(name, task)
  return task
}

function hardwareCandidates(codec: TimelineVideoCodec): string[] {
  if (process.platform === 'darwin') {
    return [`${codec}_videotoolbox`]
  }
  if (process.platform === 'win32') {
    return [`${codec}_nvenc`, `${codec}_qsv`, `${codec}_amf`]
  }
  return [`${codec}_nvenc`, `${codec}_qsv`]
}

async function pickHardwareEncoder(
  codec: TimelineVideoCodec,
  settings?: TimelineExportSettings
): Promise<string | null> {
  if (settings?.hardware === false) return null
  for (const candidate of hardwareCandidates(codec)) {
    if (await canUseEncoder(candidate)) return candidate
  }
  return null
}

async function resolveEncoding(settings?: TimelineExportSettings): Promise<EncodingPlan> {
  const codec: TimelineVideoCodec = settings?.codec ?? 'h264'
  const crf = resolveExportCrf(codec, settings)
  const hardwareName = await pickHardwareEncoder(codec, settings)
  const args = hardwareName
    ? hardwareEncoderArgs(codec, hardwareName, crf)
    : softwareEncoderArgs(codec, crf)
  return {
    codec,
    crf,
    hardware: Boolean(hardwareName),
    hardwareName,
    args
  }
}

function throwIfCanceled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new Error(CANCELED)
}

interface StreamingFfmpeg {
  stdin: Writable
  done: Promise<void>
  kill: () => void
}

/** 启动一个从 stdin 接收 JPEG 帧的 ffmpeg 进程 */
function startFfmpeg(args: string[], signal?: AbortSignal): StreamingFfmpeg {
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

  let settled = false
  let aborted = false
  let onAbort: (() => void) | null = null
  let killTimer: ReturnType<typeof setTimeout> | null = null

  const done = new Promise<void>((resolve, reject) => {
    const finish = (error?: Error): void => {
      if (settled) return
      settled = true
      if (onAbort) signal?.removeEventListener('abort', onAbort)
      if (killTimer) {
        clearTimeout(killTimer)
        killTimer = null
      }
      if (error) reject(error)
      else resolve()
    }

    onAbort = (): void => {
      if (aborted) return
      aborted = true
      child.kill('SIGKILL')
      killTimer = setTimeout(() => finish(new Error(CANCELED)), 5000)
    }

    if (signal?.aborted) {
      onAbort()
    } else {
      signal?.addEventListener('abort', onAbort)
    }

    child.on('error', (error) => finish(error))
    child.on('close', (code) => {
      if (aborted) {
        finish(new Error(CANCELED))
        return
      }
      if (code === 0) finish()
      else finish(new Error(`ffmpeg 失败（退出码 ${code}）：${stderr.slice(-800)}`))
    })
  })

  const stdin = child.stdin
  if (!stdin) throw new AppError('timeline.ffmpegPipeFailed', undefined, '无法创建 ffmpeg 输入管道')

  return {
    stdin,
    done,
    kill: () => child.kill('SIGKILL')
  }
}

/**
 * 快速路径：单视频轨纯拼接，直接交给 ffmpeg，不走逐帧渲染。
 */
async function exportFastPath(
  projectRoot: string,
  doc: TimelineDoc,
  clips: TimelineClip[],
  onProgress: (progress: TimelineExportProgress) => void,
  signal: AbortSignal | undefined,
  encoding: EncodingPlan
): Promise<string> {
  throwIfCanceled(signal)

  const { width, height, fps } = doc.video
  const totalMs = docDurationMs(doc)

  const inputs: string[] = []
  const filters: string[] = []
  const concatLabels: string[] = []
  const probeCache = new Map<string, boolean>()

  for (let index = 0; index < clips.length; index++) {
    const clip = clips[index]
    const path = await resolveMediaPath(projectRoot, clip.media!.path)
    inputs.push('-i', path)
    const start = Math.max(0, clip.sourceStartMs) / 1000
    const duration = Math.max(0.01, clip.durationMs) / 1000
    filters.push(
      `[${index}:v]trim=start=${start.toFixed(3)}:duration=${duration.toFixed(
        3
      )},setpts=PTS-STARTPTS,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps}[v${index}]`
    )
    concatLabels.push(`[v${index}]`)

    let hasAudio = probeCache.get(path)
    if (hasAudio === undefined) {
      hasAudio = (await probeMedia(path).catch(() => null))?.hasAudio ?? false
      probeCache.set(path, hasAudio)
    }

    if (hasAudio && !clip.muted) {
      const parts = [
        `atrim=start=${start.toFixed(3)}:duration=${duration.toFixed(3)}`,
        'asetpts=PTS-STARTPTS',
        `apad=whole_dur=${duration.toFixed(3)}`,
        'aresample=48000',
        'aformat=sample_fmts=fltp:channel_layouts=stereo',
        `volume=${Math.max(0, clip.volume)}`
      ]
      const fadeIn = Math.min(Math.max(0, clip.fadeInMs), clip.durationMs) / 1000
      const fadeOut = Math.min(Math.max(0, clip.fadeOutMs), clip.durationMs) / 1000
      if (fadeIn > 0) {
        parts.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`)
      }
      if (fadeOut > 0) {
        parts.push(
          `afade=t=out:st=${(duration - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(
            3
          )}`
        )
      }
      filters.push(`[${index}:a:0]${parts.join(',')}[a${index}]`)
    } else {
      filters.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${duration.toFixed(
          3
        )},aformat=sample_fmts=fltp:channel_layouts=stereo[a${index}]`
      )
    }
    concatLabels.push(`[a${index}]`)
  }

  filters.push(
    `${concatLabels.join('')}concat=n=${clips.length}:v=1:a=1[outv][outa]`
  )

  const exportsDir = join(projectRoot, 'exports')
  await fs.mkdir(exportsDir, { recursive: true })
  const fileName = `成片-${Date.now()}.mp4`
  const output = join(exportsDir, fileName)

  throwIfCanceled(signal)
  onProgress({ frame: 1, total: 1, stage: 'encoding' })

  try {
    await runFfmpeg(
      [
        '-y',
        ...inputs,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[outv]',
        '-map',
        '[outa]',
        ...encoding.args,
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-t',
        (totalMs / 1000).toFixed(3),
        '-movflags',
        '+faststart',
        output
      ],
      { signal }
    )
    throwIfCanceled(signal)
  } catch (error) {
    await fs.rm(output, { force: true }).catch(() => undefined)
    throw error
  }

  onProgress({ frame: 1, total: 1, stage: 'done' })
  return `exports/${fileName}`
}

function quoteConcatPath(path: string): string {
  return `file '${path.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`
}

async function renderAudioTrack(
  projectRoot: string,
  doc: TimelineDoc,
  totalMs: number,
  audioPath: string,
  signal?: AbortSignal
): Promise<string | null> {
  const audioClips = await collectAudioInputs(projectRoot, doc)
  if (audioClips.length === 0) return null
  const args = ['-y']
  for (const item of audioClips) args.push('-i', item.path)
  const plan = buildAudioFilters(doc, audioClips, 0)
  if (!plan.outputLabel) return null
  args.push(
    '-filter_complex',
    plan.filters.join(';'),
    '-map',
    plan.outputLabel,
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-t',
    (totalMs / 1000).toFixed(3),
    audioPath
  )
  await runFfmpeg(args, { signal })
  return audioPath
}

interface RenderWorkerOptions {
  doc: TimelineDoc
  startFrame: number
  endFrame: number
  fps: number
  segmentPath: string
  url: string
  preloadPath: string
  args: string[]
  signal?: AbortSignal
  onProgress: (frame: number) => void
}

async function renderWorkerSegment(options: RenderWorkerOptions): Promise<void> {
  const {
    doc,
    startFrame,
    endFrame,
    fps,
    segmentPath,
    url,
    preloadPath,
    args,
    signal,
    onProgress
  } = options
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 720,
    webPreferences: {
      backgroundThrottling: false,
      offscreen: false,
      preload: preloadPath
    }
  })
  let ffmpeg: StreamingFfmpeg | null = null
  let detach: () => void = () => undefined
  const abortWindow = (): void => {
    if (!win.isDestroyed()) win.destroy()
  }

  try {
    await win.loadURL(url)
    throwIfCanceled(signal)
    ffmpeg = startFfmpeg(
      [
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-i',
        '-',
        ...args,
        '-an',
        segmentPath
      ],
      signal
    )
    // 取消时子进程 close 可能早于调用方进入 catch，先挂空 catch 避免未处理拒绝告警
    void ffmpeg.done.catch(() => undefined)
    detach = attachRenderWorker(win.webContents.id, {
      stdin: ffmpeg.stdin,
      onProgress: (frame) => onProgress(frame - startFrame + 1)
    })
    await win.webContents.executeJavaScript(`window.__setTimeline(${JSON.stringify(doc)})`)
    throwIfCanceled(signal)
    signal?.addEventListener('abort', abortWindow, { once: true })
    try {
      await win.webContents.executeJavaScript(`window.__renderRange(${startFrame}, ${endFrame}, ${fps})`)
    } finally {
      signal?.removeEventListener('abort', abortWindow)
    }
    throwIfCanceled(signal)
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
    if (signal?.aborted) throw new Error(CANCELED)
    throw error
  } finally {
    detach()
    if (!win.isDestroyed()) win.destroy()
  }
}

async function exportFullPath(
  projectRoot: string,
  doc: TimelineDoc,
  onProgress: (progress: TimelineExportProgress) => void,
  signal: AbortSignal | undefined,
  encoding: EncodingPlan,
  forceSingle = false
): Promise<string> {
  const fps = doc.video.fps
  const totalMs = docDurationMs(doc)
  const totalFrames = Math.max(1, Math.round((totalMs * fps) / 1000))
  const exportsDir = join(projectRoot, 'exports')
  const tempDir = join(projectRoot, '.cache', 'export', randomUUID())
  const fileName = `成片-${Date.now()}.mp4`
  const output = join(exportsDir, fileName)
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  const url = devUrl
    ? `${devUrl}/timeline-render.html`
    : `file://${join(__dirname, '../renderer/timeline-render.html').replace(/\\/g, '/')}`
  const preloadPath = join(__dirname, '../preload/timeline-render.js')

  const localAbort = new AbortController()
  const onParentAbort = (): void => localAbort.abort()
  if (signal?.aborted) localAbort.abort()
  else signal?.addEventListener('abort', onParentAbort, { once: true })

  try {
    throwIfCanceled(signal)
    await fs.mkdir(exportsDir, { recursive: true })
    await fs.mkdir(tempDir, { recursive: true })
    ensureRenderChannel()

    const cpuCount = availableParallelism?.() ?? 4
    const workers = forceSingle
      ? 1
      : frameWorkerCount(totalFrames, cpuCount, encoding.hardware)
    const ranges = splitFrameRanges(totalFrames, workers)
    const audioPath = join(tempDir, 'audio.m4a')
    const audioPromise = renderAudioTrack(
      projectRoot,
      doc,
      totalMs,
      audioPath,
      localAbort.signal
    )
    // 防止先失败时 audioPromise 成为未处理拒绝
    void audioPromise.catch(() => undefined)

    const progressByWorker = ranges.map(() => 0)
    const reportEvery = Math.max(1, Math.floor(totalFrames / 200))
    let lastReported = -1
    const reportProgress = (): void => {
      const done = progressByWorker.reduce((sum, value) => sum + value, 0)
      if (done === totalFrames || done - lastReported >= reportEvery) {
        lastReported = done
        onProgress({ frame: done, total: totalFrames, stage: 'rendering' })
      }
    }

    let firstError: unknown = null
    const tasks = ranges.map((range, index) =>
      renderWorkerSegment({
        doc,
        startFrame: range.startFrame,
        endFrame: range.endFrame,
        fps,
        segmentPath: join(tempDir, `segment-${index}.mp4`),
        url,
        preloadPath,
        args: encoding.args,
        signal: localAbort.signal,
        onProgress: (done) => {
          progressByWorker[index] = Math.min(done, range.endFrame - range.startFrame)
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
    await Promise.allSettled(tasks)
    if (firstError) throw firstError
    const audioFile = await audioPromise
    throwIfCanceled(signal)

    const segments = ranges.map((_, index) => join(tempDir, `segment-${index}.mp4`))
    for (const segment of segments) {
      await fs.access(segment)
    }
    const listPath = join(tempDir, 'concat.ffconcat')
    await fs.writeFile(
      listPath,
      segments.map((segment) => quoteConcatPath(segment)).join('\n'),
      'utf8'
    )
    onProgress({ frame: totalFrames, total: totalFrames, stage: 'encoding' })
    const concatArgs = ['-y', '-f', 'concat', '-safe', '0', '-i', listPath]
    if (audioFile) concatArgs.push('-i', audioFile)
    concatArgs.push('-map', '0:v')
    if (audioFile) concatArgs.push('-map', '1:a')
    concatArgs.push('-c:v', 'copy')
    if (audioFile) concatArgs.push('-c:a', 'copy')
    else concatArgs.push('-an')
    concatArgs.push(
      '-t',
      (totalMs / 1000).toFixed(3),
      '-movflags',
      '+faststart',
      output
    )

    try {
      await runFfmpeg(concatArgs, { signal })
    } catch (error) {
      await fs.rm(output, { force: true }).catch(() => undefined)
      if (ranges.length > 1 && !signal?.aborted && !localAbort.signal.aborted) {
        return await exportFullPath(projectRoot, doc, onProgress, signal, encoding, true)
      }
      throw error
    }

    throwIfCanceled(signal)
    onProgress({ frame: totalFrames, total: totalFrames, stage: 'done' })
    return `exports/${fileName}`
  } catch (error) {
    await fs.rm(output, { force: true }).catch(() => undefined)
    if (signal?.aborted) throw new Error(CANCELED)
    throw error
  } finally {
    signal?.removeEventListener('abort', onParentAbort)
    if (!localAbort.signal.aborted) localAbort.abort()
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
  }
}

/**
 * 时间线导出入口：单轨纯拼接先尝试 stream-copy/快速路径；其余走并行隐藏窗口逐帧 + ffmpeg。
 */
export async function exportTimeline(
  projectRoot: string,
  doc: TimelineDoc,
  onProgress: (progress: TimelineExportProgress) => void,
  options: TimelineExportOptions = {}
): Promise<string> {
  const { signal, settings } = options
  throwIfCanceled(signal)
  const encoding = await resolveEncoding(settings)

  try {
    const fastClips = canUseSimpleConcat(doc)
    if (fastClips) {
      const copied = await tryExportStreamCopy(
        projectRoot,
        doc,
        fastClips,
        onProgress,
        signal,
        settings
      )
      if (copied) return copied
      return await exportFastPath(
        projectRoot,
        doc,
        fastClips,
        onProgress,
        signal,
        encoding
      )
    }
    return await exportFullPath(projectRoot, doc, onProgress, signal, encoding, false)
  } catch (error) {
    if (signal?.aborted) throw error
    if (encoding.hardware) {
      // 硬件编码运行时失败：自动回退软件编码 + 单 worker
      const software = await resolveEncoding({ ...settings, hardware: false })
      const fastClips = canUseSimpleConcat(doc)
      if (fastClips) {
        return await exportFastPath(
          projectRoot,
          doc,
          fastClips,
          onProgress,
          signal,
          software
        )
      }
      return await exportFullPath(projectRoot, doc, onProgress, signal, software, true)
    }
    throw error
  }
}
