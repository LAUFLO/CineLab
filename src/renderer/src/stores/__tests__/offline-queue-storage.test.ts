import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  clearPendingOps,
  loadPendingOps,
  pendingOpsKey,
  savePendingOps
} from '../team/offline-queue-storage'

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key)
    }
  })
})

afterEach(() => {
  store.clear()
})

describe('offline queue storage', () => {
  it('round-trips batches per server/project/canvas', () => {
    const key = pendingOpsKey('server_a', 'project_a', 'canvas_a')
    savePendingOps(key, [
      { kind: 'canvas-ops', ops: [{ kind: 'node-patch', id: 'n1' }] }
    ])
    const loaded = loadPendingOps(key)
    expect(loaded).toHaveLength(1)
    expect((loaded[0].ops as Array<{ id: string }>)[0].id).toBe('n1')
    expect(loadPendingOps(pendingOpsKey('server_b', 'project_a', 'canvas_a'))).toEqual(
      []
    )
  })

  it('drops malformed batches and ops', () => {
    const key = pendingOpsKey('server_a', 'project_a', 'canvas_a')
    store.set(
      key,
      JSON.stringify({
        version: 1,
        batches: [
          { kind: 'canvas-ops', ops: [{ kind: 'node-patch' }, null] },
          { kind: 'other', ops: [] },
          { kind: 'canvas-ops', ops: [] }
        ]
      })
    )
    const loaded = loadPendingOps(key)
    expect(loaded).toHaveLength(1)
    expect(loaded[0].ops).toHaveLength(1)
  })

  it('ignores old versions and clears keys', () => {
    const key = pendingOpsKey('server_a', 'project_a', 'canvas_a')
    store.set(key, JSON.stringify({ version: 0, batches: [] }))
    expect(loadPendingOps(key)).toEqual([])
    savePendingOps(key, [{ kind: 'canvas-ops', ops: [{ kind: 'node-add' }] }])
    clearPendingOps(key)
    expect(store.has(key)).toBe(false)
  })
})
