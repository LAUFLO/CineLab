import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CNB_RELEASES_URL,
  FEEDS,
  GITHUB_RELEASES_URL,
  installerFallback,
  installerFor,
  overrideFeed,
  probeFeed,
  releasesFallback,
  resetFeedCache,
  resolveFeed,
  resolveInstallerFallback
} from '../sources'

const CNB_FEED = FEEDS[0].url
const GITHUB_FEED = FEEDS[1].url

beforeEach(() => {
  resetFeedCache()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('probeFeed', () => {
  it('探测 latest.yml，HEAD 成功即认为可用', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await probeFeed('https://a.test/feed/')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://a.test/feed/latest.yml')
  })

  it('HEAD 被拒时降级为 Range GET', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 405 }))
      .mockResolvedValueOnce(new Response(null, { status: 206 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await probeFeed('https://a.test/feed')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      headers: { Range: 'bytes=0-0' }
    })
  })

  it('请求异常视为不可用', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')))

    expect(await probeFeed('https://a.test/feed')).toBe(false)
  })
})

describe('overrideFeed', () => {
  it('未设置时返回 null', () => {
    expect(overrideFeed({})).toBeNull()
  })

  it('去掉结尾斜杠并记录来源域名', () => {
    expect(
      overrideFeed({ CINELAB_UPDATE_URL: ' https://mirror.test/feed/ ' })
    ).toEqual({ url: 'https://mirror.test/feed', source: 'mirror.test' })
  })
})

describe('resolveFeed', () => {
  it('两源都可用时取先返回的一方', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        if (String(input).startsWith(CNB_RELEASES_URL)) {
          await new Promise((resolve) => setTimeout(resolve, 40))
        }
        return new Response(null, { status: 200 })
      })
    )

    expect(await resolveFeed({})).toEqual(FEEDS[1])
  })

  it('只有 CNB 可用时选 CNB', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        if (String(input).startsWith(GITHUB_RELEASES_URL)) {
          throw new Error('blocked')
        }
        return new Response(null, { status: 200 })
      })
    )

    expect(await resolveFeed({})).toEqual(FEEDS[0])
  })

  it('两源都不可用时返回 null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')))

    expect(await resolveFeed({})).toBeNull()
  })

  it('命中后走缓存，不重复探测', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await resolveFeed({})
    const afterFirst = fetchMock.mock.calls.length
    await resolveFeed({})

    expect(afterFirst).toBeGreaterThan(0)
    expect(fetchMock.mock.calls.length).toBe(afterFirst)
  })

  it('CINELAB_UPDATE_URL 优先于探测', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    expect(
      await resolveFeed({ CINELAB_UPDATE_URL: 'https://x.test/feed' })
    ).toEqual({ url: 'https://x.test/feed', source: 'x.test' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('installerFor', () => {
  it('相对文件名按命中源的目录拼绝对地址', () => {
    expect(
      installerFor(
        { version: '0.8.0', files: [{ url: 'CineLab-0.8.0-x64.exe' }] },
        CNB_FEED
      )
    ).toEqual({
      fileName: 'CineLab-0.8.0-x64.exe',
      url: CNB_FEED + '/CineLab-0.8.0-x64.exe'
    })
  })

  it('绝对地址原样保留', () => {
    const url = 'https://cdn.test/CineLab-0.8.0-x64.exe'
    expect(
      installerFor({ version: '0.8.0', files: [{ url }] }, CNB_FEED)
    ).toEqual({
      fileName: 'CineLab-0.8.0-x64.exe',
      url
    })
  })

  it('缺少文件信息时返回 null', () => {
    expect(installerFor({ version: '0.8.0' }, CNB_FEED)).toBeNull()
    expect(installerFor({ version: '0.8.0', files: [{}] }, CNB_FEED)).toBeNull()
  })
})

describe('fallback 构造', () => {
  it('按当前源给出版本页地址', () => {
    expect(releasesFallback(FEEDS[0])).toEqual({
      kind: 'releases-page',
      url: CNB_RELEASES_URL,
      source: 'cnb'
    })
    expect(releasesFallback(FEEDS[1])).toEqual({
      kind: 'releases-page',
      url: GITHUB_RELEASES_URL,
      source: 'github'
    })
    expect(releasesFallback(null)).toEqual({
      kind: 'releases-page',
      url: CNB_RELEASES_URL,
      source: 'cnb'
    })
  })

  it('安装包兜底保留文件名与来源域名', () => {
    expect(
      installerFallback({ fileName: 'App.exe', url: CNB_FEED + '/App.exe' })
    ).toEqual({
      kind: 'installer',
      url: CNB_FEED + '/App.exe',
      source: 'cnb.cool',
      fileName: 'App.exe'
    })
  })

  it('当前源失败时换另一源取同名文件', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        if (String(input).startsWith(GITHUB_RELEASES_URL)) {
          return new Response(null, { status: 200 })
        }
        throw new Error('blocked')
      })
    )

    const fallback = await resolveInstallerFallback({
      fileName: 'App.exe',
      url: CNB_FEED + '/App.exe'
    })

    expect(fallback).toEqual({
      kind: 'installer',
      url: GITHUB_FEED + '/App.exe',
      source: 'github',
      fileName: 'App.exe'
    })
  })

  it('两源都不可用时回到原始地址', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')))

    const installer = { fileName: 'App.exe', url: CNB_FEED + '/App.exe' }
    expect(await resolveInstallerFallback(installer)).toEqual(
      installerFallback(installer)
    )
  })
})
