import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { runFfmpeg } from './media'

export interface TranscriptSegment {
  startMs: number
  endMs: number
  text: string
}

interface WhisperSegment {
  offsets?: { from?: number; to?: number }
  timestamps?: { from?: string; to?: string }
  text?: string
}

interface WhisperJson {
  result?: { language?: string }
  transcription?: WhisperSegment[]
}

function parseTimestamp(value: string): number {
  const match = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(value)
  if (!match) return 0
  return (
    Number(match[1]) * 3_600_000 +
    Number(match[2]) * 60_000 +
    Number(match[3]) * 1000 +
    Number(match[4].padEnd(3, '0').slice(0, 3))
  )
}

export function parseWhisperJson(raw: unknown): {
  segments: TranscriptSegment[]
  language?: string
} {
  const data = (raw ?? {}) as WhisperJson
  const segments: TranscriptSegment[] = []
  for (const item of data.transcription ?? []) {
    const text = (item.text ?? '').trim()
    if (!text) continue
    let startMs = item.offsets?.from
    let endMs = item.offsets?.to
    if (typeof startMs !== 'number' || typeof endMs !== 'number') {
      startMs = item.timestamps?.from
        ? parseTimestamp(item.timestamps.from)
        : 0
      endMs = item.timestamps?.to
        ? parseTimestamp(item.timestamps.to)
        : startMs + 1
    }
    startMs = Math.max(0, startMs)
    endMs = Math.max(startMs + 1, endMs)
    segments.push({ startMs, endMs, text })
  }
  return { segments, language: data.result?.language }
}

function srtTime(ms: number): string {
  const total = Math.max(0, Math.round(ms))
  const h = String(Math.floor(total / 3_600_000)).padStart(2, '0')
  const m = String(Math.floor((total % 3_600_000) / 60_000)).padStart(2, '0')
  const s = String(Math.floor((total % 60_000) / 1000)).padStart(2, '0')
  const msPart = String(total % 1000).padStart(3, '0')
  return `${h}:${m}:${s},${msPart}`
}

export function formatSrt(segments: TranscriptSegment[]): string {
  return segments
    .map(
      (segment, index) =>
        `${index + 1}\n${srtTime(segment.startMs)} --> ${srtTime(
          segment.endMs
        )}\n${segment.text}\n`
    )
    .join('\n')
}

interface WhisperRuntime {
  binary: string
  model: string
}

function componentBases(): string[] {
  const appData = process.env.APPDATA
  const xdg = process.env.XDG_CONFIG_HOME
  const home = homedir()
  return [
    appData ? join(appData, 'cinelab', 'components') : '',
    xdg ? join(xdg, 'cinelab', 'components') : '',
    join(home, '.config', 'cinelab', 'components'),
    join(process.cwd(), 'components')
  ].filter(Boolean)
}

export async function resolveWhisperRuntime(): Promise<WhisperRuntime> {
  const binaryCandidates = process.env.CINELAB_WHISPER_BIN
    ? [process.env.CINELAB_WHISPER_BIN]
    : componentBases().map((base) =>
        join(
          base,
          'whisper-runtime',
          'Release',
          process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'
        )
      )
  let binary: string | null = null
  for (const candidate of binaryCandidates) {
    try {
      await fs.access(candidate)
      binary = candidate
      break
    } catch {
      // try next
    }
  }
  if (!binary) throw new Error('whisper_runtime_missing')
  const model = process.env.CINELAB_WHISPER_MODEL
  const candidates = model
    ? [model]
    : componentBases().flatMap((base) => [
        join(base, 'whisper-model-base', 'ggml-large-v3-turbo-q5_0.bin'),
        join(base, 'whisper-model', 'ggml-large-v3-turbo-q5_0.bin')
      ])
  for (const candidate of candidates) {
    try {
      await fs.access(candidate)
      return { binary, model: candidate }
    } catch {
      // try next
    }
  }
  throw new Error('whisper_model_missing')
}

function runWhisper(
  runtime: WhisperRuntime,
  wav: string,
  outBase: string,
  signal: AbortSignal | undefined,
  onProgress: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('cancelled'))
      return
    }
    const child = spawn(
      runtime.binary,
      [
        '-m',
        runtime.model,
        '-f',
        wav,
        '-l',
        'auto',
        '-oj',
        '-of',
        outBase,
        '--print-progress'
      ],
      {
        cwd: dirname(runtime.binary),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )
    let stderr = ''
    let aborted = false
    const onAbort = (): void => {
      aborted = true
      child.kill('SIGKILL')
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    const onData = (chunk: Buffer): void => {
      const text = chunk.toString()
      stderr = `${stderr}${text}`.slice(-8000)
      const match = /progress\s*=\s*(\d+)%/i.exec(text)
      if (match) onProgress(Number(match[1]))
    }
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onData)
    child.on('error', (error) => {
      signal?.removeEventListener('abort', onAbort)
      reject(error)
    })
    child.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort)
      if (aborted) reject(new Error('cancelled'))
      else if (code === 0) resolve()
      else reject(new Error(`whisper failed (${code}): ${stderr.slice(-500)}`))
    })
  })
}

/** 从视频/音频提取 16k 单声道 WAV。 */
export async function extractAudioWav(
  input: string,
  output: string,
  signal?: AbortSignal
): Promise<void> {
  await runFfmpeg(
    ['-y', '-i', input, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', output],
    { signal, timeoutMs: 300_000 }
  )
}

/** 转写并写出 SRT，onProgress 0-100。 */
export async function transcribeToSrt(
  input: string,
  output: string,
  options: {
    signal?: AbortSignal
    onProgress?: (percent: number) => void
  } = {}
): Promise<{ segments: TranscriptSegment[]; language?: string }> {
  const runtime = await resolveWhisperRuntime()
  const dir = join(
    process.env.TEMP ?? process.env.TMPDIR ?? homedir(),
    `cinelab-transcribe-${Date.now()}-${Math.random().toString(36).slice(2)}`
  )
  await fs.mkdir(dir, { recursive: true })
  const wav = join(dir, 'audio.wav')
  const outBase = join(dir, 'result')
  try {
    options.onProgress?.(1)
    await extractAudioWav(input, wav, options.signal)
    options.onProgress?.(30)
    await runWhisper(runtime, wav, outBase, options.signal, (percent) => {
      options.onProgress?.(30 + Math.round(percent * 0.7))
    })
    const raw = JSON.parse(await fs.readFile(`${outBase}.json`, 'utf8')) as unknown
    const result = parseWhisperJson(raw)
    await fs.writeFile(output, formatSrt(result.segments), 'utf8')
    options.onProgress?.(100)
    return result
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}
