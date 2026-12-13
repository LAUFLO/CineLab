import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { probeVideo } from './media'

const MAX_VIDEO_SECONDS = 10
const MAX_VIDEO_EDGE = 480

function componentBases(): string[] {
  const appData = process.env.APPDATA
  const xdg = process.env.XDG_CONFIG_HOME
  return [
    appData ? join(appData, 'cinelab', 'components') : '',
    xdg ? join(xdg, 'cinelab', 'components') : '',
    join(homedir(), '.config', 'cinelab', 'components'),
    join(process.cwd(), 'components')
  ].filter(Boolean)
}

async function firstExisting(candidates: string[]): Promise<string> {
  for (const candidate of candidates) {
    try {
      await fs.access(candidate)
      return candidate
    } catch {
      // try next
    }
  }
  throw new Error('matting_runtime_missing')
}

async function resolveRuntime(): Promise<{
  python: string
  worker: string
  models: string
}> {
  const python = await firstExisting(
    process.env.CINELAB_PYTHON
      ? [process.env.CINELAB_PYTHON]
      : componentBases().map((base) =>
          process.platform === 'win32'
            ? join(base, 'depth-runtime', 'python', 'python.exe')
            : join(base, 'depth-runtime', 'python', 'bin', 'python3')
        )
  )
  const worker = await firstExisting(
    process.env.CINELAB_VISION_WORKER
      ? [process.env.CINELAB_VISION_WORKER]
      : [join(process.cwd(), 'resources', 'vision-worker', 'worker.py')]
  )
  const models = await firstExisting(
    process.env.CINELAB_VISION_MODELS
      ? [process.env.CINELAB_VISION_MODELS]
      : componentBases().map((base) => join(base, 'vision-models', 'models'))
  )
  return { python, worker, models }
}

function runWorker(
  task: string,
  args: string[],
  options: {
    signal?: AbortSignal
    onProgress?: (percent: number) => void
  }
): Promise<void> {
  return new Promise((resolve, reject) => {
    void resolveRuntime().then((runtime) => {
      if (options.signal?.aborted) {
        reject(new Error('cancelled'))
        return
      }
      const child = spawn(
        runtime.python,
        [runtime.worker, '--task', task, '--models', runtime.models, ...args],
        {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' }
        }
      )
      let stderr = ''
      let aborted = false
      const onAbort = (): void => {
        aborted = true
        child.kill('SIGKILL')
      }
      options.signal?.addEventListener('abort', onAbort, { once: true })
      const onStdout = (chunk: Buffer): void => {
        for (const line of chunk.toString().split(/\r?\n/)) {
          if (!line.trim()) continue
          try {
            const event = JSON.parse(line) as {
              stage?: string
              percent?: number
            }
            if (event.stage === 'progress' && typeof event.percent === 'number') {
              options.onProgress?.(event.percent)
            }
          } catch {
            // ignore non-JSON output
          }
        }
      }
      child.stdout?.on('data', onStdout)
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr = `${stderr}${chunk.toString()}`.slice(-8000)
      })
      child.on('error', (error) => {
        options.signal?.removeEventListener('abort', onAbort)
        reject(error)
      })
      child.on('close', (code) => {
        options.signal?.removeEventListener('abort', onAbort)
        if (aborted) reject(new Error('cancelled'))
        else if (code === 0) {
          options.onProgress?.(100)
          resolve()
        } else {
          reject(new Error(`matting failed (${code}): ${stderr.slice(-500)}`))
        }
      })
    }, reject)
  })
}

function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2)
}

export function planMatteVideo(probe: {
  width: number
  height: number
  fps: number
  duration: number
}): { width: number; height: number; fps: number; frames: number } {
  const scale = Math.min(1, MAX_VIDEO_EDGE / Math.max(probe.width, probe.height))
  const width = even(probe.width * scale)
  const height = even(probe.height * scale)
  const fps = probe.fps > 0 ? probe.fps : 24
  const frames = Math.max(1, Math.round(probe.duration * fps))
  return { width, height, fps, frames }
}

export async function matteImage(
  input: string,
  output: string,
  options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {}
): Promise<void> {
  await runWorker(
    'matte-image',
    ['--input', input, '--output', output],
    options
  )
}

export async function matteVideo(
  input: string,
  output: string,
  options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {}
): Promise<void> {
  const probe = await probeVideo(input)
  if (probe.duration > MAX_VIDEO_SECONDS + 0.1) {
    throw new Error(`video longer than ${MAX_VIDEO_SECONDS}s`)
  }
  const { width, height, fps, frames } = planMatteVideo(probe)
  await runWorker(
    'matte-video',
    [
      '--input',
      input,
      '--output',
      output,
      '--ffmpeg',
      process.env.CINELAB_FFMPEG_PATH ??
        join(
          process.cwd(),
          'node_modules',
          'ffmpeg-static',
          process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
        ),
      '--width',
      String(width),
      '--height',
      String(height),
      '--fps',
      String(fps),
      '--frames',
      String(frames)
    ],
    options
  )
}
