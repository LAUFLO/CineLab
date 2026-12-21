import { describe, expect, it } from 'vitest'
import {
  createClip,
  createTimeline,
  mainTrackId,
  type TimelineDoc
} from '../timeline-schema'
import { applyCommand, applyCommands } from '../timeline-commands'
import {
  createHistory,
  pushHistory,
  pushHistoryCoalesced,
  redo,
  undo
} from '../timeline-history'
import { buildTimelineIndex, findActiveClips } from '../timeline-index'
import {
  createSubtitleTextStyle,
  resolveActiveWordIndex,
  resolveSubtitleOverlaps,
  subtitleWordsToClipWords
} from '../timeline-subtitles'
import { diffTimeline } from '../timeline-diff'
import {
  buildDuplicateCommands,
  buildPasteCommands,
  createClipboardData
} from '../timeline-clipboard'
import {
  buildScriptFilmPlan,
  estimateSpeechDurationMs,
  splitScriptSegments
} from '../script-film'
import { buildMusicBeatSyncPlan } from '../timeline-tools'

function videoClip(doc: TimelineDoc, startMs = 0, durationMs = 10000) {
  const track = mainTrackId(doc)!
  return createClip({
    trackId: track,
    kind: 'video',
    name: 'v',
    startMs,
    durationMs,
    media: { scope: 'project', path: 'assets/a.mp4', kind: 'video' }
  })
}

describe('timeline command structural sharing', () => {
  it('keeps untouched clips shared and does not mutate input', () => {
    const seed = createTimeline({ id: 't', name: 't' })
    const base = applyCommands(seed, [{ op: 'addClip', clip: videoClip(seed) }])
    const otherTrack = base.tracks.find((track) => track.kind === 'audio')!
    const other = createClip({
      trackId: otherTrack.id,
      kind: 'audio',
      name: 'a',
      startMs: 0,
      durationMs: 1000,
      media: { scope: 'project', path: 'assets/a.wav', kind: 'audio' }
    })
    const doc = applyCommand(base, { op: 'addClip', clip: other })
    const untouched = doc.clips.find((clip) => clip.id === other.id)!
    const target = doc.clips.find((clip) => clip.id !== other.id)!
    const next = applyCommand(doc, {
      op: 'updateClip',
      clipId: target.id,
      patch: { opacity: 0.5 }
    })
    expect(next).not.toBe(doc)
    expect(next.clips.find((clip) => clip.id === untouched.id)).toBe(untouched)
    expect(doc.clips.find((clip) => clip.id === target.id)!.opacity).toBe(1)
    expect(next.clips.find((clip) => clip.id === target.id)!.opacity).toBe(0.5)
  })

  it('updates track metadata and syncs clips to beats in one command', () => {
    const base0 = createTimeline({ id: 't', name: 't' })
    const clip = videoClip(base0)
    const withClip = applyCommand(base0, { op: 'addClip', clip })
    const trackId = mainTrackId(withClip)!
    const renamed = applyCommand(withClip, {
      op: 'updateTrack',
      trackId,
      patch: { name: 'Main', height: 88 }
    })
    expect(renamed.tracks.find((track) => track.id === trackId)).toMatchObject({
      name: 'Main',
      height: 88
    })
    const synced = applyCommand(renamed, {
      op: 'syncToBeats',
      trackId,
      pointsMs: [2000, 2200, 6000],
      minGapMs: 500,
      transitionIn: { type: 'fade', durationMs: 200 }
    })
    const trackClips = synced.clips.filter((item) => item.trackId === trackId)
    expect(trackClips.map((item) => item.startMs)).toEqual([0, 2000, 6000])
    expect(trackClips[1].transitionIn).toEqual({ type: 'fade', durationMs: 200 })
    expect(trackClips[2].transitionIn).toEqual({ type: 'fade', durationMs: 200 })
  })

  it('remaps word timings on split/trim', () => {
    const base = createTimeline({ id: 't', name: 't' })
    const subtitleTrack = base.tracks.find((track) => track.kind === 'subtitle')!
    const clip = createClip({
      trackId: subtitleTrack.id,
      kind: 'text',
      name: '你好世界',
      startMs: 0,
      durationMs: 4000,
      text: createSubtitleTextStyle('你好世界', {
        words: [
          { at: 0.25, text: '你好' },
          { at: 0.75, text: '世界' }
        ]
      })
    })
    const doc = applyCommand(base, { op: 'addClip', clip })
    const split = applyCommand(doc, {
      op: 'splitClips',
      clipIds: [clip.id],
      atMs: 2000
    })
    const clips = split.clips.filter((item) => item.trackId === subtitleTrack.id)
    const head = clips.find((item) => item.startMs === 0)!
    const tail = clips.find((item) => item.startMs === 2000)!
    expect(head.text?.words?.map((word) => word.at)).toEqual([0.5])
    expect(tail.text?.words?.map((word) => word.at)).toEqual([0.5])
  })
})

