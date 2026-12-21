import type {
  TimelineExportSettings,
  TimelineExportQuality,
  TimelineVideoCodec
} from '@shared/ipc-contract'

const QUALITY_CRF: Record<TimelineExportQuality, Record<TimelineVideoCodec, number>> = {
  high: { h264: 18, hevc: 22, av1: 30 },
  balanced: { h264: 23, hevc: 28, av1: 36 },
  compact: { h264: 28, hevc: 32, av1: 42 }
}

export function sourceCodecMatches(
  sourceCodec: string | undefined,
  targetCodec: TimelineExportSettings['codec'] | undefined
): boolean {
  if (!targetCodec) return true
  const codec = (sourceCodec ?? '').toLowerCase()
  if (!codec) return false
  if (targetCodec === 'h264') return codec === 'h264' || codec === 'avc1'
  if (targetCodec === 'hevc') return codec === 'hevc' || codec === 'h265'
  if (targetCodec === 'av1') return codec === 'av1'
  return true
}

export function resolveExportCrf(
  codec: TimelineVideoCodec,
  settings?: TimelineExportSettings
): number {
  if (typeof settings?.crf === 'number' && Number.isFinite(settings.crf)) {
    return Math.min(63, Math.max(0, Math.round(settings.crf)))
  }
  const quality = settings?.quality ?? 'high'
  return QUALITY_CRF[quality]?.[codec] ?? QUALITY_CRF.high[codec]
}

export function softwareEncoderArgs(codec: TimelineVideoCodec, crf: number): string[] {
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
