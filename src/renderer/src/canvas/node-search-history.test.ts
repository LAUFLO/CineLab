import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readSearchHistory, recordSearchPick } from './node-search-history'

const STORAGE_KEY = 'cinelab.node-search-history.v1'

function stubStorage(initial: Record<string, string> = {}): void {
  const store = new Map(Object.entries(initial))
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      }
    }
  })
}

describe('node-search-history', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns empty history when storage is unavailable', () => {
    expect(readSearchHistory()).toEqual([])
    expect(() => recordSearchPick('node-1')).not.toThrow()
  })

  it('records picks most-recent-first without duplicates', () => {
    stubStorage()
    recordSearchPick('node-1')
    recordSearchPick('node-2')
    recordSearchPick('node-1')
    expect(readSearchHistory()).toEqual(['node-1', 'node-2'])
  })

  it('caps history at 12 entries', () => {
    stubStorage()
    for (let index = 0; index < 15; index += 1) {
      recordSearchPick(`node-${index}`)
    }
    const history = readSearchHistory()
    expect(history).toHaveLength(12)
    expect(history[0]).toBe('node-14')
  })

  it('falls back to empty on corrupt data', () => {
    stubStorage({ [STORAGE_KEY]: '{broken' })
    expect(readSearchHistory()).toEqual([])
    stubStorage({ [STORAGE_KEY]: '{"a":1}' })
    expect(readSearchHistory()).toEqual([])
  })
})
