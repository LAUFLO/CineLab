import { createHash, createHmac, createSign } from 'node:crypto'
import { AppError } from '@shared/errors'
import type { ProviderAuth } from '@shared/auth-strategy'
import type { RuntimePolicy } from '@shared/runtime-policy'
import { getPathValue } from '@shared/value-path'
import { httpFetch } from './http'
import { getCachedToken } from '../auth/token-cache'

export interface AuthProviderRuntime {
  baseUrl: string
  apiKey: string
  secretKey?: string
  headers?: Record<string, string>
  auth?: ProviderAuth
  secrets?: Record<string, string>
  runtime?: RuntimePolicy
}

export interface ResolvedAuthRequest {
  headers: Record<string, string>
  query: Record<string, string>
}

export interface AuthResolveOptions {
  signal?: AbortSignal
  method?: string
  url?: string
  bodyText?: string
  now?: Date
}

export function klingAuthorization(apiKey: string, secretKey?: string): string {
  if (secretKey && secretKey.trim()) {
    return `Bearer ${signJwtHs256(apiKey, secretKey.trim(), { ttlSeconds: 1800 })}`
  }
  return `Bearer ${apiKey}`
}

export function hmacSha256(
  secret: string | Buffer,
  payload: string,
  encoding: 'hex' | 'base64' = 'hex'
): string {
  return createHmac('sha256', secret)
    .update(payload, 'utf8')
    .digest(encoding)
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url')
}

/** 生成 HS256 JWT（Kling 兼容：iss=accessKey, exp=now+ttl, nbf=now-5）。 */
export function signJwtHs256(
  apiKey: string,
  secret: string,
  options: { ttlSeconds?: number; extra?: Record<string, unknown>; now?: Date } = {}
): string {
  const nowSec = Math.floor((options.now?.getTime() ?? Date.now()) / 1000)
  const ttl = options.ttlSeconds ?? 1800
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = base64url(
    JSON.stringify({
      iss: apiKey,
      exp: nowSec + ttl,
      nbf: nowSec - 5,
      ...(options.extra ?? {})
    })
  )
  const signature = createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url')
  return `${header}.${payload}.${signature}`
}

function interpolateAuth(
  value: unknown,
  provider: AuthProviderRuntime
): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_m, name: string) => process.env[name] ?? '')
      .replace(/\{\{\s*provider\.apiKey\s*\}\}/g, provider.apiKey ?? '')
      .replace(/\{\{\s*provider\.secretKey\s*\}\}/g, provider.secretKey ?? '')
      .replace(/\{\{\s*provider\.baseUrl\s*\}\}/g, provider.baseUrl ?? '')
      .replace(/\{\{\s*secrets\.([A-Za-z0-9_.-]+)\s*\}\}/g, (_m, name: string) => {
        const entry = provider.secrets?.[name]
        return entry ?? ''
      })
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolateAuth(item, provider))
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, interpolateAuth(v, provider)])
    )
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function authFingerprint(auth: ProviderAuth, provider: AuthProviderRuntime): string {
  const secrets = Object.entries(provider.secrets ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
  return createHash('sha256')
    .update(
      JSON.stringify({ auth, apiKey: provider.apiKey, secretKey: provider.secretKey, secrets })
    )
    .digest('hex')
    .slice(0, 24)
}

function tokenTtlMs(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    // 常见 expires_in 为秒；大于 1e12 视为毫秒时间戳/时长
    return value > 1e12 ? value : value * 1000
  }
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value)
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric > 1e12 ? numeric : numeric * 1000
    }
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return Math.max(0, parsed - Date.now())
  }
  return undefined
}

function tokenError(message: string, detail?: string): AppError {
  return new AppError(
    'provider.authRefreshFailed',
    { message: detail ? `${message}: ${detail.slice(0, 300)}` : message },
    detail ? `${message}: ${detail.slice(0, 300)}` : message
  )
}

async function requestTokenEndpoint(
  url: string,
  body: URLSearchParams | string,
  contentType: 'form' | 'json',
  headers: Record<string, string>,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const response = await httpFetch(url, {
    method: 'POST',
    headers: {
      'Content-Type':
        contentType === 'json' ? 'application/json' : 'application/x-www-form-urlencoded',
      ...headers
    },
    body: contentType === 'json' ? body.toString() : body.toString(),
    ...(signal ? { signal } : {})
  })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw tokenError(`HTTP ${response.status}`, text)
  }
  const json = (await response.json().catch(() => null)) as unknown
  if (!isRecord(json)) throw tokenError('token 响应不是对象')
  return json
}

