import { describe, expect, it } from 'vitest'
import type { CanvasNode } from '../../stores/canvas-model'
import type { ProjectComment } from '@shared/team-schema'
import {
  annotationRegion,
  annotationThreads,
  commentToAnnotation,
  focusViewportForRegion,
  layoutAnnotationMarkers,
  unionNodeRegion
} from '../annotation-model'

function node(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  parentId?: string
): CanvasNode {
  return {
    id,
    type: 'cine',
    position: { x, y },
    style: { width, height },
    ...(parentId ? { parentId } : {}),
    data: { kind: 'image', title: id }
  } as unknown as CanvasNode
}

function comment(overrides: Partial<ProjectComment> = {}): ProjectComment {
  return {
    id: 'comment_1',
    projectId: 'project_1',
    canvasId: 'canvas_1',
    nodeIds: ['node_1'],
    anchorType: 'nodes',
    version: 1,
    authorId: 'user_a',
    body: 'note',
    mentions: [],
    resolved: false,
    createdAt: '2026-12-10T10:00:00.000Z',
    ...overrides
  } as ProjectComment
}

describe('annotation model', () => {
  it('computes node regions with parent group offsets', () => {
    const parent = node('group_1', 100, 50, 800, 600)
    const child = node('node_1', 20, 30, 300, 200, 'group_1')
    const region = unionNodeRegion(['node_1'], [parent, child])
    expect(region).toEqual({
      x: 120,
      y: 80,
      width: 300,
      height: 200
    })
  })

  it('unions multiple node regions', () => {
    const a = node('a', 0, 0, 100, 100)
    const b = node('b', 200, 50, 100, 100)
    expect(unionNodeRegion(['a', 'b'], [a, b])).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 150
    })
  })

  it('maps area comments and node comments to annotations', () => {
    const area = commentToAnnotation(
      comment({
        anchorType: 'area',
        nodeIds: undefined,
        region: { x: 10, y: 20, width: 30, height: 40 }
      })
    )
    expect(area?.anchorType).toBe('area')
    expect(area?.region).toEqual({ x: 10, y: 20, width: 30, height: 40 })

    const nodes = commentToAnnotation(comment())
    expect(nodes?.anchorType).toBe('nodes')
    expect(nodes?.nodeIds).toEqual(['node_1'])
    expect(
      commentToAnnotation(
        comment({ anchorType: undefined, nodeIds: undefined, region: undefined })
      )
    ).toBeNull()
  })

  it('follows node movement and keeps area anchors fixed', () => {
    const moved = node('node_1', 500, 400, 200, 100)
    expect(
      annotationRegion(
        {
          id: 'a',
          canvasId: 'canvas_1',
          anchorType: 'nodes',
          nodeIds: ['node_1'],
          authorId: 'u',
          authorName: 'u',
          body: 'x',
          resolved: false,
          createdAt: ''
        },
        [moved]
      )
    ).toEqual({ x: 500, y: 400, width: 200, height: 100 })

    const area = {
      x: 1,
      y: 2,
      width: 3,
      height: 4
    }
    expect(
      annotationRegion(
        {
          id: 'a',
          canvasId: 'canvas_1',
          anchorType: 'area',
          region: area,
          authorId: 'u',
          authorName: 'u',
          body: 'x',
          resolved: false,
          createdAt: ''
        },
        [moved]
      )
    ).toEqual(area)
  })

  it('offsets overlapping markers and avoids toolbars', () => {
    const markers = layoutAnnotationMarkers([
      { id: 'a', rect: { left: 100, top: 100, width: 20, height: 20 } },
      { id: 'b', rect: { left: 100, top: 100, width: 20, height: 20 } }
    ])
    expect(markers[0].top).not.toBe(markers[1].top)

    const avoided = layoutAnnotationMarkers(
      [{ id: 'c', rect: { left: 100, top: 100, width: 20, height: 20 } }],
      24,
      [{ left: 90, top: 80, width: 100, height: 30 }]
    )
    expect(avoided[0].top).toBeGreaterThan(110)

    const viewport = focusViewportForRegion(
      { x: 100, y: 100, width: 400, height: 200 },
      { width: 1000, height: 800 }
    )
    expect(
      viewport.x + (100 + 200) * viewport.zoom
    ).toBeCloseTo(500)
    expect(
      viewport.y + (100 + 100) * viewport.zoom
    ).toBeCloseTo(400)
    expect(viewport.zoom).toBeGreaterThan(0)
  })

  it('places node markers on the right edge and falls back inside', () => {
    const marker = layoutAnnotationMarkers(
      [
        {
          id: 'n',
          rect: { left: 100, top: 100, width: 200, height: 100 },
          placement: 'nodes'
        }
      ],
      24,
      [],
      1000
    )[0]
    expect(marker).toEqual({ id: 'n', left: 306, top: 113 })

    const fallback = layoutAnnotationMarkers(
      [
        {
          id: 'n',
          rect: { left: 900, top: 100, width: 80, height: 100 },
          placement: 'nodes'
        }
      ],
      24,
      [],
      1000
    )[0]
    expect(fallback.left).toBe(956)

    const area = layoutAnnotationMarkers(
      [
        {
          id: 'a',
          rect: { left: 100, top: 100, width: 200, height: 100 },
          placement: 'area'
        }
      ],
      24,
      [],
      1000
    )[0]
    expect(area).toEqual({ id: 'a', left: 276, top: 88 })
  })

  it('groups replies under available parents', () => {
    const threads = annotationThreads([
      { id: 'a' },
      { id: 'b', parentId: 'a' },
      { id: 'c', parentId: 'missing' },
      { id: 'd', parentId: 'b' }
    ])
    expect(threads.map((thread) => thread.root.id)).toEqual(['a', 'c'])
    expect(threads[0].replies.map((reply) => reply.id)).toEqual(['b', 'd'])
  })
})
