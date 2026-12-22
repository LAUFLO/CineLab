import { spawn } from 'node:child_process'
import type {
  TimelineExportQuality,
  TimelineExportSettings,
  TimelineVideoCodec
} from '@shared/ipc-contract'
import { ffmpegBinary } from './ffmpeg'

export type ExportQuality = TimelineExportQuality

/** 导演台/剪辑室共用的编码设置；缺省 h264 + high + 自动硬件编码 */
export interface ExportEncodingSettings {
  codec?: TimelineVideoCodec
  quality?: ExportQuality
  crf?: number
  hardware?: boolean
}

export interface EncodingPlan {
  codec: TimelineVideoCodec
  crf: number
  hardware: boolean
  hardwareName: string | null
  args: string[]
}

const QUALITY_CRF: Record<ExportQuality, Record<TimelineVideoCodec, number>> = {
  high: { h264: 18, hevc: 22, av1: 30 },
  balanced: { h264: 23, hevc: 28, av1: 36 },
  compact: { h264: 28, hevc: 32, av1: 42 }
}

export function resolveExportCrf(
  codec: TimelineVideoCodec,
  settings?: Pick<TimelineExportSettings, 'crf' | 'quality'> | ExportEncodingSettings
): number {
  if (typeof settings?.crf === 'number' && Number.isFinite(settings.crf)) {
    return Math.min(63, Math.max(0, Math.round(settings.crf)))
  }
  const quality = settings?.quality ?? 'high'
  return QUALITY_CRF[quality]?.[codec] ?? QUALITY_CRF.high[codec]
}

export function softwareEncoderArgs(
  codec: TimelineVideoCodec,
  crf: number
): string[] {
  if (codec === 'hevc') {
    return [
      '-c:v',
      'libx265',
      '-preset',
      'medium',
      '-crf',
      String(crf),
      '-pix_fmt',
      'yuv420p',
      '-tag:v',
      'hvc1'
    ]
  }
  if (codec === 'av1') {
    return [
      '-c:v',
      'libaom-av1',
      '-crf',
      String(crf),
      '-b:v',
      '0',
      '-cpu-used',
      '6',
      '-row-mt',
      '1',
      '-pix_fmt',
      'yuv420p'
    ]
  }
  return [
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    String(crf),
    '-pix_fmt',
    'yuv420p'
  ]
}

export function hardwareEncoderArgs(
  codec: TimelineVideoCodec,
  encoder: string,
  crf: number
): string[] {
  const tag = codec === 'hevc' ? ['-tag:v', 'hvc1'] : []
  if (encoder.includes('nvenc')) {
    return [
      '-c:v',
      encoder,
      '-preset',
      'p4',
      '-rc',
      'vbr',
      '-cq',
      String(crf),
      '-b:v',
      '0',
      '-pix_fmt',
      'yuv420p',
      ...tag
    ]
  }
  if (encoder.includes('qsv')) {
    return [
      '-c:v',
      encoder,
      '-global_quality',
      String(crf),
      '-pix_fmt',
      'yuv420p',
      ...tag
    ]
  }
  if (encoder.includes('amf')) {
    return [
      '-c:v',
      encoder,
      '-quality',
      'balanced',
      '-rc',
      'cqp',
      '-qp_i',
      String(crf),
      '-qp_p',
      String(crf),
      '-pix_fmt',
      'yuv420p',
      ...tag
    ]
  }
  if (encoder.includes('videotoolbox')) {
    const quality = Math.max(1, Math.min(100, Math.round(100 - crf * 2)))
    return [
      '-c:v',
      encoder,
      '-q:v',
      String(quality),
      '-pix_fmt',
      'yuv420p',
      ...tag
    ]
  }
  return softwareEncoderArgs(codec, crf)
}

/** 并行渲染 worker 数量：按 CPU 核数保守上限 4；硬件编码并发上限 2 */
export function frameWorkerCount(
  totalFrames: number,
  cpuCount: number,
  hardware = false
): number {
  const safeCpu = Math.max(1, Math.floor(cpuCount))
  const cpuCap = Math.max(1, Math.min(4, safeCpu - 1))
  const hardwareCap = hardware ? Math.min(cpuCap, 2) : cpuCap
  const frameCap = Math.max(1, Math.floor(totalFrames / 12))
  return Math.max(1, Math.min(hardwareCap, frameCap))
}

export function splitFrameRanges(
  totalFrames: number,
  workers: number
): Array<{ startFrame: number; endFrame: number }> {
  const count = Math.max(1, Math.min(workers, Math.max(1, totalFrames)))
  const base = Math.floor(totalFrames / count)
  const remainder = totalFrames % count
  const ranges: Array<{ startFrame: number; endFrame: number }> = []
  let cursor = 0
  for (let index = 0; index < count; index += 1) {
    const length = base + (index < remainder ? 1 : 0)
    if (length <= 0) continue
    ranges.push({ startFrame: cursor, endFrame: cursor + length })
    cursor += length
  }
  return ranges
}

function captureFfmpeg(
  args: string[]
): Promise<{ code: number; stdout: string; stderr: string }> {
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

let encoderListCache: Promise<Set<string>> | null = null
const encoderTestCache = new Map<string, Promise<boolean>>()

async function listAvailableEncoders(): Promise<Set<string>> {
  if (!encoderListCache) {
    encoderListCache = captureFfmpeg(['-hide_banner', '-encoders']).then(
      ({ stdout }) => {
        const names = new Set<string>()
        for (const line of stdout.split(/\r?\n/)) {
          const match = /^\s*V\S*\s+(\S+)/.exec(line)
          if (match) names.add(match[1])
        }
        return names
      }
    )
  }
  return encoderListCache
}

export function canUseEncoder(name: string): Promise<boolean> {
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

export function hardwareCandidates(codec: TimelineVideoCodec): string[] {
  if (process.platform === 'darwin') {
    return [`${codec}_videotoolbox`]
  }
  if (process.platform === 'win32') {
    return [`${codec}_nvenc`, `${codec}_qsv`, `${codec}_amf`]
  }
  return [`${codec}_nvenc`, `${codec}_qsv`]
}

export async function pickHardwareEncoder(
  codec: TimelineVideoCodec,
  settings?: Pick<TimelineExportSettings, 'hardware'> | ExportEncodingSettings
): Promise<string | null> {
  if (settings?.hardware === false) return null
  for (const candidate of hardwareCandidates(codec)) {
    if (await canUseEncoder(candidate)) return candidate
  }
  return null
}

export async function resolveEncoding(
  settings?: TimelineExportSettings | ExportEncodingSettings
): Promise<EncodingPlan> {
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
