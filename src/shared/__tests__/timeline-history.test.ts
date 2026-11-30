import { describe, expect, it } from 'vitest'
import { createClip, createTimeline, type TimelineDoc } from '../timeline-schema'
import {
  HISTORY_LIMIT,
  createHistory,
  dispatch,
  redo,
  undo,
  type TimelineHistory
} from '../timeline-history'

type State = { history: TimelineHistory; doc: TimelineDoc }

function setup() {
  const doc = createTimeline({ id: 'tl1', name: '测试' })
  const v1 = doc.tracks[2].id
  return { doc, v1 }
}

function fresh(doc: TimelineDoc): State {
  return { history: createHistory(), doc }
}

function apply(state: State, command: Parameters<typeof dispatch>[2]): State {
  const step = dispatch(state.history, state.doc, command)
  return { history: step.history, doc: step.doc }
}

function undoStep(state: State): State {
  const step = undo(state.history, state.doc)
  return step ? { history: step.history, doc: step.doc } : state
}

function redoStep(state: State): State {
  const step = redo(state.history, state.doc)
  return step ? { history: step.history, doc: step.doc } : state
}

describe('timeline history', () => {
  it('undoes and redoes a command', () => {
    const { doc, v1 } = setup()
    const clip = createClip({ trackId: v1, kind: 'video', durationMs: 1000 })

    let state = fresh(doc)
    state = apply(state, { op: 'addClip', clip })
    expect(state.doc.clips).toHaveLength(1)

    state = undoStep(state)
    expect(state.doc.clips).toHaveLength(0)

    state = redoStep(state)
    expect(state.doc.clips).toHaveLength(1)
  })

  it('treats a batch as one history step', () => {
    const { doc, v1 } = setup()
    const clip = createClip({ trackId: v1, kind: 'video', durationMs: 1000 })

    let state = fresh(doc)
    state = apply(state, {
      op: 'batch',
      commands: [
        { op: 'addClip', clip },
        { op: 'updateClip', clipId: clip.id, patch: { name: '镜头 1' } },
        { op: 'trimClip', clipId: clip.id, edge: 'end', deltaMs: 500 }
      ]
    })

    expect(state.doc.clips[0].durationMs).toBe(1500)
    state = undoStep(state)
    expect(state.doc.clips).toHaveLength(0)
  })

  it('clears redo after a new edit', () => {
    const { doc, v1 } = setup()
    const a = createClip({ trackId: v1, kind: 'video', durationMs: 1000 })
    const b = createClip({ trackId: v1, kind: 'video', startMs: 1000, durationMs: 1000 })

    let state = fresh(doc)
    state = apply(state, { op: 'addClip', clip: a })
    state = undoStep(state)
    expect(state.history.future).toHaveLength(1)

    state = apply(state, { op: 'addClip', clip: b })
    expect(state.history.future).toHaveLength(0)
  })

  it('caps the history length', () => {
    const { doc, v1 } = setup()
    let state = fresh(doc)
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      const clip = createClip({ trackId: v1, kind: 'video', startMs: i * 1000, durationMs: 1000 })
      state = apply(state, { op: 'addClip', clip })
    }
    expect(state.history.past.length).toBe(HISTORY_LIMIT)
  })
})
