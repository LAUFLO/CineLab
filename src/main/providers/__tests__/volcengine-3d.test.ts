import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'

const mocks = vi.hoisted(() => ({
  httpFetch: vi.fn(),
  sleep: vi.fn(),
  imageSize: { width: 1024, height: 1024 },
  upload: vi.fn(),
  retain: vi.fn(),
  release: vi.fn()
}))

vi.mock('electron', () => ({
  nativeImage: { createFromBuffer: () => ({ getSize: () => mocks.imageSize }) }
}))
vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))
vi.mock('../retry', () => ({ sleep: mocks.sleep }))
vi.mock('../../storage/s3', () => ({
  uploadDataUrlToCloudStorage: mocks.upload,
  retainCloudUpload: mocks.retain,
  releaseCloudUpload: mocks.release
}))

import { generate3dArk } from '../volcengine-3d'

function crc32(data: Buffer): number {
  const table: number[] = []
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  let crc = 0xffffffff
  for (const byte of data) crc = table[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function makeStoredZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const chunks: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8')
    const data = entry.data
    const checksum = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 8)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    chunks.push(local, nameBuf, data)
    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt32LE(checksum, 16)
    cd.writeUInt32LE(data.length, 20)
    cd.writeUInt32LE(data.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt32LE(offset, 42)
    central.push(cd, nameBuf)
    offset += local.length + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...chunks, centralBuf, eocd])
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function bytesResponse(bytes: Buffer): Response {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { 'content-type': 'application/zip' }
  })
}


const provider = { baseUrl: 'https://ark.example.com/api/v3', apiKey: 'sk-test' }
const context = { signal: new AbortController().signal, onProgress: vi.fn() }
const ref = { dataUrl: 'data:image/png;base64,AAAA', role: 'reference' }

const seedModel: ModelDef = {
  id: 'doubao-seed3d-2-0',
  name: 'Seed3D 2.0',
  capability: 'model3d.generate',
  remoteModel: 'doubao-seed3d-2-0-260328',
  adapter: 'volcengine-3d',
  params: []
}
const hyperModel: ModelDef = {
  id: 'hyper3d-gen2',
  name: 'Hyper3D Gen2',
  capability: 'model3d.generate',
  remoteModel: 'hyper3d-gen2-260112',
  adapter: 'volcengine-3d',
  params: []
}
const hitemModel: ModelDef = {
  id: 'hitem3d-2-0',
  name: 'Hitem3D 2.0',
  capability: 'model3d.generate',
  remoteModel: 'hitem3d-2-0-251223',
  adapter: 'volcengine-3d',
  params: []
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
  mocks.upload.mockReset()
  mocks.retain.mockReset()
  mocks.release.mockReset()
  mocks.sleep.mockResolvedValue(undefined)
  mocks.imageSize = { width: 1024, height: 1024 }
})

