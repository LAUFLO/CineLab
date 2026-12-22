import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS, findModelPreset } from '../provider-schema'
import {
  MODEL_RULES,
  PROTOCOL_TEMPLATES,
  matchModelRule
} from '../protocol-templates'
import { OFFICIAL_CONTRACTS } from '../model-contracts'
import { mergeCatalogSnapshot } from '../catalog/hydrate'
import {
  applyCatalogSnapshot,
  currentCatalogSnapshot
} from '../catalog/runtime'

describe('model catalog data', () => {
  it('loads bundled JSON catalog with expected counts', () => {
    expect(MODEL_PRESETS.length).toBe(120)
    expect(PROTOCOL_TEMPLATES.length).toBe(41)
    expect(MODEL_RULES.length).toBe(45)
    expect(Object.keys(OFFICIAL_CONTRACTS).length).toBe(32)
    expect(findModelPreset('gpt-image-1')?.id).toBe('gpt-image-2-6')
    expect(matchModelRule('doubao-seedance-2-5-xxx')?.template).toBe('ark-video')
    expect(matchModelRule('kling-image-4-0')?.template).toBe('kling-image')
  })

  it('rejects invalid overrides and merges valid ones', () => {
    const base = currentCatalogSnapshot()
    expect(
      mergeCatalogSnapshot(base, {
        presets: [{ id: 'bad-new' }]
      }).errors.length
    ).toBeGreaterThan(0)
    expect(
      mergeCatalogSnapshot(base, { modelRules: [{ match: { source: '[', flags: '' }, template: 'ark-video' }] }).errors.length
    ).toBeGreaterThan(0)
    expect(
      mergeCatalogSnapshot(base, { modelRules: [{ match: { source: 'x', flags: 'i' }, template: 'no-such-template' }] }).errors.length
    ).toBeGreaterThan(0)

    const merged = mergeCatalogSnapshot(base, {
      schemaVersion: 1,
      presets: [
        {
          id: 'custom-catalog-model',
          name: 'Custom Catalog',
          capability: 'image.t2i',
          remoteModel: 'custom-catalog-model',
          params: []
        }
      ],
      modelRules: [
        {
          match: { source: '^custom-catalog-model', flags: 'i' },
          template: 'openai-image'
        }
      ]
    })
    expect(merged.errors).toEqual([])
    expect(
      merged.snapshot.presets.some((item) => item.id === 'custom-catalog-model')
    ).toBe(true)
    expect(merged.snapshot.modelRules.length).toBe(base.modelRules.length + 1)
  })

  it('applies and restores a catalog snapshot at runtime', () => {
    const base = currentCatalogSnapshot()
    const merged = mergeCatalogSnapshot(base, {
      schemaVersion: 1,
      presets: [
        {
          id: 'runtime-override-model',
          name: 'Runtime Override',
          capability: 'image.t2i',
          remoteModel: 'runtime-override-model',
          params: []
        }
      ]
    })
    expect(merged.errors).toEqual([])
    applyCatalogSnapshot(merged.snapshot)
    try {
      expect(findModelPreset('runtime-override-model')?.name).toBe('Runtime Override')
    } finally {
      applyCatalogSnapshot(base)
    }
    expect(findModelPreset('runtime-override-model')).toBeUndefined()
  })
})
