import { describe, expect, it } from 'vitest'
import type { ProviderConfig } from '@shared/provider-schema'
import { AgentToolError } from '../tools/errors'
import { validateProviderToolArgs, PROVIDER_TOOLS } from '../tools/provider'
import {
  filterProviderLogLines,
  inspectProviderCatalog,
  providerRequestPreview
} from '../provider-tools'

const providers: ProviderConfig[] = [
  {
    id: 'relay',
    name: 'Relay',
    type: 'openai-compat',
    baseUrl: 'https://api.example.com/v1',
    hasKey: true,
    hasSecret: false,
    createdAt: '',
    updatedAt: '',
    models: [
      {
        id: 'image-1',
        name: 'Image One',
        capability: 'image.t2i',
        remoteModel: 'image-1',
        adapter: 'openai-compat',
        inputs: ['text'],
        modes: ['t2i'],
        features: [],
        params: [
          {
            key: 'size',
            label: '尺寸',
            type: 'select',
            role: 'size',
            options: [{ value: '1024x1024', label: '1:1' }],
            defaultValue: '1024x1024'
          }
        ],
        output: {
          strategy: 'native-size',
          wire: { size: 'size' },
          sizes: ['1024x1024']
        }
      }
    ]
  }
]

describe('inspectProviderCatalog', () => {
  it('returns providers without key material', () => {
    const result = inspectProviderCatalog(providers, {})
    expect(result.ok).toBe(true)
    const text = JSON.stringify(result)
    expect(text).not.toContain('apiKey')
    expect(text).toContain('"id":"relay"')
    expect(text).toContain('"modelCount":1')
  })

  it('returns a model detail with params and output contract', () => {
    const result = inspectProviderCatalog(providers, {
      modelKey: 'relay/image-1'
    })
    expect(result.ok).toBe(true)
    expect(result).toMatchObject({
      result: {
        model: {
          id: 'image-1',
          params: [{ key: 'size', role: 'size' }],
          output: { strategy: 'native-size' }
        }
      }
    })
  })

  it('errors for an unknown model', () => {
    expect(
      inspectProviderCatalog(providers, { modelKey: 'relay/missing' })
    ).toEqual({ ok: false, error: '找不到这个模型' })
  })
})

describe('providerRequestPreview', () => {
  it('builds a preview from defaults and overrides', () => {
    const result = providerRequestPreview(providers, {
      modelKey: 'relay/image-1',
      params: { size: '1024x1024' },
      prompt: 'cat'
    })
    expect(result.ok).toBe(true)
    const preview = (result as {
      result: { preview: { url: string; body: unknown } }
    }).result.preview
    expect(preview.url).toBe(
      'https://api.example.com/v1/images/generations'
    )
    expect(preview.body).toMatchObject({
      model: 'image-1',
      prompt: 'cat',
      size: '1024x1024'
    })
  })
})

describe('provider tool validation', () => {
  it('marks repair request read-only and plugin reload confirmed', () => {
    const repair = PROVIDER_TOOLS.find(
      (tool) => tool.name === 'provider_repair_request'
    )
    const reload = PROVIDER_TOOLS.find(
      (tool) => tool.name === 'provider_plugin_reload'
    )
    expect(repair).toMatchObject({ readOnly: true, executor: 'main' })
    expect(reload).toMatchObject({
      readOnly: false,
      requiresConfirm: true,
      executor: 'main'
    })
  })

  it('rejects adapter ids with path separators', () => {
    expect(() =>
      validateProviderToolArgs({
        name: 'provider_plugin_reload',
        args: { adapterId: '../escape' },
        callId: '1'
      } as never)
    ).toThrow('adapterId 只能包含字母、数字、点、下划线和短横线')
  })

  it('requires modelKey for request preview', () => {
    expect(() =>
      validateProviderToolArgs({
        name: 'provider_request_preview',
        args: {},
        callId: '1'
      } as never)
    ).toThrow(AgentToolError)
  })

  it('validates log limits', () => {
    expect(() =>
      validateProviderToolArgs({
        name: 'provider_logs',
        args: { limit: 0 },
        callId: '1'
      } as never)
    ).toThrow('limit 必须是 1-500 的整数')
  })
})

describe('filterProviderLogLines', () => {
  it('filters and redacts secrets', () => {
    const lines = [
      'provider relay request',
      'provider other request',
      'Authorization: Bearer sk-1234567890'
    ]
    expect(filterProviderLogLines(lines, 'relay', 10)).toEqual([
      'provider relay request'
    ])
    expect(filterProviderLogLines(lines, undefined, 10).join('\n')).toContain(
      'sk-***'
    )
  })
})
