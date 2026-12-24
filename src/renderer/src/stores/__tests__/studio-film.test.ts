// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTimeline } from '@shared/timeline-schema'
import type { CineNodeData, OutputRef } from '@shared/canvas-schema'
import { useCanvasStore, type CanvasNode } from '../canvas'
import {
  STUDIO_FILM_EDGE_RELATION,
  applyStudioFilmOutputToNodes,
  bindStudioFilmTarget,
  getStudioFilmEdge,
  getStudioFilmNode,
  isStudioFilmEdge,
  isStudioFilmNode,
  migrateStudioFilmNodes
} from '../studio-film'

const output = (id: string, path = `exports/${id}.mp4`): OutputRef => ({
  id,
  path,
  scope: 'project',
  kind: 'video',
  createdAt: '2026-12-24T00:00:00.000Z',
  model: '剪辑室',
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 12,
  hasAudio: true
})

const studioNode = (overrides: Record<string, unknown> = {}): CanvasNode =>
  ({
    id: 'studio_1',
    type: 'studio',
    position: { x: 100, y: 100 },
    data: {
      kind: 'studio',
      title: '剪辑室 1',
      status: 'idle',
      timelineId: 'timeline_1',
      filmStatus: 'pending',
      templates: [],
      ...overrides
    },
    style: { width: 480, height: 368 }
  }) as unknown as CanvasNode

const videoNode = (id: string, x = 900): CanvasNode =>
  ({
    id,
    type: 'cine',
    position: { x, y: 100 },
    data: {
      kind: 'video',
      title: '下游视频',
      status: 'idle',
      templates: []
    },
    style: { width: 402, height: 255 }
  }) as unknown as CanvasNode

const imageNode = (id: string, x = 0): CanvasNode =>
  ({
    id,
    type: 'cine',
    position: { x, y: 100 },
    data: {
      kind: 'image',
      title: '素材',
      status: 'done',
      templates: []
    },
    style: { width: 402, height: 255 }
  }) as unknown as CanvasNode

const filmDataOf = (
  nodes: CanvasNode[],
  id?: string
): CineNodeData | undefined => {
  const node = nodes.find((entry) =>
    id ? entry.id === id : isStudioFilmNode(entry)
  )
  return node && node.type === 'cine' ? node.data : undefined
}

const relationEdges = <T extends { data?: Record<string, unknown> }>(edges: T[]): T[] =>
  edges.filter((edge) => edge.data?.relation === STUDIO_FILM_EDGE_RELATION)

const resetStore = (): void => {
  useCanvasStore.setState({
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    hydrated: false,
    past: [],
    future: [],
    clipboard: null,
    boxSelecting: false,
    removingIds: new Set()
  })
}

