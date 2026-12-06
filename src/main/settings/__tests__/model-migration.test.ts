import { describe, expect, it } from 'vitest'
import {
  MODEL_PRESETS,
  modelInputs,
  modelModeIds,
  modelOperations
} from '@shared/provider-schema'
import type { ModelsFileModel, ModelsFileProvider } from '@shared/models-file'
import { resolveModels } from '../models-config'
import { migrateModelsToProfileOverrides } from '../model-migration'

function provider(model: ModelsFileModel): ModelsFileProvider {
  return {
    id: 'relay',
    name: 'Relay',
    baseUrl: 'https://api.example.com/v1',
    models: [model]
  }
}

function legacyModel(presetId: string): ModelsFileModel {
  const preset = MODEL_PRESETS.find((item) => item.id === presetId)!
  const modes = modelModeIds(preset)
  const operations = modelOperations(preset)
  return {
    id: 'legacy-custom',
    preset: preset.id,
    name: 'Legacy Custom',
    modes: modes.slice(0, Math.max(1, modes.length - 1)),
    inputs: modelInputs(preset).slice(0, 1),
    features: ['mask'],
    operations: operations.slice(0, 1),
    params: [
      ...preset.params.slice(1),
      {
        key: 'legacy_param',
        label: '旧参数',
        type: 'number',
        defaultValue: 7
      }
    ]
  }
}

describe('migrateModelsToProfileOverrides', () => {
  it('converts legacy fields and keeps resolveModels behavior stable', () => {
    const preset = MODEL_PRESETS.find(
      (item) =>
        item.operations && item.operations.length > 0 && item.params.length > 1
    )
    if (!preset) throw new Error('missing fixture preset')
    const beforeProvider = provider(legacyModel(preset.id))
    const before = resolveModels(beforeProvider)[0]

    const migration = migrateModelsToProfileOverrides([beforeProvider])
    expect(migration.changed).toBe(true)
    expect(migration.migratedModels).toBe(1)

    const migrated = migration.providers[0].models[0]
    expect(migrated.params).toBeUndefined()
    expect(migrated.modes).toBeUndefined()
    expect(migrated.inputs).toBeUndefined()
    expect(migrated.operations).toBeUndefined()
    expect(migrated.features).toBeUndefined()
    expect(migrated.profileOverrides?.params?.add?.[0]?.key).toBe(
      'legacy_param'
    )

    const after = resolveModels({
      ...beforeProvider,
      models: [migrated]
    })[0]
    expect(modelModeIds(after)).toEqual(modelModeIds(before))
    expect(modelInputs(after)).toEqual(modelInputs(before))
    expect(modelOperations(after)).toEqual(modelOperations(before))
    expect(after.features).toEqual(before.features)
    expect(after.params.map((param) => param.key)).toEqual(
      before.params.map((param) => param.key)
    )
    expect(
      after.params.find((param) => param.key === 'legacy_param')?.defaultValue
    ).toBe(7)
  })

  it('renames legacy preset ids through the alias map', () => {
    const migration = migrateModelsToProfileOverrides([
      provider({
        id: 'legacy',
        preset: 'gpt-image-1',
        name: 'Legacy GPT Image'
      })
    ])
    expect(migration.changed).toBe(true)
    expect(migration.providers[0].models[0].preset).toBe('gpt-image-2-6')
  })

  it('leaves models without a preset untouched', () => {    const model: ModelsFileModel = {
      id: 'custom',
      name: 'Custom',
      capability: 'image.t2i',
      remoteModel: 'custom',
      params: [{ key: 'size', label: '尺寸', type: 'text' }]
    }
    expect(migrateModelsToProfileOverrides([provider(model)])).toMatchObject({
      changed: false,
      migratedModels: 0,
      providers: [{ models: [model] }]
    })
  })

  it('keeps existing profileOverrides when adding migrated fields', () => {
    const preset = MODEL_PRESETS.find(
      (item) => item.operations && item.operations.length > 0
    )!
    const model = legacyModel(preset.id)
    model.profileOverrides = { params: { disable: ['quality'] } }
    const migration = migrateModelsToProfileOverrides([provider(model)])
    expect(
      migration.providers[0].models[0].profileOverrides?.params?.disable
    ).toContain('quality')
    expect(
      migration.providers[0].models[0].profileOverrides?.params?.add?.[0]?.key
    ).toBe('legacy_param')
  })
})