describe('history coalescing', () => {
  it('merges continuous edits under one history entry and resets on undo', () => {
    const doc = createTimeline({ id: 't', name: 't' })
    let history = createHistory()
    history = pushHistoryCoalesced(history, doc, 'clip:opacity', 1000)
    expect(history.past).toHaveLength(1)
    history = pushHistoryCoalesced(history, { ...doc, updatedAt: '2' }, 'clip:opacity', 1200)
    expect(history.past).toHaveLength(1)
    history = pushHistoryCoalesced(history, doc, 'clip:volume', 1250)
    expect(history.past).toHaveLength(2)
    history = pushHistoryCoalesced(history, doc, 'clip:volume', 5000)
    expect(history.past).toHaveLength(3)
    history = pushHistory(history, doc)
    expect(history.coalesceKey).toBeUndefined()
    const step = undo(history, doc)
    expect(step?.history.future).toHaveLength(1)
  })
})

describe('timeline index', () => {
  it('builds sorted per-track clips and precomputes transition predecessor', () => {
    const base = createTimeline({ id: 't', name: 't' })
    const first = videoClip(base, 0, 2000)
    const second = createClip({
      trackId: first.trackId,
      kind: 'video',
      name: 'b',
      startMs: 2000,
      durationMs: 2000,
      transitionIn: { type: 'fade', durationMs: 500 },
      media: { scope: 'project', path: 'assets/b.mp4', kind: 'video' }
    })
    const doc = applyCommands(base, [
      { op: 'addClip', clip: second },
      { op: 'addClip', clip: first }
    ])
    const index = buildTimelineIndex(doc)
    expect(index.clipsByTrack.get(first.trackId)?.map((clip) => clip.startMs)).toEqual([0, 2000])
    expect(index.previousByClipId.get(second.id)?.id).toBe(first.id)
    expect(index.durationMs).toBe(4000)
    expect(findActiveClips(index.clipsByTrack.get(first.trackId)!, 1000).map((clip) => clip.name)).toEqual(['v'])
    expect(findActiveClips(index.clipsByTrack.get(first.trackId)!, 2500).map((clip) => clip.name)).toEqual(['b'])
  })
})

describe('subtitle helpers', () => {
  it('trims overlapping previous cue and drops too-short leftovers', () => {
    const trimmed = resolveSubtitleOverlaps([
      { startMs: 0, endMs: 1500, text: 'a' },
      { startMs: 1000, endMs: 3000, text: 'b' }
    ])
    expect(trimmed.cues.map((cue) => [cue.startMs, cue.endMs])).toEqual([
      [0, 1000],
      [1000, 3000]
    ])
    expect(trimmed.trimmed).toBe(1)

    const dropped = resolveSubtitleOverlaps([
      { startMs: 950, endMs: 2000, text: 'a' },
      { startMs: 1000, endMs: 3000, text: 'b' }
    ])
    expect(dropped.dropped).toBe(1)
    expect(dropped.cues).toHaveLength(1)
    expect(dropped.cues[0].text).toBe('b')
  })

  it('maps words and resolves active word', () => {
    const words = subtitleWordsToClipWords(
      [
        { startMs: 0, endMs: 400, text: '你' },
        { startMs: 400, endMs: 1000, text: '好' }
      ],
      2000
    )
    expect(words).toEqual([
      { at: 0, text: '你' },
      { at: 0.2, text: '好' }
    ])
    expect(resolveActiveWordIndex(words, 0.1)).toBe(0)
    expect(resolveActiveWordIndex(words, 0.3)).toBe(1)
    expect(createSubtitleTextStyle('x', { bold: true })).toMatchObject({
      content: 'x',
      color: '#ffffff',
      bold: true
    })
  })
})

