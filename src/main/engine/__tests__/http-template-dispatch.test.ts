import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveProvider: vi.fn(),
  enqueue: vi.fn(),
  ingestAsset: vi.fn(),
  generateVideoHttpTemplate: vi.fn()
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
vi.mock('../../providers/http-template', () => ({
  generateVideoHttpTemplate: mocks.generateVideoHttpTemplate
}))
vi.mock('../../storage/s3', () => ({
  uploadToCloudStorage: vi.fn(),
  retainCloudUpload: vi.fn(),
  releaseCloudUpload: vi.fn().mockResolvedValue(undefined)
}))
vi.mock('../../media/paths', () => ({
  resolveMediaPath: vi.fn()
}))
vi.mock('../../media/ffmpeg', () => ({
  probeMedia: vi.fn().mockResolvedValue({})
}))
vi.mock('../../providers/retry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../providers/retry')>()
  return {
    ...actual,
    sleep: vi.fn().mockResolvedValue(undefined),
    withRetry: async (
      fn: () => Promise<unknown>,
      signal: AbortSignal,
      onRetry: (attempt: number, delayMs: number, error: unknown) => void
    ) => {
      try {
        return await fn()
      } catch (error) {
        if (signal.aborted) throw error
        onRetry(1, 0, error)
        return fn()
      }
    }
  }
})

import { startGeneration } from '../start-generation'

interface Job {
  run: (
    signal: AbortSignal,
    onProgress: (percent: number, message: string) => void
  ) => Promise<unknown>
}

const template = {
  submit: { path: '/tasks', body: { prompt: '{{prompt}}' } },
  poll: { path: '/tasks/{{taskId}}', taskIdPath: 'id', resultPath: 'url' }
}

function providerWith(models: unknown[]): unknown {
  return {
    id: 'beef',
    name: 'BeefTV',
    baseUrl: 'https://api.beef.tv/v1',
    apiKey: 'key',
    authRequired: true,
    models
  }
}

function captureJob(): () => Job {
  let job: Job | undefined
  mocks.enqueue.mockImplementation((value: Job) => {
    job = value
  })
  return () => {
    if (!job) throw new Error('job was not enqueued')
    return job
  }
}

beforeEach(() => {
  mocks.resolveProvider.mockReset()
  mocks.enqueue.mockReset()
  mocks.ingestAsset.mockReset()
  mocks.generateVideoHttpTemplate.mockReset()
  mocks.ingestAsset.mockImplementation(async ({ kind }: { kind: string }) => ({
    id: `asset-${kind}`,
    path: `assets/${kind}/out`,
    kind
  }))
})

