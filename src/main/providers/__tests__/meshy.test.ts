import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'

const mocks = vi.hoisted(() => ({
  httpFetch: vi.fn(),
  sleep: vi.fn(),
  uploadModel: vi.fn(),
  retain: vi.fn(),
  release: vi.fn()
}))

vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))
vi.mock('../retry', () => ({ sleep: mocks.sleep }))
vi.mock('../../storage/s3', () => ({
  uploadToCloudStorage: mocks.uploadModel,
  retainCloudUpload: mocks.retain,
  releaseCloudUpload: mocks.release
}))

import { generateMeshy3d, retextureMeshy3d } from '../meshy'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const provider = { baseUrl: 'https://api.meshy.example.com', apiKey: 'msk-test' }
const context = { signal: new AbortController().signal, onProgress: vi.fn() }
const ref = { dataUrl: 'data:image/png;base64,AAAA', role: 'reference' }
const model: ModelDef = {
  id: 'meshy-7-5',
  name: 'Meshy 7.5',
  capability: 'model3d.generate',
  remoteModel: 'meshy-7.5',
  adapter: 'meshy-3d',
  params: []
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
  mocks.uploadModel.mockReset()
  mocks.retain.mockReset()
  mocks.release.mockReset()
  mocks.sleep.mockResolvedValue(undefined)
})

describe('generateMeshy3d', () => {
  it('文生3D：提交 text-to-3d 并轮询任务下载 GLB', async () => {
    const bytes = Buffer.from('meshy-glb')
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ result: 'task-1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-1',
          status: 'SUCCEEDED',
          output: { model_urls: { glb: 'https://cdn.example.com/model.glb' } }
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array(bytes), { status: 200 }))

    const result = await generateMeshy3d(model, provider, 'a wooden cart', { should_texture: true, target_format: 'glb' }, [], context)

    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://api.meshy.example.com/openapi/v2/text-to-3d')
    const body = JSON.parse(init.body)
    expect(body.ai_model).toBe('meshy-7.5')
    expect(body.prompt).toBe('a wooden cart')
    expect(body.should_texture).toBe(true)
    expect(body.texture_model).toBe('meshy-7')
    expect(body.target_formats).toEqual(['glb'])
    expect(mocks.httpFetch.mock.calls[1]![0]).toBe('https://api.meshy.example.com/openapi/v2/tasks/task-1')
    expect(result[0]!.filename).toBe('model.glb')
    expect(result[0]!.mime).toBe('model/gltf-binary')
    expect(result[0]!.data.equals(bytes)).toBe(true)
  })

  it('图生3D：image_url 直接使用 data URL', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ result: 'task-2' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-2',
          status: 'SUCCEEDED',
          output: { model_urls: { glb: 'https://cdn.example.com/model.glb' } }
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array(Buffer.from('g')), { status: 200 }))

    await generateMeshy3d(model, provider, '', {}, [ref], context)

    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://api.meshy.example.com/openapi/v2/image-to-3d')
    const body = JSON.parse(init.body)
    expect(body.image_url).toBe(ref.dataUrl)
  })

  it('多图生3D：front 排第一位并提交 multi-image-to-3d', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ result: 'task-mv' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-mv',
          status: 'SUCCEEDED',
          output: { model_urls: { glb: 'https://cdn.example.com/model.glb' } }
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array(Buffer.from('m')), { status: 200 }))
    const multiRefs = [
      { dataUrl: 'data:image/png;base64,LEFT', role: 'reference', viewRole: 'left' },
      { dataUrl: 'data:image/png;base64,FRONT', role: 'reference', viewRole: 'front' },
      { dataUrl: 'data:image/png;base64,TOP', role: 'reference', viewRole: 'top' }
    ]

    await generateMeshy3d(model, provider, '', {}, multiRefs, context)

    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://api.meshy.example.com/openapi/v2/multi-image-to-3d')
    const body = JSON.parse(init.body)
    expect(body.image_urls).toEqual([
      'data:image/png;base64,FRONT',
      'data:image/png;base64,LEFT',
      'data:image/png;base64,TOP'
    ])
  })

  it('重贴图：上传模型 URL 并提交 retexture 与纹理提示词', async () => {
    mocks.uploadModel.mockResolvedValueOnce({ url: 'https://tos.example.com/model.glb', key: 'mk', cached: false })
    mocks.release.mockResolvedValue(undefined)
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ result: 'task-rt' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-rt',
          status: 'SUCCEEDED',
          output: { model_urls: { glb: 'https://cdn.example.com/model.glb' } }
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array(Buffer.from('r')), { status: 200 }))

    const result = await retextureMeshy3d(
      model,
      provider,
      'rusty metal',
      {},
      'D:/proj/assets/model/a.glb',
      context
    )

    expect(mocks.uploadModel).toHaveBeenCalledWith('D:/proj/assets/model/a.glb', 'model/gltf-binary')
    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://api.meshy.example.com/openapi/v2/retexture')
    const body = JSON.parse(init.body)
    expect(body.model_url).toBe('https://tos.example.com/model.glb')
    expect(body.texture_prompt).toBe('rusty metal')
    expect(result[0]!.filename).toBe('model.glb')
    expect(mocks.release).toHaveBeenCalledWith('mk')
  })

  it('重贴图缺少纹理提示词时本地拦截', async () => {
    await expect(
      retextureMeshy3d(model, provider, '  ', {}, 'D:/proj/assets/model/a.glb', context)
    ).rejects.toMatchObject({ code: 'provider.modelPrecheckFailed' })
    expect(mocks.httpFetch).not.toHaveBeenCalled()
  })

  it('任务失败时抛出上游错误信息', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ result: 'task-3' }))
      .mockResolvedValueOnce(
        jsonResponse({ id: 'task-3', status: 'FAILED', error: { message: 'quota exceeded' } })
      )

    await expect(generateMeshy3d(model, provider, 'x', {}, [], context)).rejects.toThrow('quota exceeded')
  })
})
