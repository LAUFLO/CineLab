import type { UpdateFallback } from '@shared/update'

export const CNB_RELEASES_URL =
  'https://cnb.cool/LAUFLO/CineLab/-/releases/latest'
export const GITHUB_RELEASES_URL =
  'https://github.com/LAUFLO/CineLab/releases/latest'
export const FEED_TIMEOUT = 5000
export const FEED_CACHE_TTL = 10 * 60 * 1000

export interface Feed {
  /** electron-builder generic provider 的目录地址，末尾不带斜杠 */
  url: string
  /** 来源标识，用于 UI 与日志，如 cnb / github */
  source: string
}

/**
 * 探测顺序即优先级：平局时先返回的源胜出，网络快的一方自然先到。
 * CNB 放在前面只是为了让国内用户在延迟接近时优先走境内链路。
 */
export const FEEDS: Feed[] = [
  { url: CNB_RELEASES_URL + '/download', source: 'cnb' },
  { url: GITHUB_RELEASES_URL + '/download', source: 'github' }
]

export interface PendingInstaller {
  fileName: string
  /** 绝对下载地址，已按命中的源拼好 */
  url: string
}

export interface UpdateFileLike {
  url?: string
}

export interface UpdateInfoLike {
  version: string
  files?: UpdateFileLike[]
}

interface FeedCache {
  feed: Feed | null
  at: number
}

let cache: FeedCache | null = null
let inflight: Promise<Feed | null> | null = null

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/** CINELAB_UPDATE_URL 强制指定源，优先于任何探测，用于联调与内网部署。 */
export function overrideFeed(
  env: NodeJS.ProcessEnv = process.env
): Feed | null {
  const raw = env.CINELAB_UPDATE_URL?.trim()
  if (!raw) return null
  const url = raw.replace(/\/+$/, '')
  return { url, source: hostOf(url) }
}

/**
 * 只探测 1 KB 的 latest.yml，绝不拉取完整安装包。
 * HEAD 被拒时降级为 Range GET。
 */
export async function probeFeed(
  url: string,
  timeout = FEED_TIMEOUT
): Promise<boolean> {
  const target = url.replace(/\/+$/, '') + '/latest.yml'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)

  try {
    const head = await fetch(target, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal
    })
    try {
      await head.body?.cancel()
    } catch {
      // 探测只看状态码
    }
    if (head.ok) return true

    const ranged = await fetch(target, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { Range: 'bytes=0-0' }
    })
    try {
      await ranged.body?.cancel()
    } catch {
      // 探测只看状态码
    }
    return ranged.ok || ranged.status === 206
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

export function resetFeedCache(): void {
  cache = null
  inflight = null
}

/**
 * 并行探测所有源，先成功者胜出。
 * 全部失败时返回 null，由调用方保留 electron-updater 的默认配置。
 */
export async function resolveFeed(
  env: NodeJS.ProcessEnv = process.env
): Promise<Feed | null> {
  const override = overrideFeed(env)
  if (override) return override

  if (cache && Date.now() - cache.at < FEED_CACHE_TTL) return cache.feed
  if (inflight) return inflight

  inflight = (async (): Promise<Feed | null> => {
    const attempts = FEEDS.map(async (feed) => {
      const reachable = await probeFeed(feed.url)
      if (!reachable) throw new Error('feed unavailable: ' + feed.source)
      return feed
    })

    try {
      const feed = await Promise.any(attempts)
      cache = { feed, at: Date.now() }
      return feed
    } catch {
      cache = { feed: null, at: Date.now() }
      return null
    }
  })()

  try {
    return await inflight
  } finally {
    inflight = null
  }
}

export function installerFor(
  info: UpdateInfoLike,
  feedUrl: string
): PendingInstaller | null {
  const rawUrl = info.files?.[0]?.url
  if (!rawUrl) return null

  const fileName = rawUrl.split('/').pop() ?? rawUrl
  const url = /^https?:\/\//i.test(rawUrl)
    ? rawUrl
    : feedUrl.replace(/\/+$/, '') + '/' + fileName

  return { fileName, url }
}

export function releasesFallback(feed?: Feed | null): UpdateFallback {
  const source = feed?.source === 'github' ? 'github' : 'cnb'
  return {
    kind: 'releases-page',
    url: source === 'github' ? GITHUB_RELEASES_URL : CNB_RELEASES_URL,
    source
  }
}

export function installerFallback(installer: PendingInstaller): UpdateFallback {
  return {
    kind: 'installer',
    url: installer.url,
    source: hostOf(installer.url),
    fileName: installer.fileName
  }
}

/**
 * 当前源下载失败时，换到另一源取同名文件；
 * 另一源也不可用才退回原始地址。
 */
export async function resolveInstallerFallback(
  installer: PendingInstaller
): Promise<UpdateFallback> {
  for (const feed of FEEDS) {
    if (installer.url.startsWith(feed.url)) continue
    if (await probeFeed(feed.url)) {
      return {
        kind: 'installer',
        url: feed.url + '/' + installer.fileName,
        source: feed.source,
        fileName: installer.fileName
      }
    }
  }

  return installerFallback(installer)
}