async function resolveDynamicToken(
  provider: AuthProviderRuntime,
  auth: Exclude<
    ProviderAuth,
    { type: 'bearer' } | { type: 'header' } | { type: 'query' } | { type: 'hmac-sha256' } | { type: 'jwt-hs256' }
  >,
  signal?: AbortSignal
): Promise<string> {
  const key = `auth:${authFingerprint(auth, provider)}`
  return getCachedToken(key, async () => {
    switch (auth.type) {
      case 'token-exchange': {
        const resolvedBody = interpolateAuth(auth.body, provider)
        const contentType = auth.contentType ?? 'form'
        const body =
          contentType === 'json'
            ? JSON.stringify(resolvedBody)
            : new URLSearchParams(
                Object.entries(resolvedBody as Record<string, unknown>)
                  .filter(([, v]) => v !== undefined && v !== null)
                  .map(([k, v]) => [
                    k,
                    typeof v === 'object' ? JSON.stringify(v) : String(v)
                  ])
              ).toString()
        const json = await requestTokenEndpoint(
          auth.tokenUrl,
          body,
          contentType,
          {},
          signal
        )
        const token = getPathValue(json, auth.resultPath ?? 'access_token')
        if (typeof token !== 'string' || !token) throw tokenError('token-exchange 没有返回 access_token')
        const expires = getPathValue(json, auth.expiresPath ?? 'expires_in')
        return { token, expiresInMs: tokenTtlMs(expires) }
      }
      case 'oauth2-client-credentials': {
        const params = new URLSearchParams({ grant_type: 'client_credentials' })
        const headers: Record<string, string> = {}
        if (auth.clientAuth === 'basic') {
          headers.Authorization = `Basic ${Buffer.from(`${provider.apiKey}:${provider.secretKey ?? ''}`).toString('base64')}`
        } else {
          params.set('client_id', provider.apiKey)
          if (provider.secretKey) params.set('client_secret', provider.secretKey)
        }
        if (auth.scope) params.set('scope', auth.scope)
        const json = await requestTokenEndpoint(
          auth.tokenUrl,
          params.toString(),
          'form',
          headers,
          signal
        )
        const token = getPathValue(json, auth.resultPath ?? 'access_token')
        if (typeof token !== 'string' || !token) throw tokenError('OAuth2 没有返回 access_token')
        const expires = getPathValue(json, auth.expiresPath ?? 'expires_in')
        return { token, expiresInMs: tokenTtlMs(expires) }
      }
      case 'oauth2-refresh-token': {
        const refreshToken = provider.secrets?.refreshToken ?? provider.secretKey ?? ''
        if (!refreshToken) throw tokenError('缺少 refreshToken')
        const params = new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: provider.apiKey
        })
        const clientSecret = provider.secrets?.clientSecret
        if (clientSecret) params.set('client_secret', clientSecret)
        if (auth.scope) params.set('scope', auth.scope)
        const json = await requestTokenEndpoint(
          auth.tokenUrl,
          params.toString(),
          'form',
          {},
          signal
        )
        const token = getPathValue(json, auth.resultPath ?? 'access_token')
        if (typeof token !== 'string' || !token) throw tokenError('OAuth2 刷新没有返回 access_token')
        const expires = getPathValue(json, auth.expiresPath ?? 'expires_in')
        return { token, expiresInMs: tokenTtlMs(expires) }
      }
      case 'google-service-account': {
        const raw = provider.secrets?.serviceAccount ?? provider.secretKey ?? ''
        if (!raw.trim()) throw tokenError('缺少 serviceAccount 凭据')
        let account: Record<string, unknown>
        try {
          account = JSON.parse(raw) as Record<string, unknown>
        } catch {
          throw tokenError('serviceAccount 不是合法 JSON')
        }
        const email = account.client_email
        const privateKey = account.private_key
        if (typeof email !== 'string' || typeof privateKey !== 'string') {
          throw tokenError('serviceAccount 缺少 client_email 或 private_key')
        }
        const tokenUrl = auth.tokenUrl ?? 'https://oauth2.googleapis.com/token'
        const now = Math.floor(Date.now() / 1000)
        const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
        const payload = base64url(
          JSON.stringify({
            iss: email,
            scope: auth.scope,
            aud: tokenUrl,
            iat: now,
            exp: now + 3600
          })
        )
        const signature = createSign('RSA-SHA256')
          .update(`${header}.${payload}`)
          .sign(privateKey, 'base64url')
        const assertion = `${header}.${payload}.${signature}`
        const params = new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion
        })
        const json = await requestTokenEndpoint(
          tokenUrl,
          params.toString(),
          'form',
          {},
          signal
        )
        const token = json.access_token
        if (typeof token !== 'string' || !token) throw tokenError('服务账号没有返回 access_token')
        return { token, expiresInMs: tokenTtlMs(json.expires_in) }
      }
    }
  })
}

