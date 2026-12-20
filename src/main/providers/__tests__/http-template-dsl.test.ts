import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import type { ModelDef } from '@shared/provider-schema'
import type { HttpTemplate } from '@shared/http-template'

const mocks = vi.hoisted(() => ({
  httpFetch: vi.fn(),
  sleep: vi.fn()
}))

vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))
vi.mock('../retry', () => ({ sleep: mocks.sleep }))

import { generateVideoHttpTemplate } from '../http-template'
import { findProtocolTemplate } from '@shared/protocol-templates'
import type { LoadedRef } from '../media'

function ref(base64: string, role: string): LoadedRef {
  return {
    dataUrl: `data:image/png;base64,${base64}`,
    base64,
    mime: 'image/png',
    role,
    media: 'image'
  }
}

function model(template: HttpTemplate): ModelDef {
  return {
    id: 'template-test',
    name: 'Template Test',
    capability: 'video.t2v',
    remoteModel: 'template-test',
    adapter: 'http-template',
    params: [],
    template
  }
}

const provider = {
  baseUrl: 'https://api.example.com',
  apiKey: 'key',
  secretKey: 'secret'
}

const context = {
  signal: new AbortController().signal,
  onProgress: vi.fn()
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
  mocks.sleep.mockResolvedValue(undefined)
})

