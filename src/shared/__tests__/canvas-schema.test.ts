import { describe, expect, it } from 'vitest'
import {
  GROUP_COLORS,
  MEDIA_FRAME_COMPACT,
  MEDIA_FRAME_STANDARD,
  NODE_META,
  TITLE_HEIGHT,
  mediaFrameNodeSize
} from '../canvas-schema'
import { canvasNodeSchema, groupColorSchema } from '../project-schema'

describe('node metadata', () => {
  it('keeps the agreed default node sizes', () => {
    expect(NODE_META.image.width).toBe(400)
    expect(NODE_META.video.width).toBe(400)
    expect(NODE_META.text.width).toBe(348)
    expect(NODE_META.audio.width).toBe(200)
    expect(NODE_META.audio.height).toBe(127)
  })

  it('fits media into standard and compact frames, including 21:9', () => {
    expect(mediaFrameNodeSize(1920, 1080, MEDIA_FRAME_STANDARD)).toEqual({
      width: 402,
      height: 255
    })
    expect(mediaFrameNodeSize(21, 9, MEDIA_FRAME_STANDARD)).toEqual({
      width: 402,
      height: 201.43
    })
    expect(mediaFrameNodeSize(1080, 1920, MEDIA_FRAME_STANDARD)).toEqual({
      width: 128.56,
      height: 255
    })
    expect(mediaFrameNodeSize(1024, 1024, MEDIA_FRAME_STANDARD)).toEqual({
      width: 227,
      height: 255
    })
    expect(mediaFrameNodeSize(21, 9, MEDIA_FRAME_COMPACT)).toEqual({
      width: 242,
      height: 132.86
    })
  })

  it('keeps the title height used by layout calculations', () => {
    expect(TITLE_HEIGHT).toBe(28)
  })

  it('provides templates for every node kind', () => {
    for (const kind of ['text', 'image', 'video', 'audio'] as const) {
      expect(NODE_META[kind].templates.length).toBeGreaterThan(0)
    }
  })
})

describe('group color schema', () => {
  it('accepts every visible and legacy group color', () => {
    for (const color of GROUP_COLORS) {
      expect(groupColorSchema.safeParse(color).success).toBe(true)
    }
    for (const legacy of ['green', 'lime'] as const) {
      expect(groupColorSchema.safeParse(legacy).success).toBe(true)
    }
    expect(groupColorSchema.safeParse('other').success).toBe(false)
  })
})

describe('studio film node schema', () => {
  const outputs = (count: number): Array<Record<string, unknown>> =>
    Array.from({ length: count }, (_, index) => ({
      id: `v${index + 1}`,
      path: `exports/v${index + 1}.mp4`,
      scope: 'project',
      kind: 'video',
      createdAt: '2026-12-24T00:00:00.000Z',
      model: '剪辑室'
    }))

  it('accepts linked studio film video nodes with more than 20 versions', () => {
    const parsed = canvasNodeSchema.safeParse({
      id: 'video_film',
      type: 'cine',
      position: { x: 600, y: 100 },
      data: {
        kind: 'video',
        title: '剪辑室 1 · 成片',
        status: 'done',
        assetOnly: true,
        studioNodeId: 'studio_1',
        outputs: outputs(25),
        selectedOutputId: 'v25',
        templates: []
      }
    })
    expect(parsed.success).toBe(true)
  })

  it('keeps legacy studio outputs readable for migration', () => {
    const parsed = canvasNodeSchema.safeParse({
      id: 'studio_1',
      type: 'studio',
      position: { x: 100, y: 100 },
      data: {
        kind: 'studio',
        title: '剪辑室 1',
        status: 'done',
        timelineId: 'timeline_1',
        filmStatus: 'ready',
        outputs: outputs(2),
        selectedOutputId: 'v2',
        templates: []
      }
    })
    expect(parsed.success).toBe(true)
  })
})