describe('studio film migration', () => {
  it('moves legacy studio outputs to a linked video node, adds a relation edge and redirects outgoing edges', () => {
    const studio = studioNode({
      outputs: [output('v2'), output('v1')],
      selectedOutputId: 'v2',
      filmStatus: 'ready'
    })
    const material = imageNode('img_1')
    const downstream = videoNode('video_1')
    const edges = [
      { id: 'e1', source: 'img_1', target: 'studio_1' },
      { id: 'e2', source: 'studio_1', target: 'video_1' }
    ]

    const result = migrateStudioFilmNodes(
      [material, studio, downstream],
      edges
    )
    const nextStudio = result.nodes.find((node) => node.id === 'studio_1')
    const film = result.nodes.find((node) => isStudioFilmNode(node))
    expect(film).toBeTruthy()
    expect(film?.type).toBe('cine')
    expect(film?.data.kind).toBe('video')
    expect(film?.data.studioNodeId).toBe('studio_1')
    expect(film?.data.assetOnly).toBe(true)
    expect(film?.data.outputs?.map((item) => item.id)).toEqual(['v2', 'v1'])
    expect(film?.data.selectedOutputId).toBe('v2')
    expect(film?.position.x).toBeGreaterThan(100 + 480)
    if (nextStudio?.type === 'studio') {
      expect(nextStudio.data.filmNodeId).toBe(film?.id)
      expect(nextStudio.data.outputs).toBeUndefined()
      expect(nextStudio.data.selectedOutputId).toBeUndefined()
      expect(nextStudio.data.filmStatus).toBe('ready')
      expect(getStudioFilmNode(result.nodes, nextStudio)?.id).toBe(film?.id)
    }
    const rel = relationEdges(result.edges)
    expect(rel).toHaveLength(1)
    expect(rel[0]).toMatchObject({
      source: 'studio_1',
      target: film?.id,
      data: { relation: STUDIO_FILM_EDGE_RELATION }
    })
    const plainEdges = result.edges
      .filter((edge) => !isStudioFilmEdge(edge))
      .map((edge) => [edge.source, edge.target])
    expect(plainEdges).toEqual([
      ['img_1', 'studio_1'],
      [film?.id, 'video_1']
    ])

    // 幂等：再次迁移不会重复创建节点或关系边
    const again = migrateStudioFilmNodes(result.nodes, result.edges)
    expect(again.nodes).toHaveLength(result.nodes.length)
    expect(relationEdges(again.edges)).toHaveLength(1)
    expect(again.edges).toHaveLength(result.edges.length)
  })

  it('converts a legacy film node in place and keeps its studio→film edge as the relation edge', () => {
    const studio = studioNode()
    const legacyFilm = {
      id: 'film_1',
      type: 'film',
      position: { x: 700, y: 100 },
      data: {
        kind: 'film',
        title: '剪辑室 1 · 成片',
        status: 'done',
        studioNodeId: 'studio_1',
        filmStatus: 'ready',
        outputs: [output('v1')],
        selectedOutputId: 'v1',
        upstreamAck: 'ack_1',
        templates: []
      },
      style: { width: 480, height: 320 }
    } as unknown as CanvasNode
    const downstream = videoNode('video_1', 1200)
    const edges = [
      { id: 'e_link', source: 'studio_1', target: 'film_1' },
      { id: 'e_out', source: 'film_1', target: 'video_1' }
    ]

    const result = migrateStudioFilmNodes(
      [studio, legacyFilm, downstream],
      edges
    )
    const film = result.nodes.find((node) => node.id === 'film_1')
    const nextStudio = result.nodes.find((node) => node.id === 'studio_1')
    expect(film?.type).toBe('cine')
    expect(film && isStudioFilmNode(film)).toBe(true)
    if (film && isStudioFilmNode(film)) {
      expect(film.data.studioNodeId).toBe('studio_1')
      expect(film.data.outputs?.[0].id).toBe('v1')
      expect(film.data.assetOnly).toBe(true)
    }
    if (nextStudio?.type === 'studio') {
      expect(nextStudio.data.filmNodeId).toBe('film_1')
      expect(nextStudio.data.upstreamAck).toBe('ack_1')
      expect(nextStudio.data.filmStatus).toBe('ready')
      expect(nextStudio.data.outputs).toBeUndefined()
    }
    const rel = relationEdges(result.edges)
    expect(rel).toHaveLength(1)
    expect(rel[0]).toMatchObject({ id: 'e_link', source: 'studio_1', target: 'film_1' })
    expect(result.edges.map((edge) => [edge.source, edge.target])).toEqual([
      ['studio_1', 'film_1'],
      ['film_1', 'video_1']
    ])
  })

  it('keeps orphan legacy film nodes as plain video nodes', () => {
    const orphan = {
      id: 'film_orphan',
      type: 'film',
      position: { x: 400, y: 100 },
      data: {
        kind: 'film',
        title: '孤儿成片',
        status: 'done',
        studioNodeId: 'missing_studio',
        outputs: [output('v1')],
        selectedOutputId: 'v1',
        templates: []
      },
      style: { width: 480, height: 320 }
    } as unknown as CanvasNode

    const result = migrateStudioFilmNodes([orphan], [])
    expect(filmDataOf(result.nodes, 'film_orphan')?.outputs?.[0].id).toBe('v1')
    const node = result.nodes.find((entry) => entry.id === 'film_orphan')
    expect(node?.type).toBe('cine')
    expect(node?.data.kind).toBe('video')
    expect(node?.data.studioNodeId).toBeUndefined()
    expect(node?.data.assetOnly).toBeUndefined()
    expect(relationEdges(result.edges)).toHaveLength(0)
  })

  it('repairs dangling film links on load', () => {
    const studio = studioNode({ filmNodeId: 'missing_node' })
    const other = imageNode('img_1')
    const result = migrateStudioFilmNodes([studio, other], [])
    const nextStudio = result.nodes.find((node) => node.id === 'studio_1')
    if (nextStudio?.type === 'studio') {
      expect(nextStudio.data.filmNodeId).toBeUndefined()
    }
    expect(relationEdges(result.edges)).toHaveLength(0)
  })

  it('adds a relation edge for previous-version linked studio/film nodes without an edge', () => {
    const film = {
      id: 'film_1',
      type: 'cine',
      position: { x: 700, y: 100 },
      data: {
        kind: 'video',
        title: '剪辑室 1 · 成片',
        status: 'done',
        studioNodeId: 'studio_1',
        assetOnly: true,
        outputs: [output('v1')],
        selectedOutputId: 'v1',
        templates: []
      }
    } as unknown as CanvasNode
    const studio = studioNode({ filmNodeId: 'film_1', filmStatus: 'ready' })
    const result = migrateStudioFilmNodes([studio, film], [])
    const rel = relationEdges(result.edges)
    expect(rel).toHaveLength(1)
    expect(rel[0]).toMatchObject({ source: 'studio_1', target: 'film_1' })
    // 幂等
    const again = migrateStudioFilmNodes(result.nodes, result.edges)
    expect(relationEdges(again.edges)).toHaveLength(1)
  })
})

