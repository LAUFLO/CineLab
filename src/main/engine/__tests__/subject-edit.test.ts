import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mocks = vi.hoisted(() => ({
  resolveProvider: vi.fn(),
  enqueue: vi.fn(),
  ingestAsset: vi.fn(),
  generateVideoKling: vi.fn(),
  uploadToCloudStorage: vi.fn(),
  retainCloudUpload: vi.fn(),
  releaseCloudUpload: vi.fn().mockResolvedValue(undefined),
  resolveMediaPath: vi.fn()
}))

vi.mock('../../settings/store', () => ({
  resolveProvider: mocks.resolveProvider
}))
vi.mock('../queue', () => ({
  generationQueue: { enqueue: mocks.enqueue }
}))
vi.mock('../../assets/ingest', () => ({
  ingestAsset: mocks.ingestAsset
}))
vi.mock('../../providers/kling', () => ({
  generateVideoKling: mocks.generateVideoKling
}))
vi.mock('../../storage/s3', () => ({
  uploadToCloudStorage: mocks.uploadToCloudStorage,
  retainCloudUpload: mocks.retainCloudUpload,
  releaseCloudUpload: mocks.releaseCloudUpload
}))
vi.mock('../../media/paths', () => ({
  resolveMediaPath: mocks.resolveMediaPath
}))
vi.mock('../../media/ffmpeg', () => ({
  probeMedia: vi.fn().mockResolvedValue({
    width: 1280,
    height: 720,
    duration: 5,
    fps: 30,
    hasAudio: true
  })
}))

import { startGeneration } from '../start-generation'

let dir = ''

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
})

describe('startGeneration subject edit', () => {
  it('uploads the source video and forwards subject marks to the Kling adapter', async () => {
    dir = await mkdtemp(join(tmpdir(), 'cinelab-subject-'))
    const videoPath = join(dir, 'source.mp4')
    await writeFile(videoPath, Buffer.from('video-bytes'))

    mocks.resolveProvider.mockResolvedValue({
      id: 'kling',
      name: 'Kling',
      type: 'kling',
      baseUrl: 'https://kling.example.com',
      apiKey: 'key',
      models: [
        {
          id: 'kling-omni',
          name: 'Kling Omni',
          capability: 'video.t2v',
          remoteModel: 'kling-v3-omni',
          adapter: 'kling-video',
          modes: [{ id: 'video-edit' }],
          operations: ['subject-remove'],
          params: []
        }
      ],
      hasKey: true,
      hasSecret: false,
      createdAt: '',
      updatedAt: ''
    })
    mocks.resolveMediaPath.mockResolvedValue(videoPath)
    mocks.uploadToCloudStorage.mockResolvedValue({
      url: 'https://cdn.example.com/source.mp4',
      key: 'cinelab/source.mp4',
      cached: false
    })
    mocks.generateVideoKling.mockResolvedValue([
      { data: Buffer.from('out'), mime: 'video/mp4' }
    ])
    mocks.ingestAsset.mockResolvedValue({
      id: 'asset-1',
      path: 'assets/out.mp4',
      kind: 'video'
    })

    let job:
      | {
          run: (
            signal: AbortSignal,
            onProgress: (percent: number, message: string) => void
          ) => Promise<unknown>
        }
      | undefined
    mocks.enqueue.mockImplementation((value) => {
      job = value
    })

    await startGeneration('/project', {
      nodeId: 'node-1',
      modelKey: 'kling/kling-omni',
      prompt: '移除主体',
      params: {},
      video: { path: 'source.mp4', role: 'reference' },
      videoOptions: {
        operation: 'subject-remove',
        subjectMarks: [
          {
            id: 'mark-1',
            frameTime: 1,
            rect: { x: 0, y: 0, width: 10, height: 10 },
            imageDataUrl: 'data:image/jpeg;base64,AAAA'
          }
        ]
      },
      op: 'subject-remove'
    })

    expect(job).toBeDefined()
    await job!.run(new AbortController().signal, vi.fn())

    expect(mocks.uploadToCloudStorage).toHaveBeenCalledWith(
      videoPath,
      'video/mp4',
      expect.any(Function)
    )

    const call = mocks.generateVideoKling.mock.calls[0]
    const refs = call[4]
    expect(refs).toContainEqual(
      expect.objectContaining({
        role: 'subject',
        base64: 'AAAA',
        media: 'image'
      })
    )
    expect(call[6]).toEqual(
      expect.objectContaining({
        url: 'https://cdn.example.com/source.mp4',
        mime: 'video/mp4'
      })
    )
    expect(call[7]).toEqual(
      expect.objectContaining({ operation: 'subject-remove' })
    )
    expect(mocks.ingestAsset).toHaveBeenCalled()
    expect(mocks.retainCloudUpload).toHaveBeenCalledWith('cinelab/source.mp4')
    expect(mocks.releaseCloudUpload).toHaveBeenCalledWith('cinelab/source.mp4')
  })

  it('releases the uploaded video when generation fails', async () => {
    dir = await mkdtemp(join(tmpdir(), 'cinelab-subject-'))
    const videoPath = join(dir, 'source.mp4')
    await writeFile(videoPath, Buffer.from('video-bytes'))

    mocks.resolveProvider.mockResolvedValue({
      id: 'kling',
      name: 'Kling',
      type: 'kling',
      baseUrl: 'https://kling.example.com',
      apiKey: 'key',
      models: [
        {
          id: 'kling-omni',
          name: 'Kling Omni',
          capability: 'video.t2v',
          remoteModel: 'kling-v3-omni',
          adapter: 'kling-video',
          modes: [{ id: 'video-edit' }],
          operations: ['subject-remove'],
          params: []
        }
      ],
      hasKey: true,
      hasSecret: false,
      createdAt: '',
      updatedAt: ''
    })
    mocks.resolveMediaPath.mockResolvedValue(videoPath)
    mocks.uploadToCloudStorage.mockResolvedValue({
      url: 'https://cdn.example.com/source.mp4',
      key: 'cinelab/source.mp4',
      cached: false
    })
    mocks.generateVideoKling.mockRejectedValue(new Error('生成失败'))

    let job:
      | {
          run: (
            signal: AbortSignal,
            onProgress: (percent: number, message: string) => void
          ) => Promise<unknown>
        }
      | undefined
    mocks.enqueue.mockImplementation((value) => {
      job = value
    })

    await startGeneration('/project', {
      nodeId: 'node-1',
      modelKey: 'kling/kling-omni',
      prompt: '移除主体',
      params: {},
      video: { path: 'source.mp4', role: 'reference' },
      videoOptions: {
        operation: 'subject-remove',
        subjectMarks: [
          {
            id: 'mark-1',
            frameTime: 1,
            rect: { x: 0, y: 0, width: 10, height: 10 },
            imageDataUrl: 'data:image/jpeg;base64,AAAA'
          }
        ]
      },
      op: 'subject-remove'
    })

    await expect(
      job!.run(new AbortController().signal, vi.fn())
    ).rejects.toThrow('生成失败')
    expect(mocks.releaseCloudUpload).toHaveBeenCalledWith('cinelab/source.mp4')
  })
})
