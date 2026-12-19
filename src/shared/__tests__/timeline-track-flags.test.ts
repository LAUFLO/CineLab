import { describe, expect, it } from 'vitest'
import { applyCommand } from '../timeline-commands'
import {
  createClip,
  createTimeline,
  mainTrackId,
  type TimelineDoc
} from '../timeline-schema'

function setup(): {
  doc: TimelineDoc
  v1: string
  v2: string
  a1: string
  s1: string
  clipId: string
} {
  const base = createTimeline({ id: 'flags', name: 'track flags' })
  const v1 = mainTrackId(base)!
  const v2 = base.tracks.find(
    (track) => track.kind === 'video' && track.id !== v1
  )!.id
  const a1 = base.tracks.find((track) => track.kind === 'audio')!.id
  const s1 = base.tracks.find((track) => track.kind === 'subtitle')!.id
  const clip = createClip({
    trackId: v1,
    kind: 'video',
    name: 'clip',
    startMs: 0,
    durationMs: 4000,
    media: {
      scope: 'project',
      path: 'assets/vid/test.mp4',
      kind: 'video'
    }
  })
  const doc = applyCommand(base, { op: 'addClip', clip })
  return { doc, v1, v2, a1, s1, clipId: clip.id }
}

describe('timeline track flags', () => {
  it('toggles visible / muted / locked via setTrackFlag', () => {
    const { doc, v1, a1 } = setup()
    const hidden = applyCommand(doc, {
      op: 'setTrackFlag',
      trackId: v1,
      flag: 'visible',
      value: false
    })
    expect(hidden.tracks.find((track) => track.id === v1)?.visible).toBe(false)
    expect(hidden.tracks.find((track) => track.id === v1)?.locked).toBe(false)

    const muted = applyCommand(hidden, {
      op: 'setTrackFlag',
      trackId: a1,
      flag: 'muted',
      value: true
    })
    expect(muted.tracks.find((track) => track.id === a1)?.muted).toBe(true)

    const locked = applyCommand(muted, {
      op: 'setTrackFlag',
      trackId: v1,
      flag: 'locked',
      value: true
    })
    expect(locked.tracks.find((track) => track.id === v1)?.locked).toBe(true)
  })

  it('blocks clip mutation commands on locked tracks', () => {
    const { doc, v1, clipId } = setup()
    const locked = applyCommand(doc, {
      op: 'setTrackFlag',
      trackId: v1,
      flag: 'locked',
      value: true
    })

    const updated = applyCommand(locked, {
      op: 'updateClip',
      clipId,
      patch: { name: 'renamed' }
    })
    expect(updated.clips[0]?.name).toBe('clip')

    const speed = applyCommand(locked, {
      op: 'setClipSpeed',
      clipId,
      speed: 2
    })
    expect(speed.clips[0]?.speed).toBe(1)
    expect(speed.clips[0]?.durationMs).toBe(4000)

    const transform = applyCommand(locked, {
      op: 'setClipTransform',
      clipId,
      transform: { scale: 2 }
    })
    expect(transform.clips[0]?.transform?.scale ?? 1).toBe(1)

    const moved = applyCommand(locked, {
      op: 'moveClips',
      moves: [{ clipId, startMs: 1500, trackId: v1 }]
    })
    expect(moved.clips[0]?.startMs).toBe(0)

    const trimmed = applyCommand(locked, {
      op: 'trimClip',
      clipId,
      edge: 'end',
      deltaMs: -1000
    })
    expect(trimmed.clips[0]?.durationMs).toBe(4000)

    const split = applyCommand(locked, {
      op: 'splitClips',
      clipIds: [clipId],
      atMs: 2000
    })
    expect(split.clips).toHaveLength(1)

    const removed = applyCommand(locked, {
      op: 'removeClips',
      clipIds: [clipId],
      ripple: false
    })
    expect(removed.clips).toHaveLength(1)
  })

  it('blocks addClipsInSequence overwrite and detachAudio on locked tracks', () => {
    const { doc, v1 } = setup()
    const locked = applyCommand(doc, {
      op: 'setTrackFlag',
      trackId: v1,
      flag: 'locked',
      value: true
    })
    const incoming = createClip({
      trackId: v1,
      kind: 'video',
      name: 'inserted',
      startMs: 0,
      durationMs: 2000
    })
    const added = applyCommand(locked, {
      op: 'addClipsInSequence',
      clips: [incoming],
      trackId: v1,
      atMs: 0,
      mode: 'overwrite'
    })
    expect(added.clips).toHaveLength(1)
    expect(added.clips[0]?.name).toBe('clip')

    const detached = applyCommand(locked, {
      op: 'detachAudio',
      clipId: locked.clips[0]!.id
    })
    expect(detached.clips).toHaveLength(1)
    expect(detached.clips[0]?.muted).toBe(false)

    // 解锁后同一命令恢复生效
    const unlocked = applyCommand(detached, {
      op: 'setTrackFlag',
      trackId: v1,
      flag: 'locked',
      value: false
    })
    const renamed = applyCommand(unlocked, {
      op: 'updateClip',
      clipId: unlocked.clips[0]!.id,
      patch: { name: 'renamed' }
    })
    expect(renamed.clips[0]?.name).toBe('renamed')
  })
})