describe('generate3dArk', () => {
  it('Seed3D 图生3D 提交参数串并解压 GLB', async () => {
    const glb = Buffer.from('glb-bytes')
    const zip = makeStoredZip([{ name: 'model.glb', data: glb }])
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ id: 'task-1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-1',
          status: 'succeeded',
          content: { file_url: 'https://cdn.example.com/model.zip' }
        })
      )
      .mockResolvedValueOnce(bytesResponse(zip))

    const result = await generate3dArk(seedModel, provider, '', { subdivisionlevel: 'low', fileformat: 'glb' }, [ref], context)

    const [url, init] = mocks.httpFetch.mock.calls[0]!
    expect(url).toBe('https://ark.example.com/api/v3/contents/generations/tasks')
    const body = JSON.parse(init.body)
    expect(body.model).toBe('doubao-seed3d-2-0-260328')
    expect(body.content[0]).toEqual({
      type: 'text',
      text: '--subdivisionlevel low --fileformat glb'
    })
    expect(body.content[1].image_url.url).toBe(ref.dataUrl)
    expect(result).toHaveLength(1)
    expect(result[0]!.filename).toBe('model.glb')
    expect(result[0]!.mime).toBe('model/gltf-binary')
    expect(result[0]!.data.equals(glb)).toBe(true)
  })

  it('Seed3D 本地预检拦截不合规宽高比且不提交', async () => {
    mocks.imageSize = { width: 200, height: 200 }
    await expect(
      generate3dArk(seedModel, provider, '', {}, [ref], context)
    ).rejects.toMatchObject({ code: 'provider.modelPrecheckFailed' })
    expect(mocks.httpFetch).not.toHaveBeenCalled()
  })

  it('Hyper3D 文生3D 把提示词与参数合并为一条文本', async () => {
    const obj = Buffer.from('obj-bytes')
    const zip = makeStoredZip([{ name: 'mesh/result.obj', data: obj }])
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ id: 'task-2' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-2',
          status: 'succeeded',
          content: { file_url: 'https://cdn.example.com/model.zip' }
        })
      )
      .mockResolvedValueOnce(bytesResponse(zip))

    const result = await generate3dArk(
      hyperModel,
      provider,
      'a stone knight statue',
      { fileformat: 'obj', material: 'PBR' },
      [],
      context
    )
    const [, init] = mocks.httpFetch.mock.calls[0]!
    const body = JSON.parse(init.body)
    expect(body.model).toBe('hyper3d-gen2-260112')
    expect(body.content).toHaveLength(1)
    expect(body.content[0].text).toContain('a stone knight statue')
    expect(body.content[0].text).toContain('--fileformat obj')
    expect(body.content[0].text).toContain('--material PBR')
    expect(result[0]!.filename).toBe('result.obj')
    expect(result[0]!.mime).toBe('model/obj')
  })

  it('Hitem3D 多视图按 front/back 位图上传并释放全部引用', async () => {
    const glb = Buffer.from('glb')
    const zip = makeStoredZip([{ name: 'model.glb', data: glb }])
    mocks.upload
      .mockResolvedValueOnce({ url: 'https://tos.example.com/front.png', key: 'k-front', cached: false })
      .mockResolvedValueOnce({ url: 'https://tos.example.com/back.png', key: 'k-back', cached: false })
    mocks.release.mockResolvedValue(undefined)
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ id: 'task-4' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-4',
          status: 'succeeded',
          content: { file_url: 'https://cdn.example.com/model.zip' }
        })
      )
      .mockResolvedValueOnce(bytesResponse(zip))

    await generate3dArk(
      hitemModel,
      provider,
      '',
      { ff: '2' },
      [
        { ...ref, viewRole: 'front' },
        { ...ref, viewRole: 'back' }
      ],
      context
    )

    const [, init] = mocks.httpFetch.mock.calls[0]!
    const body = JSON.parse(init.body)
    expect(body.content[0].text).toContain('--multi_images_bit 1100')
    expect(body.content).toHaveLength(3)
    expect(body.content[1].image_url.url).toBe('https://tos.example.com/front.png')
    expect(body.content[2].image_url.url).toBe('https://tos.example.com/back.png')
    expect(mocks.release).toHaveBeenCalledWith('k-front')
    expect(mocks.release).toHaveBeenCalledWith('k-back')
  })

  it('Hitem3D 多视图不本地拦截重复/顶部/超量参考图，全部上传并提交', async () => {
    const glb = Buffer.from('glb')
    const zip = makeStoredZip([{ name: 'model.glb', data: glb }])
    let uploadIndex = 0
    mocks.upload.mockImplementation(async () => {
      uploadIndex += 1
      return {
        url: 'https://tos.example.com/u' + uploadIndex + '.png',
        key: 'k-' + uploadIndex,
        cached: false
      }
    })
    mocks.release.mockResolvedValue(undefined)
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ id: 'task-many' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-many',
          status: 'succeeded',
          content: { file_url: 'https://cdn.example.com/model.zip' }
        })
      )
      .mockResolvedValueOnce(bytesResponse(zip))

    const refs = [
      { ...ref, viewRole: 'front' as const },
      { ...ref, viewRole: 'front' as const },
      { ...ref, viewRole: 'top' as const },
      { ...ref, viewRole: 'back' as const },
      { ...ref, viewRole: 'left' as const }
    ]
    await generate3dArk(hitemModel, provider, '', { ff: '2' }, refs, context)

    const [, init] = mocks.httpFetch.mock.calls[0]!
    const body = JSON.parse(init.body)
    expect(body.content).toHaveLength(6)
    expect(body.content[1].image_url.url).toBe('https://tos.example.com/u1.png')
    expect(body.content[2].image_url.url).toBe('https://tos.example.com/u2.png')
    expect(body.content[3].image_url.url).toBe('https://tos.example.com/u3.png')
    expect(body.content[5].image_url.url).toBe('https://tos.example.com/u5.png')
    expect(mocks.upload).toHaveBeenCalledTimes(5)
  })

  it('Hitem3D 自动上传参考图为公网 URL 并释放引用', async () => {
    const glb = Buffer.from('glb')
    const zip = makeStoredZip([{ name: 'model.glb', data: glb }])
    mocks.upload.mockResolvedValueOnce({
      url: 'https://tos.example.com/ref.png',
      key: 'ref-key',
      cached: false
    })
    mocks.release.mockResolvedValueOnce(undefined)
    mocks.httpFetch
      .mockResolvedValueOnce(jsonResponse({ id: 'task-3' }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'task-3',
          status: 'succeeded',
          content: { file_url: 'https://cdn.example.com/model.zip' }
        })
      )
      .mockResolvedValueOnce(bytesResponse(zip))

    await generate3dArk(hitemModel, provider, '', { ff: '2', resolution: '1536' }, [ref], context)

    expect(mocks.upload).toHaveBeenCalledWith(ref.dataUrl)
    expect(mocks.retain).toHaveBeenCalledWith('ref-key')
    const [, init] = mocks.httpFetch.mock.calls[0]!
    const body = JSON.parse(init.body)
    expect(body.model).toBe('hitem3d-2-0-251223')
    expect(body.content[0].text).toBe('--ff 2 --resolution 1536 --request_type 3')
    expect(body.content[1].image_url.url).toBe('https://tos.example.com/ref.png')
    expect(mocks.release).toHaveBeenCalledWith('ref-key')
  })
})
