import { applyCommand, type TimelineCommand } from './timeline-commands'
import type { TimelineDoc } from './timeline-schema'

export const HISTORY_LIMIT = 50
export const HISTORY_COALESCE_WINDOW_MS = 800

export interface TimelineHistory {
  past: TimelineDoc[]
  future: TimelineDoc[]
  /** 连续拖动合并：同一控件在窗口内只保留首次快照 */
  coalesceKey?: string
  coalesceAt?: number
}

export function createHistory(): TimelineHistory {
  return { past: [], future: [] }
}

/** 记录一次编辑前的快照；新编辑会清空 redo 栈 */
export function pushHistory(
  history: TimelineHistory,
  before: TimelineDoc,
  limit = HISTORY_LIMIT
): TimelineHistory {
  const past = [...history.past, before]
  if (past.length > limit) past.shift()
  return { past, future: [] }
}

/**
 * 连续输入合并历史：同一 key 在窗口内不追加快照，撤销一次回到手势开始前；
 * 切换控件/超时/非连续操作时恢复普通入栈。
 */
export function pushHistoryCoalesced(
  history: TimelineHistory,
  before: TimelineDoc,
  coalesceKey: string,
  nowMs: number = Date.now(),
  windowMs: number = HISTORY_COALESCE_WINDOW_MS,
  limit = HISTORY_LIMIT
): TimelineHistory {
  const lastAt = history.coalesceAt ?? 0
  const canMerge =
    history.coalesceKey === coalesceKey &&
    nowMs - lastAt <= windowMs &&
    nowMs >= lastAt &&
    history.past.length > 0
  if (canMerge) {
    return {
      past: history.past,
      future: [],
      coalesceKey,
      coalesceAt: nowMs
    }
  }
  const past = [...history.past, before]
  if (past.length > limit) past.shift()
  return {
    past,
    future: [],
    coalesceKey,
    coalesceAt: nowMs
  }
}

export interface HistoryStep {
  history: TimelineHistory
  doc: TimelineDoc
}

export function undo(history: TimelineHistory, current: TimelineDoc): HistoryStep | null {
  const previous = history.past[history.past.length - 1]
  if (!previous) return null
  return {
    history: {
      past: history.past.slice(0, -1),
      future: [...history.future, current]
    },
    doc: previous
  }
}

export function redo(history: TimelineHistory, current: TimelineDoc): HistoryStep | null {
  const next = history.future[history.future.length - 1]
  if (!next) return null
  return {
    history: {
      past: [...history.past, current],
      future: history.future.slice(0, -1)
    },
    doc: next
  }
}

/**
 * 应用命令并入栈。
 * 一次命令（包括 batch）只产生一个历史步，撤销一次回到命令前。
 */
export function dispatch(
  history: TimelineHistory,
  doc: TimelineDoc,
  command: TimelineCommand,
  now?: string
): HistoryStep {
  return {
    history: pushHistory(history, doc),
    doc: applyCommand(doc, command, now)
  }
}

export interface HistoryState {
  history: TimelineHistory
  doc: TimelineDoc
}

