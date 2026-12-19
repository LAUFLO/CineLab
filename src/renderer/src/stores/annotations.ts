import { create } from 'zustand'
import type {
  AnnotationAnchorType,
  AnnotationRegion,
  AnnotationsChangedPayload,
  CanvasAnnotation
} from '@shared/annotation-schema'
import {
  LOCAL_ANNOTATION_AUTHOR_ID,
  normalizeAnnotationRegion
} from '@shared/annotation-schema'
import { sharedT } from '@shared/i18n'
import { useCanvasStore } from './canvas'
import { useProjectStore } from './project'
import { useTeamStore } from './team'
import { useUIStore } from './ui'

export interface AnnotationComposerDraft {
  anchorType: AnnotationAnchorType
  nodeIds?: string[]
  region?: AnnotationRegion
  parentId?: string
}

interface AnnotationState {
  /** 本地项目批注；团队项目走 useTeamStore.comments。 */
  items: CanvasAnnotation[]
  loadedPath: string | null
  loading: boolean
  error: string | null
  composer: AnnotationComposerDraft | null
  detailId: string | null
  selectedId: string | null
  highlightId: string | null
  listOpen: boolean
  localLoaded: boolean

  openComposer: (draft: AnnotationComposerDraft) => void
  closeComposer: () => void
  openDetail: (id: string, opts?: { keepSelection?: boolean }) => void
  closeDetail: () => void
  setSelected: (id: string | null) => void
  flash: (id: string) => void
  openList: () => void
  closeList: () => void
  loadLocal: (force?: boolean) => Promise<void>
  refresh: () => Promise<void>
  applyRemoteAnnotations: (payload: AnnotationsChangedPayload) => void
  saveComposer: (
    body: string,
    mentions: string[]
  ) => Promise<boolean>
  addReply: (
    parent: CanvasAnnotation,
    body: string,
    mentions: string[]
  ) => Promise<boolean>
  resolveAnnotation: (id: string, resolved: boolean) => Promise<void>
  deleteAnnotation: (id: string) => Promise<void>
}

let flashTimer: ReturnType<typeof setTimeout> | null = null

function localAuthorName(): string {
  return sharedT('annotation', 'localAuthor', undefined, '我')
}

function newAnnotation(input: {
  canvasId: string
  draft: AnnotationComposerDraft
  body: string
  mentions: string[]
}): CanvasAnnotation {
  return {
    id: `annotation_${crypto.randomUUID()}`,
    canvasId: input.canvasId,
    anchorType: input.draft.anchorType,
    ...(input.draft.nodeIds?.length ? { nodeIds: input.draft.nodeIds } : {}),
    ...(input.draft.region ? { region: input.draft.region } : {}),
    authorId: LOCAL_ANNOTATION_AUTHOR_ID,
    authorName: localAuthorName(),
    body: input.body,
    ...(input.mentions.length > 0 ? { mentions: input.mentions } : {}),
    ...(input.draft.parentId ? { parentId: input.draft.parentId } : {}),
    resolved: false,
    createdAt: new Date().toISOString()
  }
}

async function persistLocal(items: CanvasAnnotation[]): Promise<void> {
  const path = useProjectStore.getState().path
  if (!path) throw new Error('no local project')
  await window.api.project.writeAnnotations(path, { version: 1, items })
}

