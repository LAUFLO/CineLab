import type { AgentToolCallRequest } from '@shared/agent'
import type { OutputRef } from '@shared/canvas-schema'
import type { ClipMove, TimelineCommand } from '@shared/timeline-commands'
import { docDurationMs } from '@shared/timeline-layout'
import {
  MAX_TRACKS,
  TIMELINE_TRANSITION_TYPES,
  createClip,
  createTrack,
  mainTrackId,
  newMarkerId,
  type TimelineBackground,
  type TimelineClip,
  type TimelineDoc
} from '@shared/timeline-schema'
import {
  buildBeatMarkerPlan,
  buildBeatSplitPlan,
  buildMusicBeatSyncPlan,
  buildRemoveSilencePlan,
  buildSplitByShotsPlan
} from '@shared/timeline-tools'
import {
  createSubtitleTextStyle,
  resolveSubtitleOverlaps,
  subtitleWordsToClipWords
} from '@shared/timeline-subtitles'
import { runScriptFilm } from '../studio/script-film'
import { isStudioNode, useCanvasStore } from '../stores/canvas'
import { referencesFromDoc, upstreamSignature } from '../studio/references'
import { applyTimelinePlan } from '../studio/timeline-plan-runner'
import { useTimelineStore } from '../stores/timeline'
import { useStudioStore } from '../stores/studio'
import { useAgentStore } from './agentStore'
import i18n from '../i18n'

const at = i18n.getFixedT(null, 'agent-tools') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export interface TimelineToolResult {
  ok: boolean
  result?: unknown
  error?: string
}

function requireTimeline(scope: { timelineId?: string }): TimelineDoc {
  if (!useStudioStore.getState().open) {
    throw new Error(at('timeline.studioClosed'))
  }
  const doc = useTimelineStore.getState().doc
  if (!doc) throw new Error(at('timeline.timelineNotLoaded'))
  if (scope.timelineId && doc.id !== scope.timelineId) {
    throw new Error(at('timeline.studioSwitched'))
  }
  return doc
}

function findClips(doc: TimelineDoc, clipIds: string[]): TimelineClip[] {
  const clips: TimelineClip[] = []
  for (const clipId of clipIds) {
    const clip = doc.clips.find((item) => item.id === clipId)
    if (!clip) throw new Error(at('timeline.clipNotFound', { clipId }))
    clips.push(clip)
  }
  return clips
}

function clipSummary(clip: TimelineClip): Record<string, unknown> {
  return {
    id: clip.id,
    trackId: clip.trackId,
    kind: clip.kind,
    name: clip.name,
    startMs: Math.round(clip.startMs),
    durationMs: Math.round(clip.durationMs),
    endMs: Math.round(clip.startMs + clip.durationMs),
    sourceStartMs: Math.round(clip.sourceStartMs),
    speed: clip.speed,
    muted: clip.muted,
    volume: clip.volume,
    opacity: clip.opacity,
    ...(clip.media
      ? { mediaPath: clip.media.path, mediaKind: clip.media.kind }
      : {}),
    ...(clip.text
      ? {
          text: clip.text.content.slice(0, 500),
          ...(clip.text.words ? { wordCount: clip.text.words.length } : {}),
          ...(clip.text.wordHighlight?.enabled ? { wordHighlight: true } : {})
        }
      : {}),
    ...(clip.crop ? { crop: clip.crop } : {}),
    ...(clip.transitionIn
      ? {
          transitionIn: clip.transitionIn.type,
          transitionDurationMs: clip.transitionIn.durationMs
        }
      : {})
  }
}

function timelineSummary(doc: TimelineDoc): Record<string, unknown> {
  const state = useTimelineStore.getState()
  return {
    timelineId: doc.id,
    name: doc.name,
    video: doc.video,
    durationMs: Math.round(docDurationMs(doc)),
    playheadMs: Math.round(state.playheadMs),
    selectedClipIds: state.selectedIds,
    clipCount: doc.clips.length,
    trackCount: doc.tracks.length,
    tracks: doc.tracks.map((track) => ({
      id: track.id,
      kind: track.kind,
      name: track.name,
      visible: track.visible,
      muted: track.muted,
      locked: track.locked
    })),
    clips: doc.clips.slice(0, 200).map(clipSummary),
    ...(doc.clips.length > 200 ? { clipsTruncated: true } : {}),
    markers: doc.markers.slice(0, 200).map((marker) => ({
      id: marker.id,
      atMs: marker.atMs,
      label: marker.label,
      ...(marker.color ? { color: marker.color } : {})
    }))
  }
}

