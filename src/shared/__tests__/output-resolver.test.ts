import { describe, expect, it } from 'vitest'
import type { ModelDef, ParamDef } from '../provider-schema'
import { MODEL_PRESETS } from '../provider-schema'
import { inferOutputContract } from '../output/inference'
import { resolveGenerationPlan } from '../output/resolver'
import { seedreamOutputContract } from '../output/presets'

function model(
  overrides: Partial<ModelDef> & Pick<ModelDef, 'id' | 'capability'>
): ModelDef {
  return {
    name: overrides.id,
    remoteModel: overrides.id,
    params: [],
    ...overrides
  }
}

const ratioParam: ParamDef = {
  key: 'ratio',
  label: '比例',
  type: 'select',
  role: 'ratio',
  options: [
    { value: '1:1', label: '1:1' },
    { value: '4:3', label: '4:3' },
    { value: '3:4', label: '3:4' },
    { value: '16:9', label: '16:9' },
    { value: '9:16', label: '9:16' },
    { value: '3:2', label: '3:2' },
    { value: '2:3', label: '2:3' },
    { value: '21:9', label: '21:9' }
  ],
  defaultValue: '1:1'
}

const sizeTierParam: ParamDef = {
  key: 'size',
  label: '尺寸',
  type: 'select',
  role: 'size',
  options: [
    { value: '1K', label: '1K' },
    { value: '1.5K', label: '1.5K' },
    { value: '2K', label: '2K' }
  ],
  defaultValue: '2K'
}

const seedream = model({
  id: 'doubao-seedream-5-5',
  capability: 'image.t2i',
  remoteModel: 'doubao-seedream-5-5-261028',
  params: [ratioParam, sizeTierParam]
})

describe('resolveGenerationPlan / Seedream', () => {
  it('maps 1K 3:4 to 864x1152 instead of dropping the ratio', () => {
    const plan = resolveGenerationPlan({
      model: seedream,
      mode: 't2i',
      params: { ratio: '3:4', size: '1K' }
    })
    expect(plan.params.size).toBe('864x1152')
    expect(plan.params.ratio).toBeUndefined()
    expect(plan.effective).toMatchObject({
      ratio: '3:4',
      width: 864,
      height: 1152,
      precision: 'exact'
    })
    expect(plan.warnings).toHaveLength(0)
  })

  it('maps 1K 16:9 to the official 1424x800 preset', () => {
    const plan = resolveGenerationPlan({
      model: seedream,
      mode: 't2i',
      params: { ratio: '16:9', size: '1K' }
    })
    expect(plan.params.size).toBe('1424x800')
  })

  it('maps 2K 21:9 to 3136x1344 and never sends ratio', () => {
    const plan = resolveGenerationPlan({
      model: seedream,
      mode: 't2i',
      params: { ratio: '21:9', size: '2K' }
    })
    expect(plan.params.size).toBe('3136x1344')
    expect(plan.params).not.toHaveProperty('ratio')
    expect(plan.params).not.toHaveProperty('aspect_ratio')
  })

  it('falls back to the nearest supported ratio', () => {
    const plan = resolveGenerationPlan({
      model: seedream,
      mode: 't2i',
      params: { ratio: '5:4', size: '1K' }
    })
    expect(plan.effective.precision).toBe('nearest')
    expect(plan.warnings[0]?.code).toBe('output.nearestRatio')
  })

  it('uses explicit pixel sizes as an exact size', () => {
    const plan = resolveGenerationPlan({
      model: seedream,
      mode: 't2i',
      params: { size: '1024x1024' }
    })
    expect(plan.params.size).toBe('1024x1024')
    expect(plan.effective.precision).toBe('exact')
  })

  it('exposes the same contract through inference when output is absent', () => {
    const inferred = inferOutputContract(seedream)
    expect(inferred.strategy).toBe('ratio-size-map')
    expect(seedreamOutputContract().presets).toContainEqual({
      tier: '1K',
      ratio: '16:9',
      width: 1424,
      height: 800
    })
  })

  it('resolves the shipped Seedream preset to 1424x800', () => {
    const preset = MODEL_PRESETS.find(
      (item) => item.id === 'doubao-seedream-5-5'
    )
    expect(preset).toBeDefined()
    expect(preset?.params.some((param) => param.role === 'ratio')).toBe(true)
    const plan = resolveGenerationPlan({
      model: preset!,
      mode: 't2i',
      params: { ratio: '16:9', size: '1K' }
    })
    expect(plan.params.size).toBe('1424x800')
  })
})

const gptImage = model({
  id: 'gpt-image-2-6',
  capability: 'image.t2i',
  remoteModel: 'gpt-image-2.6-sunburst',
  params: [
    {
      key: 'size',
      label: '尺寸',
      type: 'select',
      role: 'size',
      options: [
        { value: '1024x1024', label: '1:1' },
        { value: '1536x1024', label: '3:2' }
      ],
      defaultValue: '1024x1024'
    }
  ]
})

