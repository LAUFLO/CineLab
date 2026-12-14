import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  net: { fetch: vi.fn() }
}))

import { net } from 'electron'
import {
  CNB_RELEASE_BASE,
  COMPONENTS,
  GITHUB_RELEASE_BASE,
  fetchManifest,
  mirrorUrls
} from '../manifest'
import { MODEL_FILES } from '../installer'

const fetchMock = vi.mocked(net.fetch)

function manifestPayload(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    version: 2,
    kind: 'vision-models',
    platform: 'portable',
    size: 10,
    expandedSize: 10,
    sha256: 'a'.repeat(64),
    urls: [`${GITHUB_RELEASE_BASE}/vision-components-v1/vision-models-v2.zip`],
    files: 3,
    ...overrides
  }
}

function manifestResponse(overrides: Record<string, unknown> = {}): Response {
  return {
    ok: true,
    status: 200,
    json: async () => manifestPayload(overrides)
  } as unknown as Response
}

beforeEach(() => {
  fetchMock.mockReset()
})

describe('fetchManifest 双源', () => {
  it('接受 portable 清单', async () => {
    fetchMock.mockResolvedValue(manifestResponse())

    const result = await fetchManifest(COMPONENTS['vision-models'])

    expect(result.version).toBe(2)
    expect(result.platform).toBe('portable')
  })

  it('接受当前平台的清单', async () => {
    fetchMock.mockResolvedValue(
      manifestResponse({ platform: `${process.platform}-${process.arch}` })
    )

    const result = await fetchManifest(COMPONENTS['vision-models'])

    expect(result.version).toBe(2)
  })

  it('CNB 清单命中时下载地址优先 CNB', async () => {
    fetchMock.mockResolvedValue(manifestResponse())

    const result = await fetchManifest(COMPONENTS['vision-models'])

    expect(result.urls[0]).toBe(
      `${CNB_RELEASE_BASE}/vision-components-v1/vision-models-v2.zip`
    )
    expect(result.urls[1]).toContain('github.com')
  })

  it('CNB 失败时回落 GitHub，下载地址优先 GitHub', async () => {
    fetchMock
      .mockRejectedValueOnce(new Error('cnb blocked'))
      .mockResolvedValueOnce(manifestResponse())

    const result = await fetchManifest(COMPONENTS['vision-models'])

    expect(result.urls[0]).toContain('github.com')
    expect(result.urls[1]).toContain('cnb.cool')
  })

  it('两源都失败时回落内置地址并补齐 CNB 镜像', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))

    const result = await fetchManifest(COMPONENTS['vision-models'])

    expect(result.sha256).toBe(COMPONENTS['vision-models'].fallback.sha256)
    expect(result.urls[0]).toContain('cnb.cool')
    expect(result.urls.some((url) => url.includes('github.com'))).toBe(true)
  })

  it('平台不符时回退内置清单', async () => {
    const otherPlatform =
      process.platform === 'win32' ? 'darwin-arm64' : 'win32-x64'
    fetchMock.mockResolvedValue(manifestResponse({ platform: otherPlatform }))

    const result = await fetchManifest(COMPONENTS['vision-models'])

    expect(result.sha256).toBe(COMPONENTS['vision-models'].fallback.sha256)
  })
})

describe('mirrorUrls', () => {
  const github =
    'https://github.com/LAUFLO/CineLab/releases/download/depth-components-v1/depth-runtime-win32-x64-v1.zip'

  it('GitHub Release 地址默认生成 CNB 优先对', () => {
    expect(mirrorUrls([github])).toEqual([
      'https://cnb.cool/LAUFLO/CineLab/-/releases/download/depth-components-v1/depth-runtime-win32-x64-v1.zip',
      github
    ])
  })

  it('preferred 为 github 时保持 GitHub 优先', () => {
    expect(mirrorUrls([github], 'github')).toEqual([
      github,
      'https://cnb.cool/LAUFLO/CineLab/-/releases/download/depth-components-v1/depth-runtime-win32-x64-v1.zip'
    ])
  })

  it('第三方地址原样保留', () => {
    const urls = [
      'https://huggingface.co/x/y.bin',
      'https://hf-mirror.com/x/y.bin',
      'https://dl.fbaipublicfiles.com/demucs/a.th',
      'https://github.com/ggml-org/whisper.cpp/releases/download/v1.7.6/whisper-bin-x64.zip'
    ]
    expect(mirrorUrls(urls)).toEqual(urls)
  })

  it('重复地址去重', () => {
    expect(mirrorUrls([github, github])).toEqual([
      'https://cnb.cool/LAUFLO/CineLab/-/releases/download/depth-components-v1/depth-runtime-win32-x64-v1.zip',
      github
    ])
  })
})

describe('组件定义', () => {
  it('stem 模型保持钉死的哈希与单文件结构', () => {
    const component = COMPONENTS['stem-model']
    expect(component.directory).toBe('stem-model')
    expect(
      (component.manifestUrls ?? []).some((target) =>
        target.url.includes('stem-model')
      )
    ).toBe(true)
    expect(component.fallback.size).toBe(84_141_911)
    expect(component.fallback.sha256).toBe(
      '8726e21a993978c7ba086d3872e7608d7d5bfca646ca4aca459ffda844faa8b4'
    )
    expect(component.fallback.urls.length).toBeGreaterThanOrEqual(2)
    expect(MODEL_FILES['stem-model']).toBe('htdemucs.th')
  })

  it('所有组件都有 CNB 与 GitHub 两个清单地址', () => {
    for (const definition of Object.values(COMPONENTS)) {
      const targets = definition.manifestUrls ?? []
      expect(targets.length).toBeGreaterThanOrEqual(2)
      expect(targets[0].url).toContain('cnb.cool')
      expect(targets[1].url).toContain('github.com')
    }
  })
})
