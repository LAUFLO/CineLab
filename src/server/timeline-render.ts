import { existsSync, promises as fs } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import type { TimelineClip, TimelineDoc } from '@shared/timeline-schema'
import { runFfmpeg } from './media'
import type { WatermarkPosition } from './settings'

function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function mediaPath(projectRoot: string, clip: TimelineClip): string | null {
  if (!clip.media || clip.media.scope !== 'project') return null
  const absolute = resolve(projectRoot, clip.media.path)
  return isInside(projectRoot, absolute) ? absolute : null
}

function visibleVideoClips(doc: TimelineDoc): TimelineClip[] {
  const tracks = new Map(doc.tracks.map((track) => [track.id, track]))
  return doc.clips
    .filter((clip) => {
      const track = tracks.get(clip.trackId)
      if (!track || track.kind !== 'video' || !track.visible) return false
      return clip.kind === 'video' || clip.kind === 'image'
    })
    .sort((a, b) => a.startMs - b.startMs)
}

function audioClips(doc: TimelineDoc): TimelineClip[] {
  const tracks = new Map(doc.tracks.map((track) => [track.id, track]))
  return doc.clips
    .filter((clip) => {
      const track = tracks.get(clip.trackId)
      if (!track || track.kind !== 'audio' || track.muted || clip.muted) {
        return false
      }
      return clip.kind === 'audio'
    })
    .sort((a, b) => a.startMs - b.startMs)
}

export function timelineDurationMs(doc: TimelineDoc): number {
  return Math.max(
    1,
    ...doc.clips.map((clip) => clip.startMs + clip.durationMs)
  )
}

export interface TimelineBranding {
  watermarkText?: string
  watermarkPosition?: WatermarkPosition
  watermarkOpacity?: number
  /** 片头视频绝对路径；存在且可读时拼接到正片前。 */
  introFile?: string
}

function brandingFont(): string | null {
  const candidates = [
    process.env.CINELAB_FONT_FILE,
    process.platform === 'win32'
      ? join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts', 'arial.ttf')
      : null,
    process.platform === 'win32'
      ? join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts', 'segoeui.ttf')
      : null,
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
    '/System/Library/Fonts/Supplemental/Arial.ttf'
  ].filter((item): item is string => Boolean(item))
  return candidates.find((item) => existsSync(item)) ?? null
}

let drawtextSupported: boolean | null = null

async function hasDrawtextFilter(): Promise<boolean> {
  if (drawtextSupported !== null) return drawtextSupported
  try {
    const out = await runFfmpeg(['-hide_banner', '-filters'], {
      captureStdout: true,
      timeoutMs: 15_000
    })
    drawtextSupported = /(^|\s)drawtext(\s|$)/m.test(out.toString('utf8'))
  } catch {
    drawtextSupported = false
  }
  return drawtextSupported
}

function escapeDrawtext(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
}

function escapeFilterPath(value: string): string {
  return value
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
}

function watermarkFilter(
  input: string,
  output: string,
  width: number,
  height: number,
  branding: TimelineBranding,
  font: string
): string {
  const text = branding.watermarkText?.trim() ?? ''
  const opacity = Math.min(1, Math.max(0, branding.watermarkOpacity ?? 0.7))
  const margin = Math.max(16, Math.round(Math.min(width, height) * 0.03))
  const position = branding.watermarkPosition ?? 'bottom-right'
  const x =
    position === 'top-right' || position === 'bottom-right'
      ? `w-tw-${margin}`
      : String(margin)
  const y =
    position === 'bottom-left' || position === 'bottom-right'
      ? `h-th-${margin}`
      : String(margin)
  const fontSize = Math.max(18, Math.round(Math.min(width, height) / 18))
  return (
    `[${input}]drawtext=fontfile='${escapeFilterPath(font)}':` +
    `text='${escapeDrawtext(text)}':fontcolor=white@${opacity.toFixed(2)}:` +
    `fontsize=${fontSize}:box=1:boxcolor=black@0.35:boxborderw=10:` +
    `shadowcolor=black@0.5:shadowx=2:shadowy=2:x=${x}:y=${y}[${output}]`
  )
}