describe('resolveGenerationPlan / GPT Image', () => {
  it('turns a ratio into a valid 16-step pixel size', () => {
    const plan = resolveGenerationPlan({
      model: gptImage,
      mode: 't2i',
      params: { ratio: '16:9' }
    })
    const size = String(plan.params.size)
    const [width, height] = size.split('x').map(Number)
    expect(width % 16).toBe(0)
    expect(height % 16).toBe(0)
    expect(width / height).toBeCloseTo(16 / 9, 1)
    expect(width).toBeGreaterThanOrEqual(256)
    expect(width).toBeLessThanOrEqual(3840)
    expect(width * height).toBeGreaterThanOrEqual(655360)
    expect(width * height).toBeLessThanOrEqual(8294400)
  })
})

const geminiImage = model({
  id: 'gemini-nano-banana-2-1',
  capability: 'image.t2i',
  remoteModel: 'gemini-nano-banana-2.1',
  params: [
    {
      key: 'aspect_ratio',
      label: '比例',
      type: 'select',
      role: 'ratio',
      options: [
        { value: '1:1', label: '1:1' },
        { value: '16:9', label: '16:9' }
      ],
      defaultValue: '1:1'
    },
    {
      key: 'image_size',
      label: '分辨率',
      type: 'select',
      role: 'resolution',
      options: [
        { value: '1K', label: '1K' },
        { value: '2K', label: '2K' },
        { value: '4K', label: '4K' }
      ],
      defaultValue: '1K'
    }
  ]
})

describe('resolveGenerationPlan / Gemini', () => {
  it('writes nested imageConfig fields and drops flat ratio/size', () => {
    const plan = resolveGenerationPlan({
      model: geminiImage,
      mode: 't2i',
      params: { aspect_ratio: '16:9', image_size: '4K' }
    })
    expect(plan.params.image_config).toEqual({
      aspect_ratio: '16:9',
      image_size: '4K'
    })
    expect(plan.params.aspect_ratio).toBeUndefined()
    expect(plan.params.image_size).toBeUndefined()
  })

  it('keeps the extended 1:4 ratio from the shipped preset', () => {
    const preset = MODEL_PRESETS.find(
      (item) => item.id === 'gemini-nano-banana-2-1'
    )
    expect(preset).toBeDefined()
    const plan = resolveGenerationPlan({
      model: preset!,
      mode: 't2i',
      params: { aspect_ratio: '1:4', image_size: '4K' }
    })
    expect(plan.params.image_config).toEqual({
      aspect_ratio: '1:4',
      image_size: '4K'
    })
    expect(plan.warnings).toHaveLength(0)
  })
})

const kling = model({
  id: 'kling-4-0',
  capability: 'video.t2v',
  remoteModel: 'kling-4.0',
  modes: ['t2v', 'first-frame'],
  params: [
    {
      key: 'ratio',
      label: '比例',
      type: 'select',
      role: 'ratio',
      options: [
        { value: '16:9', label: '16:9' },
        { value: '9:16', label: '9:16' },
        { value: '1:1', label: '1:1' }
      ],
      defaultValue: '16:9'
    },
    {
      key: 'duration',
      label: '时长',
      type: 'number',
      role: 'duration',
      defaultValue: 5,
      min: 3,
      max: 30
    }
  ]
})

const agnesImage = model({
  id: 'agnes-image-2.5-flash',
  capability: 'image.t2i',
  remoteModel: 'agnes-image-2.5-flash',
  params: [
    ratioParam,
    {
      key: 'size',
      label: '尺寸',
      type: 'select',
      role: 'size',
      options: [
        { value: '1K', label: '1K' },
        { value: '2K', label: '2K' }
      ],
      defaultValue: '1K'
    }
  ]
})

describe('resolveGenerationPlan / tier + ratio', () => {
  it('keeps both size tier and ratio for Agnes image', () => {
    const plan = resolveGenerationPlan({
      model: agnesImage,
      mode: 't2i',
      params: { ratio: '16:9', size: '2K' }
    })
    expect(plan.params.ratio).toBe('16:9')
    expect(plan.params.size).toBe('2K')
  })
})

describe('resolveGenerationPlan / video modes', () => {
  it('forces adaptive ratio in first-frame mode', () => {
    const plan = resolveGenerationPlan({
      model: kling,
      mode: 'first-frame',
      params: { ratio: '16:9', duration: 5 }
    })
    expect(plan.params.ratio).toBe('adaptive')
    expect(plan.effective.precision).toBe('adaptive')
    expect(plan.warnings[0]?.code).toBe('output.adaptive')
  })

  it('keeps the requested ratio in t2v mode', () => {
    const plan = resolveGenerationPlan({
      model: kling,
      mode: 't2v',
      params: { ratio: '9:16', duration: 5 }
    })
    expect(plan.params.ratio).toBe('9:16')
    expect(plan.effective.precision).toBe('exact')
  })
})