describe('timeline diff and clipboard', () => {
  it('reports added/removed/changed clips and duration delta', () => {
    const base = createTimeline({ id: 't', name: 't' })
    const clip = videoClip(base, 0, 2000)
    const after = applyCommand(base, { op: 'addClip', clip })
    const diff = diffTimeline(base, after)
    expect(diff.addedClips).toHaveLength(1)
    expect(diff.durationDeltaMs).toBe(2000)
    const changed = applyCommand(after, {
      op: 'updateClip',
      clipId: clip.id,
      patch: { opacity: 0.4 }
    })
    const diff2 = diffTimeline(after, changed)
    expect(diff2.changedClips[0].changes.some((change) => change.field === 'opacity')).toBe(true)
  })

  it('copies linkage dependents and pastes them at a new time', () => {
    const base = createTimeline({ id: 't', name: 't' })
    const main = videoClip(base, 0, 2000)
    const subtitleTrack = base.tracks.find((track) => track.kind === 'subtitle')!
    const sub = createClip({
      trackId: subtitleTrack.id,
      kind: 'text',
      name: 'sub',
      startMs: 500,
      durationMs: 800,
      text: createSubtitleTextStyle('hi')
    })
    const doc = applyCommands(base, [
      { op: 'addClip', clip: main },
      { op: 'addClip', clip: sub }
    ])
    const clipboard = createClipboardData(doc, [main.id])!
    expect(clipboard.clips).toHaveLength(2)
    const built = buildPasteCommands(doc, clipboard, { atMs: 5000 })!
    expect(built.count).toBe(2)
    const pasted = applyCommands(doc, built.commands)
    expect(pasted.clips).toHaveLength(4)
    expect(pasted.clips.some((clip) => clip.startMs === 5000)).toBe(true)
    expect(pasted.clips.some((clip) => clip.startMs === 5500)).toBe(true)
    const dup = buildDuplicateCommands(doc, [main.id], 3000)!
    expect(dup.count).toBe(2)
  })
})

describe('script film and music beat sync plans', () => {
  it('splits script, estimates duration and builds a timeline plan', () => {
    expect(splitScriptSegments('第一句。第二句！').map((item) => item.text)).toEqual([
      '第一句。',
      '第二句！'
    ])
    expect(estimateSpeechDurationMs('你好')).toBeGreaterThanOrEqual(1200)
    const base = createTimeline({ id: 't', name: 't' })
    const plan = buildScriptFilmPlan(base, {
      segments: [
        { text: '第一句', durationMs: 2000 },
        { text: '第二句', durationMs: 1500 }
      ],
      visuals: [
        {
          media: { scope: 'project', path: 'assets/a.png', kind: 'image' },
          durationMs: 5000
        }
      ]
    })
    expect(plan.subtitleCount).toBe(2)
    expect(plan.visualCount).toBe(1)
    expect(plan.totalMs).toBe(3500)
    const finalDoc = applyCommands(base, plan.commands)
    expect(finalDoc.clips).toHaveLength(3)
    expect(finalDoc.clips.some((clip) => clip.kind === 'text')).toBe(true)
    expect(finalDoc.clips.some((clip) => clip.kind === 'image')).toBe(true)
  })

  it('builds beat sync plan with every N beats, transitions and markers', () => {
    const base = createTimeline({ id: 't', name: 't' })
    const clip = videoClip(base, 0, 10000)
    const doc = applyCommand(base, { op: 'addClip', clip })
    const plan = buildMusicBeatSyncPlan(doc, {
      beatPointsMs: [2000, 4000, 6000],
      beatsPerCut: 2,
      transitionIn: { type: 'fade', durationMs: 200 }
    })
    const next = applyCommands(doc, plan.commands)
    const trackId = mainTrackId(doc)!
    expect(next.clips.filter((item) => item.trackId === trackId)).toHaveLength(3)
    expect(next.markers).toHaveLength(2)
    expect(next.clips.filter((item) => item.trackId === trackId)[1].transitionIn?.type).toBe('fade')
  })
})
