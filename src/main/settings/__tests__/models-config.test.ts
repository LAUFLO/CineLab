import { describe, expect, it, vi } from 'vitest'
import type { ModelsFileModel, ModelsFileProvider } from '@shared/models-file'
import {
  PROVIDER_PRESETS,
  recommendedModelsForPreset
} from '@shared/provider-presets'

vi.mock('electron', () => ({
  app: {
    getPath: () => process.cwd()
  }
}))

import { parseModelsFile, resolveModels } from '../models-config'
import { modelModeIds } from '@shared/provider-schema'

const validModel: ModelsFileModel = {
  id: 'm1',
  name: 'Model 1',
  capability: 'image.t2i',
  remoteModel: 'm1',
  params: []
}

const validProvider: ModelsFileProvider = {
  id: 'p1',
  name: 'Provider 1',
  baseUrl: 'https://api.example.com/v1',
  models: [validModel]
}

describe('parseModelsFile', () => {
  it('accepts a valid provider with custom headers', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [{ ...validProvider, headers: { 'x-app': 'opencode' } }]
      },
      'models.json'
    )

    expect(parsed.errors).toEqual([])
    expect(parsed.providers[0].headers).toEqual({ 'x-app': 'opencode' })
  })

  it('warns about plaintext api keys', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [{ ...validProvider, apiKey: 'sk-test' }]
      },
      'models.json'
    )

    expect(parsed.warnings[0]).toContain('明文 Key')
  })

  it('rejects duplicate model ids', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [validModel, { ...validModel }]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors.some((error) => error.includes('id 重复'))).toBe(true)
  })

  it('rejects invalid header values', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            headers: { 'x-app': 42 }
          }
        ]
      },
      'models.json'
    )

    expect(
      parsed.errors.some((error) => error.includes('必须是字符串'))
    ).toBe(true)
  })

  it('accepts model input capabilities', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [{ ...validModel, inputs: ['text', 'image'] }]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors).toEqual([])
    expect(parsed.providers[0].models[0].inputs).toEqual(['text', 'image'])
  })

  it('rejects unknown model input capabilities', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [{ ...validModel, inputs: ['text', 'hologram'] }]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors.some((error) => error.includes('inputs'))).toBe(true)
  })

  it('infers inputs for models without an explicit declaration', () => {
    const models = resolveModels({
      ...validProvider,
      models: [{ ...validModel, remoteModel: 'moss-image-sft-1.0' }]
    })

    expect(models[0].inputs).toEqual(['text'])
  })

  it('keeps explicit inputs when resolving models', () => {
    const models = resolveModels({
      ...validProvider,
      models: [{ ...validModel, inputs: ['text', 'image'] }]
    })

    expect(models[0].inputs).toEqual(['text', 'image'])
  })

  it('accepts extraBody and omitBody', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [
              {
                ...validModel,
                extraBody: { background: '{{params.background}}' },
                omitBody: ['n']
              }
            ]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors).toEqual([])
    expect(parsed.providers[0].models[0].extraBody).toEqual({
      background: '{{params.background}}'
    })
    expect(parsed.providers[0].models[0].omitBody).toEqual(['n'])
  })

  it('maps a user model by remoteModel to preset wire keys', () => {
    const models = resolveModels({
      id: 'p1',
      name: 'Agnes',
      baseUrl: 'https://api.agnes-ai.cn/v1',
      models: [
        {
          id: 'remote_agnes-video-2.5-flash',
          capability: 'video.t2v',
          remoteModel: 'agnes-video-2.5-flash',
          adapter: 'agnes-video',
          inputs: ['text', 'image', 'audio'],
          params: [
            { key: 'duration', label: '时长', type: 'number' },
            { key: 'ratio', label: '比例', type: 'text' },
            { key: 'resolution', label: '分辨率', type: 'text' },
            { key: 'generate_audio', label: '生成音频', type: 'boolean' }
          ]
        }
      ]
    })

    expect(models[0].params.map((param) => param.key)).toEqual([
      'seconds',
      'aspect_ratio',
      'size',
      'generate_audio'
    ])
    expect(models[0].params.every((param) => param.origin === 'user')).toBe(
      true
    )
  })

  it('preserves wirePath and transport on params', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [
              {
                ...validModel,
                params: [
                  {
                    key: 'duration',
                    label: '时长',
                    type: 'number',
                    wirePath: 'seconds'
                  },
                  {
                    key: 'voice_id',
                    label: '音色',
                    type: 'text',
                    transport: 'url'
                  }
                ]
              }
            ]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors).toEqual([])
    expect(parsed.providers[0].models[0].params?.[0].wirePath).toBe('seconds')
    expect(parsed.providers[0].models[0].params?.[1].transport).toBe('url')
  })

  it('keeps allowCustom false on parsed params', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [
              {
                ...validModel,
                params: [
                  {
                    key: 'ratio',
                    label: '比例',
                    type: 'select',
                    allowCustom: false,
                    options: [{ value: '1:1', label: '1:1' }]
                  }
                ]
              }
            ]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors).toEqual([])
    expect(parsed.providers[0].models[0].params?.[0].allowCustom).toBe(false)
  })

  it('rejects invalid wirePath and transport', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [
              {
                ...validModel,
                params: [
                  {
                    key: 'duration',
                    label: '时长',
                    type: 'number',
                    wirePath: '__proto__.x'
                  },
                  {
                    key: 'voice',
                    label: '音色',
                    type: 'text',
                    transport: 'socket'
                  }
                ]
              }
            ]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors.some((error) => error.includes('wirePath'))).toBe(
      true
    )
    expect(parsed.errors.some((error) => error.includes('transport'))).toBe(
      true
    )
  })

  it('rejects invalid extraBody and omitBody', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [
              {
                ...validModel,
                extraBody: ['not-an-object'],
                omitBody: ['n', 42]
              }
            ]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors.some((error) => error.includes('extraBody'))).toBe(true)
    expect(parsed.errors.some((error) => error.includes('omitBody'))).toBe(true)
  })

  it('merges preset params by key and keeps preset metadata', () => {
    const models = resolveModels({
      ...validProvider,
      models: [
        {
          id: 'seedream',
          preset: 'doubao-seedream-5-5',
          params: [
            {
              key: 'size',
              label: '尺寸',
              type: 'select',
              options: [{ value: '1K', label: '1K' }],
              defaultValue: '1K'
            }
          ]
        }
      ]
    })

    const model = models[0]
    expect(model.preset).toBe('doubao-seedream-5-5')
    expect(model.remoteModel).toBe('doubao-seedream-5-5-261028')
    expect(model.params.find((param) => param.key === 'size')?.defaultValue).toBe(
      '1K'
    )
    // 预设新增的参数自动补上
    expect(model.params.some((param) => param.key === 'background')).toBe(true)
    expect(model.omitBody).toContain('n')
    expect(model.extraBody?.background).toBe('{{params.background}}')
    expect(
      model.modes?.map((mode) => (typeof mode === 'string' ? mode : mode.id))
    ).toContain('layer')
    expect(model.features).toContain('ocr')
  })

  it('applies profileOverrides on top of a preset and filters disabled params', () => {
    const models = resolveModels({
      ...validProvider,
      models: [
        {
          id: 'seedream-custom',
          preset: 'doubao-seedream-5-5',
          profileOverrides: {
            params: {
              set: { size: { defaultValue: '1K' } },
              disable: ['watermark']
            }
          }
        }
      ]
    })

    const model = models[0]
    expect(model.params.find((param) => param.key === 'size')?.defaultValue).toBe(
      '1K'
    )
    expect(model.params.some((param) => param.key === 'watermark')).toBe(false)
  })

  it('resolves reference limits from preset and explicit model overrides', () => {
    const models = resolveModels({
      ...validProvider,
      models: [
        { id: 'agnes-flash', preset: 'agnes-video-2.5-flash' },
        {
          id: 'agnes-override',
          preset: 'agnes-video-2.5-flash',
          maxImages: 0,
          maxAudios: 2,
          maxVideos: 1
        }
      ]
    })

    expect(models[0].maxImages).toBe(5)
    expect(models[0].maxAudios).toBe(3)
    expect(models[1].maxImages).toBe(0)
    expect(models[1].maxAudios).toBe(2)
    expect(models[1].maxVideos).toBe(1)
  })

  it('applies protocol template defaults to a model without preset', () => {
    const models = resolveModels({
      ...validProvider,
      protocol: 'ark-video',
      models: [
        {
          id: 'seedance-2-5',
          name: 'Seedance 2.5',
          capability: 'video.t2v',
          remoteModel: 'doubao-seedance-2-5-260628'
        }
      ]
    })

    const model = models[0]
    expect(model.adapter).toBe('volcengine-video')
    expect(
      model.modes?.map((mode) => (typeof mode === 'string' ? mode : mode.id))
    ).toContain('reference')
    expect(model.params.find((param) => param.key === 'duration')?.max).toBe(30)
    expect(model.features).toContain('audio')
  })

  it('derives media inputs from modes instead of legacy preset inputs', () => {
    const models = resolveModels({
      ...validProvider,
      models: [{ id: 'seedance', preset: 'doubao-seedance' }]
    })

    // audio 是输出特性，不参与输入能力推导
    expect(models[0].inputs).toEqual(['text', 'image', 'video'])
  })

  it('applies http-template defaults from the protocol template', () => {
    const models = resolveModels({
      ...validProvider,
      protocol: 'runway-video',
      models: [
        {
          id: 'runway',
          name: 'Runway Gen-4.5',
          capability: 'video.t2v',
          remoteModel: 'gen4.5'
        }
      ]
    })

    expect(models[0].adapter).toBe('http-template')
    expect(models[0].template?.poll.resultPath).toBe('output[0]')
  })

  it('accepts a custom 3D http-template model and infers both 3D modes', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            ...validProvider,
            models: [
              {
                id: 'hy-3d',
                name: 'HY 3D',
                capability: 'model3d.generate',
                remoteModel: 'hy-3d-3.6-flash',
                adapter: 'http-template',
                template: {
                  submit: { path: '/3d/tasks', body: { prompt: '{{prompt}}' } },
                  poll: {
                    path: '/3d/tasks/{{taskId}}',
                    taskIdPath: 'task_id',
                    resultPath: 'content_url'
                  }
                },
                params: []
              }
            ]
          }
        ]
      },
      'models.json'
    )

    expect(parsed.errors).toEqual([])
    const resolved = resolveModels(parsed.providers[0])
    expect(resolved[0]).toMatchObject({
      capability: 'model3d.generate',
      adapter: 'http-template',
      inputs: ['text', 'image']
    })
    expect(modelModeIds(resolved[0])).toEqual(['text-to-3d', 'image-to-3d'])
  })

  it('keeps preset modes through recommendedModelsForPreset', () => {
    const models = recommendedModelsForPreset('volcengine')
    const seedance = models.find(
      (model) => model.id === 'doubao-seedance-2-5'
    )

    expect(seedance?.modes).toBeDefined()

    const resolved = resolveModels({
      id: 'volcengine',
      name: '火山方舟',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      models
    })

    expect(
      resolved.find((model) => model.id === 'doubao-seedance-2-5')?.inputs
    ).toEqual(['text', 'image', 'video'])
  })

  it('does not attach provider image protocol to text models', () => {
    const resolved = resolveModels({
      id: 'openai',
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      protocol: 'openai-image',
      models: [
        {
          id: 'chat',
          name: 'Chat',
          capability: 'text.chat',
          remoteModel: 'gpt-4o-mini',
          params: []
        }
      ]
    })

    expect(resolved[0]?.protocol).toBeUndefined()
    expect(resolved[0]?.adapter).toBe('openai-compat')
  })

  it('lets MODEL_RULES switch the template for custom models', () => {
    const resolved = resolveModels({
      id: 'zhipu',
      name: '智谱',
      baseUrl: 'https://open.bigmodel.cn',
      protocol: 'zhipu-video',
      models: [
        {
          id: 'glm',
          name: 'GLM Image',
          capability: 'image.t2i',
          remoteModel: 'glm-image',
          params: []
        },
        {
          id: 'h3-image',
          name: 'H3 Image',
          capability: 'image.t2i',
          remoteModel: 'MiniMax-H3-Image',
          params: []
        }
      ]
    })

    expect(resolved[0]?.protocol).toBe('zhipu-image-async')
    expect(resolved[1]?.protocol).toBe('minimax-image')
  })
})