function apply(commands: TimelineCommand[], turnId: string): void {
  useTimelineStore.getState().dispatchMany(commands, turnId)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function isMediaClip(clip: TimelineClip): boolean {
  return (
    Boolean(clip.media) &&
    (clip.kind === 'video' || clip.kind === 'audio') &&
    !clip.muted
  )
}

function selectedMediaClips(doc: TimelineDoc): TimelineClip[] {
  const selected = new Set(useTimelineStore.getState().selectedIds)
  return doc.clips.filter((clip) => selected.has(clip.id) && isMediaClip(clip))
}

function unlockedMediaClips(doc: TimelineDoc): TimelineClip[] {
  return doc.clips.filter((clip) => {
    if (!isMediaClip(clip)) return false
    return !clipOnLockedTrack(doc, clip)
  })
}

function clipOnLockedTrack(doc: TimelineDoc, clip: TimelineClip): boolean {
  return doc.tracks.find((item) => item.id === clip.trackId)?.locked === true
}

/** 长任务执行期间如果本轮已结束或取消，立即停止，避免迟到的写操作。 */
function ensureTurnActive(turnId: string): void {
  if (useAgentStore.getState().currentTurnId !== turnId) {
    throw new Error(at('timeline.turnEnded'))
  }
}

function runWithTurn<T>(
  turnId: string,
  promise: Promise<T>,
  onCancel?: () => void
): Promise<T> {
  // MCP 命令没有 CineBot turn，不参与 turn 结束取消。
  const detached = turnId.startsWith('mcp-')
  let settled = false
  return new Promise<T>((resolve, reject) => {
    const timer = setInterval(() => {
      if (settled) return
      if (detached || useAgentStore.getState().currentTurnId === turnId) return
      settled = true
      clearInterval(timer)
      onCancel?.()
      reject(new Error(at('timeline.canceled')))
    }, 500)

    promise.then(
      (value) => {
        if (settled) return
        settled = true
        clearInterval(timer)
        resolve(value)
      },
      (error: unknown) => {
        if (settled) return
        settled = true
        clearInterval(timer)
        reject(error)
      }
    )
  })
}

async function docHasAudio(doc: TimelineDoc): Promise<boolean> {
  if (
    doc.clips.some(
      (clip) => clip.kind === 'audio' && !clip.muted && Boolean(clip.media)
    )
  ) {
    return true
  }

  const paths = [
    ...new Set(
      doc.clips
        .filter(
          (clip) => clip.kind === 'video' && !clip.muted && Boolean(clip.media)
        )
        .map((clip) => clip.media!.path)
    )
  ]
  const probes = await Promise.all(
    paths.map((path) =>
      window.api.media
        .probe(path)
        .then((probe) => probe.hasAudio)
        .catch(() => false)
    )
  )
  return probes.some(Boolean)
}

export async function executeTimelineTool(
  call: AgentToolCallRequest
): Promise<TimelineToolResult> {
  try {
    const doc = requireTimeline(call.scope)
    const turnId = call.turnId

    const handlers: Record<
      string,
      (call: AgentToolCallRequest) => Promise<TimelineToolResult>
    > = {
      timeline_export_subtitles: async () => {

        const path = await window.api.timeline.exportVtt(doc)

        return { ok: true, result: { path } }

      },


      timeline_get: async (call) => {
        return { ok: true, result: timelineSummary(doc) }
      },

      timeline_set_video: async (call) => {
        const width =
          typeof call.args.width === 'number' ? call.args.width : undefined
        const height =
          typeof call.args.height === 'number' ? call.args.height : undefined
        const fps =
          typeof call.args.fps === 'number' ? call.args.fps : undefined
        const rawBackground = call.args.background
        const commands: TimelineCommand[] = []
        let nextVideo = doc.video

        if (width !== undefined && height !== undefined) {
          nextVideo = { ...nextVideo, width, height }
        }
        if (fps !== undefined) {
          nextVideo = { ...nextVideo, fps }
        }
        if (width !== undefined || height !== undefined || fps !== undefined) {
          commands.push({ op: 'setTimelineVideo', video: nextVideo })
        }
        if (rawBackground !== undefined) {
          if (
            !rawBackground ||
            typeof rawBackground !== 'object' ||
            Array.isArray(rawBackground)
          ) {
            return { ok: false, error: at('timeline.backgroundInvalid') }
          }
          const item = rawBackground as Record<string, unknown>
          const type =
            item.type === 'color' || item.type === 'image' ? item.type : 'none'
          const background: TimelineBackground = {
            type,
            ...(type === 'color' && typeof item.color === 'string'
              ? { color: item.color }
              : {}),
            ...(type === 'image' && typeof item.path === 'string'
              ? { path: item.path }
              : {}),
            ...(type === 'image' &&
            (item.scope === 'project' || item.scope === 'global')
              ? { scope: item.scope }
              : {})
          }
          if (type === 'color' && !background.color) {
            return { ok: false, error: at('timeline.backgroundColorRequired') }
          }
          if (type === 'image' && !background.path) {
            return { ok: false, error: at('timeline.backgroundImageRequired') }
          }
          commands.push({ op: 'setTimelineBackground', background })
        }

        if (commands.length === 0) {
          return { ok: false, error: at('timeline.noVideoSettings') }
        }

        apply(commands, turnId)
        const nextDoc = requireTimeline(call.scope)
        return {
          ok: true,
          result: {
            video: nextDoc.video,
            background: nextDoc.background
          }
        }
      },

      timeline_select_clips: async (call) => {
        const clipIds = Array.isArray(call.args.clipIds)
          ? call.args.clipIds.map(String)
          : []
        if (clipIds.length > 0) findClips(doc, clipIds)
        useTimelineStore.getState().select(clipIds)
        return {
          ok: true,
          result: { selectedClipIds: clipIds }
        }
      },

      timeline_move_clips: async (call) => {
        const clipIds = Array.isArray(call.args.clipIds)
          ? call.args.clipIds.map(String)
          : []
        const clips = findClips(doc, clipIds)
        const minStart = Math.min(...clips.map((clip) => clip.startMs))
        const startMs =
          typeof call.args.startMs === 'number' ? call.args.startMs : undefined
        const deltaMs =
          typeof call.args.deltaMs === 'number' ? call.args.deltaMs : undefined
        const offset =
          startMs !== undefined ? startMs - minStart : (deltaMs ?? 0)

        const moves: ClipMove[] = clips.map((clip) => {
          const nextStart = Math.round(clip.startMs + offset)
          if (nextStart < 0) {
            throw new Error(at('timeline.clipStartNegative'))
          }
          return {
            clipId: clip.id,
            startMs: nextStart,
            trackId: clip.trackId
          }
        })

        const mode = call.args.mode === 'overwrite' ? 'overwrite' : 'insert'
        apply([{ op: 'moveClips', moves, mode }], turnId)
        const nextDoc = requireTimeline(call.scope)
        return {
          ok: true,
          result: {
            moves: moves.map((move) => ({
              clipId: move.clipId,
              startMs: move.startMs,
              trackId: move.trackId
            })),
            durationMs: Math.round(docDurationMs(nextDoc))
          }
        }
      },

      timeline_trim_clip: async (call) => {
        const clipId = String(call.args.clipId ?? '')
        findClips(doc, [clipId])
        const edge = call.args.edge === 'start' ? 'start' : 'end'
        const deltaMs = Number(call.args.deltaMs)
        apply(
          [
            {
              op: 'trimClip',
              clipId,
              edge,
              deltaMs,
              ...(typeof call.args.ripple === 'boolean'
                ? { ripple: call.args.ripple }
                : {})
            }
          ],
          turnId
        )
        const nextDoc = requireTimeline(call.scope)
        const clip = nextDoc.clips.find((item) => item.id === clipId)
        return {
          ok: true,
          result: {
            clip: clip ? clipSummary(clip) : null,
            durationMs: Math.round(docDurationMs(nextDoc))
          }
        }
      },

      timeline_split_clips: async (call) => {
        const clipIds = Array.isArray(call.args.clipIds)
          ? call.args.clipIds.map(String)
          : []
        findClips(doc, clipIds)
        const atMs = Math.round(Number(call.args.atMs))
        apply([{ op: 'splitClips', clipIds, atMs }], turnId)
        const nextDoc = requireTimeline(call.scope)
        return {
          ok: true,
          result: {
            atMs,
            clipCount: nextDoc.clips.length,
            durationMs: Math.round(docDurationMs(nextDoc))
          }
        }
      },

      timeline_split_by_shots: async (call) => {
        const clipId = String(call.args.clipId ?? '')
        const clip = findClips(doc, [clipId])[0]
        if (clip.kind !== 'video' || !clip.media || clip.muted) {
          throw new Error(at('timeline.splitByShotsVideoOnly'))
        }
        if (clipOnLockedTrack(doc, clip)) {
          throw new Error(at('timeline.clipTrackLockedSplit'))
        }

        ensureTurnActive(turnId)
        const result = await runWithTurn(
          turnId,
          window.api.timeline.analyze({
            kind: 'shots',
            path: clip.media.path,
            scope: clip.media.scope,
            sourceStartMs: clip.sourceStartMs,
            durationMs: clip.durationMs,
            speed: clip.speed
          })
        )
        ensureTurnActive(turnId)

        const cuts = result.markers.map((marker) => clip.startMs + marker.atMs)
        const plan = buildSplitByShotsPlan(doc, clipId, cuts, {
          ...(typeof call.args.minShotMs === 'number'
            ? { minShotMs: call.args.minShotMs }
            : {}),
          ...(typeof call.args.edgePaddingMs === 'number'
            ? { edgePaddingMs: call.args.edgePaddingMs }
            : {})
        })

        if (plan.commands.length === 0) {
          return {
            ok: true,
            result: {
              applied: false,
              summary: plan.summary,
              cutCount: 0
            }
          }
        }

        applyTimelinePlan(plan, {
          label: at('timeline.planLabelSplitByShots'),
          turnId
        })
        const nextDoc = requireTimeline(call.scope)
        return {
          ok: true,
          result: {
            applied: true,
            summary: plan.summary,
            cutCount: plan.rangeCount,
            clipCount: nextDoc.clips.length,
            durationMs: Math.round(docDurationMs(nextDoc))
          }
        }
      },

      timeline_beat_markers: async (call) => {
        const clipId = String(call.args.clipId ?? '')
        const source = findClips(doc, [clipId])[0]
        if (
          !source.media ||
          (source.kind !== 'video' && source.kind !== 'audio') ||
          source.muted
        ) {
          throw new Error(at('timeline.beatMarkerUnsupported'))
        }

        ensureTurnActive(turnId)
        const result = await runWithTurn(
          turnId,
          window.api.timeline.analyze({
            kind: 'beats',
            path: source.media.path,
            scope: source.media.scope,
            sourceStartMs: source.sourceStartMs,
            durationMs: source.durationMs,
            speed: source.speed
          })
        )
        ensureTurnActive(turnId)

        const beats = result.markers.map(
          (marker) => source.startMs + marker.atMs
        )
        const plan = buildBeatMarkerPlan(doc, beats, {
          ...(typeof call.args.label === 'string'
            ? { label: call.args.label }
            : {}),
          ...(typeof call.args.color === 'string'
            ? { color: call.args.color }
            : {})
        })

        if (plan.commands.length === 0) {
          return {
            ok: true,
            result: {
              applied: false,
              summary: plan.summary,
              markerCount: 0,
              warnings: plan.warnings
            }
          }
        }

        applyTimelinePlan(plan, {
          label: at('timeline.planLabelBeatMarkers'),
          turnId
        })
        return {
          ok: true,
          result: {
            applied: true,
            summary: plan.summary,
            markerCount: plan.rangeCount,
            warnings: plan.warnings
          }
        }
      },

      timeline_beat_split: async (call) => {
        const clipId = String(call.args.clipId ?? '')
        const source = findClips(doc, [clipId])[0]
        if (
          !source.media ||
          (source.kind !== 'video' && source.kind !== 'audio') ||
          source.muted
        ) {
          throw new Error(at('timeline.beatSplitUnsupported'))
        }

        ensureTurnActive(turnId)
        const result = await runWithTurn(
          turnId,
          window.api.timeline.analyze({
            kind: 'beats',
            path: source.media.path,
            scope: source.media.scope,
            sourceStartMs: source.sourceStartMs,
            durationMs: source.durationMs,
            speed: source.speed
          })
        )
        ensureTurnActive(turnId)

        const beats = result.markers.map(
          (marker) => source.startMs + marker.atMs
        )
        const trackId =
          typeof call.args.trackId === 'string'
            ? call.args.trackId
            : source.kind === 'video'
              ? source.trackId
              : undefined
        const plan = buildBeatSplitPlan(doc, beats, {
          ...(trackId ? { trackId } : {}),
          ...(typeof call.args.minGapMs === 'number'
            ? { minGapMs: call.args.minGapMs }
            : {})
        })

        if (plan.commands.length === 0) {
          return {
            ok: true,
            result: {
              applied: false,
              summary: plan.summary,
              cutCount: 0
            }
          }
        }

        applyTimelinePlan(plan, {
          label: at('timeline.planLabelBeatSplit'),
          turnId
        })
        const nextDoc = requireTimeline(call.scope)
        return {
          ok: true,
          result: {
            applied: true,
            summary: plan.summary,
            cutCount: plan.rangeCount,
            clipCount: nextDoc.clips.length,
            durationMs: Math.round(docDurationMs(nextDoc))
          }
        }
      },

      timeline_remove_clips: async (call) => {
        const clipIds = Array.isArray(call.args.clipIds)
          ? call.args.clipIds.map(String)
          : []
        findClips(doc, clipIds)
        apply(
          [
            {
              op: 'removeClips',
              clipIds,
              ...(typeof call.args.ripple === 'boolean'
                ? { ripple: call.args.ripple }
                : {})
            }
          ],
          turnId
        )
        const nextDoc = requireTimeline(call.scope)
        return {
          ok: true,
          result: {
            removedClipIds: clipIds,
            clipCount: nextDoc.clips.length,
            durationMs: Math.round(docDurationMs(nextDoc))
          }
        }
      },

      timeline_update_clip: async (call) => {
        const clipId = String(call.args.clipId ?? '')
        findClips(doc, [clipId])
        const patch =
          call.args.patch &&
          typeof call.args.patch === 'object' &&
          !Array.isArray(call.args.patch)
            ? (call.args.patch as Record<string, unknown>)
            : {}

        const commands: TimelineCommand[] = []
        const { speed, ...rest } = patch
        if (typeof speed === 'number' && Number.isFinite(speed)) {
          commands.push({ op: 'setClipSpeed', clipId, speed })
        }
        if (Object.keys(rest).length > 0) {
          commands.push({
            op: 'updateClip',
            clipId,
            patch: rest as Partial<TimelineClip>
          })
        }
        if (commands.length === 0) {
          return { ok: false, error: at('timeline.noProperties') }
        }

        apply(commands, turnId)
        const nextDoc = requireTimeline(call.scope)
        const clip = nextDoc.clips.find((item) => item.id === clipId)
        return {
          ok: true,
          result: { clip: clip ? clipSummary(clip) : null }
        }
      },

      timeline_set_track: async (call) => {
        const trackId = String(call.args.trackId ?? '')
        if (!doc.tracks.some((track) => track.id === trackId)) {
          throw new Error(at('timeline.trackNotFound', { trackId }))
        }
        const flag =
          call.args.flag === 'visible' ||
          call.args.flag === 'muted' ||
          call.args.flag === 'locked'
            ? call.args.flag
            : 'visible'
        apply(
          [
            {
              op: 'setTrackFlag',
              trackId,
              flag,
              value: Boolean(call.args.value)
            }
          ],
          turnId
        )
        const track = requireTimeline(call.scope).tracks.find(
          (item) => item.id === trackId
        )
        return {
          ok: true,
          result: {
            track: track
              ? {
                  id: track.id,
                  name: track.name,
                  visible: track.visible,
                  muted: track.muted,
                  locked: track.locked
                }
              : null
          }
        }
      },

      timeline_add_marker: async (call) => {
        const atMs = Math.round(Number(call.args.atMs))
        const marker = {
          id: newMarkerId(),
          atMs,
          label: typeof call.args.label === 'string' ? call.args.label : '标记',
          ...(typeof call.args.color === 'string'
            ? { color: call.args.color }
            : {})
        }
        apply([{ op: 'addMarker', marker }], turnId)
        return { ok: true, result: { marker } }
      },

      timeline_auto_subtitles: async (call) => {
        const explicitId =
          typeof call.args.clipId === 'string' ? call.args.clipId.trim() : ''
        const state = useTimelineStore.getState()
        let source: TimelineClip | undefined

        if (explicitId) {
          source = findClips(doc, [explicitId])[0]
          if (
            !source.media ||
            (source.kind !== 'video' && source.kind !== 'audio')
          ) {
            throw new Error(at('timeline.autoSubtitleUnsupported'))
          }
        } else {
          const selected = new Set(state.selectedIds)
          source = doc.clips.find(
            (clip) => selected.has(clip.id) && isMediaClip(clip)
          )
        }

        if (!source && doc.clips.length === 0) {
          throw new Error(at('timeline.timelineEmpty'))
        }

        const status = await window.api.components.status()
        const missing = ['whisper-runtime', 'whisper-model'].filter(
          (kind) =>
            status.find((item) => item.kind === kind)?.state !== 'installed'
        )
        if (missing.length > 0) {
          throw new Error(at('timeline.subtitleComponentMissing'))
        }
        ensureTurnActive(turnId)

        const result = await runWithTurn(
          turnId,
          window.api.timeline.transcribe(
            source?.media
              ? {
                  mode: 'clip',
                  path: source.media.path,
                  scope: source.media.scope,
                  sourceStartMs: source.sourceStartMs,
                  durationMs: source.durationMs,
                  speed: source.speed
                }
              : { mode: 'timeline', doc }
          ),
          () => {
            void window.api.timeline.cancelTranscribe()
          }
        )

        if (result.segments.length === 0) {
          return { ok: false, error: at('timeline.noSpeechDetected') }
        }

        const latest = requireTimeline(call.scope)
        let track = latest.tracks.find(
          (item) => item.kind === 'subtitle' && !item.locked
        )
        const commands: TimelineCommand[] = []
        if (!track) {
          if (latest.tracks.length >= MAX_TRACKS) {
            throw new Error(at('timeline.subtitleTrackLimit'))
          }
          track = createTrack('subtitle', '字幕 1')
          commands.push({ op: 'addTrack', track })
        }

        const subtitleTrackId = track.id
        const speed = clamp(source?.speed ?? 1, 0.1, 10)
        const timed = result.segments.map((segment) => {
          const startMs = Math.max(
            0,
            Math.round(
              source ? source.startMs + segment.startMs / speed : segment.startMs
            )
          )
          const durationMs = Math.max(
            200,
            Math.round(source ? segment.durationMs / speed : segment.durationMs)
          )
          return {
            startMs,
            endMs: startMs + durationMs,
            durationMs,
            text: segment.text,
            words: segment.words
          }
        })
        const clips = resolveSubtitleOverlaps(timed).cues.map((segment) => {
          const durationMs = Math.max(200, segment.endMs - segment.startMs)
          const words = subtitleWordsToClipWords(segment.words, durationMs)
          return createClip({
            trackId: subtitleTrackId,
            kind: 'text',
            name: segment.text.slice(0, 60),
            startMs: segment.startMs,
            durationMs,
            text: createSubtitleTextStyle(segment.text, {
              ...(words
                ? {
                    words,
                    wordHighlight: {
                      enabled: true,
                      activeColor: '#ffd84d',
                      activeScale: 1.08,
                      bold: true
                    }
                  }
                : {})
            })
          })
        })
        if (clips.length === 0) {
          return { ok: false, error: at('timeline.noSpeech') }
        }
        commands.push({ op: 'addClips', clips })
        apply(commands, turnId)
        useTimelineStore.getState().select([clips[0].id])

        return {
          ok: true,
          result: {
            trackId: subtitleTrackId,
            clipCount: clips.length,
            language: result.language ?? null,
            sourceClipId: source?.id ?? null
          }
        }
      },

      timeline_remove_silence: async (call) => {
        const explicitIds = Array.isArray(call.args.clipIds)
          ? call.args.clipIds.map(String)
          : []
        let targets: TimelineClip[]
        let scopedTrackIds: string[] | undefined

        if (explicitIds.length > 0) {
          targets = findClips(doc, explicitIds)
          const invalid = targets.find((clip) => !isMediaClip(clip))
          if (invalid) {
            throw new Error(at('timeline.clipNotMedia', { clipId: invalid.id }))
          }
          const locked = targets.find((clip) => clipOnLockedTrack(doc, clip))
          if (locked) {
            throw new Error(
              at('timeline.clipTrackLocked', { clipId: locked.id })
            )
          }
          scopedTrackIds = [...new Set(targets.map((clip) => clip.trackId))]
        } else {
          const selected = selectedMediaClips(doc)
          if (selected.length > 0) {
            const locked = selected.find((clip) => clipOnLockedTrack(doc, clip))
            if (locked) {
              throw new Error(
                at('timeline.clipTrackLocked', { clipId: locked.id })
              )
            }
            targets = selected
            scopedTrackIds = [...new Set(targets.map((clip) => clip.trackId))]
          } else {
            targets = unlockedMediaClips(doc)
          }
        }

        if (targets.length === 0) {
          return { ok: false, error: at('timeline.noTrimmableMedia') }
        }

        const paddingMs = clamp(
          typeof call.args.paddingMs === 'number' ? call.args.paddingMs : 120,
          0,
          10_000
        )
        const minDurationMs = clamp(
          typeof call.args.minDurationMs === 'number'
            ? call.args.minDurationMs
            : 400,
          0,
          10_000
        )
        const ranges: Array<{ startMs: number; endMs: number }> = []
        let failed = 0

        for (const item of targets) {
          ensureTurnActive(turnId)
          if (!item.media) continue
          try {
            const result = await window.api.timeline.analyze({
              kind: 'silences',
              path: item.media.path,
              scope: item.media.scope,
              sourceStartMs: item.sourceStartMs,
              durationMs: item.durationMs,
              speed: item.speed
            })
            for (const marker of result.markers) {
              if (!marker.durationMs) continue
              ranges.push({
                startMs: item.startMs + marker.atMs,
                endMs: item.startMs + marker.atMs + marker.durationMs
              })
            }
          } catch {
            failed += 1
          }
        }

        ensureTurnActive(turnId)
        const latest = requireTimeline(call.scope)
        const plan = buildRemoveSilencePlan(latest, ranges, {
          paddingMs,
          minDurationMs,
          ripple: call.args.ripple !== false,
          ...(scopedTrackIds ? { trackIds: scopedTrackIds } : {})
        })

        if (plan.commands.length === 0) {
          return {
            ok: true,
            result: {
              summary: plan.summary,
              removedMs: 0,
              rangeCount: 0,
              failedClipCount: failed
            }
          }
        }

        apply(plan.commands, turnId)
        useTimelineStore.getState().select([])
        return {
          ok: true,
          result: {
            summary: plan.summary,
            removedMs: plan.removedMs,
            rangeCount: plan.rangeCount,
            failedClipCount: failed,
            durationMs: Math.round(docDurationMs(requireTimeline(call.scope)))
          }
        }
      },

      timeline_set_transition: async (call) => {
        const clipId = String(call.args.clipId ?? '')
        const clip = findClips(doc, [clipId])[0]
        if (clipOnLockedTrack(doc, clip)) {
          throw new Error(at('timeline.clipTrackLockedTransition'))
        }
        if (clip.kind === 'audio') {
          throw new Error(at('timeline.transitionAudioUnsupported'))
        }
        const type = String(call.args.type)
        const durationMs = clamp(
          typeof call.args.durationMs === 'number' ? call.args.durationMs : 500,
          100,
          10_000
        )
        const transition =
          type === 'none'
            ? undefined
            : {
                type: type as (typeof TIMELINE_TRANSITION_TYPES)[number],
                durationMs
              }

        apply(
          [
            {
              op: 'updateClip',
              clipId,
              patch: { transitionIn: transition }
            }
          ],
          turnId
        )

        const nextDoc = requireTimeline(call.scope)
        const next = nextDoc.clips.find((item) => item.id === clipId)
        return {
          ok: true,
          result: {
            clip: next ? clipSummary(next) : null,
            transition: transition ?? null
          }
        }
      },

      timeline_add_track: async (call) => {
        const kind =
          call.args.kind === 'audio' || call.args.kind === 'subtitle'
            ? call.args.kind
            : 'video'
        if (doc.tracks.length >= MAX_TRACKS) {
          throw new Error(at('timeline.trackLimit'))
        }
        const index =
          doc.tracks.filter((track) => track.kind === kind).length + 1
        const fallbackName = kind === 'video' ? `V${index}` : kind === 'audio' ? `A${index}` : `字幕 ${index}`
        const name = typeof call.args.name === 'string' && call.args.name.trim() ? call.args.name.trim() : fallbackName
        const track = createTrack(kind, name)
        apply([{ op: 'addTrack', track }], turnId)
        return { ok: true, result: { track } }
      },

      timeline_update_track: async (call) => {
        const trackId = String(call.args.trackId ?? '')
        if (!doc.tracks.some((track) => track.id === trackId)) {
          throw new Error(at('timeline.trackNotFound', { trackId }))
        }
        apply(
          [
            {
              op: 'updateTrack',
              trackId,
              patch: {
                ...(typeof call.args.name === 'string' ? { name: call.args.name } : {}),
                ...(typeof call.args.height === 'number' ? { height: call.args.height } : {})
              }
            }
          ],
          turnId
        )
        const track = requireTimeline(call.scope).tracks.find((item) => item.id === trackId)
        return { ok: true, result: { track: track ?? null } }
      },

      timeline_remove_track: async (call) => {
        const trackId = String(call.args.trackId ?? '')
        if (!doc.tracks.some((track) => track.id === trackId)) {
          throw new Error(at('timeline.trackNotFound', { trackId }))
        }
        if (trackId === mainTrackId(doc)) throw new Error(at('timeline.mainTrackLocked'))
        if (doc.tracks.length <= 1) throw new Error(at('timeline.lastTrackLocked'))
        apply([{ op: 'removeTrack', trackId }], turnId)
        return {
          ok: true,
          result: {
            removedTrackId: trackId,
            trackCount: requireTimeline(call.scope).tracks.length
          }
        }
      },

      timeline_music_sync: async (call) => {
        const musicClipId = String(call.args.musicClipId ?? '')
        const musicClip = findClips(doc, [musicClipId])[0]
        if (!musicClip?.media) throw new Error(at('timeline.clipNotFound', { clipId: musicClipId }))
        const result = await window.api.timeline.analyze({
          kind: 'beats',
          path: musicClip.media.path,
          scope: musicClip.media.scope,
          sourceStartMs: musicClip.sourceStartMs,
          durationMs: musicClip.durationMs,
          speed: musicClip.speed
        })
        const beatPointsMs = result.markers.map((marker) => musicClip.startMs + marker.atMs)
        const transition = call.args.transition
        const transitionIn =
          typeof transition === 'string' && transition !== 'none'
            ? {
                type: transition as NonNullable<TimelineClip['transitionIn']>['type'],
                durationMs: clamp(Number(call.args.transitionMs ?? 200), 100, 3000)
              }
            : undefined
        const trackIds = Array.isArray(call.args.trackIds)
          ? call.args.trackIds.map(String)
          : undefined
        const plan = buildMusicBeatSyncPlan(doc, {
          beatPointsMs,
          ...(trackIds ? { trackIds } : {}),
          beatsPerCut: Number(call.args.beatsPerCut ?? 1),
          ...(call.args.addMarkers === false ? { addMarkers: false } : {}),
          ...(transitionIn ? { transitionIn } : {})
        })
        if (plan.commands.length === 0) {
          return { ok: false, error: plan.summary }
        }
        applyTimelinePlan(plan, { label: at('timeline.planLabelMusicSync'), turnId })
        const nextDoc = requireTimeline(call.scope)
        return {
          ok: true,
          result: {
            summary: plan.summary,
            warnings: plan.warnings,
            beatCount: beatPointsMs.length,
            rangeCount: plan.rangeCount,
            clipCount: nextDoc.clips.length,
            durationMs: Math.round(docDurationMs(nextDoc))
          }
        }
      },

      timeline_script_film: async (call) => {
        let text = typeof call.args.text === 'string' ? call.args.text : ''
        if (!text && typeof call.args.textNodeId === 'string') {
          const node = useCanvasStore
            .getState()
            .nodes.find((item) => item.id === call.args.textNodeId)
          if (!node) throw new Error(at('timeline.nodeNotFound'))
          const data = node.data as { text?: string; content?: string }
          text = data.text ?? data.content ?? ''
        }
        if (!text.trim()) return { ok: false, error: at('timeline.scriptFilmEmpty') }
        const result = await runScriptFilm({
          text,
          ttsModelKey:
            typeof call.args.ttsModelKey === 'string' && call.args.ttsModelKey.trim()
              ? call.args.ttsModelKey.trim()
              : null,
          useLinkedVisuals: call.args.useLinkedVisuals !== false,
          allowFallback: call.args.allowFallback !== false,
          ...(typeof call.args.title === 'string' ? { title: call.args.title } : {}),
          ...(typeof call.args.width === 'number' ? { width: call.args.width } : {}),
          ...(typeof call.args.height === 'number' ? { height: call.args.height } : {}),
          ...(typeof call.args.fps === 'number' ? { fps: call.args.fps } : {})
        })
        return { ok: true, result }
      },

      timeline_export: async (call) => {
        if (doc.clips.length === 0) {
          return { ok: false, error: at('timeline.exportEmptyTimeline') }
        }
        const codec =
          call.args.codec === 'hevc' || call.args.codec === 'av1'
            ? call.args.codec
            : 'h264'
        const quality =
          call.args.quality === 'balanced' || call.args.quality === 'compact'
            ? call.args.quality
            : call.args.quality === 'high'
              ? 'high'
              : undefined
        const result = await runWithTurn(
          turnId,
          window.api.timeline.export(doc, {
            codec,
            ...(quality ? { quality } : {}),
            ...(typeof call.args.hardware === 'boolean'
              ? { hardware: call.args.hardware }
              : {}),
            ...(typeof call.args.crf === 'number' ? { crf: call.args.crf } : {})
          }),
          () => {
            void window.api.timeline.cancelExport()
          }
        )

        if (result.canceled) {
          return { ok: false, error: at('timeline.exportCanceled') }
        }
        if (!result.ok || !result.path) {
          return { ok: false, error: at('timeline.exportFailed') }
        }

        let studioNodeId: string | undefined
        let outputId: string | undefined
        let filmNodeId: string | undefined
        const canvasState = useCanvasStore.getState()
        const studioNode = call.scope.studioNodeId
          ? canvasState.nodes.find(
              (node) => node.id === call.scope.studioNodeId
            )
          : undefined

        if (studioNode && isStudioNode(studioNode)) {
          const output: OutputRef = {
            id: `film_${Date.now().toString(36)}`,
            path: result.path,
            scope: 'project',
            kind: 'video',
            createdAt: new Date().toISOString(),
            model: '剪辑室',
            width: doc.video.width,
            height: doc.video.height,
            duration: docDurationMs(doc) / 1000,
            fps: doc.video.fps,
            hasAudio: await docHasAudio(doc)
          }
          const filmResult = canvasState.applyStudioFilmOutput(
            studioNode.id,
            output,
            {
              upstreamAck: upstreamSignature(
                referencesFromDoc(doc),
                useCanvasStore.getState().nodes
              )
            }
          )
          studioNodeId = studioNode.id
          outputId = output.id
          filmNodeId = filmResult?.filmNodeId
        }

        return {
          ok: true,
          result: {
            path: result.path,
            studioNodeId: studioNodeId ?? null,
            filmNodeId: filmNodeId ?? null,
            outputId: outputId ?? null,
            durationMs: Math.round(docDurationMs(doc)),
            width: doc.video.width,
            height: doc.video.height,
            fps: doc.video.fps
          }
        }
      }
    }

    const handler = handlers[call.name]
    if (handler) return handler(call)

    return {
      ok: false,
      error: at('timeline.toolNotImplemented', { name: call.name })
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : at('timeline.toolFailed')
    }
  }
}
