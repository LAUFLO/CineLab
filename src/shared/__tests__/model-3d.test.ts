import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS, modelSupportsMode } from '@shared/provider-schema'
import { resolveAdapter } from '@shared/capabilities'
import {
  nodeOperationAgentSpec,
  nodeOperationOutputTarget
} from '@shared/node-operation-specs'

const ids = [
  'hyper3d-gen2',
  'doubao-seed3d-2-0',
  'hitem3d-2-0',
  'tripo-h3-5',
  'tripo-h3-1',
  'meshy-7-5',
  'meshy-6-lite'
]

describe('3D model presets', () => {
  it('registers all presets under model3d.generate with adapters', () => {
    for (const id of ids) {
      const model = MODEL_PRESETS.find((entry) => entry.id === id)
      expect(model, id).toBeDefined()
      expect(model!.capability).toBe('model3d.generate')
      expect(model!.adapter).toBeTruthy()
      expect(resolveAdapter(model!)).toBe(model!.adapter)
    }
  })

  it('Seed3D only supports image-to-3d while Hyper3D supports both modes', () => {
    const seed = MODEL_PRESETS.find((entry) => entry.id === 'doubao-seed3d-2-0')!
    const hyper = MODEL_PRESETS.find((entry) => entry.id === 'hyper3d-gen2')!
    expect(modelSupportsMode(seed, 'image-to-3d')).toBe(true)
    expect(modelSupportsMode(seed, 'text-to-3d')).toBe(false)
    expect(modelSupportsMode(hyper, 'image-to-3d')).toBe(true)
    expect(modelSupportsMode(hyper, 'text-to-3d')).toBe(true)
  })

  it('marks Tripo and Meshy presets as retexture-capable with multi-view maxImages', () => {
    for (const id of ['tripo-h3-5', 'tripo-h3-1', 'meshy-7-5', 'meshy-6-lite']) {
      const model = MODEL_PRESETS.find((entry) => entry.id === id)!
      expect(model.retexture, id).toBe(true)
      expect(model.maxImages, id).toBe(4)
    }
    expect(MODEL_PRESETS.find((entry) => entry.id === 'hitem3d-2-0')!.maxImages).toBe(4)
    expect(MODEL_PRESETS.find((entry) => entry.id === 'doubao-seed3d-2-0')!.maxImages).toBe(1)
  })

  it('exposes image-to-3d operation spec and new-node output target', () => {
    const spec = nodeOperationAgentSpec('image-to-3d')
    expect(spec?.generationProposable).toBe(true)
    expect(spec?.requiredMode).toBe('image-to-3d')
    expect(nodeOperationOutputTarget('image-to-3d')).toBe('new-node')
  })
})
