import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import {
  createReplayFetch,
  type ReplayFixture
} from './helpers/replay'

const mocks = vi.hoisted(() => ({ httpFetch: vi.fn() }))

vi.mock('../http', () => ({ httpFetch: mocks.httpFetch }))

import { generateImage } from '../openai-compat'
import { generateVideoHttpTemplate } from '../http-template'
import { generateImageFirefly } from '../firefly'
import { clearTokenCache } from '../../auth/token-cache'

function loadFixture(name: string): ReplayFixture {
  const file = join(
    process.cwd(),
    'src/main/providers/__tests__/fixtures',
    name
  )
  return JSON.parse(readFileSync(file, 'utf8')) as ReplayFixture
}

function context() {
  return {
    signal: new AbortController().signal,
    onProgress: vi.fn()
  }
}

beforeEach(() => {
  mocks.httpFetch.mockReset()
  clearTokenCache()
})

describe('provider replay fixtures', () => {
  it('replays openai-compat image generation', async () => {
    const fixture = loadFixture('openai-compat.image.sync.json')
    const replay = createReplayFetch(fixture)
    mocks.httpFetch.mockImplementation(replay.httpFetch)
    const model: ModelDef = {
      id: 'img',
      name: 'Image',
      capability: 'image.t2i',
      remoteModel: 'gpt-image-x',
      adapter: 'openai-compat',
      params: []
    }
    const outputs = await generateImage(
      model,
      { baseUrl: 'https://api.example.com/v1', apiKey: 'test-key' },
      'a cat',
      { n: 1 },
      [],
      context()
    )
    replay.assertAllConsumed()
    expect(outputs).toHaveLength(1)
    expect(outputs[0]?.mime).toBe('image/png')
    expect(outputs[0]?.data.equals(Buffer.from('hello'))).toBe(true)
  })

  it('replays http-template sync generation', async () => {
    const fixture = loadFixture('http-template.sync.json')
    const replay = createReplayFetch(fixture)
    mocks.httpFetch.mockImplementation(replay.httpFetch)
    const model: ModelDef = {
      id: 'tpl',
      name: 'Template',
      capability: 'image.t2i',
      remoteModel: 'tpl-model',
      adapter: 'http-template',
      params: [],
      template: {
        auth: { header: 'Authorization', prefix: 'Bearer ' },
        sync: true,
        submit: {
          path: '/generate',
          body: { prompt: '{{prompt}}' }
        },
        poll: {
          path: '',
          taskIdPath: 'id',
          resultPath: 'data[0].url'
        }
      }
    }
    const outputs = await generateVideoHttpTemplate(
      model,
      { baseUrl: 'https://template.example.com/v1', apiKey: 'template-key' },
      'a cat',
      {},
      [],
      undefined,
      undefined,
      context(),
      undefined,
      { uuid: 'run-1', defaultMime: 'image/png' }
    )
    replay.assertAllConsumed()
    expect(outputs).toHaveLength(1)
    expect(outputs[0]?.data.equals(Buffer.from('hello'))).toBe(true)
  })

  it('replays Firefly token exchange and image generation', async () => {
    const fixture = loadFixture('firefly.image.exchange.json')
    const replay = createReplayFetch(fixture)
    mocks.httpFetch.mockImplementation(replay.httpFetch)
    const model: ModelDef = {
      id: 'firefly-image-5',
      name: 'Firefly Image 5',
      capability: 'image.t2i',
      remoteModel: 'firefly_image',
      adapter: 'firefly-image',
      params: []
    }
    const outputs = await generateImageFirefly(
      model,
      {
        baseUrl: 'https://firefly-api.adobe.io',
        apiKey: 'client-id',
        secretKey: 'client-secret'
      },
      'a cat',
      { width: 1024, height: 1024, n: 1 },
      context()
    )
    replay.assertAllConsumed()
    expect(outputs).toHaveLength(1)
    expect(outputs[0]?.mime).toBe('image/png')
    expect(outputs[0]?.data.equals(Buffer.from('hello'))).toBe(true)
  })
})
