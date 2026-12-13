import { describe, expect, it } from 'vitest'
import { OfflineCanvasQueue } from '../team/offline-queue'

describe('OfflineCanvasQueue', () => {
  it('keeps batches in order and counts operations', () => {
    const queue = new OfflineCanvasQueue()
    queue.push({ kind: 'canvas-ops', ops: [{ kind: 'node-patch', id: 'a' }] })
    queue.push({
      kind: 'canvas-ops',
      ops: [
        { kind: 'node-patch', id: 'b' },
        { kind: 'node-remove', id: 'c' }
      ]
    })
    expect(queue.batchCount).toBe(2)
    expect(queue.opCount).toBe(3)

    const drained = queue.drain()
    expect(drained).toHaveLength(2)
    expect((drained[0].ops as Array<{ id: string }>)[0].id).toBe('a')
    expect((drained[1].ops as Array<{ id: string }>)[1].id).toBe('c')
    expect(queue.batchCount).toBe(0)
  })

  it('clears pending batches on project switch', () => {
    const queue = new OfflineCanvasQueue()
    queue.push({ kind: 'canvas-ops', ops: [{ kind: 'node-add' }] })
    queue.clear()
    expect(queue.opCount).toBe(0)
    expect(queue.drain()).toEqual([])
  })

  it('snapshots and restores batches', () => {
    const queue = new OfflineCanvasQueue()
    const batches = [
      { kind: 'canvas-ops', ops: [{ kind: 'node-patch', id: 'a' }] },
      { kind: 'canvas-ops', ops: [{ kind: 'node-remove', id: 'b' }] }
    ]
    queue.restore(batches)
    expect(queue.batchCount).toBe(2)
    expect(queue.snapshot()).toEqual(batches)
    queue.clear()
    expect(queue.snapshot()).toEqual([])
  })
})