describe('adapter validation', () => {
  it('accepts every builtin adapter exposed by presets', () => {
    for (const adapter of ['firefly-image', 'kling-image', 'pixverse-video']) {
      const parsed = parseModelsFile(
        {
          version: 1,
          providers: [
            {
              id: 'p1',
              name: 'Provider',
              baseUrl: 'https://api.example.com/v1',
              models: [{ ...validModel, adapter }]
            }
          ]
        },
        'models.json'
      )
      expect(parsed.errors, adapter).toEqual([])
      expect(parsed.providers[0]?.models[0]?.adapter).toBe(adapter)
    }
  })

  it('rejects unknown adapters at provider and model level', () => {
    const provider = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            id: 'p1',
            name: 'Provider',
            baseUrl: 'https://api.example.com/v1',
            adapter: 'not-real',
            models: [validModel]
          }
        ]
      },
      'models.json'
    )
    expect(provider.errors.join('\n')).toContain('not-real')

    const model = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            id: 'p1',
            name: 'Provider',
            baseUrl: 'https://api.example.com/v1',
            models: [{ ...validModel, adapter: 'not-real' }]
          }
        ]
      },
      'models.json'
    )
    expect(model.errors.join('\n')).toContain('not-real')
  })
})

describe('provider config fields', () => {
  it('parses auth, discovery, probe and runtime policy', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            id: 'p1',
            name: 'Provider',
            baseUrl: 'https://api.example.com/v1',
            auth: { type: 'header', header: 'x-goog-api-key' },
            discovery: {
              format: 'openrouter',
              path: '/v1/models',
              timeoutMs: 5000
            },
            probe: { method: 'GET', path: '/health', successPath: 'status' },
            runtime: { timeoutMs: 60000, retryDelaysMs: [1000, 2000] },
            models: [
              {
                ...validModel,
                headers: { 'x-model': '1' },
                runtime: { pollMaxAttempts: 10, pollIntervalMs: 1000 }
              }
            ]
          }
        ]
      },
      'models.json'
    )
    expect(parsed.errors).toEqual([])
    expect(parsed.providers[0]?.auth).toEqual({
      type: 'header',
      header: 'x-goog-api-key'
    })
    expect(parsed.providers[0]?.discovery?.format).toBe('openrouter')
    expect(parsed.providers[0]?.probe?.successPath).toBe('status')
    expect(parsed.providers[0]?.runtime?.timeoutMs).toBe(60000)
    expect(parsed.providers[0]?.models[0]?.runtime?.pollMaxAttempts).toBe(10)
    expect(parsed.providers[0]?.models[0]?.headers).toEqual({ 'x-model': '1' })

    const resolved = resolveModels(parsed.providers[0]!)
    expect(resolved[0]?.runtime).toEqual({
      timeoutMs: 60000,
      retryDelaysMs: [1000, 2000],
      pollMaxAttempts: 10,
      pollIntervalMs: 1000
    })
    expect(resolved[0]?.headers).toEqual({ 'x-model': '1' })
  })

  it('rejects invalid auth / discovery / runtime fields', () => {
    const parsed = parseModelsFile(
      {
        version: 1,
        providers: [
          {
            id: 'p1',
            name: 'Provider',
            baseUrl: 'https://api.example.com/v1',
            auth: { type: 'unknown' },
            discovery: { format: 'bad' },
            runtime: { timeoutMs: 1 },
            models: [validModel]
          }
        ]
      },
      'models.json'
    )
    expect(parsed.errors.join('\n')).toContain('auth.type')
    expect(parsed.errors.join('\n')).toContain('discovery.format')
    expect(parsed.errors.join('\n')).toContain('runtime.timeoutMs')
  })
})
