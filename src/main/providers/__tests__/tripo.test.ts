import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'

const mocks = vi.hoisted(() => ({
  httpFetch: vi.fn(),
  sleep: vi.fn(),
  upload: vi.fn(),
  uploadModel: vi.fn(),
  retain: vi.fn(),
  release: vi.fn()
}))

vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))
vi.mock('../retry', () => ({ sleep: mocks.sleep }))
vi.mock('../../storage/s3', () => ({
  uploadDataUrlToCloudStorage: mocks.upload,
  uploadToCloudStorage: mocks.uploadModel,
  retainCloudUpload: mocks.retain,
  releaseCloudUpload: mocks.release
}))

import { generateTripo3d, retextureTripo3d } from '../tripo'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const provider = { baseUrl: 'https://openapi.example.com/v3', apiKey: 'tsk-test' }
const context = { signal: new AbortController().signal, onProgress: vi.fn() }
const ref = { dataUrl: 'data:image/png;base64,AAAA', role: 'reference' }
const model: ModelDef = {
  id: 'tripo-h3-5',
  name: 'Tripo H3.5',
  capability: 'model3d.generate',
  remoteModel: 'v3.5-20261108',
  adapter: 'tripo-3d',
  params: []
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
  mocks.upload.mockReset()
  mocks.uploadModel.mockReset()
  mocks.retain.mockReset()
  mocks.release.mockReset()
  mocks.sleep.mockResolvedValue(undefined)
})

describe('generateTripo3d', () => {
  it('文生3D：提交 text-to-model 并轮询下载', async () => {
    const bytes = Buffer.from('tripo-glb')
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { task_id: 'tid-1' } }))
      .mockResolvedValueOnce(
        jsonResponse({ code: 0, data: { task_id: 'tid-1', status: 'running', progress: 40 } })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          code: 0,
          data: { task_id: 'tid-1', status: 'success', output: { model_url: 'https://cdn.example.com/model.glb' } }
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array(bytes), { status: 200 }))

    const result = await generateTripo3d(model, provider, 'a red lantern', { texture: true, pbr: true, texture_quality: 'detailed' }, [], context)

    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://openapi.example.com/v3/generation/text-to-model')
    const body = JSON.parse(init.body)
    expect(body.prompt).toBe('a red lantern')
    expect(body.model).toBe('v3.5-20261108')
    expect(body.texture).toBe(true)
    expect(body.pbr).toBe(true)
    expect(body.texture_quality).toBe('detailed')
    expect(mocks.httpFetch.mock.calls[2]![0]).toBe('https://openapi.example.com/v3/tasks/tid-1')
    expect(result[0]!.filename).toBe('model.glb')
    expect(result[0]!.mime).toBe('model/gltf-binary')
    expect(result[0]!.data.equals(bytes)).toBe(true)
  })

  it('图生3D：先把参考图转公网 URL 作为 input，并在结束后释放', async () => {
    mocks.upload.mockResolvedValueOnce({ url: 'https://tos.example.com/ref.png', key: 'tripo-key', cached: false })
    mocks.release.mockResolvedValueOnce(undefined)
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { task_id: 'tid-2' } }))
      .mockResolvedValueOnce(
        jsonResponse({
          code: 0,
          data: { task_id: 'tid-2', status: 'success', output: { model_url: 'https://cdn.example.com/m.glb' } }
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array(Buffer.from('x')), { status: 200 }))

    await generateTripo3d(model, provider, '', {}, [ref], context)

    expect(mocks.upload).toHaveBeenCalledWith(ref.dataUrl)
    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://openapi.example.com/v3/generation/image-to-model')
    const body = JSON.parse(init.body)
    expect(body.input).toBe('https://tos.example.com/ref.png')
    expect(mocks.release).toHaveBeenCalledWith('tripo-key')
  })

  it('多视图：上传各视角并提交 multiview-to-model', async () => {
    mocks.upload
      .mockResolvedValueOnce({ url: 'https://tos.example.com/front.png', key: 'k1', cached: false })
      .mockResolvedValueOnce({ url: 'https://tos.example.com/back.png', key: 'k2', cached: false })
    mocks.release.mockResolvedValue(undefined)
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { task_id: 'tid-mv' } }))
      .mockResolvedValueOnce(
        jsonResponse({
          code: 0,
          data: { task_id: 'tid-mv', status: 'success', output: { model_url: 'https://cdn.example.com/m.glb' } }
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array(Buffer.from('g')), { status: 200 }))

    await generateTripo3d(
      model,
      provider,
      '',
      {},
      [
        { ...ref, viewRole: 'front' },
        { ...ref, viewRole: 'back' }
      ],
      context
    )

    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://openapi.example.com/v3/generation/multiview-to-model')
    const body = JSON.parse(init.body)
    expect(body.inputs).toEqual([
      { front: 'https://tos.example.com/front.png' },
      { back: 'https://tos.example.com/back.png' }
    ])
    expect(mocks.release).toHaveBeenCalledWith('k1')
    expect(mocks.release).toHaveBeenCalledWith('k2')
  })

  it('重贴图：上传现有模型文件并调用 /models/texture', async () => {
    mocks.uploadModel.mockResolvedValueOnce({ url: 'https://tos.example.com/model.glb', key: 'mk', cached: false })
    mocks.release.mockResolvedValue(undefined)
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { task_id: 'tid-tx' } }))
      .mockResolvedValueOnce(
        jsonResponse({
          code: 0,
          data: { task_id: 'tid-tx', status: 'success', output: { model_url: 'https://cdn.example.com/m2.glb' } }
        })
      )
      .mockResolvedValueOnce(new Response(new Uint8Array(Buffer.from('m')), { status: 200 }))

    const result = await retextureTripo3d(
      model,
      provider,
      'worn leather',
      {},
      'D:/proj/assets/model/a.glb',
      context
    )

    expect(mocks.uploadModel).toHaveBeenCalledWith('D:/proj/assets/model/a.glb', 'model/gltf-binary')
    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://openapi.example.com/v3/models/texture')
    const body = JSON.parse(init.body)
    expect(body.input).toBe('https://tos.example.com/model.glb')
    expect(body.texture_prompt).toEqual({ text: 'worn leather' })
    expect(body.model).toBe('v3.5-20260815')
    expect(result[0]!.filename).toBe('model.glb')
    expect(mocks.release).toHaveBeenCalledWith('mk')
  })

  it('任务失败时抛出上游错误信息', async () => {
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { task_id: 'tid-3' } }))
      .mockResolvedValueOnce(
        jsonResponse({ code: 0, data: { task_id: 'tid-3', status: 'failed', error_message: 'bad image' } })
      )

    await expect(generateTripo3d(model, provider, 'x', {}, [], context)).rejects.toThrow('bad image')
  })
})