/**
 * 按 provider.auth 计算认证头/查询参数。
 * 未配置 provider.auth 时返回空对象（由适配器沿用旧版默认行为）。
 */
export async function resolveProviderAuth(
  provider: AuthProviderRuntime,
  options: AuthResolveOptions = {}
): Promise<ResolvedAuthRequest> {
  const auth = provider.auth
  if (!auth) return { headers: {}, query: {} }
  const apiKey = provider.apiKey ?? ''
  const secretKey = provider.secretKey ?? ''
  const now = options.now ?? new Date()
  const nowSec = Math.floor(now.getTime() / 1000)

  switch (auth.type) {
    case 'bearer':
      return {
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        query: {}
      }
    case 'header':
      return {
        headers: apiKey ? { [auth.header]: `${auth.prefix ?? ''}${apiKey}` } : {},
        query: {}
      }
    case 'query':
      return {
        headers: {},
        query: apiKey ? { [auth.param]: `${auth.prefix ?? ''}${apiKey}` } : {}
      }
    case 'hmac-sha256': {
      const secret = auth.secretField === 'apiKey' ? apiKey : secretKey
      if (!secret) throw tokenError('HMAC 签名密钥为空')
      const timestamp = String(nowSec)
      const payload = String(
        interpolateAuth(auth.payload, provider)
      )
        .replace(/\{\{\s*method\s*\}\}/gi, (options.method ?? 'POST').toUpperCase())
        .replace(/\{\{\s*path\s*\}\}/gi, options.url ?? '')
        .replace(/\{\{\s*timestamp\s*\}\}/gi, timestamp)
        .replace(/\{\{\s*body\s*\}\}/gi, options.bodyText ?? '')
      const digest = hmacSha256(secret, payload, auth.encoding ?? 'hex')
      return {
        headers: {
          [auth.header ?? 'X-Signature']: digest,
          ...(auth.timestampHeader ? { [auth.timestampHeader]: timestamp } : {})
        },
        query: {}
      }
    }
    case 'jwt-hs256': {
      const secret = auth.secretField === 'apiKey' ? apiKey : secretKey
      if (!secret) throw tokenError('JWT 签名密钥为空')
      const jwt = signJwtHs256(apiKey, secret, {
        ttlSeconds: auth.ttlSeconds,
        extra: auth.payload,
        now
      })
      return {
        headers: { [auth.header ?? 'Authorization']: `Bearer ${jwt}` },
        query: {}
      }
    }
    case 'token-exchange':
    case 'oauth2-client-credentials':
    case 'oauth2-refresh-token':
    case 'google-service-account': {
      const token = await resolveDynamicToken(provider, auth, options.signal)
  const header = 'header' in auth && auth.header ? auth.header : 'Authorization'
  const prefix = 'prefix' in auth && auth.prefix !== undefined ? auth.prefix : 'Bearer '
  return {
    headers: { [header]: `${prefix}${token}` },
    query: {}
  }
    }
  }
}

/** 把 query 参数合并到 URL（保留已有参数）。 */
export function appendQueryParams(url: string, query: Record<string, string>): string {
  const entries = Object.entries(query)
  if (entries.length === 0) return url
  const parsed = URL.parse(url)
  if (!parsed) return url
  for (const [key, value] of entries) parsed.searchParams.set(key, value)
  return parsed.toString()
}

/**
 * 旧版默认鉴权（无 provider.auth）：Bearer apiKey。
 * 用于 openai-compat / discovery 等兼容默认路径。
 */
export function defaultBearerHeaders(provider: AuthProviderRuntime): Record<string, string> {
  return provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {}
}
