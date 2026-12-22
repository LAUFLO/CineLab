import { describe, expect, it } from 'vitest'
import { BUILTIN_ADAPTER_IDS } from '@shared/adapter-registry'
import {
  ADAPTER_HANDLERS,
  resolveAdapterHandler
} from '../adapter-registry'

describe('adapter runtime handlers', () => {
  it('has a handler for every builtin adapter', () => {
    for (const id of BUILTIN_ADAPTER_IDS) {
      expect(typeof ADAPTER_HANDLERS[id], id).toBe('function')
      expect(resolveAdapterHandler(id), id).not.toBeNull()
    }
  })

  it('returns null for unknown and local adapters', () => {
    expect(resolveAdapterHandler('not-an-adapter')).toBeNull()
    expect(resolveAdapterHandler('local:echo')).toBeNull()
    expect(resolveAdapterHandler('sidecar:comfyui')).toBeNull()
  })
})
