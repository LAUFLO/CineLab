import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ADAPTER_DEFINITIONS,
  BUILTIN_ADAPTER_IDS,
  isBuiltinAdapter
} from '../adapter-registry'
import { inferAdapterForModel } from '../adapter-inference'
import { MODEL_PRESETS } from '../provider-schema'
import { PROTOCOL_TEMPLATES } from '../protocol-templates'
import { OFFICIAL_CONTRACTS } from '../model-contracts'
import { resolveAdapter, ADAPTER_CAPABILITIES } from '../capabilities'
import { findModelPreset } from '../provider-schema'

describe('adapter registry', () => {
  it('registers every preset / template adapter and contract', () => {
    for (const id of BUILTIN_ADAPTER_IDS) {
      expect(ADAPTER_DEFINITIONS[id], id).toBeDefined()
      expect(ADAPTER_CAPABILITIES[id], id).toBeDefined()
      expect(OFFICIAL_CONTRACTS[id], id).toBeDefined()
    }
    for (const id of Object.keys(OFFICIAL_CONTRACTS)) {
      expect(isBuiltinAdapter(id), `contract without adapter: ${id}`).toBe(true)
    }
    for (const preset of MODEL_PRESETS) {
      const adapter = resolveAdapter(preset)
      expect(
        isBuiltinAdapter(adapter) || adapter.startsWith('local:'),
        `preset ${preset.id} adapter ${adapter}`
      ).toBe(true)
    }
    for (const template of PROTOCOL_TEMPLATES) {
      if (!template.adapter) continue
      expect(isBuiltinAdapter(template.adapter), template.id).toBe(true)
    }
  })

  it('infers adapters consistently (kling image before video)', () => {
    expect(
      inferAdapterForModel({
        remoteModel: 'kling-image-4-0',
        capability: 'image.t2i'
      })
    ).toBe('kling-image')
    expect(
      inferAdapterForModel({
        remoteModel: 'kling-v2-6',
        capability: 'video.t2v'
      })
    ).toBe('kling-video')
    expect(
      inferAdapterForModel({
        remoteModel: 'kling-image-4-0'
      })
    ).toBe('kling-image')
    expect(
      inferAdapterForModel({
        remoteModel: 'firefly_image_5',
        capability: 'image.t2i'
      })
    ).toBe('firefly-image')
    expect(
      inferAdapterForModel({
        remoteModel: 'pixverse-v7',
        capability: 'video.t2v'
      })
    ).toBe('pixverse-video')
    expect(
      inferAdapterForModel({
        remoteModel: 'doubao-seedance-2-5',
        capability: 'video.t2v'
      })
    ).toBe('volcengine-video')
    expect(
      inferAdapterForModel({
        remoteModel: 'unknown-image-model',
        capability: 'image.t2i'
      })
    ).toBe('openai-compat')
  })

  it('models.example.json only references existing presets and adapters', () => {
    const file = join(process.cwd(), 'models.example.json')
    const json = JSON.parse(readFileSync(file, 'utf8')) as {
      providers: Array<{
        adapter?: string
        models: Array<{ preset?: string; adapter?: string }>
      }>
    }
    for (const provider of json.providers) {
      if (provider.adapter) expect(isBuiltinAdapter(provider.adapter)).toBe(true)
      for (const model of provider.models) {
        if (model.preset) expect(findModelPreset(model.preset), model.preset).toBeDefined()
        if (model.adapter) expect(isBuiltinAdapter(model.adapter)).toBe(true)
      }
    }
  })
})
