interface CachedToken {
  token: string
  expiresAt: number
}

export interface TokenLoaderResult {
  token: string
  /** 毫秒；缺省按 55 分钟 */
  expiresInMs?: number
}

const cache = new Map<string, CachedToken>()
const inflight = new Map<string, Promise<CachedToken>>()
const DEFAULT_TTL_MS = 55 * 60 * 1000
const SKEW_MS = 60 * 1000

export async function getCachedToken(
  key: string,
  loader: () => Promise<TokenLoaderResult>
): Promise<string> {
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && hit.expiresAt - SKEW_MS > now) return hit.token

  const pending = inflight.get(key)
  if (pending) return (await pending).token

  const task = loader()
    .then((result) => {
      const ttl =
        result.expiresInMs && Number.isFinite(result.expiresInMs) && result.expiresInMs > 0
          ? result.expiresInMs
          : DEFAULT_TTL_MS
      const entry: CachedToken = {
        token: result.token,
        expiresAt: Date.now() + ttl
      }
      cache.set(key, entry)
      return entry
    })
    .finally(() => {
      inflight.delete(key)
    })
  inflight.set(key, task)
  return (await task).token
}

export function clearTokenCache(): void {
  cache.clear()
  inflight.clear()
}
