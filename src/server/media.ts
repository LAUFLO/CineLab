import { spawn } from 'node:child_process'
import { join } from 'node:path'

function candidateFfmpeg(): string {
  if (process.env.CINELAB_FFMPEG_PATH) return process.env.CINELAB_FFMPEG_PATH
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  return join(process.cwd(), 'node_modules', 'ffmpeg-static', exe)
}

const FFMPEG = candidateFfmpeg()

export class MediaProcessError extends Error {
  constructor(readonly stderr: string) {
    super('media_process_failed')
  }
}

export class MediaCancelledError extends Error {
  constructor() {
    super('media_process_cancelled')
  }
}

interface RunOptions {
  timeoutMs?: number
  captureStdout?: boolean
  signal?: AbortSignal
  onProgress?: (percent: number) => void
  durationSeconds?: number
}

function timeToSeconds(match: RegExpMatchArray): number {
  return (
    Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
  )
}

export function runFfmpeg(args: string[], options: RunOptions = {}): Promise<Buffer> {
  const timeoutMs = options.timeoutMs ?? 300_000
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new MediaCancelledError())
      return
    }
    const child = spawn(FFMPEG, args, {
      windowsHide: true,
      stdio: ['ignore', options.captureStdout ? 'pipe' : 'ignore', 'pipe']
    })
    const out: Buffer[] = []
    let stderr = ''
    let total = options.durationSeconds
    let lastPercent = -1
    const cancel = (): void => {
      child.kill()
    }
    options.signal?.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(() => {
      child.kill()
      reject(new MediaProcessError(`timeout after ${timeoutMs}ms`))
    }, timeoutMs)
    if (options.captureStdout && child.stdout) {
      child.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    }
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString()
      stderr = `${stderr}${text}`.slice(-8000)
      if (!total) {
        const duration = text.match(
          /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/
        )
        if (duration) total = timeToSeconds(duration)
      }
      if (!options.onProgress || !total) return
      const times = [...text.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)]
      const last = times.at(-1)
      if (!last) return
      const percent = Math.min(
        99,
        Math.max(0, Math.round((timeToSeconds(last) / total) * 100))
      )
      if (percent !== lastPercent) {
        lastPercent = percent
        options.onProgress(percent)
      }
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', cancel)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', cancel)
      if (options.signal?.aborted) {
        reject(new MediaCancelledError())
      } else if (code === 0) {
        options.onProgress?.(100)
        resolve(Buffer.concat(out))
      } else {
        reject(new MediaProcessError(stderr))
      }
    })
  })
}

/** 按时间点抓取一帧 PNG。 */
export async function extractFramePng(
  input: string,
  time: number,
  options: { signal?: AbortSignal } = {}
): Promise<Buffer> {
  return runFfmpeg(
    [
      '-y',
      '-ss',
      Math.max(0, time).toFixed(3),
      '-i',
      input,
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      'pipe:1'
    ],
    {
      captureStdout: true,
      timeoutMs: 60_000,
      signal: options.signal
    }
  )
}

/** 转码为 H.264/AAC MP4；可截取片段。 */
export async function transcodeToMp4(
  input: string,
  output: string,
  options: {
    start?: number
    duration?: number
    signal?: AbortSignal
    onProgress?: (percent: number) => void
  } = {}
): Promise<void> {  const args = ['-y', '-nostats']
  if (typeof options.start === 'number' && options.start > 0) {
    args.push('-ss', options.start.toFixed(3))
  }
  args.push('-i', input)
  if (typeof options.duration === 'number' && options.duration > 0) {
    args.push('-t', options.duration.toFixed(3))
  }
  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-movflags',
    '+faststart',
    output
  )
  await runFfmpeg(args, {
    signal: options.signal,
    onProgress: options.onProgress,
    durationSeconds: options.duration
  })
}

export interface VideoProbe {
  width: number
  height: number
  fps: number
  duration: number
}

/** 从 ffmpeg stderr 读取视频尺寸、帧率与时长。 */
export async function probeVideo(input: string): Promise<VideoProbe> {
  let stderr = ''
  try {
    await runFfmpeg(['-hide_banner', '-i', input])
  } catch (error) {
    if (error instanceof MediaProcessError) stderr = error.stderr
    else throw error
  }
  const size = /,\s*(\d{2,5})x(\d{2,5})[\s,]/.exec(stderr)
  const fps = /([\d.]+)\s+fps/.exec(stderr)
  const duration = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr)
  if (!size || !duration) throw new Error('media_probe_failed')
  return {
    width: Number(size[1]),
    height: Number(size[2]),
    fps: fps ? Number(fps[1]) : 24,
    duration:
      Number(duration[1]) * 3600 +
      Number(duration[2]) * 60 +
      Number(duration[3])
  }
}