describe('studio film store actions', () => {
  beforeEach(() => {
    resetStore()
    document.documentElement.dataset.reduceMotion = 'true'
  })
  afterEach(() => {
    delete document.documentElement.dataset.reduceMotion
  })

  it('creates the film video node and relation edge on first export, appends versions without duplicating the edge', () => {
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    const first = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v1'), {
        upstreamAck: 'ack-1'
      })

    expect(first?.created).toBe(true)
    const filmId = first?.filmNodeId as string
    const afterFirst = useCanvasStore.getState()
    const studio = afterFirst.nodes.find((node) => node.id === studioId)
    const film = afterFirst.nodes.find((node) => node.id === filmId)
    if (studio?.type === 'studio') {
      expect(studio.data.filmNodeId).toBe(filmId)
      expect(studio.data.outputs).toBeUndefined()
      expect(studio.data.filmStatus).toBe('ready')
      expect(studio.data.upstreamAck).toBe('ack-1')
      expect(getStudioFilmEdge(afterFirst.edges, studio)?.id).toBeTruthy()
    }
    expect(film && isStudioFilmNode(film)).toBe(true)
    if (film && isStudioFilmNode(film)) {
      expect(film.data.kind).toBe('video')
      expect(film.data.assetOnly).toBe(true)
      expect(film.data.studioNodeId).toBe(studioId)
      expect(filmDataOf(afterFirst.nodes, filmId)?.outputs?.map((item) => item.id)).toEqual(['v1'])
      expect(film.position.x).toBeGreaterThan((studio?.position.x ?? 0) + 480)
    }
    expect(relationEdges(afterFirst.edges)).toHaveLength(1)
    const firstEdgeId = afterFirst.edges[0].id

    const historyBefore = afterFirst.past.length
    const second = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v2'), { upstreamAck: 'ack-2' })
    expect(second?.created).toBe(false)
    expect(second?.filmNodeId).toBe(filmId)
    const afterSecond = useCanvasStore.getState()
    expect(filmDataOf(afterSecond.nodes, filmId)?.outputs?.map((item) => item.id)).toEqual(['v2', 'v1'])
    expect(filmDataOf(afterSecond.nodes, filmId)?.selectedOutputId).toBe('v2')
    expect(afterSecond.past.length).toBe(historyBefore + 1)
    expect(relationEdges(afterSecond.edges)).toHaveLength(1)
    expect(afterSecond.edges[0].id).toBe(firstEdgeId)

    // 连续导出 22 次：不截断版本（旧的不删除），关系边保持唯一
    for (let index = 3; index <= 22; index += 1) {
      useCanvasStore
        .getState()
        .applyStudioFilmOutput(studioId, output(`v${index}`))
    }
    const stateAfter = useCanvasStore.getState()
    expect(filmDataOf(stateAfter.nodes, filmId)?.outputs).toHaveLength(22)
    expect(filmDataOf(stateAfter.nodes, filmId)?.outputs?.[0].id).toBe('v22')
    expect(filmDataOf(stateAfter.nodes, filmId)?.outputs?.[21].id).toBe('v1')
    expect(relationEdges(stateAfter.edges)).toHaveLength(1)
  })

  it('keeps the film node and removes the relation edge when deleting its studio', () => {
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    const filmId = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v1'))?.filmNodeId as string

    useCanvasStore.getState().removeNodesByIds([studioId])
    const film = useCanvasStore.getState().nodes.find((node) => node.id === filmId)
    expect(film).toBeTruthy()
    expect(film?.type).toBe('cine')
    expect(film?.data.studioNodeId).toBeUndefined()
    expect(filmDataOf(useCanvasStore.getState().nodes, filmId)?.outputs?.map((item) => item.id)).toEqual(['v1'])
    expect(relationEdges(useCanvasStore.getState().edges)).toHaveLength(0)
  })

  it('clears the studio link and removes the relation edge when deleting the film node', () => {
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    const filmId = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v1'))?.filmNodeId as string

    useCanvasStore.getState().removeNodesByIds([filmId])
    const studio = useCanvasStore.getState().nodes.find((node) => node.id === studioId)
    if (studio?.type === 'studio') {
      expect(studio.data.filmNodeId).toBeUndefined()
      expect(studio.data.filmStatus).toBe('empty')
    }
    expect(relationEdges(useCanvasStore.getState().edges)).toHaveLength(0)
  })

  it('unbinds studio and film when deleting the relation edge', () => {
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    const filmId = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v1'))?.filmNodeId as string
    const rel = relationEdges(useCanvasStore.getState().edges)[0]
    expect(rel).toBeTruthy()

    useCanvasStore.getState().removeEdges([rel.id])
    const state = useCanvasStore.getState()
    expect(state.edges.some((edge) => edge.id === rel.id)).toBe(false)
    expect(state.edges.some(isStudioFilmEdge)).toBe(false)
    const studio = state.nodes.find((node) => node.id === studioId)
    if (studio?.type === 'studio') {
      expect(studio.data.filmNodeId).toBeUndefined()
      expect(studio.data.filmStatus).toBe('empty')
    }
    const film = state.nodes.find((node) => node.id === filmId)
    expect(film?.data.studioNodeId).toBeUndefined()
    expect(filmDataOf(state.nodes, filmId)?.outputs?.[0].id).toBe('v1')
  })

  it('manually binds an existing video node by connecting studio right handle to it', () => {
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    const existingFilmId = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v1'))?.filmNodeId as string
    const videoId = useCanvasStore.getState().addNode('video', { x: 900, y: 100 })

    useCanvasStore.getState().onConnect({ source: studioId, target: videoId })
    const state = useCanvasStore.getState()
    const studio = state.nodes.find((node) => node.id === studioId)
    if (studio?.type === 'studio') {
      expect(studio.data.filmNodeId).toBe(videoId)
    }
    const newFilm = state.nodes.find((node) => node.id === videoId)
    expect(newFilm?.data.studioNodeId).toBe(studioId)
    expect(newFilm?.data.assetOnly).toBe(true)
    expect(relationEdges(state.edges)).toHaveLength(1)
    expect(relationEdges(state.edges)[0]).toMatchObject({
      source: studioId,
      target: videoId
    })
    // 旧成片节点变回普通视频节点并保留版本
    const oldFilm = state.nodes.find((node) => node.id === existingFilmId)
    expect(oldFilm?.data.studioNodeId).toBeUndefined()
    expect(filmDataOf(state.nodes, existingFilmId)?.outputs?.[0].id).toBe('v1')
  })

  it('rejects manual binding to non-video nodes or videos owned by another studio', () => {
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    const imageId = useCanvasStore.getState().addNode('image', { x: 900, y: 100 })
    const studio2 = useCanvasStore.getState().addStudioNode({ x: 100, y: 600 })
    const film2Id = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studio2, output('other'))?.filmNodeId as string

    useCanvasStore.getState().onConnect({ source: studioId, target: imageId })
    expect(relationEdges(useCanvasStore.getState().edges)).toHaveLength(1) // 只有 studio2 的关系边
    const studio1 = useCanvasStore.getState().nodes.find((node) => node.id === studioId)
    if (studio1?.type === 'studio') {
      expect(studio1.data.filmNodeId).toBeUndefined()
    }

    useCanvasStore.getState().onConnect({ source: studioId, target: film2Id })
    const studio1After = useCanvasStore.getState().nodes.find((node) => node.id === studioId)
    if (studio1After?.type === 'studio') {
      expect(studio1After.data.filmNodeId).toBeUndefined()
    }
    // 纯函数返回明确的拒绝原因
    const result = bindStudioFilmTarget(
      useCanvasStore.getState().nodes,
      useCanvasStore.getState().edges,
      studioId,
      film2Id
    )
    expect(result?.ok).toBe(false)
    expect(result?.reason).toBe('ownedByOtherStudio')
  })

  it('does not copy or duplicate the film node or relation edge with its studio and strips links from standalone copies', () => {
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    const filmId = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v1'))?.filmNodeId as string
    useCanvasStore.getState().onNodesChange([
      { type: 'select', id: studioId, selected: true },
      { type: 'select', id: filmId, selected: true }
    ])

    expect(useCanvasStore.getState().copySelection()).toBe(1)
    const clipboard = useCanvasStore.getState().clipboard
    expect(clipboard?.nodes).toHaveLength(1)
    expect(clipboard?.nodes[0].id).toBe(studioId)
    expect(
      useCanvasStore.getState().pasteNodes(undefined, new Map([[studioId, 'timeline_copy']]))
    ).toBe(1)
    const pastedStudio = useCanvasStore
      .getState()
      .nodes.find((node) => node.type === 'studio' && node.id !== studioId)
    if (pastedStudio?.type === 'studio') {
      expect(pastedStudio.data.filmNodeId).toBeUndefined()
      expect(pastedStudio.data.outputs).toBeUndefined()
    }
    // 粘贴只有剪辑室，没有复制成片节点或关系边
    expect(useCanvasStore.getState().nodes.filter(isStudioFilmNode)).toHaveLength(1)
    expect(relationEdges(useCanvasStore.getState().edges)).toHaveLength(1)

    // 单独复制成片节点：变成普通视频复制，不带 studioNodeId 与关系边
    useCanvasStore.getState().onNodesChange(
      useCanvasStore.getState().nodes.map((node) => ({
        type: 'select' as const,
        id: node.id,
        selected: node.id === filmId
      }))
    )
    expect(useCanvasStore.getState().copySelection()).toBe(1)
    expect(useCanvasStore.getState().pasteNodes({ x: 600, y: 600 })).toBe(1)
    const pastedFilm = useCanvasStore
      .getState()
      .nodes.filter((node) => node.type === 'cine' && node.id !== filmId)
      .at(-1)
    expect(pastedFilm?.data.studioNodeId).toBeUndefined()
    expect(relationEdges(useCanvasStore.getState().edges)).toHaveLength(1)

    // 创建副本剪辑室不复制成片节点或关系边
    useCanvasStore.getState().onNodesChange(
      useCanvasStore.getState().nodes.map((node) => ({
        type: 'select' as const,
        id: node.id,
        selected: node.id === studioId
      }))
    )
    const nodesBefore = useCanvasStore.getState().nodes.length
    const edgesBefore = useCanvasStore.getState().edges.length
    expect(
      useCanvasStore.getState().duplicateSelection(new Map([[studioId, 'timeline_dup']]))
    ).toBe(1)
    expect(useCanvasStore.getState().nodes.length).toBe(nodesBefore + 1)
    expect(useCanvasStore.getState().edges.length).toBe(edgesBefore)
  })

  it('conservatively never exposes custom deletion; old versions stay untouched on sync', async () => {
    const { syncStudioAfterSave } = await import('../../studio/nodes')
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v1'), { upstreamAck: 'ack' })
    const doc = createTimeline({ id: 'timeline_1', name: '时间线' })
    const trackId = doc.tracks[0].id
    doc.clips.push({
      id: 'clip_1',
      trackId,
      kind: 'video',
      startMs: 0,
      durationMs: 1000,
      sourceInMs: 0,
      media: { scope: 'project', path: 'assets/v.mp4', kind: 'video' }
    } as never)
    syncStudioAfterSave(studioId, doc, { markStale: true })
    const studio = useCanvasStore
      .getState()
      .nodes.find((node) => node.id === studioId)
    if (studio?.type === 'studio') {
      expect(studio.data.filmStatus).toBe('stale')
      expect(studio.data.outputs).toBeUndefined()
    }
    const empty = createTimeline({ id: 'timeline_1', name: '时间线' })
    syncStudioAfterSave(studioId, empty, { markStale: true })
    const afterEmpty = useCanvasStore
      .getState()
      .nodes.find((node) => node.id === studioId)
    if (afterEmpty?.type === 'studio') {
      expect(afterEmpty.data.filmStatus).toBe('stale')
    }
  })

  it('pure apply writes the relation edge and keeps legacy outputs off the studio', () => {
    const studio = studioNode({
      outputs: [output('legacy')],
      selectedOutputId: 'legacy'
    })
    const result = applyStudioFilmOutputToNodes(
      [studio],
      [],
      'studio_1',
      output('new')
    )
    expect(result?.created).toBe(true)
    const nextStudio = result?.nodes.find((node) => node.id === 'studio_1')
    const film = result?.nodes.find((node) => isStudioFilmNode(node))
    expect(nextStudio?.data.outputs).toBeUndefined()
    expect(film?.data.outputs?.map((item) => item.id)).toEqual(['new'])
    expect(relationEdges(result?.edges ?? [])).toHaveLength(1)
  })

  it('loads a legacy canvas through store migration into a linked film video node with edge', () => {
    const studio = studioNode({
      outputs: [output('v1')],
      selectedOutputId: 'v1',
      filmStatus: 'ready'
    })
    const downstream = videoNode('video_1')
    useCanvasStore.getState().loadCanvas(
      [studio, downstream],
      [{ id: 'e1', source: 'studio_1', target: 'video_1' }],
      { x: 0, y: 0, zoom: 1 }
    )
    const state = useCanvasStore.getState()
    const nextStudio = state.nodes.find((node) => node.id === 'studio_1')
    const film = state.nodes.find(isStudioFilmNode)
    expect(film).toBeTruthy()
    expect(film?.data.outputs?.[0].id).toBe('v1')
    if (nextStudio?.type === 'studio') {
      expect(nextStudio.data.filmNodeId).toBe(film?.id)
      expect(nextStudio.data.outputs).toBeUndefined()
    }
    expect(state.edges.some((edge) => isStudioFilmEdge(edge))).toBe(true)
    const downstreamEdge = state.edges.find((edge) => edge.target === 'video_1')
    expect(downstreamEdge?.source).toBe(film?.id)
  })

  it('deleting a relation edge via onEdgesChange also unbinds nodes', () => {
    const studioId = useCanvasStore.getState().addStudioNode({ x: 100, y: 100 })
    const filmId = useCanvasStore
      .getState()
      .applyStudioFilmOutput(studioId, output('v1'))?.filmNodeId as string
    const rel = relationEdges(useCanvasStore.getState().edges)[0]
    useCanvasStore.getState().onEdgesChange([
      { type: 'remove', id: rel.id }
    ])
    const state = useCanvasStore.getState()
    expect(relationEdges(state.edges)).toHaveLength(0)
    const studio = state.nodes.find((node) => node.id === studioId)
    if (studio?.type === 'studio') {
      expect(studio.data.filmNodeId).toBeUndefined()
      expect(studio.data.filmStatus).toBe('empty')
    }
    expect(state.nodes.find((node) => node.id === filmId)?.data.studioNodeId).toBeUndefined()
  })
})
