import type { ClipWord, TextStyle, WordHighlight } from './timeline-schema'

export const DEFAULT_SUBTITLE_MIN_MS = 200

export interface SubtitleCueLike {
  startMs: number
  endMs: number
  text?: string
}

export const DEFAULT_WORD_HIGHLIGHT: WordHighlight = {
  enabled: false,
  activeColor: '#ffd84d',
  activeScale: 1,
  bold: false
}

/**
 * 字幕重叠时截短前一条到后一条开始；截短后不足最小时长则丢弃前一条。
 * 返回新数组与调整计数，不修改入参。
 */
export function resolveSubtitleOverlaps<T extends SubtitleCueLike>(
  cues: readonly T[],
  minDurationMs = DEFAULT_SUBTITLE_MIN_MS
): { cues: T[]; trimmed: number; dropped: number } {
  const sorted = cues
    .map((cue) => ({ ...cue }))
    .sort((a, b) => a.startMs - b.startMs)
  const result: T[] = []
  let trimmed = 0
  let dropped = 0

  for (const cue of sorted) {
    const previous = result[result.length - 1]
    if (previous && previous.endMs > cue.startMs) {
      const nextEnd = cue.startMs
      if (nextEnd - previous.startMs >= minDurationMs) {
        previous.endMs = nextEnd
        trimmed += 1
      } else {
        result.pop()
        dropped += 1
      }
    }
    result.push(cue)
  }

  return { cues: result, trimmed, dropped }
}

/** 把转录结果里的词级时间映射为片段内 0-1 比例 */
export function subtitleWordsToClipWords(
  words: ReadonlyArray<{ startMs: number; endMs: number; text: string }> | undefined,
  segmentDurationMs: number
): ClipWord[] | undefined {
  if (!words || words.length === 0) return undefined
  const duration = Math.max(1, segmentDurationMs)
  const result: ClipWord[] = []
  for (const word of words) {
    const text = word.text.trim()
    if (!text) continue
    const at = Math.min(1, Math.max(0, word.startMs / duration))
    result.push({ at, text })
  }
  return result.length > 0 ? result : undefined
}

/** 当前进度对应的词下标；无匹配返回 -1 */
export function resolveActiveWordIndex(
  words: ReadonlyArray<ClipWord> | undefined,
  progress: number
): number {
  if (!words || words.length === 0) return -1
  const value = Math.min(1, Math.max(0, progress))
  let active = -1
  for (let index = 0; index < words.length; index += 1) {
    if (words[index].at <= value + 1e-6) active = index
    else break
  }
  return active
}

/** 统一的字幕默认样式：桌面、移动端、Agent 共用（白字黑边阴影） */
export function createSubtitleTextStyle(
  content: string,
  overrides: Partial<TextStyle> = {}
): TextStyle {
  const base: TextStyle = {
    content,
    fontFamily: 'Arial',
    fontSize: 64,
    color: '#ffffff',
    bold: false,
    italic: false,
    align: 'center',
    stroke: { color: '#000000', width: 2 },
    shadow: { color: '#000000', blur: 8, offsetX: 0, offsetY: 2 }
  }
  return { ...base, ...overrides }
}

/** 判断词列表是否与正文大致连续（用于决定能否显示逐词高亮） */
export function isWordSequenceUsable(clip: {
  text?: Pick<TextStyle, 'content' | 'words'>
}): boolean {
  const words = clip.text?.words
  if (!words || words.length === 0) return false
  const joined = words.map((word) => word.text).join('')
  const content = (clip.text?.content ?? '').replace(/\s+/g, '')
  const comparable = joined.replace(/\s+/g, '')
  if (!content || !comparable) return false
  return comparable === content || content.includes(comparable)
}
