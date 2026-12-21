import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClip, createTimeline, mainTrackId, type TimelineDoc } from '@shared/timeline-schema'
import { applyCommand } from '@shared/timeline-commands'
import {
  AUDIO_LOOKAHEAD_MS,
  buildAudioSchedule,
  sourceSecondsAt,
  timelineGainAt
} from '../audio-schedule'
import { referencesFromDoc, upstreamSignature } from '../references'

function videoDoc(): { doc: TimelineDoc; clipId: string } {
  const base = createTimeline({ id: 't', name: 't' })
  const trackId = mainTrackId(base)!
  const clip = createClip({
    trackId,
    kind: 'video',
    name: 'v',
    startMs: 0,
    durationMs: 4000,
    media: { scope: 'project', path: 'assets/a.mp4', kind: 'video', nodeId: 'n1', outputId: 'o1' }
  })
  const added = applyCommand(base, { op: 'addClip', clip })
  const doc = applyCommand(added, {
    op: 'updateClip',
    clipId: clip.id,
    patch: { volume: 1, fadeInMs: 1000, fadeOutMs: 1000 }
  })
  return { doc, clipId: clip.id }
}

describe('audio schedule', () => {
  it('only schedules audible clips overlapping the lookahead window', () => {
    const { doc, clipId } = videoDoc()
    const track = doc.tracks.find((item) => item.id === doc.clips[0].trackId)!
    const second = createClip({
      trackId: track.id,
      kind: 'video',
      name: 'muted',
      startMs: 4500,
      durationMs: 1000,
      media: { scope: 'project', path: 'assets/b.mp4', kind: 'video' }
    })
    const third = createClip({
      trackId: track.id,
      kind: 'video',
      name: 'later',
      startMs: 9000,
      durationMs: 1000,
      media: { scope: 'project', path: 'assets/c.mp4', kind: 'video' }
    })
    let doc2 = applyCommand(doc, { op: 'addClip', clip: second })
    doc2 = applyCommand(doc2, {
      op: 'updateClip',
      clipId: second.id,
      patch: { muted: true }
    })
    doc2 = applyCommand(doc2, { op: 'addClip', clip: third })
    const schedule = buildAudioSchedule(doc2, 1000, AUDIO_LOOKAHEAD_MS)
    expect(schedule.map((item) => item.clip.id)).toEqual([clipId])
  })

  it('applies fade envelope and source speed conversion', () => {
    const { doc } = videoDoc()
    const clip = doc.clips[0]
    expect(timelineGainAt(clip, 400, 1)).toBeCloseTo(0.4)
    expect(timelineGainAt(clip, 2000, 1)).toBeCloseTo(1)
    expect(timelineGainAt(clip, 3600, 1)).toBeCloseTo(0.4)
    expect(timelineGainAt(clip, 5000, 1)).toBe(0)
    expect(timelineGainAt({ ...clip, speed: 2 }, 500, 1)).toBeCloseTo(0.5)
    expect(sourceSecondsAt({ ...clip, speed: 2 }, 1000)).toBeCloseTo(2)
    expect(sourceSecondsAt({ ...clip, fadeInMs: 0, fadeOutMs: 0 }, 500)).toBeCloseTo(0.5)
  })
})

describe('references with multiple versions', () => {
  it('keeps all output ids of the same node and stays compatible with legacy strings', () => {
    const { doc } = videoDoc()
    const trackId = mainTrackId(doc)!
    const second = createClip({
      trackId,
      kind: 'video',
      name: 'v2',
      startMs: 4000,
      durationMs: 1000,
      media: { scope: 'project', path: 'assets/b.mp4', kind: 'video', nodeId: 'n1', outputId: 'o2' }
    })
    const doc2 = applyCommand(doc, { op: 'addClip', clip: second })
    const refs = referencesFromDoc(doc2)
    expect(refs).toEqual({ n1: ['o1', 'o2'] })

    const nodes = [
      {
        id: 'n1',
        type: 'cine',
        data: {
          kind: 'video',
          outputs: [
            { id: 'o2', path: 'assets/b.mp4' },
            { id: 'o1', path: 'assets/a.mp4' }
          ]
        }
      }
    ] as never
    const legacy = upstreamSignature({ n1: 'o1' }, nodes)
    const next = upstreamSignature({ n1: ['o2', 'o1'] }, nodes)
    expect(legacy).toContain('n1:o1:o2:assets/b.mp4')
    expect(next).toContain('n1:o1,o2:o2:assets/b.mp4')
  })
})

describe('media thumbnail cache dedupe', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('dedupes concurrent requests and caches results', async () => {
    const thumbnail = vi.fn(async () => 'data:image/jpeg;base64,xx')
    vi.stubGlobal('window', { api: { media: { thumbnail } } })
    const { getMediaThumbnail } = await import('../../lib/media-thumb-cache')
    const request = { kind: 'video' as const, path: 'assets/dedupe-test.mp4', scope: 'project' as const }
    const [a, b] = await Promise.all([getMediaThumbnail(request), getMediaThumbnail(request)])
    expect(a).toBe('data:image/jpeg;base64,xx')
    expect(b).toBe(a)
    expect(thumbnail).toHaveBeenCalledTimes(1)
    await getMediaThumbnail(request)
    expect(thumbnail).toHaveBeenCalledTimes(1)
  })
})
