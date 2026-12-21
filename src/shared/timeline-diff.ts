import { docDurationMs } from './timeline-layout'
import type { TimelineClip, TimelineDoc, TimelineMarker, TimelineTrack } from './timeline-schema'

export interface ClipFieldChange {
  field: string
  before: unknown
  after: unknown
}

export interface TimelineClipChange {
  id: string
  name: string
  trackId: string
  changes: ClipFieldChange[]
}

export interface TimelineTrackChange {
  id: string
  name: string
  changes: ClipFieldChange[]
}

export interface TimelineDiff {
  addedClips: Array<Pick<TimelineClip, 'id' | 'name' | 'trackId' | 'kind' | 'startMs' | 'durationMs'>>
  removedClips: Array<Pick<TimelineClip, 'id' | 'name' | 'trackId' | 'kind' | 'startMs' | 'durationMs'>>
  changedClips: TimelineClipChange[]
  addedTracks: Array<Pick<TimelineTrack, 'id' | 'name' | 'kind'>>
  removedTracks: Array<Pick<TimelineTrack, 'id' | 'name' | 'kind'>>
  changedTracks: TimelineTrackChange[]
  addedMarkerIds: string[]
  removedMarkerIds: string[]
  durationBeforeMs: number
  durationAfterMs: number
  durationDeltaMs: number
}

function slot(value: unknown): string {
  return JSON.stringify(value ?? null)
}

function clipBrief(clip: TimelineClip) {
  return {
    id: clip.id,
    name: clip.name,
    trackId: clip.trackId,
    kind: clip.kind,
    startMs: clip.startMs,
    durationMs: clip.durationMs
  }
}

function trackBrief(track: TimelineTrack) {
  return { id: track.id, name: track.name, kind: track.kind }
}

function diffObjects<T extends Record<string, unknown>>(before: T, after: T): ClipFieldChange[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  const changes: ClipFieldChange[] = []
  for (const field of keys) {
    if (slot(before[field]) !== slot(after[field])) {
      changes.push({ field, before: before[field], after: after[field] })
    }
  }
  return changes
}

/** 两版时间线的结构化差异，用于 Agent 轮次 diff 展示与测试 */
export function diffTimeline(before: TimelineDoc, after: TimelineDoc): TimelineDiff {
  const beforeClips = new Map(before.clips.map((clip) => [clip.id, clip]))
  const afterClips = new Map(after.clips.map((clip) => [clip.id, clip]))
  const addedClips: TimelineDiff['addedClips'] = []
  const removedClips: TimelineDiff['removedClips'] = []
  const changedClips: TimelineClipChange[] = []

  for (const [id, clip] of afterClips) {
    const prev = beforeClips.get(id)
    if (!prev) {
      addedClips.push(clipBrief(clip))
      continue
    }
    const changes = diffObjects(
      prev as unknown as Record<string, unknown>,
      clip as unknown as Record<string, unknown>
    )
    if (changes.length > 0) {
      changedClips.push({ id, name: clip.name, trackId: clip.trackId, changes })
    }
  }
  for (const [id, clip] of beforeClips) {
    if (!afterClips.has(id)) removedClips.push(clipBrief(clip))
  }

  const beforeTracks = new Map(before.tracks.map((track) => [track.id, track]))
  const afterTracks = new Map(after.tracks.map((track) => [track.id, track]))
  const addedTracks: TimelineDiff['addedTracks'] = []
  const removedTracks: TimelineDiff['removedTracks'] = []
  const changedTracks: TimelineTrackChange[] = []
  for (const [id, track] of afterTracks) {
    const prev = beforeTracks.get(id)
    if (!prev) {
      addedTracks.push(trackBrief(track))
      continue
    }
    const changes = diffObjects(
      prev as unknown as Record<string, unknown>,
      track as unknown as Record<string, unknown>
    )
    if (changes.length > 0) {
      changedTracks.push({ id, name: track.name, changes })
    }
  }
  for (const [id, track] of beforeTracks) {
    if (!afterTracks.has(id)) removedTracks.push(trackBrief(track))
  }

  const beforeMarkers = new Map<string, TimelineMarker>(before.markers.map((marker) => [marker.id, marker]))
  const afterMarkers = new Map<string, TimelineMarker>(after.markers.map((marker) => [marker.id, marker]))
  const addedMarkerIds: string[] = []
  const removedMarkerIds: string[] = []
  for (const id of afterMarkers.keys()) if (!beforeMarkers.has(id)) addedMarkerIds.push(id)
  for (const id of beforeMarkers.keys()) if (!afterMarkers.has(id)) removedMarkerIds.push(id)

  const durationBeforeMs = docDurationMs(before)
  const durationAfterMs = docDurationMs(after)
  return {
    addedClips,
    removedClips,
    changedClips,
    addedTracks,
    removedTracks,
    changedTracks,
    addedMarkerIds,
    removedMarkerIds,
    durationBeforeMs,
    durationAfterMs,
    durationDeltaMs: durationAfterMs - durationBeforeMs
  }
}

