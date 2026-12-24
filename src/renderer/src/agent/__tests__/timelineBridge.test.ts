// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createClip,
  createTimeline,
  mainTrackId
} from '@shared/timeline-schema'
import { useCanvasStore } from '../../stores/canvas'
import { isStudioFilmEdge, isStudioFilmNode } from '../../stores/studio-film'
import { useStudioStore } from '../../stores/studio'
import { useTimelineStore } from '../../stores/timeline'
import { executeTimelineTool } from '../timelineBridge'

function request(name: string, args: Record<string, unknown>) {
  return {
    callId: `call-${name}`,
    turnId: 'turn-timeline',
    name,
    args,
    permissionMode: 'current' as const,
    scope: {
      projectPath: '',
      canvasId: 'canvas-1',
      selectedNodeIds: [],
      timelineId: 'timeline-test'
    }
  }
}

describe('timeline bridge', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('writes exported film versions to the linked film video node', async () => {
    const doc = createTimeline({ id: 'timeline-export', name: '导出测试' })
    const trackId = mainTrackId(doc)!
    doc.clips.push(
      createClip({
        trackId,
        kind: 'audio',
        startMs: 0,
        durationMs: 2000,
        media: {
          scope: 'project',
          path: 'assets/audio/test.wav',
          kind: 'audio'
        }
      })
    )
    useTimelineStore.getState().load(doc)
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    useStudioStore.setState({ open: true, nodeId: studioId })
    const exportMock = vi.fn(async () => ({
      ok: true,
      path: 'exports/成片-test.mp4'
    }))
    vi.stubGlobal('api', {
      timeline: {
        export: exportMock,
        cancelExport: vi.fn()
      },
      media: { probe: vi.fn(async () => ({ hasAudio: false })) }
    })
    // 兼容代码中 window.api 的访问路径
    ;(window as unknown as { api: unknown }).api = {
      timeline: {
        export: exportMock,
        cancelExport: vi.fn()
      },
      media: { probe: vi.fn(async () => ({ hasAudio: false })) }
    }

    const call = {
      ...request('timeline_export', { codec: 'h264' }),
      scope: {
        projectPath: '',
        canvasId: 'canvas-1',
        selectedNodeIds: [],
        timelineId: 'timeline-export',
        studioNodeId: studioId
      }
    }
    const result = await executeTimelineTool(call as never)
    expect(result.ok).toBe(true)
    const filmNode = useCanvasStore.getState().nodes.find(isStudioFilmNode)
    expect(filmNode).toBeTruthy()
    expect(
      useCanvasStore
        .getState()
        .edges.some(
          (edge) => isStudioFilmEdge(edge) && edge.target === filmNode?.id
        )
    ).toBe(true)
    const resultRecord = result.result as Record<string, unknown> | null
    expect(resultRecord?.filmNodeId).toBe(filmNode?.id)
    expect(filmNode?.data.outputs?.[0].path).toBe('exports/成片-test.mp4')
    expect(filmNode?.data.outputs?.[0].id).toBe(resultRecord?.outputId)
    const studio = useCanvasStore
      .getState()
      .nodes.find((node) => node.id === studioId)
    if (studio?.type === 'studio') {
      expect(studio.data.filmNodeId).toBe(filmNode?.id)
      expect(studio.data.outputs).toBeUndefined()
      expect(studio.data.filmStatus).toBe('ready')
    }
  })

  it('reads and updates a timeline document', async () => {
    const doc = createTimeline({
      id: 'timeline-test',
      name: '测试时间线'
    })
    const trackId = mainTrackId(doc)
    expect(trackId).toBeTruthy()
    doc.clips.push(
      createClip({
        trackId: trackId!,
        kind: 'video',
        startMs: 0,
        durationMs: 5000,
        media: {
          scope: 'project',
          path: 'assets/vid/test-clip.mp4',
          kind: 'video',
          width: 640,
          height: 360
        }
      })
    )

    useStudioStore.setState({ open: true, nodeId: 'studio-test' })
    useTimelineStore.getState().load(doc)

    const before = await executeTimelineTool(request('timeline_get', {}))
    expect(before.ok).toBe(true)
    expect(before.result).toMatchObject({ clipCount: 1 })

    const update = await executeTimelineTool(
      request('timeline_set_video', {
        width: 1280,
        height: 720,
        fps: 30
      })
    )
    expect(update.ok).toBe(true)
    expect(useTimelineStore.getState().doc?.video).toMatchObject({
      width: 1280,
      height: 720,
      fps: 30
    })
  })
})
