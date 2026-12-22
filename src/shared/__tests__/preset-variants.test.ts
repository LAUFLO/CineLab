import { describe, expect, it } from 'vitest'
import {
  MODEL_PRESETS,
  modelModeIds,
  type ModelDef
} from '../provider-schema'
import { inferOutputContract, resolveGenerationPlan } from '../output'
import { recommendedModelsForPreset } from '../provider-presets'

function preset(id: string): ModelDef {
  const model = MODEL_PRESETS.find((item) => item.id === id)
  if (!model) throw new Error(`missing preset ${id}`)
  return model
}

describe('P1 preset variants', () => {
  it('adds Seedream 5.0 Lite with a 1K/1.5K contract', () => {
    const model = preset('doubao-seedream-5-lite')
    expect(model.remoteModel).toBe('doubao-seedream-5-0-lite-260128')
    expect(modelModeIds(model)).toEqual(['t2i', 'i2i'])
    const plan = resolveGenerationPlan({
      model,
      mode: 't2i',
      params: { ratio: '16:9', size: '1K' }
    })
    expect(plan.params.size).toBe('1424x800')
  })

  it('adds Seedance 2.5 Flash without 4K', () => {
    const model = preset('doubao-seedance-2-5-flash')
    const contract = inferOutputContract(model)
    expect(modelModeIds(model)).toEqual([
      't2v',
      'first-frame',
      'first-last',
      'reference'
    ])
    expect(contract).toMatchObject({
      strategy: 'ratio+resolution+duration'
    })
    expect(
      'resolutions' in contract ? contract.resolutions : []
    ).toEqual(['480p', '720p'])
  })

  it('adds Kling 4.0 Flash and MiniMax H3 variants', () => {
    expect(preset('kling-4-0-flash').remoteModel).toBe('kling-4.0-flash')
    expect(modelModeIds(preset('kling-4-0-flash'))).toEqual([
      't2v',
      'first-frame',
      'first-last'
    ])
    expect(preset('minimax-h3-highspeed').remoteModel).toBe(
      'MiniMax-H3-Highspeed'
    )
    expect(preset('minimax-h3-lite').remoteModel).toBe('MiniMax-H3-Lite')
    expect(modelModeIds(preset('minimax-h3-lite'))).toEqual([
      't2v',
      'first-frame',
      'first-last',
      'reference'
    ])
  })

  it('lists the new variants in provider recommendations', () => {
    const ids = (id: string): string[] =>
      recommendedModelsForPreset(id).map((model) => model.id)
    expect(ids('volcengine')).toEqual(
      expect.arrayContaining([
        'doubao-seedream-5-lite',
        'doubao-seedance-2-5-flash'
      ])
    )
    expect(ids('kling')).toEqual(
      expect.arrayContaining(['kling-4-0-flash', 'kling-image-4-0'])
    )
    expect(ids('minimax')).toEqual(
      expect.arrayContaining([
        'minimax-h3-highspeed',
        'minimax-h3-lite',
        'minimax-h3-image'
      ])
    )
    expect(ids('dashscope')).toEqual(
      expect.arrayContaining([
        'qwen-image-3-0',
        'qwen-image-3-0-pro',
        'qwen-image-2-5'
      ])
    )
    expect(ids('zhipu')).toEqual(
      expect.arrayContaining([
        'glm-image',
        'cogview-4',
        'cogview-3-flash',
        'cogvideox-3'
      ])
    )
    expect(ids('qianfan')).toContain('baidu-air-image')
    expect(ids('hunyuan')).toContain('hy-image-3-5-preview')
    expect(ids('stability')).toEqual(
      expect.arrayContaining([
        'stable-image-3-5',
        'stable-image-3-5-medium'
      ])
    )
  })

  it('adds GLM Image and CogView-4 presets on existing Zhipu templates', () => {
    expect(preset('glm-image')).toMatchObject({
      remoteModel: 'glm-image',
      protocol: 'zhipu-image-async',
      adapter: 'http-template'
    })
    expect(preset('cogview-4')).toMatchObject({
      remoteModel: 'cogview-4',
      protocol: 'zhipu-image',
      adapter: 'http-template'
    })
    expect(inferOutputContract(preset('glm-image')).strategy).toBe(
      'native-size'
    )
  })

  it('adds Gemini 3 Pro and 3.1 Flash image variants', () => {
    expect(preset('gemini-3-pro-image')).toMatchObject({
      remoteModel: 'gemini-3-pro-image',
      adapter: 'gemini-image',
      protocol: 'gemini-image'
    })
    expect(modelModeIds(preset('gemini-3-pro-image'))).toEqual([
      't2i',
      'i2i'
    ])
    expect(
      preset('gemini-3-1-flash-image').params
        .find((param) => param.key === 'image_size' || param.legacyKey === 'image_size')
        ?.options?.map((option) => option.value)
    ).toEqual(['512', '1K', '2K', '4K'])
    expect(
      preset('gemini-3-1-flash-lite-image').params
        .find((param) => param.key === 'image_size' || param.legacyKey === 'image_size')
        ?.options?.map((option) => option.value)
    ).toEqual(['1K'])
  })

  it('adds Kling Image 4.0 with 2K/4K/8K and fixed ratios', () => {
    const model = preset('kling-image-4-0')
    expect(model).toMatchObject({
      remoteModel: 'kling-image-4.0',
      adapter: 'kling-image',
      protocol: 'kling-image'
    })
    expect(modelModeIds(model)).toEqual(['t2i', 'i2i'])
    expect(
      model.params
        .find((param) => param.key === 'resolution' || param.legacyKey === 'resolution')
        ?.options?.map((option) => option.value)
    ).toEqual(['2k', '4k', '8k'])
    expect(inferOutputContract(model).strategy).toBe('ratio+resolution')
  })

  it('adds MiniMax H3-Image and Baidu Air-Image templates', () => {
    expect(preset('minimax-h3-image')).toMatchObject({
      remoteModel: 'MiniMax-H3-Image',
      protocol: 'minimax-image',
      adapter: 'http-template'
    })
    expect(preset('baidu-air-image')).toMatchObject({
      remoteModel: 'musesteamer-air-image',
      protocol: 'baidu-image',
      adapter: 'http-template'
    })
    expect(preset('baidu-air-image').params[0]?.options).toHaveLength(10)
  })

  it('adds Hunyuan 3.5, Stability SD3.5 and CogVideoX-3 presets', () => {
    expect(preset('hy-image-3-5-preview')).toMatchObject({
      remoteModel: 'hy-image-v3.5-preview',
      adapter: 'http-template',
      protocol: 'hunyuan-image'
    })
    expect(preset('stable-image-3-5')).toMatchObject({
      remoteModel: 'sd3.5-large',
      protocol: 'stability-image'
    })
    expect(preset('stable-image-3-5-medium').remoteModel).toBe('sd3.5-medium')
    expect(modelModeIds(preset('cogvideox-3'))).toEqual([
      't2v',
      'first-frame',
      'first-last'
    ])
    expect(inferOutputContract(preset('cogvideox-3')).strategy).toBe(
      'fixed'
    )
  })

  it('adds FLUX.2 Pro, Seedance 2.0, Moss SFT and Agnes 2.5', () => {
    expect(preset('flux-2-pro')).toMatchObject({
      remoteModel: 'flux-2-pro',
      adapter: 'flux-image'
    })
    expect(inferOutputContract(preset('flux-2-pro')).strategy).toBe(
      'width-height'
    )
    expect(preset('doubao-seedance-2-0').remoteModel).toBe(
      'doubao-seedance-2-0-260128'
    )
    expect(modelModeIds(preset('doubao-seedance-2-0'))).toEqual([
      't2v',
      'first-frame',
      'first-last',
      'reference',
      'video-edit',
      'video-extend'
    ])
    expect(preset('moss-image-sft').remoteModel).toBe('moss-image-sft-1.0')
    expect(preset('agnes-image-2.5').remoteModel).toBe('agnes-image-2.5')
    const ids = (id: string): string[] =>
      recommendedModelsForPreset(id).map((model) => model.id)
    expect(ids('bfl')).toContain('flux-2-pro')
    expect(ids('moss')).toEqual(['moss-image', 'moss-image-sft'])
    expect(ids('agnes')).toContain('agnes-image-2.5')
    expect(ids('volcengine')).toContain('doubao-seedance-2-0')
    expect(ids('wan')).toEqual([
      'wan-3',
      'wan-2-5-t2v',
      'wan-2-5-i2v',
      'happywan',
      'happywan-prime'
    ])
  })

  it('adds Wan 2.5 T2V/I2V with fixed size and resolution', () => {
    expect(preset('wan-2-5-t2v')).toMatchObject({
      remoteModel: 'wan2.5-t2v-preview',
      protocol: 'wan25-video'
    })
    expect(preset('wan-2-5-i2v')).toMatchObject({
      remoteModel: 'wan2.5-i2v-preview',
      protocol: 'wan25-video'
    })
    expect(modelModeIds(preset('wan-2-5-t2v'))).toEqual(['t2v'])
    expect(modelModeIds(preset('wan-2-5-i2v'))).toEqual(['first-frame'])
    expect(
      preset('wan-2-5-t2v').params
        .find((param) => param.key === 'size')
        ?.options?.map((option) => option.value)
    ).toHaveLength(13)
  })

  it('adds the remaining P2 compatibility presets', () => {
    expect(preset('kling-v2-6')).toMatchObject({
      remoteModel: 'kling-v2-6',
      adapter: 'kling-video'
    })
    expect(modelModeIds(preset('kling-v2-6'))).toEqual([
      't2v',
      'first-frame',
      'first-last'
    ])
    expect(preset('runway-gen4-turbo')).toMatchObject({
      remoteModel: 'gen4_turbo',
      protocol: 'runway-video'
    })
    expect(modelModeIds(preset('runway-gen4-turbo'))).toEqual([
      'first-frame'
    ])
    expect(preset('luma-ray2')).toMatchObject({
      remoteModel: 'ray-2',
      protocol: 'luma-legacy-video'
    })
    expect(preset('flux-3-image')).toMatchObject({
      remoteModel: 'flux-3-image',
      adapter: 'flux-image'
    })
    expect(preset('hy-video-v1-5')).toMatchObject({
      remoteModel: 'hy-video-v1.5',
      protocol: 'hunyuan-video'
    })
    expect(modelModeIds(preset('hy-video-v1-5'))).toEqual([
      't2v',
      'first-frame'
    ])
    const ids = (id: string): string[] =>
      recommendedModelsForPreset(id).map((model) => model.id)
    expect(ids('kling')).toContain('kling-v2-6')
    expect(ids('runway')).toContain('runway-gen4-turbo')
    expect(ids('luma')).toContain('luma-ray2')
    expect(ids('bfl')).toContain('flux-3-image')
    expect(ids('hunyuan')).toContain('hy-video-v1-5')
  })

  it('adds the last P2 image/video presets', () => {
    expect(preset('ideogram-4-5')).toMatchObject({
      remoteModel: 'ideogram-4-5',
      protocol: 'ideogram-image-4-5'
    })
    expect(preset('ideogram-4-0')).toMatchObject({
      remoteModel: 'ideogram-4',
      protocol: 'ideogram-image-4-0'
    })
    expect(preset('recraft-v4')).toMatchObject({
      remoteModel: 'recraftv4',
      adapter: 'recraft-image'
    })
    expect(preset('leonardo-phoenix')).toMatchObject({
      remoteModel: 'phoenix-v1.0',
      protocol: 'leonardo-image'
    })
    expect(preset('pika-2-5')).toMatchObject({
      remoteModel: 'pika-2.5',
      protocol: 'pika-video'
    })
    expect(preset('firefly-image-5')).toMatchObject({
      remoteModel: 'firefly_image',
      adapter: 'firefly-image'
    })
    const ids = (id: string): string[] =>
      recommendedModelsForPreset(id).map((model) => model.id)
    expect(ids('ideogram')).toContain('ideogram-4-5')
    expect(ids('ideogram')).toContain('ideogram-4-0')
    expect(ids('recraft')).toContain('recraft-v4')
    expect(ids('leonardo')).toContain('leonardo-phoenix')
    expect(ids('pika')).toContain('pika-2-5')
    expect(ids('firefly')).toContain('firefly-image-5')
  })
})