async function mergeIntro(
  output: string,
  introFile: string,
  width: number,
  height: number,
  fps: number,
  signal?: AbortSignal
): Promise<void> {
  const merged = join(dirname(output), `${Date.now()}-intro.mp4`)
  try {
    await runFfmpeg(
      [
        '-y',
        '-nostats',
        '-i',
        introFile,
        '-i',
        output,
        '-filter_complex',
        `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
          `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps}[iv];` +
          `[1:v]setsar=1[mv];[iv][mv]concat=n=2:v=1:a=0[v]`,
        '-map',
        '[v]',
        '-map',
        '1:a?',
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
        merged
      ],
      { signal, timeoutMs: 600_000 }
    )
    await fs.rm(output, { force: true })
    await fs.rename(merged, output)
  } finally {
    await fs.rm(merged, { force: true }).catch(() => undefined)
  }
}

/** 将时间线视频/图片轨与音频轨合成为 MP4。 */
export async function renderTimeline(
  projectRoot: string,
  doc: TimelineDoc,
  output: string,
  options: {
    signal?: AbortSignal
    onProgress?: (percent: number) => void
    branding?: TimelineBranding
  } = {}
): Promise<void> {
  const width = doc.video.width
  const height = doc.video.height
  const fps = doc.video.fps
  const totalMs = timelineDurationMs(doc)
  const total = totalMs / 1000
  const branding = options.branding
  const font = brandingFont()
  const wantsWatermark =
    Boolean(branding?.watermarkText?.trim()) &&
    (branding?.watermarkOpacity ?? 0.7) > 0
  const brandable =
    wantsWatermark && Boolean(font) && (await hasDrawtextFilter())
  const introFile =
    branding?.introFile && existsSync(branding.introFile)
      ? branding.introFile
      : null
  const wantsIntro = Boolean(introFile)
  const progressShare = wantsIntro ? 0.9 : 1
  const args = ['-y', '-nostats']
  const filters: string[] = []
  const overlays: string[] = []
  let inputIndex = 0

  args.push(
    '-f',
    'lavfi',
    '-i',
    `color=c=black:s=${width}x${height}:r=${fps}:d=${total.toFixed(3)}`
  )
  filters.push(`[0:v]format=yuv420p[base0]`)
  inputIndex += 1

  let baseLabel = 'base0'
  let overlayIndex = 0
  for (const clip of visibleVideoClips(doc)) {
    const file = mediaPath(projectRoot, clip)
    if (!file) continue
    const start = clip.startMs / 1000
    const duration = clip.durationMs / 1000
    if (clip.kind === 'image') {
      args.push('-loop', '1', '-t', duration.toFixed(3), '-i', file)
    } else {
      args.push(
        '-ss',
        (clip.sourceStartMs / 1000).toFixed(3),
        '-t',
        duration.toFixed(3),
        '-i',
        file
      )
    }
    const index = inputIndex
    inputIndex += 1
    filters.push(
      `[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,` +
        `setpts=PTS-STARTPTS+${start.toFixed(3)}/TB[v${index}]`
    )
    const next = `b${overlayIndex}`
    overlays.push(
      `[${baseLabel}][v${index}]overlay=0:0:eof_action=pass:` +
        `enable='between(t,${start.toFixed(3)},${(start + duration).toFixed(
          3
        )})'[${next}]`
    )
    baseLabel = next
    overlayIndex += 1
  }

  if (overlayIndex === 0) {
    throw new Error('timeline has no renderable video or image clips')
  }

  let audioIndex = 0
  const audioLabels: string[] = []
  for (const clip of audioClips(doc)) {
    const file = mediaPath(projectRoot, clip)
    if (!file) continue
    args.push(
      '-ss',
      (clip.sourceStartMs / 1000).toFixed(3),
      '-t',
      (clip.durationMs / 1000).toFixed(3),
      '-i',
      file
    )
    const index = inputIndex
    inputIndex += 1
    const label = `a${audioIndex}`
    filters.push(
      `[${index}:a]asetpts=PTS-STARTPTS,adelay=${Math.round(
        clip.startMs
      )}|${Math.round(clip.startMs)},volume=${clip.volume}[${label}]`
    )
    audioLabels.push(`[${label}]`)
    audioIndex += 1
  }

  if (audioLabels.length > 0) {
    filters.push(
      `${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0[aout]`
    )
  }

  if (brandable && font) {
    const next = 'branded'
    overlays.push(
      watermarkFilter(baseLabel, next, width, height, branding!, font)
    )
    baseLabel = next
  }

  args.push(
    '-filter_complex',
    [...filters, ...overlays].join(';'),
    '-map',
    `[${baseLabel}]`
  )
  if (audioLabels.length > 0) {
    args.push('-map', '[aout]', '-c:a', 'aac')
  } else {
    args.push('-an')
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
    '-r',
    String(fps),
    '-t',
    total.toFixed(3),
    '-movflags',
    '+faststart',
    output
  )

  await runFfmpeg(args, {
    signal: options.signal,
    onProgress: (percent) => {
      options.onProgress?.(Math.round(percent * progressShare))
    },
    durationSeconds: total,
    timeoutMs: 600_000
  })

  if (wantsIntro && introFile) {
    await mergeIntro(output, introFile, width, height, fps, options.signal)
    options.onProgress?.(100)
  }
}