describe('http-template DSL', () => {
  it('runs the DashScope image template', async () => {
    const template = findProtocolTemplate('dashscope-image')?.template
    expect(template).toBeDefined()
    mocks.httpFetch
      .mockResolvedValueOnce(
        jsonResponse({ output: { task_id: 'task-1', task_status: 'PENDING' } })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          output: {
            task_status: 'SUCCEEDED',
            results: [{ url: 'data:image/png;base64,AAAA' }]
          }
        })
      )

    const outputs = await generateVideoHttpTemplate(
      {
        id: 'qwen-image-3-0',
        name: 'Qwen Image 3.0',
        capability: 'image.t2i',
        remoteModel: 'qwen-image-3.0',
        adapter: 'http-template',
        params: [],
        template
      },
      provider,
      '一只猫',
      {
        size: '1328*1328',
        n: 1,
        prompt_extend: false,
        watermark: true
      },
      [],
      undefined,
      undefined,
      context
    )

    expect(outputs[0]?.mime).toBe('image/png')
    const [url, init] = mocks.httpFetch.mock.calls[0]
    expect(String(url)).toBe(
      'https://api.example.com/api/v1/services/aigc/text2image/image-synthesis'
    )
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer key',
      'X-DashScope-Async': 'enable'
    })
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'qwen-image-3.0',
      input: { prompt: '一只猫' },
      parameters: {
        size: '1328*1328',
        n: 1,
        prompt_extend: false,
        watermark: true
      }
    })
    expect(String(mocks.httpFetch.mock.calls[1][0])).toBe(
      'https://api.example.com/api/v1/tasks/task-1'
    )
  })

  it('applies conditional fields and maps refs to object arrays', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({ url: 'data:image/png;base64,RESULT' })
    )

    await generateVideoHttpTemplate(
      model({
        submit: {
          path: '/submit',
          body: {
            prompt: '{{prompt}}',
            images: {
              $map: 'refs.images',
              $as: {
                url: '{{item.dataUrl}}',
                role: '{{item.role}}'
              }
            }
          },
          conditional: [
            {
              when: { mode: 'keyframe', refs: ['firstFrame'] },
              set: { first: '{{refs.firstFrame}}' }
            }
          ]
        },
        poll: { path: '/poll', taskIdPath: 'id', resultPath: 'url' },
        sync: true
      }),
      provider,
      'prompt',
      {},
      [ref('AAAA', 'firstFrame'), ref('BBBB', 'reference')],
      undefined,
      undefined,
      context
    )

    const [, init] = mocks.httpFetch.mock.calls[0]
    const body = JSON.parse(init.body)

    expect(body.first).toBe('AAAA')
    expect(body.images).toEqual([
      {
        url: 'data:image/png;base64,BBBB',
        role: 'reference'
      }
    ])
  })

  it('maps status values and extracts error messages', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ task_id: 't1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          state: 'FAILED',
          error: { message: 'quota exceeded' }
        })
      )

    await expect(
      generateVideoHttpTemplate(
        model({
          submit: { path: '/submit', body: {} },
          poll: {
            path: '/poll',
            taskIdPath: 'task_id',
            statusPath: 'state',
            statusMap: { FAILED: 'fail' },
            errorMessagePath: 'error.message',
            resultPath: 'video.url'
          }
        }),
        provider,
        'prompt',
        {},
        [],
        undefined,
        undefined,
        context
      )
    ).rejects.toThrow('quota exceeded')
  })

  it('returns multiple outputs from resultPaths', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({
        videos: [
          { url: 'data:image/png;base64,AAAA' },
          { url: 'data:image/png;base64,BBBB' }
        ]
      })
    )

    const outputs = await generateVideoHttpTemplate(
      model({
        submit: { path: '/submit', body: {} },
        poll: {
          path: '/poll',
          taskIdPath: 'id',
          resultPath: 'videos[0].url',
          resultPaths: ['videos[0].url', 'videos[1].url']
        },
        sync: true
      }),
      provider,
      'prompt',
      {},
      [],
      undefined,
      undefined,
      context
    )

    expect(outputs).toHaveLength(2)
    expect(outputs[0].mime).toBe('image/png')
    expect(outputs[0].data.toString('base64')).toBe('AAAA')
    expect(outputs[1].data.toString('base64')).toBe('BBBB')
  })

  it('keeps legacy resultPath behavior', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({ url: 'data:image/png;base64,TEVHQUNZ' })
    )

    const outputs = await generateVideoHttpTemplate(
      model({
        submit: { path: '/submit', body: { prompt: '{{prompt}}' } },
        poll: { path: '/poll', taskIdPath: 'id', resultPath: 'url' },
        sync: true
      }),
      provider,
      'prompt',
      {},
      [],
      undefined,
      undefined,
      context
    )

    expect(outputs[0].data.toString('base64')).toBe('TEVHQUNZ')
  })

  it('signs JSON requests with HMAC-SHA256', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({ url: 'data:image/png;base64,RESULT' })
    )

    await generateVideoHttpTemplate(
      model({
        auth: {
          sign: {
            type: 'hmac-sha256',
            secret: '{{provider.secretKey}}',
            payload: '{{method}}\n{{path}}\n{{timestamp}}\n{{body}}',
            header: 'X-Signature',
            timestampHeader: 'X-Timestamp'
          }
        },
        submit: { path: '/submit', body: { prompt: '{{prompt}}' } },
        poll: { path: '/poll', taskIdPath: 'id', resultPath: 'url' },
        sync: true
      }),
      provider,
      'prompt',
      {},
      [],
      undefined,
      undefined,
      context
    )

    const [, init] = mocks.httpFetch.mock.calls[0]
    const headers = init.headers as Record<string, string>
    const timestamp = headers['X-Timestamp']
    const expected = createHmac('sha256', 'secret')
      .update(
        `POST\n/submit\n${timestamp}\n${JSON.stringify({ prompt: 'prompt' })}`
      )
      .digest('hex')

    expect(headers['X-Signature']).toBe(expected)
  })

  it('builds explicit multipart fields and files', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({ url: 'data:image/png;base64,RESULT' })
    )

    await generateVideoHttpTemplate(
      model({
        submit: {
          path: '/submit',
          contentType: 'multipart',
          multipart: {
            fields: { prompt: '{{prompt}}', mode: '{{mode}}' },
            files: [
              {
                field: 'image',
                source: '{{refs.firstFrameDataUrl}}',
                filename: 'first.png'
              }
            ]
          }
        },
        poll: { path: '/poll', taskIdPath: 'id', resultPath: 'url' },
        sync: true
      }),
      provider,
      'prompt',
      {},
      [ref('AAAA', 'firstFrame')],
      undefined,
      undefined,
      context
    )

    const [, init] = mocks.httpFetch.mock.calls[0]
    const form = init.body as FormData
    expect(form.get('prompt')).toBe('prompt')
    expect(form.get('mode')).toBe('keyframe')
    const file = form.get('image') as File
    expect(file.name).toBe('first.png')
    expect(file.type).toBe('image/png')
  })

  it('uses syncResultPath for synchronous responses', async () => {
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({
        data: { videos: [{ url: 'data:image/png;base64,UkVTVUxU' }] }
      })
    )

    const outputs = await generateVideoHttpTemplate(
      model({
        submit: { path: '/submit', body: {} },
        poll: {
          path: '/poll',
          taskIdPath: 'id',
          resultPath: 'wrong.path'
        },
        sync: true,
        syncResultPath: 'data.videos[0].url'
      }),
      provider,
      'prompt',
      {},
      [],
      undefined,
      undefined,
      context
    )

    expect(outputs[0].data.toString('base64')).toBe('UkVTVUxU')
  })

  it('decodes Stability JSON base64 images with the template MIME hint', async () => {
    const template = findProtocolTemplate('stability-image')?.template
    expect(template).toBeDefined()
    mocks.httpFetch.mockResolvedValueOnce(
      jsonResponse({ image: 'QUJDRA==', finish_reason: 'SUCCESS' })
    )

    const outputs = await generateVideoHttpTemplate(
      {
        id: 'stable-image-3-5',
        name: 'Stable Image',
        capability: 'image.t2i',
        remoteModel: 'sd3.5-large',
        adapter: 'http-template',
        params: [],
        template
      },
      provider,
      'prompt',
      { aspect_ratio: '16:9', output_format: 'jpeg' },
      [],
      undefined,
      undefined,
      context
    )

    expect(outputs[0]?.data.toString()).toBe('ABCD')
    expect(outputs[0]?.mime).toBe('image/jpeg')
    expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe(
      'https://api.example.com/v2beta/stable-image/generate/sd3'
    )
  })

  it('submits MiniMax and Baidu image templates to their official paths', async () => {
    const minimax = findProtocolTemplate('minimax-image')?.template
    const baidu = findProtocolTemplate('baidu-image')?.template
    expect(minimax).toBeDefined()
    expect(baidu).toBeDefined()

    mocks.httpFetch.mockImplementation(() =>
      Promise.resolve(
        jsonResponse({ data: [{ url: 'data:image/png;base64,QUJD' }] })
      )
    )
    const minimaxModel: ModelDef = {
      id: 'minimax-h3-image',
      name: 'MiniMax',
      capability: 'image.t2i',
      remoteModel: 'MiniMax-H3-Image',
      adapter: 'http-template',
      params: [],
      template: minimax
    }
    await generateVideoHttpTemplate(
      minimaxModel,
      provider,
      'prompt',
      { size: '2048x2048', n: 1 },
      [],
      undefined,
      undefined,
      context
    )
    expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe(
      'https://api.example.com/v1/images/generations'
    )

    mocks.httpFetch.mockClear()
    const baiduModel: ModelDef = {
      id: 'baidu-air-image',
      name: 'Baidu',
      capability: 'image.t2i',
      remoteModel: 'musesteamer-air-image',
      adapter: 'http-template',
      params: [],
      template: baidu
    }
    await generateVideoHttpTemplate(
      baiduModel,
      provider,
      'prompt',
      { size: '1024x1024', prompt_extend: true },
      [],
      undefined,
      undefined,
      context
    )
    expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe(
      'https://api.example.com/v2/musesteamer/images/generations'
    )
  })

  it('builds Wan 2.5 T2V size and I2V img_url bodies', async () => {
    const template = findProtocolTemplate('wan25-video')?.template
    expect(template).toBeDefined()
    const wanModel: ModelDef = {
      id: 'wan-2-5-t2v',
      name: 'Wan 2.5',
      capability: 'video.t2v',
      remoteModel: 'wan2.5-t2v-preview',
      adapter: 'http-template',
      params: [],
      template
    }

    mocks.httpFetch
      .mockResolvedValueOnce(
        jsonResponse({ output: { task_id: 'wan-1', task_status: 'PENDING' } })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          output: {
            task_status: 'SUCCEEDED',
            video_url: 'data:video/mp4;base64,QUJD'
          }
        })
      )

    await generateVideoHttpTemplate(
      wanModel,
      provider,
      'prompt',
      {
        size: '1920*1080',
        duration: '5',
        prompt_extend: true,
        generate_audio: true
      },
      [],
      undefined,
      undefined,
      context
    )

    const textBody = JSON.parse(mocks.httpFetch.mock.calls[0][1].body)
    expect(textBody.parameters).toEqual({
      size: '1920*1080',
      duration: '5',
      prompt_extend: true,
      audio: true
    })

    mocks.httpFetch.mockReset()
    mocks.httpFetch
      .mockResolvedValueOnce(
        jsonResponse({ output: { task_id: 'wan-2', task_status: 'PENDING' } })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          output: {
            task_status: 'SUCCEEDED',
            video_url: 'data:video/mp4;base64,QUJD'
          }
        })
      )
    await generateVideoHttpTemplate(
      { ...wanModel, id: 'wan-2-5-i2v', remoteModel: 'wan2.5-i2v-preview' },
      provider,
      'prompt',
      {
        resolution: '720P',
        duration: '10',
        prompt_extend: true,
        generate_audio: false
      },
      [ref('AAAA', 'firstFrame')],
      undefined,
      undefined,
      context
    )
    const imageBody = JSON.parse(mocks.httpFetch.mock.calls[0][1].body)
    expect(imageBody.input.img_url).toBe('data:image/png;base64,AAAA')
    expect(imageBody.parameters).toEqual({
      resolution: '720P',
      duration: '10',
      prompt_extend: true,
      audio: false
    })
  })

  it('submits Hunyuan video and reads videos[0].url', async () => {
    const template = findProtocolTemplate('hunyuan-video')?.template
    expect(template).toBeDefined()
    const model: ModelDef = {
      id: 'hy-video-v1-5',
      name: 'Hunyuan Video',
      capability: 'video.t2v',
      remoteModel: 'hy-video-v1.5',
      adapter: 'http-template',
      params: [],
      template
    }

    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ task_id: 'hy-1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          task_id: 'hy-1',
          status: 'succeeded',
          videos: [{ url: 'data:video/mp4;base64,QUJD' }]
        })
      )

    const outputs = await generateVideoHttpTemplate(
      model,
      provider,
      'prompt',
      { ratio: '16:9', duration: '5', resolution: '720p', revise: true },
      [],
      undefined,
      undefined,
      context
    )

    expect(outputs[0]?.data.toString()).toBe('ABC')
    expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe(
      'https://api.example.com/v1/wand/hunyuan-video/generation'
    )
    expect(JSON.parse(mocks.httpFetch.mock.calls[0][1].body)).toMatchObject({
      model: 'hy-video-v1.5',
      aspect_ratio: '16:9',
      duration: '5',
      resolution: '720p'
    })
    expect(mocks.httpFetch.mock.calls[1]?.[0]).toBe(
      'https://api.example.com/v1/wand/hunyuan-video/tasks/hy-1'
    )
  })

  it('submits Luma Ray 2 legacy keyframes and reads assets.video', async () => {
    const template = findProtocolTemplate('luma-legacy-video')?.template
    expect(template).toBeDefined()
    const model: ModelDef = {
      id: 'luma-ray2',
      name: 'Luma Ray 2',
      capability: 'video.t2v',
      remoteModel: 'ray-2',
      adapter: 'http-template',
      params: [],
      template
    }

    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ id: 'luma-1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'luma-1',
          state: 'completed',
          assets: { video: 'data:video/mp4;base64,QUJD' }
        })
      )

    const outputs = await generateVideoHttpTemplate(
      model,
      provider,
      'prompt',
      { ratio: '16:9', duration: '5', resolution: '720p' },
      [ref('AAAA', 'firstFrame')],
      undefined,
      undefined,
      context
    )

    expect(outputs[0]?.data.toString()).toBe('ABC')
    expect(JSON.parse(mocks.httpFetch.mock.calls[0][1].body)).toMatchObject({
      model: 'ray-2',
      aspect_ratio: '16:9',
      duration: '5s',
      keyframes: {
        frame0: { type: 'image', url: 'data:image/png;base64,AAAA' }
      }
    })
    expect(mocks.httpFetch.mock.calls[1]?.[0]).toBe(
      'https://api.example.com/dream-machine/v1/generations/luma-1'
    )
  })

  it('submits Leonardo Phoenix and reads multiple generated_images', async () => {
    const template = findProtocolTemplate('leonardo-image')?.template
    expect(template).toBeDefined()
    mocks.httpFetch
      .mockResolvedValueOnce(
        jsonResponse({ generate: { generationId: 'leo-1' } })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          generations_by_pk: {
            status: 'COMPLETE',
            generated_images: [
              { url: 'data:image/png;base64,QUJD' },
              { url: 'data:image/png;base64,REVG' }
            ]
          }
        })
      )

    const outputs = await generateVideoHttpTemplate(
      {
        id: 'leonardo-phoenix',
        name: 'Leonardo',
        capability: 'image.t2i',
        remoteModel: 'phoenix-v1.0',
        adapter: 'http-template',
        params: [],
        template
      },
      provider,
      'prompt',
      { width: 1024, height: 1024, quantity: 2, mode: 'FAST', contrast: 'MEDIUM' },
      [],
      undefined,
      undefined,
      context
    )

    expect(outputs).toHaveLength(2)
    expect(JSON.parse(mocks.httpFetch.mock.calls[0][1].body)).toMatchObject({
      model: 'phoenix-v1.0',
      parameters: { prompt: 'prompt', width: 1024, height: 1024 }
    })
    expect(mocks.httpFetch.mock.calls[1]?.[0]).toBe(
      'https://api.example.com/api/rest/v1/generations/leo-1'
    )
  })

  it('submits Pika 2.5 and reads output.video.url', async () => {
    const template = findProtocolTemplate('pika-video')?.template
    expect(template).toBeDefined()
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ id: 'pika-1', status: 'queued' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'pika-1',
          status: 'completed',
          output: { video: { url: 'data:video/mp4;base64,QUJD' } }
        })
      )

    const outputs = await generateVideoHttpTemplate(
      {
        id: 'pika-2-5',
        name: 'Pika',
        capability: 'video.t2v',
        remoteModel: 'pika-2.5',
        adapter: 'http-template',
        params: [],
        template
      },
      provider,
      'prompt',
      { resolution: '720p', duration: '5', ratio: '16:9' },
      [],
      undefined,
      undefined,
      context
    )

    expect(outputs[0]?.data.toString()).toBe('ABC')
    expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe(
      'https://api.example.com/v1/media/pika/pika-2.5/text-to-video'
    )
    expect(mocks.httpFetch.mock.calls[1]?.[0]).toBe(
      'https://api.example.com/v1/media/jobs/pika-1'
    )
  })

  it('routes Ideogram 4.5 and 4.0 to their model endpoints', async () => {
    for (const [protocol, path] of [
      ['ideogram-image-4-5', '/v2/image/generate/ideogram-4-5'],
      ['ideogram-image-4-0', '/v2/image/generate/ideogram-4']
    ] as const) {
      const template = findProtocolTemplate(protocol)?.template
      expect(template).toBeDefined()
      mocks.httpFetch.mockReset()
      mocks.httpFetch.mockResolvedValueOnce(
        jsonResponse({ data: [{ url: 'data:image/png;base64,QUJD' }] })
      )
      await generateVideoHttpTemplate(
        {
          id: protocol,
          name: protocol,
          capability: 'image.t2i',
          remoteModel: protocol,
          adapter: 'http-template',
          params: [],
          template
        },
        provider,
        'prompt',
        {
          size: '1024x1024',
          quality: 'medium',
          background: 'auto',
          num_images: 1,
          rendering_speed: 'default'
        },
        [],
        undefined,
        undefined,
        context
      )
      expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe(
        `https://api.example.com${path}`
      )
    }
  })

  it('resolves uuid and templated submit/poll headers', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ task_id: 't-1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          status: 'completed',
          outputs: [{ url: 'data:audio/mpeg;base64,QUJD' }]
        })
      )

    const outputs = await generateVideoHttpTemplate(
      model({
        submit: {
          path: '/v1/media/tasks',
          headers: { 'Idempotency-Key': '{{uuid}}' },
          body: {
            prompt: '{{prompt}}',
            media_type: 'audio',
            operation: 'synthesize',
            request_id: '{{uuid}}',
            format: '{{params.output_format}}',
            sample_rate: '{{params.sample_rate}}'
          }
        },
        poll: {
          path: '/v1/media/tasks/{{taskId}}',
          headers: { 'X-Task': '{{taskId}}', 'X-Idempotency': '{{uuid}}' },
          taskIdPath: 'task_id',
          statusPath: 'status',
          resultPath: 'outputs[0].url'
        }
      }),
      provider,
      'prompt',
      { output_format: 'mp3', sample_rate: 24000 },
      [],
      undefined,
      undefined,
      context,
      undefined,
      { uuid: 'fixed-uuid', defaultMime: 'audio/mpeg' }
    )

    const [, submitInit] = mocks.httpFetch.mock.calls[0]
    expect(submitInit?.headers).toMatchObject({
      'Idempotency-Key': 'fixed-uuid'
    })
    expect(JSON.parse(String(submitInit?.body))).toMatchObject({
      media_type: 'audio',
      operation: 'synthesize',
      request_id: 'fixed-uuid',
      format: 'mp3',
      sample_rate: 24000
    })
    const [, pollInit] = mocks.httpFetch.mock.calls[1]
    expect(pollInit?.headers).toMatchObject({
      'X-Task': 't-1',
      'X-Idempotency': 'fixed-uuid'
    })
    expect(outputs[0]?.mime).toBe('audio/mpeg')
    expect(outputs[0]?.data.toString()).toBe('ABC')
  })

  it('downloads public audio result URLs and infers ogg from the extension', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ task_ref: 'aud-1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          status: 'completed',
          outputs: [{ url: 'https://cdn.example.com/signed/audio.ogg?token=1' }]
        })
      )
      .mockResolvedValueOnce(
        new Response('ogg-bytes', {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' }
        })
      )

    const outputs = await generateVideoHttpTemplate(
      model({
        submit: {
          path: '/v1/media/tasks',
          body: {
            prompt: '{{prompt}}',
            media_type: 'audio',
            operation: 'synthesize',
            output_format: '{{params.output_format}}',
            instructions: '{{params.instructions}}'
          }
        },
        poll: {
          path: '/v1/media/tasks/{{taskId}}',
          taskIdPath: 'task_ref',
          statusPath: 'status',
          successValues: ['completed'],
          resultPath: 'outputs[0].url'
        }
      }),
      provider,
      'hello',
      { output_format: 'ogg', instructions: 'warm voice' },
      [],
      undefined,
      undefined,
      context,
      undefined,
      { defaultMime: 'audio/mpeg', uuid: 'audio-task' }
    )

    const [, submitInit] = mocks.httpFetch.mock.calls[0]
    expect(JSON.parse(String(submitInit?.body))).toMatchObject({
      media_type: 'audio',
      operation: 'synthesize',
      output_format: 'ogg',
      instructions: 'warm voice'
    })
    expect(mocks.httpFetch.mock.calls[1]?.[0]).toBe(
      'https://api.example.com/v1/media/tasks/aud-1'
    )
    expect(mocks.httpFetch.mock.calls[2]?.[0]).toBe(
      'https://cdn.example.com/signed/audio.ogg?token=1'
    )
    expect(mocks.httpFetch.mock.calls[2]?.[1]?.headers).toBeUndefined()
    expect(outputs[0]?.mime).toBe('audio/ogg')
  })

  it('uses template.outputMime when a download has no type or extension', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(
        jsonResponse({
          status: 'completed',
          outputs: [{ url: 'https://cdn.example.com/download/1' }]
        })
      )
      .mockResolvedValueOnce(
        new Response('wav-bytes', {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' }
        })
      )

    const outputs = await generateVideoHttpTemplate(
      model({
        submit: { path: '/v1/audio', body: { prompt: '{{prompt}}' } },
        poll: {
          path: '/v1/audio/{{taskId}}',
          taskIdPath: 'id',
          statusPath: 'status',
          resultPath: 'outputs[0].url'
        },
        sync: true,
        outputMime: 'audio/wav'
      }),
      provider,
      'prompt',
      {},
      [],
      undefined,
      undefined,
      context,
      undefined,
      { defaultMime: 'audio/mpeg' }
    )

    expect(outputs[0]?.mime).toBe('audio/wav')
  })

  it('downloads authenticated 3D results from provider origin with content-url', async () => {
    const beefProvider = {
      baseUrl: 'https://api.beef.tv/v1',
      apiKey: 'beef-key',
      secretKey: ''
    }
    mocks.httpFetch.mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/v1/3d/tasks')) {
        return jsonResponse({ task_id: 'task_3d' })
      }
      if (url.endsWith('/v1/3d/tasks/task_3d')) {
        return jsonResponse({
          task_id: 'task_3d',
          status: 'completed',
          content_url: '/v1/3d/tasks/task_3d/content'
        })
      }
      if (url.endsWith('/v1/3d/tasks/task_3d/content')) {
        return new Response('glb-bytes', {
          status: 200,
          headers: {
            'content-type': 'application/octet-stream',
            'content-disposition': 'attachment; filename="chair.glb"'
          }
        })
      }
      throw new Error(`unexpected URL: ${url}`)
    })

    const outputs = await generateVideoHttpTemplate(
      model({
        auth: { header: 'Authorization', prefix: 'Bearer ' },
        submit: {
          path: '/3d/tasks',
          contentType: 'json',
          headers: { 'Idempotency-Key': '{{uuid}}' },
          body: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            generate_type: '{{params.generate_type}}',
            enable_pbr: '{{params.enable_pbr}}'
          }
        },
        poll: {
          path: '/3d/tasks/{{taskId}}',
          taskIdPath: 'task_id',
          statusPath: 'status',
          successValues: ['completed'],
          failValues: ['failed'],
          resultPath: 'content_url',
          resultBaseUrl: '{{provider.origin}}',
          resultAuth: true
        }
      }),
      beefProvider,
      'a chair',
      { generate_type: 'text', enable_pbr: true },
      [],
      undefined,
      undefined,
      context,
      undefined,
      { uuid: 'idem-1', defaultMime: 'model/gltf-binary' }
    )

    expect(mocks.httpFetch.mock.calls.map((call) => String(call[0]))).toEqual([
      'https://api.beef.tv/v1/3d/tasks',
      'https://api.beef.tv/v1/3d/tasks/task_3d',
      'https://api.beef.tv/v1/3d/tasks/task_3d/content'
    ])
    expect(mocks.httpFetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: 'Bearer beef-key',
      'Idempotency-Key': 'idem-1'
    })
    expect(
      JSON.parse(String(mocks.httpFetch.mock.calls[0]?.[1]?.body))
    ).toMatchObject({
      model: 'template-test',
      generate_type: 'text',
      enable_pbr: true
    })
    expect(mocks.httpFetch.mock.calls[2]?.[1]?.headers).toMatchObject({
      Authorization: 'Bearer beef-key'
    })
    expect(outputs[0]?.mime).toBe('model/gltf-binary')
    expect(outputs[0]?.filename).toBe('chair.glb')
    expect(outputs[0]?.data.toString()).toBe('glb-bytes')
  })

  it('infers 3D MIME and filename from Content-Disposition when type is text/plain', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(
        jsonResponse({
          status: 'completed',
          content_url: 'https://cdn.example.com/mesh.obj'
        })
      )
      .mockResolvedValueOnce(
        new Response('v 0 0 0', {
          status: 200,
          headers: {
            'content-type': 'text/plain',
            'content-disposition': 'attachment; filename="mesh.obj"'
          }
        })
      )

    const outputs = await generateVideoHttpTemplate(
      model({
        submit: { path: '/3d', body: { prompt: '{{prompt}}' } },
        poll: {
          path: '/3d/{{taskId}}',
          taskIdPath: 'id',
          statusPath: 'status',
          resultPath: 'content_url'
        },
        sync: true
      }),
      provider,
      'prompt',
      {},
      [],
      undefined,
      undefined,
      context,
      undefined,
      { defaultMime: 'model/gltf-binary' }
    )

    expect(outputs[0]?.mime).toBe('model/obj')
    expect(outputs[0]?.filename).toBe('mesh.obj')
  })
})
