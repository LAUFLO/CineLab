import { create } from 'zustand'
import {
  applyCommand,
  applyCommands,
  type TimelineCommand
} from '@shared/timeline-commands'
import type { TimelineDoc } from '@shared/timeline-schema'
import {
  createHistory,
  pushHistory,
  pushHistoryCoalesced,
  redo as redoHistory,
  undo as undoHistory,
  type TimelineHistory
} from '@shared/timeline-history'
import {
  buildDuplicateCommands,
  buildPasteCommands,
  createClipboardData,
  type TimelineClipboardData
} from '@shared/timeline-clipboard'
import { diffTimeline, type TimelineDiff } from '@shared/timeline-diff'

export type TimelineTool = 'select' | 'cut'

export interface ClipReferenceIssue {
  missing?: boolean
  updateAvailable?: boolean
}

export interface TimelineDispatchOptions {
  /** 连续拖动合并历史：同一 key 在 800ms 窗口内只保留首次快照 */
  coalesceKey?: string
}

/** 一轮 Agent 的多个时间线命令只压入一条历史记录 */
const commandTurns = new Set<string>()
const turnSnapshots = new Map<string, TimelineDoc>()

interface TimelineStore {
  doc: TimelineDoc | null
  history: TimelineHistory
  selectedIds: string[]
  playheadMs: number
  zoom: number
  tool: TimelineTool
  snap: boolean
  magnet: boolean
  playing: boolean
  referenceIssues: Record<string, ClipReferenceIssue>
  clipboard: TimelineClipboardData | null
  load: (doc: TimelineDoc) => void
  dispatch: (command: TimelineCommand, options?: TimelineDispatchOptions) => void
  dispatchMany: (
    commands: TimelineCommand[],
    turnId?: string,
    options?: TimelineDispatchOptions
  ) => void
  endCommandTurn: (turnId: string) => TimelineDiff | null
  undo: () => void
  redo: () => void
  setPlayhead: (ms: number) => void
  setZoom: (zoom: number) => void
  select: (ids: string[]) => void
  toggleSelection: (id: string, additive?: boolean) => void
  selectAll: () => void
  copySelection: () => boolean
  cutSelection: () => boolean
  pasteClipboard: (atMs?: number, targetTrackId?: string) => boolean
  duplicateSelection: (offsetMs?: number) => boolean
  setTool: (tool: TimelineTool) => void
  toggleSnap: () => void
  toggleMagnet: () => void
  play: () => void
  pause: () => void
  togglePlay: () => void
  setReferenceIssues: (issues: Record<string, ClipReferenceIssue>) => void
}

