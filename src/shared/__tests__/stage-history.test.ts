import { describe, expect, it } from 'vitest'
import {
  applyStageCommand,
  applyStageCommands,
  createStageHistory,
  pushStageHistory,
  pushStageHistoryCoalesced,
  redoStageHistory,
  undoStageHistory
} from '../stage-commands'
import { createStageDoc, type StageObject } from '../stage-schema'

function human(id: string): StageObject {
  return {
    id,
    type: 'human',
    name: id,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
  }
}

describe('stage history structure sharing', () => {
  it('keeps untouched subtrees shared after a command', () => {
    const base = createStageDoc('stage_share', '共享测试')
    const added = applyStageCommand(base, {
      type: 'addObject',
      object: human('human_a')
    })
    expect(added.ok).toBe(true)

    const moved = applyStageCommand(added.doc, {
      type: 'transformObject',
      objectId: 'human_a',
      transform: { position: [2, 0, 1] }
    })
    expect(moved.ok).toBe(true)
    // 未修改的机位/镜头数组保持引用共享
    expect(moved.doc.cameras).toBe(added.doc.cameras)
    expect(moved.doc.shots).toBe(added.doc.shots)
    expect(moved.doc.background).toBe(added.doc.background)
    // 修改的对象数组是新引用
    expect(moved.doc.objects).not.toBe(added.doc.objects)
  })

  it('does not mutate the previous document on command', () => {
    const base = createStageDoc('stage_immutable', '不可变测试')
    const added = applyStageCommand(base, {
      type: 'addObject',
      object: human('human_a')
    })
    expect(added.ok).toBe(true)
    const beforeObjects = added.doc.objects
    const moved = applyStageCommand(added.doc, {
      type: 'transformObject',
      objectId: 'human_a',
      transform: { position: [3, 0, 0] }
    })
    expect(moved.ok).toBe(true)
    expect(beforeObjects[0]?.transform.position).toEqual([0, 0, 0])
    expect(moved.doc.objects[0]?.transform.position).toEqual([3, 0, 0])
  })

  it('returns original doc on failed command without partial changes', () => {
    const base = createStageDoc('stage_fail', '失败回滚')
    const failed = applyStageCommand(base, {
      type: 'transformObject',
      objectId: 'missing',
      transform: { position: [1, 1, 1] }
    })
    expect(failed.ok).toBe(false)
    expect(failed.doc).toBe(base)
    expect(base.objects).toHaveLength(0)
  })

  it('applies batch commands with shared untouched references', () => {
    const base = createStageDoc('stage_batch', '批量测试')
    const result = applyStageCommands(base, [
      { type: 'addObject', object: human('human_a') },
      { type: 'addObject', object: human('human_b') }
    ])
    expect(result.ok).toBe(true)
    expect(result.doc.objects).toHaveLength(2)
    expect(result.doc.cameras).toBe(base.cameras)
    expect(result.doc.background).toBe(base.background)
  })
})

describe('stage history coalescing', () => {
  it('merges continuous edits with the same key inside the window', () => {
    let doc = createStageDoc('stage_coalesce', '合并测试')
    let history = createStageHistory()
    let now = 1000

    for (let index = 0; index < 20; index += 1) {
      const before = doc
      const result = applyStageCommands(doc, [
        {
          type: 'setLighting',
          lighting: { exposure: 1 + index * 0.05 }
        }
      ])
      expect(result.ok).toBe(true)
      doc = result.doc
      history = pushStageHistoryCoalesced(
        history,
        before,
        'lighting:exposure',
        now
      )
      now += 16
    }

    expect(history.past).toHaveLength(1)
    const undone = undoStageHistory(history, doc)
    expect(undone).not.toBeNull()
    expect(undone!.doc.lighting).toBeUndefined()
  })

  it('starts a new step when the key changes or window expires', () => {
    const doc = createStageDoc('stage_coalesce_key', '合并切换')
    let history = createStageHistory()
    history = pushStageHistoryCoalesced(history, doc, 'a', 1000)
    history = pushStageHistoryCoalesced(history, doc, 'a', 1200)
    expect(history.past).toHaveLength(1)
    history = pushStageHistoryCoalesced(history, doc, 'b', 1300)
    expect(history.past).toHaveLength(2)
    history = pushStageHistoryCoalesced(history, doc, 'b', 2500)
    expect(history.past).toHaveLength(3)
  })

  it('ordinary push clears coalescing state and redo stack', () => {
    const doc = createStageDoc('stage_push', '普通入栈')
    let history = createStageHistory()
    history = pushStageHistoryCoalesced(history, doc, 'a', 1000)
    history = pushStageHistory(history, doc)
    expect(history.past).toHaveLength(2)
    expect(history.coalesceKey).toBeUndefined()
    expect(history.future).toEqual([])
  })

  it('undo and redo keep document references without cloning', () => {
    const base = createStageDoc('stage_undo_ref', '撤销引用')
    const added = applyStageCommand(base, {
      type: 'addObject',
      object: human('human_a')
    })
    expect(added.ok).toBe(true)
    const history = pushStageHistory(createStageHistory(), base)
    const undone = undoStageHistory(history, added.doc)
    expect(undone?.doc).toBe(base)
    expect(undone?.history.future[0]).toBe(added.doc)
    const redone = redoStageHistory(undone!.history, undone!.doc)
    expect(redone?.doc).toBe(added.doc)
    expect(redone?.history.past[redone.history.past.length - 1]).toBe(base)
  })
})
