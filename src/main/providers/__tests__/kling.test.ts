import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import type { LoadedRef } from '../media'

const mocks = vi.hoisted(() => ({
  httpFetch: vi.fn(),
  sleep: vi.fn()
}))

vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))
vi.mock('../retry', () => ({ sleep: mocks.sleep }))

import {
  buildKlingBody,
  buildKlingImageBody,
  generateImageKling,
  generateVideoKlingOmni
} from '../kling'

const model: ModelDef = {
  id: 'kling-omni',
  name: 'Kling 3.0 Omni 视频编辑',
  capability: 'video.t2v',
  remoteModel: 'kling-v3-omni',
  adapter: 'kling-video',
  modes: [{ id: 'video-edit' }],
  operations: ['subject-remove'],
  params: []
}

const provider = {
  baseUrl: 'https://kling.example.com',
  apiKey: 'ak-test',
  secretKey: 'sk-test'
}

const context = {
  signal: new AbortController().signal,
  onProgress: vi.fn()
}

const subjectRef: LoadedRef = {
  dataUrl: 'data:image/jpeg;base64,AAAA',
  base64: 'AAAA',
  mime: 'image/jpeg',
  role: 'subject',
  media: 'image'
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function videoResponse(): Response {
  return new Response(new Uint8Array([1, 2, 3]), {
    status: 200,
    headers: { 'content-type': 'video/mp4' }
  })
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
  mocks.sleep.mockResolvedValue(undefined)
})

describe('generateVideoKlingOmni', () => {
  it('submits a subject removal with public video url and base64 subject image', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { task_id: 'task-1' } }))
      .mockResolvedValueOnce(
        jsonResponse({
          code: 0,
          data: {
            task_status: 'succeed',
            task_result: { videos: [{ url: 'https://cdn.example.com/out.mp4' }] }
          }
        })
      )
      .mockResolvedValueOnce(videoResponse())

    await generateVideoKlingOmni(
      model,
      provider,
      '{{video}}中，移除{{image:1}}中的主体，移除后背景自然融合。',
      { mode: 'pro', keep_original_sound: true },
      [subjectRef],
      context,
      {
        dataUrl: 'data:video/mp4;base64,BBBB',
        mime: 'video/mp4',
        url: 'https://cdn.example.com/source.mp4'
      }
    )

    const [, init] = mocks.httpFetch.mock.calls[0]
    const body = JSON.parse(init.body)

    expect(body.model_name).toBe('kling-v3-omni')
    expect(body.prompt).toBe(
      '<<<video_1>>>中，移除<<<image_1>>>中的主体，移除后背景自然融合。'
    )
    expect(body.video_list).toEqual([
      {
        video_url: 'https://cdn.example.com/source.mp4',
        refer_type: 'base',
        keep_original_sound: 'yes'
      }
    ])
    expect(body.image_list).toEqual([{ image_url: 'AAAA' }])
    expect(body.mode).toBe('pro')
    expect(body.watermark_info).toEqual({ enabled: false })
  })

  it('sets keep_original_sound to no when disabled', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ data: { id: 'task-2' } }))
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            status: 'succeeded',
            task_result: { videos: [{ url: 'https://cdn.example.com/out.mp4' }] }
          }
        })
      )
      .mockResolvedValueOnce(videoResponse())

    await generateVideoKlingOmni(
      model,
      provider,
      'remove subject',
      { keep_original_sound: false },
      [subjectRef],
      context,
      {
        dataUrl: 'data:video/mp4;base64,BBBB',
        mime: 'video/mp4',
        url: 'https://cdn.example.com/source.mp4'
      }
    )

    const body = JSON.parse(mocks.httpFetch.mock.calls[0][1].body)
    expect(body.video_list[0].keep_original_sound).toBe('no')
    expect(body.mode).toBe('pro')
  })

  it('rejects a local data url instead of sending it to Kling', async () => {
    await expect(
      generateVideoKlingOmni(
        model,
        provider,
        'remove subject',
        {},
        [subjectRef],
        context,
        {
          dataUrl: 'data:video/mp4;base64,BBBB',
          mime: 'video/mp4'
        }
      )
    ).rejects.toThrow('公网视频 URL')
    expect(mocks.httpFetch).not.toHaveBeenCalled()
  })
})

describe('Kling Image 4.0', () => {
  const imageModel: ModelDef = {
    id: 'kling-image-4-0',
    name: 'Kling Image 4.0',
    capability: 'image.t2i',
    remoteModel: 'kling-image-4.0',
    adapter: 'kling-image',
    params: []
  }

  it('builds contents and settings for reference images', () => {
    const body = buildKlingImageBody(
      'draw @image_1',
      { n: 3, resolution: '4K', aspect_ratio: '16:9' },
      [subjectRef]
    )
    expect(body).toEqual({
      contents: [
        { type: 'prompt', text: 'draw @image_1' },
        { type: 'refer_image', url: 'AAAA', id: 'image_1' }
      ],
      settings: {
        result_type: 'single',
        n: 3,
        resolution: '4k',
        aspect_ratio: '16:9'
      }
    })
  })

  it('submits, polls /tasks and downloads images', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(
        jsonResponse({ code: 0, data: { id: 'image-task-1' } })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          code: 0,
          data: [
            {
              id: 'image-task-1',
              status: 'succeeded',
              outputs: [
                { type: 'image', url: 'https://cdn.example.com/1.png' },
                { type: 'image', url: 'https://cdn.example.com/2.png' }
              ]
            }
          ]
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2]), {
          status: 200,
          headers: { 'content-type': 'image/png' }
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([3, 4]), {
          status: 200,
          headers: { 'content-type': 'image/png' }
        })
      )

    const outputs = await generateImageKling(
      imageModel,
      provider,
      'draw',
      { n: 1, resolution: '2k', aspect_ratio: '1:1' },
      [],
      context
    )

    expect(outputs).toHaveLength(2)
    expect(outputs[0]?.mime).toBe('image/png')
    expect(mocks.httpFetch.mock.calls[0]?.[0]).toBe(
      'https://kling.example.com/image-generation/kling-4.0'
    )
    expect(mocks.httpFetch.mock.calls[1]?.[0]).toBe(
      'https://kling.example.com/tasks?task_ids=image-task-1'
    )
  })
})

describe('Kling 2.6', () => {
  it('adds legacy sound switch on top of the 2.x body', () => {
    const body = buildKlingBody(
      {
        id: 'kling-v2-6',
        name: 'Kling 2.6',
        capability: 'video.t2v',
        remoteModel: 'kling-v2-6',
        params: []
      },
      'prompt',
      {
        mode: 'pro',
        duration: 5,
        ratio: '16:9',
        cfg_scale: 0.5,
        generate_audio: true
      },
      []
    )

    expect(body).toMatchObject({
      model_name: 'kling-v2-6',
      mode: 'pro',
      duration: '5',
      aspect_ratio: '16:9',
      sound: 'on'
    })
  })
})
