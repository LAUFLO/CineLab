import { randomUUID } from 'node:crypto'
import { AppError } from '@shared/errors'
import type {
  FilmStudy,
  FilmStudyAudiencePoint,
  FilmStudyFrame,
  FilmStudyMacroAnalysis,
  FilmStudySegment,
  FilmStudyStoryLine,
  FilmStudySubtitle
} from '@shared/film-study'

export const AI_SCHEMA = {
  type: 'object',
  required: ['segments'],
  properties: {
    macroAnalysis: {
      type: 'object',
      properties: {
        overallStructure: { type: 'string' },
        narrativeStrategy: { type: 'string' },
        rhythmPattern: { type: 'string' },
        informationStrategy: { type: 'string' },
        coreCreativeIntent: { type: 'string' },
        writingLessons: { type: 'array', items: { type: 'string' } }
      }
    },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        required: ['startTime', 'endTime', 'title', 'type'],
        properties: {
          startTime: { type: 'number' },
          endTime: { type: 'number' },
          title: { type: 'string' },
          type: { type: 'string' },
          segmentFunction: { type: 'string' },
          keyBeats: { type: 'string' },
          creativeIntent: { type: 'string' },
          techniques: { type: 'string' },
          audienceExperience: { type: 'string' },
          notes: { type: 'string' },
          primaryLine: { type: 'string' },
          sharedLines: { type: 'array', items: { type: 'string' } },
          structureRole: { type: 'string' }
        }
      }
    },
    storyLines: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string' },
          subtitle: { type: 'string' },
          description: { type: 'string' }
        }
      }
    },
    audienceCurvePoints: {
      type: 'array',
      items: {
        type: 'object',
        required: ['time', 'intensity', 'title'],
        properties: {
          time: { type: 'number' },
          intensity: { type: 'number' },
          valence: { type: 'number' },
          emotionType: { type: 'string' },
          rhythmRole: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' }
        }
      }
    }
  }
}

