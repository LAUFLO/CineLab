import type { TimelineCommand } from './timeline-commands'
import {
  createClip,
  mainTrackId,
  MIN_CLIP_MS,
  type TimelineClip,
  type TimelineDoc,
  type TimelineMediaRef,
  type TextStyle
} from './timeline-schema'
import { createSubtitleTextStyle, subtitleWordsToClipWords } from './timeline-subtitles'

export interface ScriptSegment {
  index: number
  text: string
}

export interface ScriptFilmSegmentInput {
  text: string
  durationMs: number
  audio?: TimelineMediaRef
  words?: Array<{ startMs: number; endMs: number; text: string }>
}

export interface ScriptVisualInput {
  media: TimelineMediaRef
  durationMs?: number
}

export interface ScriptFilmPlanInput {
  segments: ScriptFilmSegmentInput[]
  visuals?: ScriptVisualInput[]
  subtitleStyle?: Partial<TextStyle>
  /** 分段之间留白，默认 0 */
  gapMs?: number
}

export interface ScriptFilmPlan {
  commands: TimelineCommand[]
  totalMs: number
  spanMs: number
  subtitleCount: number
  audioCount: number
  visualCount: number
}

/** 粗估朗读时长：中文约 4.2 字/秒，标点产生短暂停顿；用于无 TTS 降级 */
export function estimateSpeechDurationMs(text: string): number {
  const value = text.trim()
  if (!value) return 0
  const chars = value.replace(/\s+/g, '').length
  const pauses = (value.match(/[。！？!?；;，,、：:]/g) ?? []).length
  return Math.min(30_000, Math.max(1200, Math.round(chars * 240 + pauses * 120)))
}

/** 文案拆句：按换行与句末标点切分，超长句再按逗号或长度切分 */
export function splitScriptSegments(text: string, maxChars = 60): ScriptSegment[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []
  const raw: string[] = []
  for (const line of normalized.split('\n')) {
    const trimmedLine = line.trim()
    if (!trimmedLine) continue
    const pieces = trimmedLine
      .split(/(?<=[。！？!?；;])/)
      .map((piece) => piece.trim())
      .filter(Boolean)
    for (const piece of pieces) {
      if (piece.length <= maxChars) {
        raw.push(piece)
        continue
      }
      const commaPieces = piece
        .split(/(?<=[，,、：:])/)
        .map((item) => item.trim())
        .filter(Boolean)
      let buffer = ''
      for (const part of commaPieces) {
        if (buffer && (buffer + part).length > maxChars) {
          raw.push(buffer)
          buffer = part
        } else {
          buffer += part
        }
        while (buffer.length > maxChars) {
          raw.push(buffer.slice(0, maxChars))
          buffer = buffer.slice(maxChars)
        }
      }
      if (buffer) raw.push(buffer)
    }
  }
  return raw.map((value, index) => ({ index, text: value }))
}

/**
 * 生成文案成片命令计划：字幕按分段铺轨、可选配音音频、可选视觉素材循环铺满。
 * 纯函数，不调用 TTS/媒体探测；时长由调用方传入。
 */
export function buildScriptFilmPlan(
  base: TimelineDoc,
  input: ScriptFilmPlanInput
): ScriptFilmPlan {
  const segments = input.segments.filter((segment) => segment.text.trim() && segment.durationMs > 0)
  if (segments.length === 0) {
    return {
      commands: [],
      totalMs: 0,
      spanMs: 0,
      subtitleCount: 0,
      audioCount: 0,
      visualCount: 0
    }
  }
  const gapMs = Math.max(0, Math.round(input.gapMs ?? 0))
  const subtitleTrack =
    base.tracks.find((track) => track.kind === 'subtitle') ??
    base.tracks.find((track) => track.kind === 'video' && !track.locked) ??
    base.tracks[0]
  const audioTrack = base.tracks.find((track) => track.kind === 'audio' && !track.locked)
  const mainId = mainTrackId(base)
  const mainTrack = base.tracks.find((track) => track.id === mainId && !track.locked) ?? null

  const commands: TimelineCommand[] = []
  const clips: TimelineClip[] = []
  let cursor = 0
  let subtitleCount = 0
  let audioCount = 0
  let visualCount = 0

  // 先排字幕与配音，得到总时长
  for (const segment of segments) {
    const durationMs = Math.max(MIN_CLIP_MS, Math.round(segment.durationMs))
    if (subtitleTrack) {
      const words = subtitleWordsToClipWords(segment.words, durationMs)
      const text = createSubtitleTextStyle(segment.text, {
        ...input.subtitleStyle,
        ...(words
          ? { words, wordHighlight: input.subtitleStyle?.wordHighlight ?? { enabled: true, activeColor: '#ffd84d', activeScale: 1.08, bold: true } }
          : {})
      })
      clips.push(
        createClip({
          trackId: subtitleTrack.id,
          kind: 'text',
          name: segment.text.slice(0, 60),
          startMs: cursor,
          durationMs,
          text
        })
      )
      subtitleCount += 1
    }
    if (audioTrack && segment.audio) {
      clips.push(
        createClip({
          trackId: audioTrack.id,
          kind: 'audio',
          name: segment.text.slice(0, 40),
          startMs: cursor,
          durationMs,
          media: segment.audio
        })
      )
      audioCount += 1
    }
    cursor += durationMs + gapMs
  }
  const totalMs = Math.max(0, cursor - gapMs)

  // 视觉素材循环铺满主轨
  const visuals = (input.visuals ?? []).filter((item) => item.media)
  if (mainTrack && visuals.length > 0 && totalMs > 0) {
    let visualCursor = 0
    let visualIndex = 0
    let guard = 0
    while (visualCursor < totalMs - MIN_CLIP_MS && guard < 5000) {
      guard += 1
      const visual = visuals[visualIndex % visuals.length]
      visualIndex += 1
      const natural = visual.durationMs && visual.durationMs > 0 ? visual.durationMs : visual.media.kind === 'image' ? 5000 : 3000
      const durationMs = Math.max(MIN_CLIP_MS, Math.min(Math.round(natural), Math.round(totalMs - visualCursor)))
      clips.push(
        createClip({
          trackId: mainTrack.id,
          kind: visual.media.kind === 'image' ? 'image' : 'video',
          name: visual.media.path.split(/[\\/]/).pop() ?? '素材',
          startMs: visualCursor,
          durationMs,
          media: visual.media
        })
      )
      visualCount += 1
      visualCursor += durationMs
    }
  }

  if (clips.length > 0) commands.push({ op: 'addClips', clips })
  return {
    commands,
    totalMs,
    spanMs: totalMs,
    subtitleCount,
    audioCount,
    visualCount
  }
}