export const useTimelineStore = create<TimelineStore>((set, get) => ({
  doc: null,
  history: createHistory(),
  selectedIds: [],
  playheadMs: 0,
  zoom: 1,
  tool: 'select',
  snap: true,
  magnet: true,
  playing: false,
  referenceIssues: {},
  clipboard: null,

  load: (doc) => {
    commandTurns.clear()
    turnSnapshots.clear()
    set({
      doc,
      history: createHistory(),
      selectedIds: [],
      playheadMs: 0,
      referenceIssues: {},
      clipboard: null
    })
  },

  dispatch: (command, options) => {
    const { doc, history } = get()
    if (!doc) return
    const key = options?.coalesceKey
    set({
      doc: applyCommand(doc, command),
      history: key
        ? pushHistoryCoalesced(history, doc, key)
        : pushHistory(history, doc)
    })
  },

  dispatchMany: (commands, turnId, options) => {
    const { doc, history } = get()
    if (!doc || commands.length === 0) return

    const shouldPushHistory = !turnId || !commandTurns.has(turnId)
    let nextHistory = history
    if (shouldPushHistory) {
      if (turnId) {
        commandTurns.add(turnId)
        turnSnapshots.set(turnId, doc)
      }
      const key = options?.coalesceKey
      nextHistory = key
        ? pushHistoryCoalesced(history, doc, key)
        : pushHistory(history, doc)
    }

    set({
      doc: applyCommands(doc, commands),
      history: nextHistory
    })
  },

  endCommandTurn: (turnId) => {
    commandTurns.delete(turnId)
    const before = turnSnapshots.get(turnId)
    turnSnapshots.delete(turnId)
    const after = get().doc
    if (!before || !after) return null
    return diffTimeline(before, after)
  },

  undo: () => {
    const { doc, history } = get()
    if (!doc) return
    const step = undoHistory(history, doc)
    if (step) set({ doc: step.doc, history: step.history, selectedIds: [] })
  },

  redo: () => {
    const { doc, history } = get()
    if (!doc) return
    const step = redoHistory(history, doc)
    if (step) set({ doc: step.doc, history: step.history, selectedIds: [] })
  },

  setPlayhead: (playheadMs) => set({ playheadMs: Math.max(0, playheadMs) }),
  setZoom: (zoom) => set({ zoom: Math.min(4, Math.max(0.5, zoom)) }),
  select: (selectedIds) => set({ selectedIds }),
  toggleSelection: (id, additive = true) =>
    set((state) => {
      if (!additive) return { selectedIds: [id] }
      const exists = state.selectedIds.includes(id)
      return {
        selectedIds: exists
          ? state.selectedIds.filter((item) => item !== id)
          : [...state.selectedIds, id]
      }
    }),
  selectAll: () =>
    set((state) => ({
      selectedIds: state.doc ? state.doc.clips.map((clip) => clip.id) : []
    })),
  copySelection: () => {
    const { doc, selectedIds } = get()
    if (!doc || selectedIds.length === 0) return false
    const clipboard = createClipboardData(doc, selectedIds)
    if (!clipboard) return false
    set({ clipboard })
    return true
  },
  cutSelection: () => {
    const { doc, selectedIds } = get()
    if (!doc || selectedIds.length === 0) return false
    const clipboard = createClipboardData(doc, selectedIds)
    if (!clipboard) return false
    const ids = clipboard.clips.map((clip) => clip.id)
    set({ clipboard })
    get().dispatch({ op: 'removeClips', clipIds: ids })
    set({ selectedIds: [] })
    return true
  },
  pasteClipboard: (atMs, targetTrackId) => {
    const state = get()
    if (!state.doc || !state.clipboard) return false
    const built = buildPasteCommands(state.doc, state.clipboard, {
      atMs: atMs ?? state.playheadMs,
      ...(targetTrackId ? { targetTrackId } : {})
    })
    if (!built) return false
    const newIds = built.commands
      .filter((command): command is Extract<TimelineCommand, { op: 'addClips' }> => command.op === 'addClips')
      .flatMap((command) => command.clips.map((clip) => clip.id))
    get().dispatchMany(built.commands)
    set({ selectedIds: newIds })
    return true
  },
  duplicateSelection: (offsetMs = 0) => {
    const state = get()
    if (!state.doc || state.selectedIds.length === 0) return false
    const built = buildDuplicateCommands(state.doc, state.selectedIds, offsetMs)
    if (!built) return false
    get().dispatchMany(built.commands)
    set({ selectedIds: built.newClipIds })
    return true
  },
  setTool: (tool) => set({ tool }),
  toggleSnap: () => set((state) => ({ snap: !state.snap })),
  toggleMagnet: () => set((state) => ({ magnet: !state.magnet })),
  play: () => set({ playing: true }),
  pause: () => set({ playing: false }),
  togglePlay: () => set((state) => ({ playing: !state.playing })),
  setReferenceIssues: (referenceIssues) => {
    if (JSON.stringify(get().referenceIssues) === JSON.stringify(referenceIssues)) return
    set({ referenceIssues })
  }
}))
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(
    window as unknown as { __timelineStore?: typeof useTimelineStore }
  ).__timelineStore = useTimelineStore
}
