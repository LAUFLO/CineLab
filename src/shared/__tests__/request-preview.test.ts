import { describe, expect, it } from 'vitest'
import type { ModelDef } from '../provider-schema'
import type { HttpTemplate } from '../http-template'
import { buildRequestPreview } from '../output/request-preview'

const imageModel: ModelDef = {
  id: 'image',
  name: 'Image',
  capability: 'image.t2i',
  remoteModel: 'image-remote',
  adapter: 'openai-compat',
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

const template: HttpTemplate = {
  submit: {
    method: 'POST',
    path: '/generate',
    headers: { Authorization: 'Bearer {{params.token}}' },
    body: {
      model: '{{model}}',
      text: '{{prompt}}',
      size: '{{params.size}}',
      firstFrame: '{{refs.firstFrame}}'
    }
  },
  poll: {
    path: '/poll',
    taskIdPath: 'id',
    resultPath: 'url'
  }
}

describe('buildRequestPreview', () => {
  it('builds a generic OpenAI-compatible image request', () => {
    const preview = buildRequestPreview({
      model: imageModel,
      params: { size: '1024x1024' },
      prompt: 'a cat',
      baseUrl: 'https://api.example.com/v1'
    })

    expect(preview.method).toBe('POST')
    expect(preview.url).toBe('https://api.example.com/v1/images/generations')
    expect(preview.body).toEqual({
      model: 'image-remote',
      prompt: 'a cat',
      size: '1024x1024'
    })
    expect(preview.effective.precision).toBe('exact')
    expect(preview.notes[0]).toContain('openai-compat')
  })

  it('resolves http-template path, headers and body variables', () => {
    const preview = buildRequestPreview({
      model: { ...imageModel, adapter: 'http-template' },
      params: { size: '1024x1024', token: 'secret' },
      prompt: 'a cat',
      template,
      baseUrl: 'https://api.example.com/v1/'
    })

    expect(preview.url).toBe('https://api.example.com/v1/generate')
    expect(preview.headers).toEqual({ Authorization: 'Bearer ***' })
    expect(preview.body).toEqual({
      model: 'image-remote',
      text: 'a cat',
      size: '1024x1024',
      firstFrame: '<参考素材>'
    })
  })

  it('merges extraBody and removes omitBody fields', () => {
    const preview = buildRequestPreview({
      model: imageModel,
      params: { size: '1024x1024' },
      prompt: 'a cat',
      extraBody: { resolution: '{{params.size}}', watermark: false },
      omitBody: ['model']
    })

    expect(preview.body).toMatchObject({
      resolution: '1024x1024',
      watermark: false
    })
    expect(preview.body).not.toHaveProperty('model')
    expect(preview.notes).toContain('已合并 extraBody。')
    expect(preview.notes).toContain('已按 omitBody 删除字段。')
  })

  it('appends promptSuffix and exposes resolver warnings', () => {
    const tierModel: ModelDef = {
      ...imageModel,
      output: {
        strategy: 'tier+prompt',
        wire: { size: 'size' },
        ratios: ['16:9'],
        resolutions: ['1K']
      }
    }
    const preview = buildRequestPreview({
      model: tierModel,
      params: { ratio: '16:9' },
      prompt: 'a cat'
    })

    expect(preview.prompt).toContain('画面比例为 16:9。')
    expect(String((preview.body as Record<string, unknown>).prompt)).toContain(
      '画面比例为 16:9。'
    )
    expect(preview.warnings.map((warning) => warning.code)).toContain(
      'output.promptControlled'
    )
  })

  it('keeps a path-only URL when baseUrl is absent', () => {
    const preview = buildRequestPreview({
      model: imageModel,
      params: {},
      prompt: 'a cat'
    })

    expect(preview.url).toBe('/images/generations')
  })
})