describe('http-template generation dispatch', () => {
  it('dispatches audio models through the template executor', async () => {
    const model = {
      id: 'seed-audio-1-5',
      name: 'Seed Audio 1.5',
      capability: 'audio.tts',
      remoteModel: 'seed-audio-1.5',
      adapter: 'http-template',
      params: [
        {
          key: 'output_format',
          label: 'Format',
          type: 'select',
          options: [{ value: 'mp3', label: 'MP3' }],
          defaultValue: 'mp3'
        },
        {
          key: 'sample_rate',
          label: 'Sample Rate',
          type: 'number',
          defaultValue: 24000
        },
        { key: 'speed', label: 'Speed', type: 'number', defaultValue: 1 },
        { key: 'pitch', label: 'Pitch', type: 'number', defaultValue: 0 },
        { key: 'volume', label: 'Volume', type: 'number', defaultValue: 1 },
        { key: 'instructions', label: 'Instructions', type: 'text' }
      ],
      template
    }
    mocks.resolveProvider.mockResolvedValue(providerWith([model]))
    mocks.generateVideoHttpTemplate.mockResolvedValue([
      { data: Buffer.from('mp3-bytes'), mime: 'audio/mpeg' }
    ])
    const getJob = captureJob()

    const { runId } = await startGeneration('/project', {
      nodeId: 'node-audio',
      modelKey: 'beef/seed-audio-1-5',
      prompt: 'hello',
      params: {
        output_format: 'mp3',
        sample_rate: 44100,
        speed: 1.1,
        pitch: 2,
        volume: 0.8,
        instructions: 'calm'
      }
    })
    await getJob().run(new AbortController().signal, vi.fn())

    expect(mocks.generateVideoHttpTemplate).toHaveBeenCalledTimes(1)
    const call = mocks.generateVideoHttpTemplate.mock.calls[0]
    expect(call[0]).toMatchObject({
      id: 'seed-audio-1-5',
      adapter: 'http-template'
    })
    expect(call[3]).toMatchObject({
      output_format: 'mp3',
      sample_rate: 44100,
      speed: 1.1,
      pitch: 2,
      volume: 0.8,
      instructions: 'calm'
    })
    expect(call[9]).toEqual({ uuid: runId, defaultMime: 'audio/mpeg' })
    expect(mocks.ingestAsset).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'audio', mime: 'audio/mpeg' })
    )
  })

  it('dispatches 3D models with a task uuid stable across retries', async () => {
    const model = {
      id: 'hy-3d-3-6-flash',
      name: 'HY 3D 3.6 Flash',
      capability: 'model3d.generate',
      remoteModel: 'hy-3d-3.6-flash',
      adapter: 'http-template',
      inputs: ['text', 'image'],
      modes: ['text-to-3d', 'image-to-3d'],
      params: [
        {
          key: 'generate_type',
          label: 'Generate Type',
          type: 'select',
          options: [{ value: 'text', label: 'Text' }],
          defaultValue: 'text'
        }
      ],
      template
    }
    mocks.resolveProvider.mockResolvedValue(providerWith([model]))
    let attempts = 0
    mocks.generateVideoHttpTemplate.mockImplementation(async () => {
      attempts += 1
      if (attempts === 1) throw new Error('temporary failure')
      return [
        {
          data: Buffer.from('glb-bytes'),
          mime: 'model/gltf-binary',
          filename: 'chair.glb'
        }
      ]
    })
    const getJob = captureJob()

    const { runId } = await startGeneration('/project', {
      nodeId: 'node-3d',
      modelKey: 'beef/hy-3d-3-6-flash',
      prompt: 'a chair',
      params: { generate_type: 'text' }
    })
    await getJob().run(new AbortController().signal, vi.fn())

    expect(mocks.generateVideoHttpTemplate).toHaveBeenCalledTimes(2)
    const first = mocks.generateVideoHttpTemplate.mock.calls[0]
    const second = mocks.generateVideoHttpTemplate.mock.calls[1]
    expect(first[9]).toEqual({
      uuid: runId,
      defaultMime: 'model/gltf-binary'
    })
    expect(second[9]).toEqual({
      uuid: runId,
      defaultMime: 'model/gltf-binary'
    })
    expect(mocks.ingestAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'model',
        mime: 'model/gltf-binary',
        filename: 'chair.glb'
      })
    )
  })

  it('keeps using the template executor for image models', async () => {
    const model = {
      id: 'custom-image',
      name: 'Custom Image',
      capability: 'image.t2i',
      remoteModel: 'custom-image',
      adapter: 'http-template',
      params: [],
      template
    }
    mocks.resolveProvider.mockResolvedValue(providerWith([model]))
    mocks.generateVideoHttpTemplate.mockResolvedValue([
      { data: Buffer.from('png-bytes'), mime: 'image/png' }
    ])
    const getJob = captureJob()

    const { runId } = await startGeneration('/project', {
      nodeId: 'node-image',
      modelKey: 'beef/custom-image',
      prompt: 'a cat',
      params: {}
    })
    await getJob().run(new AbortController().signal, vi.fn())

    expect(mocks.generateVideoHttpTemplate).toHaveBeenCalledTimes(1)
    const call = mocks.generateVideoHttpTemplate.mock.calls[0]
    expect(call[0]).toMatchObject({
      id: 'custom-image',
      capability: 'image.t2i'
    })
    expect(call[9]).toEqual({ uuid: runId, defaultMime: 'image/png' })
    expect(mocks.ingestAsset).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'image', mime: 'image/png' })
    )
  })
})
