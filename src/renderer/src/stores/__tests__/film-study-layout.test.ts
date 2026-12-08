// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { useCanvasStore } from '../canvas'
import { layoutStudyOutputs } from '../film-study'

const reset = (): void => {
  useCanvasStore.setState({
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    hydrated: false,
    past: [],
    future: [],
    clipboard: null,
    boxSelecting: false
  })
}

const node = (
  id: string,
  data: Record<string, unknown>,
  options: {
    parentId?: string
    position?: { x: number; y: number }
    width?: number
    height?: number
  } = {}
): never =>
  ({
    id,
    type: 'cine',
    ...(options.parentId ? { parentId: options.parentId } : {}),
    position: options.position ?? { x: 0, y: 0 },
    data: { title: id, status: 'done', ...data },
    style: {
      width: options.width ?? 520,
      height: options.height ?? 520
    }
  }) as never

const group = (
  id: string,
  width: number,
  height: number
): never =>
  ({
    id,
    type: 'group',
    position: { x: 0, y: 0 },
    data: { title: id, color: 'blue' },
    style: { width, height }
  }) as never

describe('layoutStudyOutputs', () => {
  beforeEach(reset)

  it('places text results on the left and media groups on the right', () => {
    const nodes: never[] = [
      node('study', { kind: 'study', studyId: 'study-1' }, { width: 400, height: 300 }),
      node('sheet', { kind: 'text', studyRef: { studyId: 'study-1', kind: 'sheet' } }),
      node('style', { kind: 'text', studyRef: { studyId: 'study-1', kind: 'style' } }, { height: 360 }),
      group('insight-group', 512, 1300),
      node('structure', { kind: 'text', studyRef: { studyId: 'study-1', kind: 'structure' } }, { parentId: 'insight-group', width: 480, height: 420 }),
      node('emotion', { kind: 'text', studyRef: { studyId: 'study-1', kind: 'emotion' } }, { parentId: 'insight-group', width: 480, height: 420 }),
      node('macro', { kind: 'text', studyRef: { studyId: 'study-1', kind: 'macro' } }, { parentId: 'insight-group', width: 480, height: 420 }),
      group('shots-group', 1200, 600),
      node('shot', { kind: 'image', studyRef: { studyId: 'study-1', kind: 'shot' } }, { parentId: 'shots-group', width: 240, height: 159 }),
      group('scene-group', 900, 300),
      node('scene', { kind: 'image', studyRef: { studyId: 'study-1', kind: 'scene' } }, { parentId: 'scene-group', width: 220, height: 150 }),
      node('audio', { kind: 'audio', studyRef: { studyId: 'study-1', kind: 'audio' } }, { width: 260, height: 180 })
    ]

    useCanvasStore.setState({ nodes })

    layoutStudyOutputs('study', 'study-1')
    const positioned = new Map(
      useCanvasStore.getState().nodes.map((item) => [item.id, item.position])
    )

    expect(positioned.get('sheet')).toEqual({ x: 0, y: 340 })
    expect(positioned.get('insight-group')).toEqual({ x: 0, y: 900 })
    expect(positioned.get('style')).toEqual({ x: 0, y: 2240 })
    expect(positioned.get('shots-group')).toEqual({ x: 600, y: 340 })
    expect(positioned.get('scene-group')).toEqual({ x: 600, y: 980 })
    expect(positioned.get('audio')).toEqual({ x: 600, y: 1320 })
  })
})
