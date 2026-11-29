import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServer, type Server } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mocks = vi.hoisted(() => ({
  getCloudStorageConfig: vi.fn(),
  listCloudUploads: vi.fn().mockResolvedValue([]),
  removeCloudUploadRecord: vi.fn().mockResolvedValue(undefined),
  setCloudUploadRecords: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('../store', () => ({
  getCloudStorageConfig: mocks.getCloudStorageConfig,
  recordCloudUpload: vi.fn().mockResolvedValue(undefined),
  listCloudUploads: mocks.listCloudUploads,
  removeCloudUploadRecord: mocks.removeCloudUploadRecord,
  setCloudUploadRecords: mocks.setCloudUploadRecords,
  clearCloudUploadRecords: vi.fn().mockResolvedValue(undefined)
}))

import {
  clearCloudUploads,
  cleanupStaleCloudUploads,
  releaseCloudUpload,
  retainCloudUpload,
  testCloudStorage,
  uploadToCloudStorage
} from '../s3'

let dir = ''
let file = ''
let server: Server
let baseUrl = ''
let getStatus = 200
const received: Array<{ method: string; url: string; body: Buffer }> = []

function config(overrides: Record<string, unknown> = {}) {
  return {
    enabled: true,
    endpoint: baseUrl,
    region: 'us-east-1',
    bucket: 'test-bucket',
    accessKeyId: 'AKIA',
    secretAccessKey: 'SECRET',
    pathPrefix: 'cinelab',
    presignExpiry: 3600,
    forcePathStyle: true,
    ...overrides
  }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cinelab-s3-'))
  file = join(dir, 'sample.mp4')
  await writeFile(file, Buffer.from(`cinelab-${Math.random()}`))
  received.length = 0
  getStatus = 200

  server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      received.push({
        method: request.method ?? '',
        url: request.url ?? '',
        body: Buffer.concat(chunks)
      })
      if (request.method === 'GET' && getStatus !== 200) {
        response.statusCode = getStatus
        response.end('fail')
        return
      }
      response.statusCode = 200
      response.end('ok')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  baseUrl = `http://127.0.0.1:${port}`
  mocks.getCloudStorageConfig.mockResolvedValue(config())
  mocks.listCloudUploads.mockResolvedValue([])
  mocks.setCloudUploadRecords.mockClear()
  mocks.removeCloudUploadRecord.mockClear()
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await rm(dir, { recursive: true, force: true })
})

describe('uploadToCloudStorage', () => {
  it('streams a signed path-style PUT and reports progress', async () => {
    const progress: number[] = []
    const result = await uploadToCloudStorage(file, undefined, (value) =>
      progress.push(value)
    )

    expect(result.key).toMatch(/^cinelab\/[a-f0-9]{64}\.mp4$/)
    expect(result.url).toContain('X-Amz-Signature=')
    expect(result.cached).toBe(false)
    expect(progress.at(-1)).toBe(1)

    expect(received).toHaveLength(1)
    expect(received[0].method).toBe('PUT')
    expect(received[0].url).toBe(`/test-bucket/${result.key}`)
    expect(received[0].body.length).toBeGreaterThan(0)
  })

  it('reuses the cached URL for the same file', async () => {
    const first = await uploadToCloudStorage(file)
    const second = await uploadToCloudStorage(file)

    expect(second.cached).toBe(true)
    expect(second.url).toBe(first.url)
    expect(received.filter((item) => item.method === 'PUT')).toHaveLength(1)
  })

  it('uses the public base URL when configured', async () => {
    mocks.getCloudStorageConfig.mockResolvedValue(
      config({ publicBaseUrl: 'https://cdn.example.com/assets' })
    )

    const result = await uploadToCloudStorage(file)

    expect(result.url).toBe(`https://cdn.example.com/assets/${result.key}`)
    expect(result.expiresAt).toBeUndefined()
  })

  it('rejects when cloud storage is not configured', async () => {
    mocks.getCloudStorageConfig.mockResolvedValue(null)

    await expect(uploadToCloudStorage(file)).rejects.toThrow('云端存储未启用')
    expect(received).toHaveLength(0)
  })
})

describe('cloud upload lifecycle', () => {
  it('deletes the object only after the last reference is released', async () => {
    const uploaded = await uploadToCloudStorage(file)
    retainCloudUpload(uploaded.key)
    retainCloudUpload(uploaded.key)

    await releaseCloudUpload(uploaded.key)
    expect(received.filter((item) => item.method === 'DELETE')).toHaveLength(0)

    await releaseCloudUpload(uploaded.key)
    expect(received.filter((item) => item.method === 'DELETE')).toHaveLength(1)
    expect(received.at(-1)?.url).toBe(`/test-bucket/${uploaded.key}`)
    expect(mocks.removeCloudUploadRecord).toHaveBeenCalledWith(uploaded.key)
  })

  it('clears the URL cache after release so the file uploads again', async () => {
    const first = await uploadToCloudStorage(file)
    retainCloudUpload(first.key)
    await releaseCloudUpload(first.key)

    const second = await uploadToCloudStorage(file)

    expect(second.cached).toBe(false)
    expect(received.filter((item) => item.method === 'PUT')).toHaveLength(2)
  })

  it('skips active uploads when clearing manually', async () => {
    const uploads = [
      { key: 'active.mp4', size: 10, uploadedAt: Date.now() },
      { key: 'idle.mp4', size: 20, uploadedAt: Date.now() }
    ]
    mocks.listCloudUploads.mockResolvedValue(uploads)
    retainCloudUpload('active.mp4')

    const result = await clearCloudUploads()

    expect(result).toEqual({ deleted: 1, failed: 0, skipped: 1 })
    expect(mocks.setCloudUploadRecords).toHaveBeenCalledWith([uploads[0]])
    await releaseCloudUpload('active.mp4')
  })

  it('cleans uploads older than the threshold on startup', async () => {
    const now = Date.now()
    mocks.listCloudUploads.mockResolvedValue([
      { key: 'old.mp4', size: 10, uploadedAt: now - 48 * 60 * 60 * 1000 },
      { key: 'fresh.mp4', size: 20, uploadedAt: now - 60 * 60 * 1000 }
    ])

    const result = await cleanupStaleCloudUploads(24 * 60 * 60 * 1000)

    expect(result).toEqual({ deleted: 1, failed: 0, skipped: 0 })
    expect(mocks.setCloudUploadRecords).toHaveBeenCalledWith([
      expect.objectContaining({ key: 'fresh.mp4' })
    ])
  })
})

describe('testCloudStorage', () => {
  it('performs PUT, GET and DELETE', async () => {
    const result = await testCloudStorage()

    expect(result.ok).toBe(true)
    expect(result.message).toContain('预签名读取成功')
    expect(received.map((item) => item.method)).toEqual([
      'PUT',
      'GET',
      'DELETE'
    ])
  })

  it('reports a read failure', async () => {
    getStatus = 403

    const result = await testCloudStorage()

    expect(result.ok).toBe(false)
    expect(result.message).toContain('403')
  })
})
