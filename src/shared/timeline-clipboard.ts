import type { TimelineCommand } from './timeline-commands'
import { mainTrackId, newClipId, type TimelineClip, type TimelineDoc, type TimelineTrack } from './timeline-schema'
import { dependentsOf } from './timeline-edit'

export interface TimelineClipboardData {
  clips: TimelineClip[]
  sourceDocId: string
  anchorMs: number
}

/** 复制选中片段，linkage 开启时把主轨片段的依附片段一并复制 */
export function collectClipsForCopy(doc: TimelineDoc, clipIds: string[]): TimelineClip[] {
  const ids = new Set(clipIds)
  if (doc.linkage) {
    const main = mainTrackId(doc)
    for (const clip of doc.clips) {
      if (!ids.has(clip.id) || clip.trackId !== main) continue
      for (const dependent of dependentsOf(doc, clip)) ids.add(dependent.id)
    }
  }
  return doc.clips
    .filter((clip) => ids.has(clip.id))
    .map((clip) => structuredClone(clip))
    .sort((a, b) => a.startMs - b.startMs)
}

export function createClipboardData(doc: TimelineDoc, clipIds: string[]): TimelineClipboardData | null {
  const clips = collectClipsForCopy(doc, clipIds)
  if (clips.length === 0) return null
  const anchorMs = Math.min(...clips.map((clip) => clip.startMs))
  return { clips, sourceDocId: doc.id, anchorMs }
}

function compatibleTrack(
  track: TimelineTrack | undefined,
  clip: TimelineClip
): boolean {
  if (!track || track.locked) return false
  if (clip.kind === 'audio') return track.kind === 'audio'
  if (clip.kind === 'text') return track.kind === 'subtitle'
  return track.kind === 'video'
}

/** 原生轨道不可用（被删/锁定）时寻找一个兼容的未锁定轨道 */
function fallbackTrackId(doc: TimelineDoc, clip: TimelineClip): string | null {
  const candidate =
    clip.kind === 'audio'
      ? doc.tracks.find((track) => track.kind === 'audio')
      : clip.kind === 'text'
        ? doc.tracks.find((track) => track.kind === 'subtitle') ??
          doc.tracks.find((track) => track.kind === 'video')
        : doc.tracks.find((track) => track.kind === 'video')
  return candidate && !candidate.locked ? candidate.id : null
}

export interface PasteClipboardOptions {
  /** 粘贴到指定时间点（通常是播放头）；不传则按复制时相对位置累计偏移 */
  atMs?: number
  /** 指定目标轨道（单轨粘贴） */
  targetTrackId?: string
  /** 无 atMs 时的整体偏移（原地复制用） */
  offsetMs?: number
}

/**
 * 生成粘贴命令：重新生成片段 id，按目标时间/轨道重映射，一次批量命令撤销。
 * 返回命令与新增片段数；无可用片段返回 null。
 */
export function buildPasteCommands(
  doc: TimelineDoc,
  clipboard: TimelineClipboardData,
  options: PasteClipboardOptions = {}
): { commands: TimelineCommand[]; count: number } | null {
  if (clipboard.clips.length === 0) return null
  const earliest = clipboard.anchorMs
  const delta =
    options.atMs !== undefined
      ? options.atMs - earliest
      : (options.offsetMs ?? 0)
  const targetTrack = options.targetTrackId
    ? doc.tracks.find((track) => track.id === options.targetTrackId)
    : undefined
  const pasted: TimelineClip[] = []

  for (const source of clipboard.clips) {
    const clip = structuredClone(source)
    clip.id = newClipId()
    clip.startMs = Math.max(0, clip.startMs + delta)
    if (targetTrack) {
      if (!compatibleTrack(targetTrack, clip)) continue
      clip.trackId = targetTrack.id
    } else {
      const original = doc.tracks.find((track) => track.id === clip.trackId)
      if (original && compatibleTrack(original, clip)) {
        clip.trackId = original.id
      } else {
        const fallback = fallbackTrackId(doc, clip)
        if (!fallback) continue
        clip.trackId = fallback
      }
    }
    pasted.push(clip)
  }

  if (pasted.length === 0) return null
  return {
    commands: [{ op: 'addClips', clips: pasted }],
    count: pasted.length
  }
}

/** 原地复制：相对原位置偏移 offsetMs，生成命令 */
export function buildDuplicateCommands(
  doc: TimelineDoc,
  clipIds: string[],
  offsetMs = 0
): { commands: TimelineCommand[]; count: number; newClipIds: string[] } | null {
  const clipboard = createClipboardData(doc, clipIds)
  if (!clipboard) return null
  const built = buildPasteCommands(doc, clipboard, { offsetMs })
  if (!built) return null
  const clips = built.commands
    .filter((command): command is Extract<TimelineCommand, { op: 'addClips' }> => command.op === 'addClips')
    .flatMap((command) => command.clips)
  return {
    commands: built.commands,
    count: built.count,
    newClipIds: clips.map((clip) => clip.id)
  }
}