export function packageFrameName(frame: FilmStudyFrame): string {
  const tenths = Math.round(frame.time * 10)
  const minutes = Math.floor(tenths / 600)
  const seconds = Math.floor((tenths % 600) / 10)
  const fraction = tenths % 10
  return `frame_${String(frame.index).padStart(6, '0')}_${String(minutes).padStart(2, '0')}-${String(seconds).padStart(2, '0')}-${fraction}.jpg`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function normalizeSegments(
  raw: unknown,
  duration: number
): FilmStudySegment[] {
  if (!Array.isArray(raw)) return []

  return raw
    .filter(isRecord)
    .map((item): FilmStudySegment | null => {
      const startTime = readNumber(item.startTime)
      const endTime = readNumber(item.endTime)
      if (startTime === undefined || endTime === undefined) return null
      if (endTime <= startTime) return null

      const start = Math.max(0, Math.min(startTime, duration))
      const end = Math.max(0, Math.min(endTime, duration))
      if (end <= start) return null

      return {
        id: randomUUID(),
        startTime: start,
        endTime: end,
        title: readText(item.title) ?? '未命名段落',
        type: readText(item.type) ?? '过渡',
        segmentFunction: readText(item.segmentFunction),
        keyBeats: readText(item.keyBeats),
        creativeIntent: readText(item.creativeIntent),
        techniques: readText(item.techniques),
        audienceExperience: readText(item.audienceExperience),
        notes: readText(item.notes),
        primaryLine: readText(item.primaryLine),
        sharedLines: Array.isArray(item.sharedLines)
          ? item.sharedLines
              .map(readText)
              .filter((value): value is string => Boolean(value))
          : undefined,
        structureRole: readText(item.structureRole)
      }
    })
    .filter((item): item is FilmStudySegment => item !== null)
    .sort((a, b) => a.startTime - b.startTime)
}

export function normalizeFilmStudyAnalysis(
  study: FilmStudy,
  input: unknown
): FilmStudy {
  const payload = isRecord(input) ? input : { segments: input }
  const segments = normalizeSegments(payload.segments, study.duration)

  if (segments.length === 0) {
    throw new AppError(
      'filmStudy.noUsableSegments',
      undefined,
      'AI 结果里没有可用段落，请检查 segments 时间范围'
    )
  }

  let macroAnalysis: FilmStudyMacroAnalysis | undefined
  if (isRecord(payload.macroAnalysis)) {
    macroAnalysis = {
      overallStructure: readText(payload.macroAnalysis.overallStructure),
      narrativeStrategy: readText(payload.macroAnalysis.narrativeStrategy),
      rhythmPattern: readText(payload.macroAnalysis.rhythmPattern),
      informationStrategy: readText(payload.macroAnalysis.informationStrategy),
      coreCreativeIntent: readText(payload.macroAnalysis.coreCreativeIntent),
      writingLessons: Array.isArray(payload.macroAnalysis.writingLessons)
        ? payload.macroAnalysis.writingLessons
            .map(readText)
            .filter((item): item is string => Boolean(item))
        : undefined
    }
  }

  const storyLines: FilmStudyStoryLine[] | undefined = Array.isArray(
    payload.storyLines
  )
    ? payload.storyLines
        .filter(isRecord)
        .map((item) => ({
          id: randomUUID(),
          title: readText(item.title) ?? '未命名剧情线',
          subtitle: readText(item.subtitle),
          description: readText(item.description)
        }))
    : undefined

  const audienceCurvePoints: FilmStudyAudiencePoint[] | undefined =
    Array.isArray(payload.audienceCurvePoints)
      ? payload.audienceCurvePoints
          .filter(isRecord)
          .map((item): FilmStudyAudiencePoint | null => {
            const time = readNumber(item.time)
            if (time === undefined) return null
            return {
              id: randomUUID(),
              time: Math.max(0, Math.min(time, study.duration)),
              intensity: Math.max(
                0,
                Math.min(100, readNumber(item.intensity) ?? 50)
              ),
              valence: readNumber(item.valence),
              emotionType: readText(item.emotionType) ?? 'neutral',
              rhythmRole: readText(item.rhythmRole),
              title: readText(item.title) ?? '情绪点',
              description: readText(item.description)
            }
          })
          .filter(
            (item): item is FilmStudyAudiencePoint => item !== null
          )
      : undefined

  return {
    ...study,
    segments,
    ...(macroAnalysis ? { macroAnalysis } : {}),
    ...(storyLines ? { storyLines } : {}),
    ...(audienceCurvePoints ? { audienceCurvePoints } : {}),
    aiImportedAt: new Date().toISOString()
  }
}

function parseSrtTime(value: string): number | null {
  const match = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(value)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const millis = Number(match[4].padEnd(3, '0'))
  return hours * 3600 + minutes * 60 + seconds + millis / 1000
}

export function parseSrt(text: string): FilmStudySubtitle[] {
  const normalized = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
  const blocks = normalized.split(/\n{2,}/)
  const subtitles: FilmStudySubtitle[] = []

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((line) => line.trimEnd())
      .filter((line) => line.length > 0)
    if (lines.length === 0) continue

    const timeIndex = lines.findIndex((line) => line.includes('-->'))
    if (timeIndex < 0) continue

    const [startRaw, endRaw] = lines[timeIndex].split('-->')
    const startTime = parseSrtTime(startRaw)
    const endTime = parseSrtTime(endRaw)
    if (
      startTime === null ||
      endTime === null ||
      endTime <= startTime
    ) {
      continue
    }

    const content = lines
      .slice(timeIndex + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (!content) continue

    subtitles.push({ startTime, endTime, text: content })
  }

  return subtitles.sort((a, b) => a.startTime - b.startTime)
}

function formatSrtTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000))
  const hours = Math.floor(total / 3_600_000)
  const minutes = Math.floor((total % 3_600_000) / 60_000)
  const secs = Math.floor((total % 60_000) / 1000)
  const millis = total % 1000
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`
}

export function buildSrt(subtitles: FilmStudySubtitle[]): string {
  return (
    subtitles
      .slice()
      .sort((a, b) => a.startTime - b.startTime)
      .map(
        (subtitle, index) =>
          `${index + 1}\n${formatSrtTime(subtitle.startTime)} --> ${formatSrtTime(subtitle.endTime)}\n${subtitle.text}`
      )
      .join('\n\n') + '\n'
  )
}