export const useAnnotationStore = create<AnnotationState>((set, get) => ({
  items: [],
  loadedPath: null,
  loading: false,
  error: null,
  composer: null,
  detailId: null,
  selectedId: null,
  highlightId: null,
  listOpen: false,
  localLoaded: false,

  openComposer: (draft) => set({ composer: draft }),
  closeComposer: () => set({ composer: null }),
  openDetail: (id, opts) => {
    // 打开已有批注时回到浏览状态：收起节点工具栏、框选工具栏和提示词输入框。
    // 定位跳转场景需保留目标节点选中态（keepSelection），否则节点边框消失像没定位到。
    if (!opts?.keepSelection) {
      useCanvasStore.getState().clearSelection()
    }
    useCanvasStore.getState().setSelectionSource(null)
    useUIStore.getState().closeInlineEditor()
    set({ detailId: id, selectedId: id })
  },
  closeDetail: () => set({ detailId: null }),
  setSelected: (id) => set({ selectedId: id }),

  flash: (id) => {
    if (flashTimer) clearTimeout(flashTimer)
    set({ highlightId: id, selectedId: id })
    flashTimer = setTimeout(() => {
      set({ highlightId: null })
      flashTimer = null
    }, 1800)
  },

  openList: () => set({ listOpen: true }),
  closeList: () => set({ listOpen: false }),

  loadLocal: async (force) => {
    const project = useProjectStore.getState()
    if (project.remote || !project.path) {
      set({ items: [], loadedPath: null, localLoaded: true })
      return
    }
    if (!force && get().loadedPath === project.path) return
    set({ loading: true, error: null })
    try {
      const file = await window.api.project.readAnnotations(project.path)
      set({
        items: file.items,
        loadedPath: project.path,
        loading: false,
        localLoaded: true
      })
    } catch (error) {
      set({
        loading: false,
        localLoaded: true,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  },

  refresh: async () => {
    const project = useProjectStore.getState()
    if (project.remote) {
      const team = useTeamStore.getState()
      await team.loadComments(project.remote.projectId)
      return
    }
    await get().loadLocal(true)
  },

  applyRemoteAnnotations: (payload) => {
    const project = useProjectStore.getState()
    if (project.remote || project.path !== payload.path) return
    const exists = new Set(payload.items.map((item) => item.id))
    set((state) => ({
      items: payload.items,
      loadedPath: payload.path,
      loading: false,
      localLoaded: true,
      error: null,
      ...(state.detailId && !exists.has(state.detailId)
        ? { detailId: null }
        : {}),
      ...(state.selectedId && !exists.has(state.selectedId)
        ? { selectedId: null }
        : {})
    }))
  },

  saveComposer: async (body, mentions) => {
    const text = body.trim()
    if (!text) return false
    const draft = get().composer
    const canvasId = useProjectStore.getState().canvasId
    if (!draft || !canvasId) return false
    const project = useProjectStore.getState()
    try {
      if (project.remote) {
        const ok = await useTeamStore.getState().addComment(project.remote.projectId, {
          body: text,
          mentions,
          canvasId,
          ...(draft.anchorType === 'nodes' && draft.nodeIds
            ? { anchorType: 'nodes' as const, nodeIds: draft.nodeIds }
            : {}),
          ...(draft.anchorType === 'area' && draft.region
            ? {
                anchorType: 'area' as const,
                region: draft.region,
                ...(draft.nodeIds?.length ? { nodeIds: draft.nodeIds } : {})
              }
            : {}),
          ...(draft.parentId ? { parentId: draft.parentId } : {})
        })
        if (ok) {
          await useTeamStore
            .getState()
            .loadComments(project.remote.projectId)
          set({ composer: null })
        }
        return ok
      }
      const annotation = newAnnotation({
        canvasId,
        draft: {
          ...draft,
          region: normalizeAnnotationRegion(draft.region) ?? draft.region
        },
        body: text,
        mentions
      })
      const items = [...get().items, annotation]
      await persistLocal(items)
      set({ items, composer: null, selectedId: annotation.id })
      return true
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) })
      return false
    }
  },

  addReply: async (parent, body, mentions) => {
    const text = body.trim()
    if (!text) return false
    const project = useProjectStore.getState()
    try {
      if (project.remote) {
        const ok = await useTeamStore.getState().addComment(project.remote.projectId, {
          body: text,
          mentions,
          canvasId: parent.canvasId,
          ...(parent.anchorType === 'nodes' && parent.nodeIds
            ? { anchorType: 'nodes' as const, nodeIds: parent.nodeIds }
            : {}),
          ...(parent.anchorType === 'area' && parent.region
            ? {
                anchorType: 'area' as const,
                region: parent.region,
                ...(parent.nodeIds?.length ? { nodeIds: parent.nodeIds } : {})
              }
            : {}),
          parentId: parent.id
        })
        if (ok) {
          await useTeamStore
            .getState()
            .loadComments(project.remote.projectId)
        }
        return ok
      }
      const annotation = newAnnotation({
        canvasId: parent.canvasId,
        draft: {
          anchorType: parent.anchorType,
          ...(parent.nodeIds ? { nodeIds: parent.nodeIds } : {}),
          ...(parent.region ? { region: parent.region } : {}),
          parentId: parent.id
        },
        body: text,
        mentions
      })
      const items = [...get().items, annotation]
      await persistLocal(items)
      set({ items })
      return true
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) })
      return false
    }
  },

  resolveAnnotation: async (id, resolved) => {
    const project = useProjectStore.getState()
    if (project.remote) {
      await useTeamStore
        .getState()
        .resolveComment(project.remote.projectId, id, resolved)
      return
    }
    const items = get().items.map((item) =>
      item.id === id ? { ...item, resolved } : item
    )
    try {
      await persistLocal(items)
      set({ items })
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) })
    }
  },

  deleteAnnotation: async (id) => {
    const project = useProjectStore.getState()
    if (project.remote) {
      await useTeamStore
        .getState()
        .deleteComment(project.remote.projectId, id)
      return
    }
    const removed = new Set<string>([id])
    let changed = true
    while (changed) {
      changed = false
      for (const item of get().items) {
        if (item.parentId && removed.has(item.parentId) && !removed.has(item.id)) {
          removed.add(item.id)
          changed = true
        }
      }
    }
    const items = get().items.filter((item) => !removed.has(item.id))
    try {
      await persistLocal(items)
      set({
        items,
        ...(get().detailId && removed.has(get().detailId!) ? { detailId: null } : {})
      })
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) })
    }
  }
}))
